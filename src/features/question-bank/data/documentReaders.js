export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PDF_PAGES = 80;

let pdfjsPromise = null;
let mammothPromise = null;

export async function getPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [pdfjs, workerMod] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url').then(
          (m) => m.default
        ),
      ]);
      if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc = workerMod;
      }
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

export async function getMammoth() {
  if (!mammothPromise) {
    mammothPromise = import('mammoth').then((m) => m.default || m);
  }
  return mammothPromise;
}

async function getArrayBuffer(file) {
  if (typeof file.arrayBuffer === 'function') {
    return await file.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsArrayBuffer(file);
  });
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(/&amp;/gi, '&');
}

function stripHtmlTags(html) {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, '')).trim();
}

function isMatchingHtmlPrompt(text) {
  const lower = (text || '').toLowerCase();
  return (
    lower.includes('соотнесите') ||
    lower.includes('установите соответствие') ||
    lower.includes('установить соответствие') ||
    lower.includes('соответствие между') ||
    lower.includes('сәйкестендіріңіз') ||
    lower.includes('сәйкестік')
  );
}

/**
 * Converts Mammoth HTML output to structured plain text, preserving
 * `<ol>` numbering across interrupted option lists and `<table>` cell rows.
 *
 * @param {string} html
 * @returns {string}
 */
