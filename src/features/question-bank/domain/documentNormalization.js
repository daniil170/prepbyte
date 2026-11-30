/**
 * Pure domain utilities for normalizing raw extracted text from DOCX and PDF documents.
 */

const BARE_PAGE_NUM_REGEX =
  /^(?:стр\.?|страница|page)?\s*[-–—]?\s*\d+\s*(?:(?:из|of|\/)\s*\d+)?\s*[-–—]?$/i;

// Matches question starts like "1.", "1)", "№1", "№ 1.", "Вопрос 1.", "Задание 1:", "**1.**"
const QUESTION_START_REGEX =
  /^(?:[○●•*▪▫◦–—\s-]*)?(?:\*\*)?(?:(?:№|задание|вопрос)\s*)?\d+[.):-](?:\*\*)?(?:\s+|$)/i;

// Matches option starts like "A.", "A)", "(A)", "[A]", "А.", "Б)", "В.", "Г)", "○ А)", "● B."
const OPTION_START_REGEX =
  /^(?:[○●•*▪▫◦–—\s-]*)?(?:\*\*)?(?:\(\s*[A-Za-zА-Яа-я]\s*\)|\[\s*[A-Za-zА-Яа-я]\s*\]|[A-Za-zА-Яа-я]\s*[.):-])(?:\*\*)?(?:\s+|$)/;

// Matches inline answer markers like "Ответ:", "Правильный ответ:", "Ответы:"
const ANSWER_MARKER_REGEX =
  /^(?:\*\*)?(?:правильный\s+)?(?:ответ(?:ы)?|ключ(?:и)?|answers?|key)(?:\*\*)?\s*[:.-]/i;

// Matches answer key section headers like "Ключи правильных ответов (Вариант 8)", "Ответы:", "Таблица ответов", "Жауаптар:", "Ключ ответов (для самопроверки)"
const KEY_SECTION_HEADER_REGEX =
  /^(?:#+\s*)?(?:\*\*)?(?:(?:таблица|матрица|коды|лист|сводка)\s+(?:правильных\s+)?ответов|(?:правильные\s+)?ответы(?:\s+(?:на|к)\s+(?:тесту|заданиям|варианту(?:\s*№?\s*\d+)?|часть\s+\d+(?:\s+и\s+часть\s+\d+)?))?|(?:ключ(?:и)?|жауап(?:тар)?|кілт(?:тер)?|жауап\s+кілті|дұрыс\s+жауаптар)(?:\s+(?:правильных\s+)?ответов|\s+к\s+(?:тесту|заданиям|варианту(?:\s*№?\s*\d+)?))?|answers?|keys?|answer\s+keys?|correct\s+answers?)(?:\s*\(.*?\))?(?:\s+задания|\s+правильные\s+ответы)?\s*[:.-]?(?:\*\*)?$/i;

// Matches section headers like "Часть 1. Одиночный выбор", "Раздел 2", "### Контекст для заданий 26–30"
const SECTION_HEADER_REGEX =
  /^(?:#+\s*)?(?:\*\*)?(?:часть\s+\d+|раздел\s+\d+|блок\s+\d+|контекст\s+(?:для\s+)?(?:заданий|вопросов))/i;

// Matches answer key line starts like "1. A", "1) B", "1-C", "1: D", "№1 A", "● 1-A", "* **1:** B"
const KEY_LINE_REGEX =
  /^(?:[○●•*▪▫◦\s-]*)?(?:\*\*)?(?:№\s*)?\d+(?:\*\*)?[.):\-\s]+(?:\*\*)?[A-Za-zА-Яа-я0-9](?:[\s,;иandжәнеA-Za-zА-Яа-я0-9]|$)/;

// Matches table rows with pipe separators like "| **1** | B |" or "1 | B"
const TABLE_ROW_REGEX = /^\|?[^|\n]+\|[^|\n]+/;

/**
 * Checks if a line initiates a new structural block in an ENT question document.
 *
 * @param {string} line
 * @returns {boolean}
 */
export function isStructuralStart(line) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('```')) return true;
  if (KEY_SECTION_HEADER_REGEX.test(trimmed)) return true;
  if (SECTION_HEADER_REGEX.test(trimmed)) return true;
  if (QUESTION_START_REGEX.test(trimmed)) return true;
  if (OPTION_START_REGEX.test(trimmed)) return true;
  if (ANSWER_MARKER_REGEX.test(trimmed)) return true;
  if (KEY_LINE_REGEX.test(trimmed)) return true;
  if (TABLE_ROW_REGEX.test(trimmed)) return true;
  if (/^[○●•▪▫◦]\s+/.test(trimmed)) return true;
  return false;
}

/**
 * Strips safe Markdown heading hashes and bold emphasis around structural labels
 * without touching Python/code blocks.
 */
function stripSafeMarkdownMarkers(line) {
  let out = line;
  // Strip leading Markdown heading hashes like "# **Часть 1**" or "### Ключ ответов"
  out = out.replace(/^#{1,6}\s+/, '');
  // Strip wrapping **...** on the entire line or around structural prefixes like "**1.**", "**Ответ:**", "**A)**"
  out = out.replace(/^\*\*(.+?)\*\*$/, '$1');
  out = out.replace(/\*\*(\d+[.):]?)\*\*/g, '$1');
  out = out.replace(/\*\*([A-Za-zА-Яа-я]\s*[.):])\*\*/g, '$1');
  out = out.replace(
    /\*\*(Ответ|Ключ(?:и)?|Категории|Варианты)(:)?\*\*/gi,
    '$1$2'
  );
  // Unescape escaped dots/brackets from Google Docs markdown exports if any (e.g. "1\." -> "1.")
  out = out.replace(/^(\s*\d+)\\\./, '$1.');
  // Convert literal <br> inside Markdown table cells into clean semicolon separators
  if (out.includes('|')) {
    out = out.replace(/<br\s*\/?>/gi, '; ');
  }
  return out;
}

/**
 * Normalizes raw text extracted from documents:
 * 1. Unifies line endings (\r\n -> \n)
 * 2. Replaces non-breaking and special spaces, strips zero-width chars
 * 3. Removes form feed page breaks (\f)
 * 4. Filters out bare page numbers and repeating running headers/footers
 * 5. Joins lines broken mid-sentence
 * 6. Collapses redundant blank lines
 *
 * @param {string} raw - Raw text from DOCX or PDF extraction.
 * @returns {string} Normalized text.
 */
export function normalizeDocumentText(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return '';
  }

  // 1. Unify line endings, spaces, zero-width chars, form feeds, and private-use symbols from PDF fonts
  const sanitized = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u00A0\u202F\u1680\u2000-\u200A\u205F\u3000]/g, ' ')
    .replace(/\uE081/g, '(')
    .replace(/\uE082/g, ')')
    .replace(/\uE083/g, '[')
    .replace(/\uE084/g, ']')
    .replace(/\uE085/g, '{')
    .replace(/\uE086/g, '}')
    .replace(/[\uE088\uE089]/g, '-')
    .replace(/\uE092/g, ':')
    .replace(/\uE09B/g, '=')
    .replace(/\uE09D/g, '+')
    .replace(/[\u200B-\u200D\uFEFF\uE000-\uF8FF]/g, '')
    .replace(/\f/g, '\n');

  let insideCodeFence = false;
  const initialLines = sanitized.split('\n').map((l) => {
    const trimmed = l.trim();
    if (trimmed.startsWith('```')) {
      insideCodeFence = !insideCodeFence;
      return trimmed;
    }
    return insideCodeFence ? trimmed : stripSafeMarkdownMarkers(trimmed);
  });

  // 2. Identify repeating running headers / footers (lines repeating 3+ times that are not structural)
  const lineCounts = new Map();
  for (const line of initialLines) {
    if (
      line.length > 5 &&
      !isStructuralStart(line) &&
      !BARE_PAGE_NUM_REGEX.test(line)
    ) {
      lineCounts.set(line, (lineCounts.get(line) || 0) + 1);
    }
  }

  const repetitiveHeaders = new Set();
  for (const [line, count] of lineCounts.entries()) {
    if (count >= 3) {
      repetitiveHeaders.add(line);
    }
  }

  // 3. Filter out headers/footers and bare page numbers
  const filteredLines = [];
  for (const line of initialLines) {
    if (!line) {
      filteredLines.push('');
      continue;
    }
    if (BARE_PAGE_NUM_REGEX.test(line)) {
      continue;
    }
    if (repetitiveHeaders.has(line)) {
      continue;
    }
    filteredLines.push(line);
  }

  // 4. Join lines broken mid-sentence while respecting code blocks and structural starts
  const processedLines = [];
  let inCodeBlock = false;

  for (let i = 0; i < filteredLines.length; i++) {
    const current = filteredLines[i];

    if (current.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      processedLines.push(current);
      continue;
    }

    if (inCodeBlock) {
      processedLines.push(current);
      continue;
    }

    if (!current) {
      // Don't add consecutive empty lines
      if (
        processedLines.length > 0 &&
        processedLines[processedLines.length - 1] !== ''
      ) {
        processedLines.push('');
      }
      continue;
    }

    // Check if this line is a continuation of previous line
    if (processedLines.length === 0) {
      processedLines.push(current);
      continue;
    }

    const prevIndex = processedLines.length - 1;
    const prev = processedLines[prevIndex];
    const prevIsHeader =
      KEY_SECTION_HEADER_REGEX.test(prev) || SECTION_HEADER_REGEX.test(prev);

    if (prev === '' || isStructuralStart(current) || prevIsHeader) {
      processedLines.push(current);
    } else {
      // Continuation line: join with previous line
      // Check if previous line ended with soft hyphen or dash at word break
      if (/[a-zA-Zа-яА-ЯёЁ]-$/.test(prev)) {
        processedLines[prevIndex] = prev.slice(0, -1) + current;
      } else {
        processedLines[prevIndex] = `${prev} ${current}`;
      }
    }
  }

  // 5. Final cleanup: collapse blank lines and trim
  return processedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