export function docxHtmlToStructuredText(html) {
  if (!html || typeof html !== 'string') return '';

  const tokens = html.split(/(<[^>]+>)/g);
  const out = [];
  const listStack = [];
  let topOlCounter = 0;
  let inPart2Matching = false;
  let inMatchingQuestion = false;
  let sawMatchingCategories = false;
  let inMatchingChoicesUl = false;
  let matchingChoiceCounter = 0;
  let justClosedOl = false;
  let currentRowCells = [];
  let inCell = false;
  let cellBuffer = [];
  let blockTextBuffer = [];

  const pushText = (t) => {
    if (inCell) {
      cellBuffer.push(t);
    } else {
      out.push(t);
    }
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok) continue;

    if (tok.startsWith('<')) {
      const tagMatch = tok.match(/^<\s*(\/?)\s*([a-z0-9]+)/i);
      if (!tagMatch) continue;
      const isClose = tagMatch[1] === '/';
      const tag = tagMatch[2].toLowerCase();

      if (tag === 'br') {
        justClosedOl = false;
        pushText('\n');
      } else if (
        tag === 'p' ||
        /^h[1-6]$/.test(tag) ||
        tag === 'pre' ||
        tag === 'blockquote'
      ) {
        if (!isClose) {
          blockTextBuffer = [];
          // Check if <p> immediately follows </ol> and starts with lowercase continuation (split word in Google Docs)
          let nextNonTag = '';
          for (let k = i + 1; k < tokens.length; k++) {
            if (!tokens[k].startsWith('<')) {
              nextNonTag = decodeHtmlEntities(tokens[k]);
              break;
            }
          }
          const isSplitContinuation =
            justClosedOl &&
            tag === 'p' &&
            /^[а-яёa-z]/u.test(nextNonTag) &&
            out.length > 0;
          justClosedOl = false;
          if (isSplitContinuation) {
            // Trim trailing newlines emitted by </li></ol> so split word rejoins ("Предоставлени" + "е")
            while (out.length > 0 && out[out.length - 1] === '\n') {
              out.pop();
            }
          } else if (!inCell) {
            pushText('\n');
          }
        } else {
          justClosedOl = false;
          const blockPlain = decodeHtmlEntities(
            blockTextBuffer.join('')
          ).trim();
          if (/^(?:#+\s*)?часть\s+2\b/i.test(blockPlain)) {
            inPart2Matching = true;
          } else if (
            /^(?:#+\s*)?(?:часть\s+3|ключ|ответы|таблица\s+ответов)/i.test(
              blockPlain
            )
          ) {
            inPart2Matching = false;
            inMatchingQuestion = false;
            sawMatchingCategories = false;
            inMatchingChoicesUl = false;
            matchingChoiceCounter = 0;
          }
          pushText('\n');
          blockTextBuffer = [];
        }
      } else if (tag === 'table') {
        justClosedOl = false;
        pushText('\n');
      } else if (tag === 'tr') {
        justClosedOl = false;
        if (!isClose) {
          currentRowCells = [];
        } else {
          if (currentRowCells.length > 0) {
            out.push('\n' + currentRowCells.join(' | ') + '\n');
          }
          currentRowCells = [];
        }
      } else if (tag === 'td' || tag === 'th') {
        justClosedOl = false;
        if (!isClose) {
          inCell = true;
          cellBuffer = [];
        } else {
          inCell = false;
          const cellText = decodeHtmlEntities(cellBuffer.join(''))
            .trim()
            .replace(/\s*\n+\s*/g, ' ; ')
            .replace(/\s+/g, ' ')
            .trim();
          currentRowCells.push(cellText);
          cellBuffer = [];
        }
      } else if (tag === 'ol' || tag === 'ul') {
        if (!isClose) {
          justClosedOl = false;
          listStack.push({ type: tag, count: 0 });
        } else {
          const popped = listStack.pop();
          justClosedOl = tag === 'ol' && popped?.type === 'ol';
          if (tag === 'ul' && listStack.length <= 1) {
            inMatchingChoicesUl = false;
          }
        }
      } else if (tag === 'li') {
        justClosedOl = false;
        if (!isClose) {
          const top = listStack[listStack.length - 1];
          if (top) {
            top.count += 1;
            let innerHtml = '';
            for (let k = i + 1; k < tokens.length; k++) {
              const t2 = tokens[k];
              if (/^<\s*\/?\s*(?:ul|ol|li)\b/i.test(t2)) break;
              innerHtml += t2;
            }
            const innerText = stripHtmlTags(innerHtml);
            if (/^A\s*\)/i.test(innerText) && inMatchingQuestion) {
              sawMatchingCategories = true;
            }
            if (/^вариант[ы]?:/i.test(innerText) && inMatchingQuestion) {
              inMatchingChoicesUl = true;
            }

            if (top.type === 'ol') {
              const startsWithNum = /^(?:\*\*)?\d+[.):]/.test(innerText);
              if (startsWithNum) {
                pushText('\n');
                const m = innerText.match(/^(?:\*\*)?(\d+)/);
                if (m) {
                  topOlCounter = Math.max(topOlCounter, parseInt(m[1], 10));
                }
                inMatchingQuestion = isMatchingHtmlPrompt(innerText);
                sawMatchingCategories = false;
                inMatchingChoicesUl = false;
                matchingChoiceCounter = 0;
              } else if (listStack.length === 1) {
                if (
                  inPart2Matching &&
                  inMatchingQuestion &&
                  sawMatchingCategories &&
                  !isMatchingHtmlPrompt(innerText) &&
                  matchingChoiceCounter < 5
                ) {
                  matchingChoiceCounter += 1;
                  pushText(`\n${matchingChoiceCounter}) `);
                } else {
                  topOlCounter += 1;
                  inMatchingQuestion = isMatchingHtmlPrompt(innerText);
                  sawMatchingCategories = false;
                  inMatchingChoicesUl = false;
                  matchingChoiceCounter = 0;
                  pushText(`\n${topOlCounter}. `);
                }
              } else {
                pushText(`\n${top.count}) `);
              }
            } else if (
              inMatchingQuestion &&
              inMatchingChoicesUl &&
              listStack.length >= 2 &&
              !/^вариант/i.test(innerText)
            ) {
              pushText(`\n${top.count}) `);
            } else {
              pushText('\n• ');
            }
          }
        } else {
          pushText('\n');
        }
      }
    } else {
      const decoded = decodeHtmlEntities(tok);
      blockTextBuffer.push(decoded);
      pushText(decoded);
    }
  }

  return out
    .join('')
    .replace(
      /\n•\s+(?=(?:[A-Za-zА-Яа-я]\s*[.):]|\(\s*[A-Za-zА-Яа-я]\s*\)))/g,
      '\n'
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Reads text content from a DOCX file.
 * @param {File|Blob} file
 * @param {Object} [deps]
 * @returns {Promise<string>}
 */
export async function readDocxText(file, deps = {}) {
  if (!file) {
    throw new Error('Файл не передан.');
  }
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    throw new Error(
      'Файл превышает допустимый размер (10 МБ). Пожалуйста, выберите файл меньшего размера.'
    );
  }

  const arrayBuffer = await getArrayBuffer(file);
  const mammoth = deps.mammoth || (await getMammoth());

  const mammothInput =
    typeof window === 'undefined' && typeof globalThis.Buffer !== 'undefined'
      ? { buffer: globalThis.Buffer.from(arrayBuffer) }
      : { arrayBuffer };

  try {
    let text = '';
    if (typeof mammoth.convertToHtml === 'function') {
      const htmlResult = await mammoth.convertToHtml(mammothInput);
      text = docxHtmlToStructuredText(htmlResult?.value || '');
    }
    if (!text.trim() && typeof mammoth.extractRawText === 'function') {
      const result = await mammoth.extractRawText(mammothInput);
      text = result?.value || '';
    }
    if (!text.trim()) {
      throw new Error('Файл пуст или не содержит читаемого текста.');
    }
    return text;
  } catch (error) {
    if (error.message && error.message.includes('Файл')) {
      throw error;
    }
    throw new Error(
      'Не удалось прочитать документ DOCX. Возможно, файл повреждён или защищён паролем.'
    );
  }
}

/**
 * Groups PDF text items on a page into lines based on Y-coordinate tolerance,
 * and sorts lines from top to bottom, left to right.
 * @param {Array<{ str: string, transform: number[], height?: number }>} rawItems
 * @returns {string}
 */
export function extractPageTextFromItems(rawItems) {
  const items = (rawItems || [])
    .filter((item) => typeof item.str === 'string' && item.str.length > 0)
    .map((item) => ({
      text: item.str,
      x: item.transform ? item.transform[4] : 0,
      y: item.transform ? item.transform[5] : 0,
      height:
        item.height ||
        (item.transform ? Math.abs(item.transform[3]) : 10) ||
        10,
    }));

  if (items.length === 0) {
    return '';
  }

  // Sort items primarily by Y descending (PDF origin is bottom-left, larger Y is higher up)
  items.sort((a, b) => b.y - a.y || a.x - b.x);

  const lines = [];
  let currentLine = [items[0]];

  for (let i = 1; i < items.length; i++) {
    const prev = currentLine[currentLine.length - 1];
    const curr = items[i];
    const tolerance = Math.min(prev.height, curr.height) * 0.5 || 3;

    if (Math.abs(prev.y - curr.y) <= tolerance) {
      currentLine.push(curr);
    } else {
      // Sort items on the finished line by X ascending (left to right)
      currentLine.sort((a, b) => a.x - b.x);
      lines.push(currentLine.map((it) => it.text).join(' '));
      currentLine = [curr];
    }
  }

  if (currentLine.length > 0) {
    currentLine.sort((a, b) => a.x - b.x);
    lines.push(currentLine.map((it) => it.text).join(' '));
  }

  return lines.join('\n');
}

/**
 * Reads text content from a PDF file.
 * @param {File|Blob} file
 * @param {Object} [deps]
 * @returns {Promise<string>}
 */
export async function readPdfText(file, deps = {}) {
  if (!file) {
    throw new Error('Файл не передан.');
  }
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    throw new Error(
      'Файл превышает допустимый размер (10 МБ). Пожалуйста, выберите файл меньшего размера.'
    );
  }

  const arrayBuffer = await getArrayBuffer(file);
  const pdfjs = deps.pdfjs || (await getPdfjs());

  let pdfDoc;
  try {
    const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
    pdfDoc = await loadingTask.promise;
  } catch (error) {
    if (
      error?.name === 'PasswordException' ||
      /password/i.test(error?.message || '')
    ) {
      throw new Error(
        'Документ защищён паролем. Снимите защиту перед загрузкой.'
      );
    }
    throw new Error('Не удалось открыть PDF-файл. Возможно, файл повреждён.');
  }

  if (pdfDoc.numPages > MAX_PDF_PAGES) {
    throw new Error(
      `Документ содержит слишком много страниц (${pdfDoc.numPages}). Максимально допустимо: ${MAX_PDF_PAGES} страниц.`
    );
  }

  const pageTexts = [];
  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    const pageText = extractPageTextFromItems(content.items);
    if (pageText.trim()) {
      pageTexts.push(pageText);
    }
  }

  const fullText = pageTexts.join('\n\n');
  if (!fullText.trim()) {
    throw new Error(
      'Файл не содержит текстового слоя (похоже на скан). Распознавание изображений (OCR) не поддерживается.'
    );
  }

  return fullText;
}

/**
 * Universal document reader for DOCX and PDF.
 * @param {File} file
 * @param {Object} [deps]
 * @returns {Promise<string>}
 */
export async function readDocumentText(file, deps = {}) {
  if (!file) {
    throw new Error('Файл не передан.');
  }

  const fileName = file.name || '';
  const lowerName = fileName.toLowerCase();

  if (lowerName.endsWith('.doc') && !lowerName.endsWith('.docx')) {
    throw new Error(
      'Формат .doc не поддерживается. Пожалуйста, пересохраните файл как .docx.'
    );
  }

  if (
    lowerName.endsWith('.docx') ||
    file.type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return await readDocxText(file, deps);
  }

  if (lowerName.endsWith('.pdf') || file.type === 'application/pdf') {
    return await readPdfText(file, deps);
  }

  throw new Error(
    `Неподдерживаемый формат файла "${fileName}". Поддерживаются только DOCX и PDF.`
  );
}
