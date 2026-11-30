import { parseMatchingFromQuestion } from '#scoring-core';

const HOMOGLYPH_MAP = {
  А: 'A',
  В: 'B',
  С: 'C',
  Е: 'E',
  К: 'K',
  Н: 'H',
  О: 'O',
  Р: 'P',
  Х: 'X',
  М: 'M',
  Т: 'T',
};

export function normalizeLabel(label) {
  if (!label || typeof label !== 'string') return '';
  const trimmed = label.trim().toUpperCase();
  return HOMOGLYPH_MAP[trimmed] || trimmed;
}

const QUESTION_START_REGEX =
  /^(?:[○●•*▪▫◦–—\s-]*)?(?:(?:№|задание|вопрос)\s*)?(\d+)[.):-](?:\s+(.*)|$)/i;

const OPTION_PREFIX_REGEX =
  /^(?:[○●•*▪▫◦–—\s-]*)?(?:\(\s*([A-Za-zА-Яа-я])\s*\)|\[\s*([A-Za-zА-Яа-я])\s*\]|([A-Za-zА-Яа-я])\s*[.):-])(?:\s+(.*)|$)/;

const MULTI_OPTION_LINE_REGEX =
  /(?:^|\s{2,}|\t+)(?:[○●•*▪▫◦–—\s-]*)?(?:\(\s*([A-Za-zА-Яа-я])\s*\)|\[\s*([A-Za-zА-Яа-я])\s*\]|([A-Za-zА-Яа-я])\s*[.):-])\s+([^\t\n\r]*?)(?=(?:\s{2,}|\t+)(?:[○●•*▪▫◦–—\s-]*)?(?:\([A-Za-zА-Яа-я]\)|\[[A-Za-zА-Яа-я]\]|[A-Za-zА-Яа-я][.):-])|$)/g;

const ANSWER_MARKER_REGEX =
  /^(?:правильный\s+)?(?:ответ(?:ы)?|ключ(?:и)?|answers?|key)\s*[:.-]\s*(.*)$/i;

const EXPLANATION_MARKER_REGEX =
  /^(?:пояснение|решение|объяснение|explanation)\s*[:.-]\s*(.*)$/i;

const KEY_SECTION_HEADER_REGEX =
  /^(?:(?:таблица|матрица|коды|лист|сводка)\s+(?:правильных\s+)?ответов|(?:правильные\s+)?ответы(?:\s+(?:на|к)\s+(?:тесту|заданиям|варианту(?:\s*№?\s*\d+)?|часть\s+\d+(?:\s+и\s+часть\s+\d+)?))?|(?:ключ(?:и)?|жауап(?:тар)?|кілт(?:тер)?|жауап\s+кілті|дұрыс\s+жауаптар)(?:\s+(?:правильных\s+)?ответов|\s+к\s+(?:тесту|заданиям|варианту(?:\s*№?\s*\d+)?))?|answers?|keys?|answer\s+keys?|correct\s+answers?)(?:\s*\(.*?\))?(?:\s+задания|\s+правильные\s+ответы|\s*\(\s*для\s+самопроверки\s*\))?\s*[:.-]?$/i;

const HOMOGLYPH_CYR = {
  A: 'А',
  B: 'В',
  C: 'С',
  E: 'Е',
  K: 'К',
  M: 'М',
  H: 'Н',
  O: 'О',
  P: 'Р',
  T: 'Т',
  X: 'Х',
};

/**
 * Checks if text indicates a matching task (соответствие).
 * @param {string} text
 * @returns {boolean}
 */
export function isMatchingTaskPrompt(text) {
  if (!text || typeof text !== 'string') return false;
  const lower = text.toLowerCase();
  return (
    lower.includes('соотнесите') ||
    lower.includes('установите соответствие') ||
    lower.includes('установить соответствие') ||
    lower.includes('соответствие между') ||
    lower.includes('сәйкестендіріңіз') ||
    lower.includes('сәйкестікті анықтаңыз') ||
    lower.includes('сәйкестікті табыңыз') ||
    lower.includes('сәйкестік')
  );
}

/**
 * Generates 4 clean multiple-choice options from a matching task answer key (e.g. "A-2, B-1" or "A - 1, B - 2").
 * Places the correct combination at index `(qNum - 1) % 4` and creates 3 logical distractors.
 *
 * @param {string} rawKey - Matching key string like "A-2, B-1" or "А-1, В-2"
 * @param {number} [qNum=1] - Question number to determine deterministic option slot.
 * @returns {{ options: string[], correctAnswers: number[] } | null}
 */
export function generateMatchingOptions(rawKey, qNum = 1) {
  if (!rawKey || typeof rawKey !== 'string') return null;

  const pairs =
    rawKey.match(
      /(?:[A-Za-zА-Яа-я]\s*[-–—]\s*\d+|\d+\s*[-–—]\s*[A-Za-zА-Яа-я])/g
    ) || [];
  if (pairs.length === 0) return null;

  const parsedPairs = pairs.map((p) => {
    const parts = p.split(/[-–—]/);
    let letterPart = (parts[0] || '').trim();
    let digitPart = (parts[1] || '').trim();
    if (/^\d+$/.test(letterPart) && /^[A-Za-zА-Яа-я]$/.test(digitPart)) {
      const temp = letterPart;
      letterPart = digitPart;
      digitPart = temp;
    }
    const normLetter = letterPart.toUpperCase();
    const letter = HOMOGLYPH_CYR[normLetter] || normLetter;
    return { letter, digit: parseInt(digitPart, 10) };
  });

  const correctStr = parsedPairs
    .map((p) => `${p.letter}-${p.digit}`)
    .join(', ');
  const usedDigits = parsedPairs.map((p) => p.digit);
  const maxDigit = Math.max(...usedDigits, 3);
  const allDigits = [];
  for (let d = 1; d <= Math.max(maxDigit, 3); d++) allDigits.push(d);

  const letters = parsedPairs.map((p) => p.letter);
  const combinations = new Set();
  combinations.add(correctStr);

  // Distractor 1: swap digits between pairs
  if (letters.length >= 2) {
    const swapped = `${letters[0]}-${parsedPairs[1].digit}, ${letters[1]}-${parsedPairs[0].digit}`;
    if (swapped !== correctStr) combinations.add(swapped);
  }

  // Distractors 2 & 3: variations with other digits
  for (const d1 of allDigits) {
    for (const d2 of allDigits) {
      if (d1 === d2 && letters.length >= 2) continue;
      const candidate = `${letters[0]}-${d1}, ${letters[1]}-${d2}`;
      if (combinations.size < 4) {
        combinations.add(candidate);
      }
    }
  }

  const combArray = Array.from(combinations);
  while (combArray.length < 4) {
    combArray.push(`${letters[0]}-${combArray.length + 1}, ${letters[1]}-1`);
  }

  const distractors = combArray.filter((s) => s !== correctStr).slice(0, 3);
  const correctIdx = Math.abs(qNum - 1) % 4;
  const options = [];
  let distractorIdx = 0;

  for (let i = 0; i < 4; i++) {
    if (i === correctIdx) {
      options.push(correctStr);
    } else {
      options.push(distractors[distractorIdx++]);
    }
  }

  return {
    options,
    correctAnswers: [correctIdx],
  };
}

/**
 * Checks if question text describes an unsupported format (image/table).
 *
 * @param {string} text
 * @returns {string|null} Reason if skipped, or null if supported.
 */
export function checkSkippedReason(text) {
  if (!text) return null;
  const lower = text.toLowerCase();

  if (
    lower.includes('на рисунке') ||
    lower.includes('на картинке') ||
    lower.includes('на изображении') ||
    lower.includes('см. рисунок') ||
    lower.includes('приведенном рисунке') ||
    lower.includes('приведённом рисунке') ||
    lower.includes('изображен на рисунке') ||
    lower.includes('изображён на рисунке') ||
    lower.includes('суретте') ||
    lower.includes('суретке') ||
    lower.includes('сурет бойынша')
  ) {
    return 'Задание ссылается на изображение или схему';
  }

  if (
    lower.includes('в приведенной таблиц') ||
    lower.includes('в приведённой таблиц') ||
    lower.includes('согласно таблице') ||
    lower.includes('по таблице') ||
    lower.includes('рассмотрите таблицу') ||
    lower.includes('по данным таблицы') ||
    lower.includes('в таблице ниже') ||
    lower.includes('кесте бойынша') ||
    lower.includes('төмендегі кесте')
  ) {
    return 'Задание ссылается на внешнюю таблицу';
  }

  return null;
}

const RUS_ALPHABET = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З'];
const LAT_ALPHABET = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/**
 * Parses raw answer string into an array of clean answer labels.
 * Handles "A, C", "A; C", "A и C", "A және C", "AC", "1B", "(B)", "[B]", "1", "A - 1, B - 2", etc.
 *
 * @param {string} raw
 * @returns {string[]}
 */
export function parseAnswerLabels(raw) {
  if (!raw || typeof raw !== 'string') return [];

  let cleaned = raw
    .replace(
      /^(?:правильный\s+)?(?:ответ(?:ы)?|ключ(?:и)?|жауап(?:тар)?|дұрыс\s+жауаптар|answers?|key)\s*[:.-]?\s*/i,
      ''
    )
    .replace(/\s+(?:и|and|және)\s+/gi, ',')
    .trim();

  // If matching pair key format like "A-2, B-1" or "А - 1, В - 2" or "1-A, 2-B"
  if (
    /(?:[A-Za-zА-Яа-я]\s*[-–—]\s*\d+|\d+\s*[-–—]\s*[A-Za-zА-Яа-я])/.test(
      cleaned
    )
  ) {
    return [cleaned];
  }

  // Strip wrapping parentheses or brackets like "(B)", "[B]" while preserving content
  cleaned = cleaned.replace(/[()[\]{}]/g, ' ').trim();

  // If format is like "A, B, C", "A; B", "A B"
  let parts = cleaned
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        Boolean(s) &&
        s.toLowerCase() !== 'и' &&
        s.toLowerCase() !== 'and' &&
        s.toLowerCase() !== 'және'
    );

  // If it's a single part with multiple concatenated UPPERCASE option letters like "AC" or "BCD"
  // Avoid splitting real lowercase/mixed-case words like "Часть" or "Ответ"
  if (parts.length === 1 && /^[A-HА-З]{2,6}$/.test(parts[0])) {
    parts = parts[0].split('');
  }

  // Filter to valid answer labels: single letters (A-Z, А-Я) or single digits 1-8
  return parts.filter(
    (s) => s.length === 1 && (/^[A-Za-zА-Яа-я]$/.test(s) || /^[1-8]$/.test(s))
  );
}

/**
 * Extracts external answer keys from an answer key section text.
 * Supports "1. B", "1) B", "1-B", "1: B", "36: A, B, D | 37: A, B, D", "1B 2C 3A",
 * multi-column tables like "1 C 11 A 21 B", two-row horizontal tables,
 * Google Docs bulleted key sections, and multiple choice lists like "36 A, C, D".
 *
 * @param {string} keysText
 * @returns {Map<number, string[]>} Map of question number to answer labels.
 */
export function parseAnswerKeySection(keysText) {
  const keysMap = new Map();
  if (!keysText || typeof keysText !== 'string') return keysMap;

  // Pre-clean lines: strip markdown bold, markdown table separator lines (| :--- |),
  // table column headers, and standalone range headers ("1 - 10", "31 - 35", "36 - 40")
  const rawLines = keysText
    .split('\n')
    .map((rawLine) => {
      let l = rawLine
        .replace(/\*\*/g, '')
        .replace(/^\|?\s*(?::?-{2,}:?\s*\|)+\s*$/g, '')
        .trim();
      // Strip inline range headers like "1 - 10", "31 - 35", "36 - 40"
      l = l.replace(/\b\d+\s*[-–—]\s*\d+\b/g, ' ');
      // Preserve pure part headers ("Часть 2 (31–35):") for activeSeqStart,
      // while stripping embedded PDF table column headers ("№ Заданий", "Раздел", "Ответы")
      const isPurePartHeader =
        /^(?:часть|раздел|блок|вариант|тест|нұсқа)\s+\d+\s*(?:\([^)]*\))?\s*[:.-]?$/i.test(
          l
        );
      if (!isPurePartHeader) {
        l = l.replace(
          /(?:№\s*заданий|№\s*задания|№\s*вопроса|раздел|правильные\s+варианты|ответы\s+на\s+часть\s+\d+(?:\s+и\s+часть\s+\d+)?|одиночный\s+выбор|множественный\s+выбор|установите\s+соответствие|соответствие|\(\s*\))/gi,
          ' '
        );
        // If "Часть N" appears embedded alongside key entries (not a standalone header), strip it too
        if (/\d+\s*[:.)-]/.test(l)) {
          l = l.replace(/(?:часть|раздел|блок)\s+\d+\s*(?:\([^)]*\))?/gi, ' ');
          l = l.replace(
            /(?:^|[\s.,:;()[\]-])ответы(?=$|[\s.,:;()[\]-])/gi,
            ' '
          );
        }
      }
      return l.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean);

  // Join dangling lines ending with ':' ONLY when they end with a question number + ':'
  // (e.g. PDF wrapping "34 :" across a range row onto "A - 2, B - 1"), NOT section headers like "Часть 2 (31-35):"
  const lines = [];
  for (let i = 0; i < rawLines.length; i++) {
    let cur = rawLines[i];
    while (/\d+\s*:$/.test(cur) && i + 1 < rawLines.length) {
      i += 1;
      cur = `${cur} ${rawLines[i]}`;
    }
    lines.push(cur);
  }

  // 1. Detect horizontal multi-row tables (Row 1: question numbers, Row 2: answers)
  // e.g. "1 2 3 4 5" followed by "A B C D A"
  const consumedIndices = new Set();
  for (let i = 0; i < lines.length - 1; i++) {
    const l1 = lines[i]
      .replace(
        /^(?:(?:№|вопрос(?:ы)?|сұрақ(?:тар)?)\s*(?:задания|\/)?)+[:.-]?/i,
        ''
      )
      .trim();
    const l2 = lines[i + 1]
      .replace(
        /^(?:(?:ответ(?:ы)?|правильные\s+варианты|жауап(?:тар)?|дұрыс\s+жауаптар|ключ(?:и)?|key|answer)\s*(?:задания|\/)?)+[:.-]?/i,
        ''
      )
      .trim();

    const rawTokens1 = l1
      .split(/[\t\s|;,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const numTokens = rawTokens1.filter((s) => /^\d+$/.test(s));
    const ansTokens = l2
      .split(/[\t\s|;,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    // Must be a pure number row (every token in l1 is a question number, no "1 | B | 16 | C" pipes with letters!)
    // and ansTokens must match numTokens count without containing question numbers > 8
    const isPureNumberRow =
      rawTokens1.length >= 2 && numTokens.length === rawTokens1.length;
    const isPureAnswerRow =
      ansTokens.length === numTokens.length &&
      ansTokens.every((t) => !/^\d{2,}$/.test(t));

    if (isPureNumberRow && isPureAnswerRow) {
      const nums = numTokens.map((n) => parseInt(n, 10));
      const isSequence = nums.every((n, idx) => idx === 0 || n > nums[idx - 1]);
      if (isSequence) {
        let allValidAnswers = true;
        const candidateEntries = [];
        for (let j = 0; j < nums.length; j++) {
          const rawAns = ansTokens[j];
          const labels = parseAnswerLabels(rawAns);
          if (labels.length === 0) {
            allValidAnswers = false;
            break;
          }
          candidateEntries.push([nums[j], labels]);
        }
        if (allValidAnswers && candidateEntries.length >= 2) {
          for (const [qNum, labels] of candidateEntries) {
            keysMap.set(qNum, labels);
          }
          consumedIndices.add(i);
          consumedIndices.add(i + 1);
          i++; // Skip row 2
          continue;
        }
      }
    }
  }

  // 2. Parse inline, table, and bullet-list entries from each line
  let activeSeqStart = null;
  for (let i = 0; i < lines.length; i++) {
    if (consumedIndices.has(i)) continue;
    let line = lines[i];

    // Check for range hint in part header e.g. "Часть 2 (31–35):" or "Часть 2 ():"
    const partHeaderMatch = line.match(
      /^(?:часть|раздел|блок|вариант|тест|нұсқа)\s+(\d+)\s*(?:\(([^)]*)\))?\s*[:.-]?$/i
    );
    if (partHeaderMatch) {
      const partNum = parseInt(partHeaderMatch[1], 10);
      if (partNum === 1) activeSeqStart = 1;
      else if (partNum === 2) activeSeqStart = 31;
      else if (partNum === 3) activeSeqStart = 36;
      continue;
    }

    // Strip leading "Часть N" / "Вопрос Ответ" header prefixes if entries appear on the same line
    line = line
      .replace(
        /^(?:часть|раздел|блок|вариант|тест|нұсқа)\s+\d+\s*(?:\([^)]*\))?\s*[:.-]?\s*/i,
        ''
      )
      .replace(
        /^(?:(?:№|вопрос(?:ы)?|сұрақ(?:тар)?)\s*\|?\s*(?:ответ(?:ы)?|правильные\s+варианты|жауап(?:тар)?|ключ(?:и)?)\s*\|?\s*)+/i,
        ''
      )
      .trim();
    if (!line) continue;

    // Skip lines that are purely table column headers
    if (
      /^(?:(?:№|вопрос(?:ы)?|сұрақ(?:тар)?|ответ(?:ы)?|правильные\s+варианты|жауап(?:тар)?|ключ(?:и)?)\s*\|?\s*)+$/i.test(
        line
      )
    ) {
      continue;
    }

    // Handle Google Docs bullet lines where leading number was converted to bullet:
    // Case A: "• B | 2. B | 3. C..." -> infer first number = 2 - 1 = 1
    const bulletWithNextNum = line.match(
      /^[○●•*▪▫◦]\s+([A-Za-zА-Яа-я]{1,2})\s*[|;]\s*(\d+)\s*[:.)-]/
    );
    if (bulletWithNextNum) {
      const firstNum = parseInt(bulletWithNextNum[2], 10) - 1;
      if (firstNum >= 1) {
        line = line.replace(/^[○●•*▪▫◦]\s+/, `${firstNum}. `);
      }
    } else if (/^[○●•*▪▫◦]\s+/.test(line) && activeSeqStart !== null) {
      // Case B: "• A — 2; B — 1" or "• A, B, C" right under Часть 2 / Часть 3
      const withoutBullet = line.replace(/^[○●•*▪▫◦]\s+/, '').trim();
      if (!/^(?:№\s*)?\d+\s*[:.)-]/.test(withoutBullet)) {
        line = `${activeSeqStart}. ${withoutBullet}`;
        activeSeqStart += 1;
      }
    }

    // Normalize pipe-separated table pairs like "1 | B | 16 | C" or "31 | A-3, B-1" into "1: B | 16: C"
    if (line.includes('|')) {
      const cells = line
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      if (
        cells.length >= 2 &&
        cells.length % 2 === 0 &&
        cells.every((c, idx) => (idx % 2 === 0 ? /^\d+$/.test(c) : true))
      ) {
        const pairs = [];
        for (let p = 0; p < cells.length; p += 2) {
          pairs.push(`${cells[p]}: ${cells[p + 1]}`);
        }
        line = pairs.join(' | ');
      }
    }

    // Normalize spaced matching pairs ("A - 2, B - 1" -> "A-2, B-1", "1 - A" -> "1-A")
    // so the digit inside a pair is never mistaken for a new question number!
    line = line
      .replace(/([A-Za-zА-Яа-я])\s*[-–—]\s*(\d+)/g, '$1-$2')
      .replace(/(\d+)\s*[-–—]\s*([A-Za-zА-Яа-я])/g, '$1-$2')
      // Replace inline bullet separators ("10-C ● 11-B") with pipe separator
      .replace(/\s*[○●•▪▫◦]\s*/g, ' | ')
      .replace(/^\|\s*|\s*\|$/g, '')
      .trim();

    // Match question entries: (\d+) followed by answer text until pipe/bullet/comma or next question entry
    const entryRegex =
      /(?:^|[|;,\s]+)(?:№\s*)?(\d+)\s*[:.)-]?\s*([A-Za-zА-Яа-я0-9\s,;иandжәне()-]+?)(?=(?:[|;,\s]+(?:№\s*)?\d+\s*[:.)-]?\s*[A-Za-zА-Яа-я0-9])|$)/g;
    let match;
    while ((match = entryRegex.exec(line)) !== null) {
      const qNum = parseInt(match[1], 10);
      const rawAns = match[2].replace(/^[|\s]+|[|\s]+$/g, '').trim();
      if (!rawAns) continue;

      // If matching format like "A-2, B-1"
      if (/(?:[A-Za-zА-Яа-я]-\d+|\d+-[A-Za-zА-Яа-я])/.test(rawAns)) {
        keysMap.set(qNum, [rawAns]);
        continue;
      }

      const labels = parseAnswerLabels(rawAns);
      if (labels.length > 0) {
        keysMap.set(qNum, labels);
      }
    }
  }

  return keysMap;
}

/**
 * Resolves answer labels to zero-based option indices for a question.
 *
 * @param {string[]} answerLabels
 * @param {Array<{ label: string, text: string }>} options
 * @param {object} [context]
 * @param {boolean} [context.hasCyrillicAlphabetical=false]
 * @returns {{ indices: number[], isValid: boolean }}
 */
export function resolveAnswerIndices(
  answerLabels,
  options,
  { hasCyrillicAlphabetical: docHasCyrillic = false } = {}
) {
  if (
    !answerLabels ||
    answerLabels.length === 0 ||
    !options ||
    options.length === 0
  ) {
    return { indices: [], isValid: false };
  }

  const rawOptionLabels = options.map((opt, idx) => {
    return (
      (opt?.label || '').trim().toUpperCase() || String.fromCharCode(65 + idx)
    );
  });

  // Check if option labels follow the Cyrillic sequence А, Б, В, Г (detected by presence of 'Б' or 'Г')
  // OR if document/answerLabels indicate Cyrillic alphabetical order
  const hasCyrillicAlphabetical =
    docHasCyrillic ||
    rawOptionLabels.some((l) => l === 'Б' || l === 'Г') ||
    answerLabels.some((l) => {
      const up = (l || '').trim().toUpperCase();
      return up === 'Б' || up === 'Г';
    });

  const normalizedOptionLabels = rawOptionLabels.map((l) => {
    if (hasCyrillicAlphabetical) {
      const cyrIdx = RUS_ALPHABET.indexOf(l);
      if (cyrIdx !== -1) {
        return LAT_ALPHABET[cyrIdx];
      }
    }
    return normalizeLabel(l);
  });

  const indices = [];

  for (const rawLabel of answerLabels) {
    const trimmed = (rawLabel || '').trim().toUpperCase();

    // 1. Direct numeric 1-based index (e.g. '1' -> 0, '2' -> 1)
    if (/^[1-8]$/.test(trimmed)) {
      const numIdx = parseInt(trimmed, 10) - 1;
      if (numIdx >= 0 && numIdx < options.length && !indices.includes(numIdx)) {
        indices.push(numIdx);
        continue;
      }
    }

    let norm = trimmed;

    if (hasCyrillicAlphabetical) {
      const cyrIdx = RUS_ALPHABET.indexOf(trimmed);
      if (cyrIdx !== -1) {
        norm = LAT_ALPHABET[cyrIdx];
      }
    } else {
      // Not alphabetical: check phonetic Cyrillic 'Д' with 4 options
      if (trimmed === 'Д' && options.length <= 4) {
        norm = 'D';
      }
    }
    norm = normalizeLabel(norm);

    let foundIndex = normalizedOptionLabels.indexOf(norm);

    // Fallback 1: Latin / Cyrillic alphabetical position
    if (foundIndex === -1) {
      const charCode = norm.charCodeAt(0);
      if (charCode >= 65 && charCode <= 72) {
        // A=65 -> 0, B=66 -> 1, ...
        const candidate = charCode - 65;
        if (candidate < options.length) {
          foundIndex = candidate;
        }
      }
    }

    // Fallback 2: Cyrillic position fallback if still not found
    if (foundIndex === -1) {
      const cyrIdx = RUS_ALPHABET.indexOf(trimmed);
      if (cyrIdx !== -1 && cyrIdx < options.length) {
        foundIndex = cyrIdx;
      }
    }

    if (foundIndex !== -1 && !indices.includes(foundIndex)) {
      indices.push(foundIndex);
    }
  }

  return {
    indices: indices.sort((a, b) => a - b),
    isValid: indices.length === answerLabels.length && indices.length > 0,
  };
}

/**
 * Parses normalized document text into structured question blocks.
 *
 * @param {string} text - Normalized document text.
 * @returns {{
 *   items: Array<{
 *     number: number,
 *     questionText: string,
 *     options: string[],
 *     rawOptions: Array<{ label: string, text: string }>,
 *     answerLabels: string[],
 *     correctAnswers: number[],
 *     explanation: string,
 *     status: 'ok' | 'warning' | 'error',
 *     issues: string[]
 *   }>,
 *   warnings: string[]
 * }}
 */
export function parseQuestionBlocks(text) {
  const items = [];
  const warnings = [];

  if (!text || typeof text !== 'string' || !text.trim()) {
    return { items, warnings };
  }

  // 1. Separate questions body from trailing answer key section if present.
  // Scan forward after seeing at least one question so we always find the
  // top-level key section header and keep all Part 1/2/3 key sub-sections intact.
  const lines = text.split('\n');
  let keySectionIndex = -1;
  let seenBodyQuestion = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    if (!seenBodyQuestion && QUESTION_START_REGEX.test(trimmed)) {
      seenBodyQuestion = true;
      continue;
    }

    if (seenBodyQuestion && KEY_SECTION_HEADER_REGEX.test(trimmed)) {
      keySectionIndex = i;
      break;
    }
  }

  let bodyLines = lines;
  let externalKeys = new Map();

  if (keySectionIndex !== -1) {
    bodyLines = lines.slice(0, keySectionIndex);
    const keyLines = lines.slice(keySectionIndex + 1);
    externalKeys = parseAnswerKeySection(keyLines.join('\n'));
  }

  const documentHasCyrillicAlphabetical = Array.from(
    externalKeys.values()
  ).some((labels) =>
    labels.some((l) => {
      const up = (l || '').trim().toUpperCase();
      return up === 'Б' || up === 'Г';
    })
  );

  // 2. Parse questions from body lines
  let current = null;
  let currentSection = 'question'; // 'question' | 'option' | 'explanation'
  let part2Offset = 0; // Handles Part 2 restarting numbering at 1..5 for Q31..35
  let lastFinalizedNum = 0;
  let activeContext = null; // { from: number, to: number, lines: string[] }
  let capturingContext = false;

  function finalizeCurrentQuestion() {
    if (!current) return;

    // Prepend shared context block without hardcoded question numbers (e.g. "26–30")
    // and store explicit context metadata so test builders keep context blocks together.
    let contextMeta = null;
    if (
      activeContext &&
      current.number >= activeContext.from &&
      current.number <= activeContext.to &&
      activeContext.lines.length > 0
    ) {
      const cleanedFirstLine = activeContext.lines[0]
        .replace(CONTEXT_HEADER_REGEX, '')
        .trim();
      const contextTitleMatch = cleanedFirstLine.match(/^[«"]([^»"]+)[»"]$/);
      const contextTitle = contextTitleMatch
        ? contextTitleMatch[1].trim()
        : cleanedFirstLine || 'Общий контекст';
      const rawCtxLines = [
        ...(cleanedFirstLine ? [cleanedFirstLine] : []),
        ...activeContext.lines.slice(1),
      ];
      const ctxBlock = rawCtxLines.join('\n').trim();
      if (ctxBlock) {
        current.questionText = `${ctxBlock}\n\n${current.questionText.trim()}`;
        contextMeta = {
          contextId: `ctx_${contextTitle
            .toLowerCase()
            .replace(/[^a-z0-9а-яё]+/gi, '_')
            .slice(0, 48)}`,
          contextTitle,
          contextText: ctxBlock,
          contextOrder: current.number - activeContext.from + 1,
        };
      }
    }

    lastFinalizedNum = current.number;

    // Check external answer keys if inline key not found
    if (current.answerLabels.length === 0 && externalKeys.has(current.number)) {
      current.answerLabels = externalKeys.get(current.number);
    }

    const skippedReason = checkSkippedReason(current.questionText);
    if (skippedReason) {
      current.status = 'error';
      current.issues.push(skippedReason);
      warnings.push(`Задание №${current.number} пропущено: ${skippedReason}`);
    }

    let matchingMeta = null;
    if (current.isMatching) {
      const rawMatchingKey =
        current.answerLabels.find((s) =>
          /(?:[A-Za-zА-Яа-я]\s*[-–—]\s*\d+|\d+\s*[-–—]\s*[A-Za-zА-Яа-я])/.test(
            s
          )
        ) ||
        (externalKeys.get(current.number) || []).find((s) =>
          /(?:[A-Za-zА-Яа-я]\s*[-–—]\s*\d+|\d+\s*[-–—]\s*[A-Za-zА-Яа-я])/.test(
            s
          )
        );

      if (rawMatchingKey) {
        const generated = generateMatchingOptions(
          rawMatchingKey,
          current.number
        );
        if (generated) {
          current.options = generated.options;
          current.rawOptions = generated.options.map((t, idx) => ({
            label: String.fromCharCode(65 + idx),
            text: t,
          }));
          current.correctAnswers = generated.correctAnswers;
          const parsedMatching = parseMatchingFromQuestion(
            {
              type: 'matching',
              questionText: current.questionText,
              options: generated.options,
              correctAnswers: generated.correctAnswers,
            },
            generated.correctAnswers
          );
          if (parsedMatching) {
            matchingMeta = {
              matching: {
                prompt: parsedMatching.prompt,
                left: parsedMatching.left,
                right: parsedMatching.right,
              },
              correctMatches: parsedMatching.correctMatches,
            };
          }
          current.status = 'ok';
          current.issues = [];
        }
      } else {
        const reason = 'Задание на установление соответствия не поддерживается';
        current.status = 'error';
        current.issues.push(reason);
        warnings.push(`Задание №${current.number} пропущено: ${reason}`);
      }
    } else {
      // Validate options count
      if (current.options.length < 2) {
        if (!skippedReason) {
          current.status = 'error';
          current.issues.push('Менее 2 вариантов ответа');
        }
      } else if (current.options.length > 6) {
        if (!skippedReason) {
          current.status = 'error';
          current.issues.push('Более 6 вариантов ответа');
        }
      }

      // Validate answer keys
      if (current.answerLabels.length === 0 && !skippedReason) {
        current.status = 'error';
        current.issues.push('Отсутствует правильный ответ в тексте или ключе');
      } else if (current.options.length >= 2) {
        const resolved = resolveAnswerIndices(
          current.answerLabels,
          current.rawOptions,
          { hasCyrillicAlphabetical: documentHasCyrillicAlphabetical }
        );
        current.correctAnswers = resolved.indices;
        if (!resolved.isValid && !skippedReason) {
          current.status = 'error';
          current.issues.push(
            'Ключ ответа указывает на несуществующий вариант'
          );
        }
      }
    }

    const itemType = current.isMatching
      ? 'matching'
      : contextMeta
        ? 'context'
        : current.correctAnswers.length > 1 || current.number >= 36
          ? 'multiple'
          : 'single';

    items.push({
      number: current.number,
      type: itemType,
      questionText: current.questionText.trim(),
      options: current.options,
      rawOptions: current.rawOptions,
      answerLabels: current.answerLabels,
      correctAnswers: current.correctAnswers,
      ...(matchingMeta || {}),
      ...(contextMeta || {}),
      explanation: current.explanation.trim(),
      status: current.status,
      issues: current.issues,
    });

    current = null;
  }

  const SECTION_HEADER_REGEX =
    /^(?:(?:часть|раздел|блок|вариант|тест)\s+\d+|структура\s+варианта)/i;
  const CONTEXT_HEADER_REGEX =
    /^контекст(?:\s+для\s+(?:заданий|вопросов))?\s*(?:(\d+)\s*[-–—]\s*(\d+))?\s*[:.-]?/i;

  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i].trim();
    if (!line) continue;

    // Ignore document summary footer lines ("Итог: ______ / 50 баллов") and page markers
    if (/^итог\s*:/i.test(line)) {
      continue;
    }

    // Check for context block header ("Контекст для заданий 26–30: ...")
    const ctxMatch = line.match(CONTEXT_HEADER_REGEX);
    if (ctxMatch) {
      finalizeCurrentQuestion();
      const from = ctxMatch[1] ? parseInt(ctxMatch[1], 10) : 26;
      const to = ctxMatch[2] ? parseInt(ctxMatch[2], 10) : 30;
      activeContext = { from, to, lines: [line] };
      capturingContext = true;
      continue;
    }

    // Check for explicit section/variant headers (e.g. "Часть 2. Задания на соответствие (Вопросы 31–35)")
    if (SECTION_HEADER_REGEX.test(line)) {
      finalizeCurrentQuestion();
      capturingContext = false;
      if (
        /^(?:часть|раздел|блок)\s+2\b/i.test(line) &&
        lastFinalizedNum >= 25
      ) {
        part2Offset = 30;
      } else {
        part2Offset = 0;
      }
      continue;
    }

    // Check for start of new question
    const qMatch = line.match(QUESTION_START_REGEX);
    let isNewQuestion = false;
    let resolvedNextNum = qMatch ? parseInt(qMatch[1], 10) : 0;

    if (qMatch) {
      // Handle Part 2 restarting numbering at 1..5 (for questions 31..35)
      if (part2Offset === 30 && resolvedNextNum >= 1 && resolvedNextNum <= 5) {
        const candidateNum = 30 + resolvedNextNum;
        if (!current && candidateNum > lastFinalizedNum) {
          resolvedNextNum = candidateNum;
          isNewQuestion = true;
        } else if (
          current &&
          candidateNum > current.number &&
          (isMatchingTaskPrompt(qMatch[2] || '') || current.isMatching)
        ) {
          resolvedNextNum = candidateNum;
          isNewQuestion = true;
        }
      } else if (!current) {
        isNewQuestion = true;
      } else if (resolvedNextNum > current.number) {
        const isExplicitHeader = /(?:№|задание|вопрос)\s*\d+/i.test(line);
        const isNextSequential = resolvedNextNum === current.number + 1;
        const hasOptions = current.options.length >= 2;
        const hasAnswers = current.answerLabels.length > 0;
        const isMatching = Boolean(current.isMatching);
        const isSkipped = Boolean(checkSkippedReason(current.questionText));

        if (isExplicitHeader || isNextSequential) {
          isNewQuestion = true;
        } else if (
          currentSection !== 'explanation' &&
          resolvedNextNum <= 100 &&
          (hasOptions || hasAnswers || isMatching || isSkipped)
        ) {
          isNewQuestion = true;
        }
      }
    }

    // If we are inside a context block (before Q26), keep collecting lines until Q26 starts
    if (capturingContext) {
      if (isNewQuestion) {
        capturingContext = false;
      } else {
        activeContext.lines.push(line);
        continue;
      }
    }

    if (isNewQuestion) {
      finalizeCurrentQuestion();

      const qNum = resolvedNextNum;
      const rawNum = parseInt(qMatch[1], 10);
      if (rawNum >= 31) {
        part2Offset = 0;
      }
      const remainingText = qMatch[2] || '';
      const isMatching = isMatchingTaskPrompt(remainingText);

      current = {
        number: qNum,
        questionText: remainingText,
        options: [],
        rawOptions: [],
        answerLabels: [],
        correctAnswers: [],
        explanation: '',
        status: 'ok',
        issues: [],
        isMatching,
      };
      currentSection = 'question';
      continue;
    }

    if (!current) {
      continue;
    }

    if (!current.isMatching && isMatchingTaskPrompt(line)) {
      current.isMatching = true;
    }

    if (current.isMatching) {
      // Inline answer marker
      const ansMatch = line.match(ANSWER_MARKER_REGEX);
      if (ansMatch) {
        current.answerLabels = parseAnswerLabels(ansMatch[1]);
        currentSection = 'answer';
        continue;
      }

      // Inline explanation marker
      const expMatch = line.match(EXPLANATION_MARKER_REGEX);
      if (expMatch) {
        current.explanation = expMatch[1] || '';
        currentSection = 'explanation';
        continue;
      }

      if (currentSection === 'explanation') {
        current.explanation = current.explanation
          ? `${current.explanation}\n${line}`
          : line;
      } else {
        // Strip accidental student draft hints like " - A", " - b", " - 1" from matching items
        const cleanedMatchingLine =
          /^(?:[○●•*▪▫◦\s-]*|[A-Za-zА-Яа-я1-4]\s*[.)])/.test(line)
            ? line.replace(/\s+[-–—]\s+[A-Za-zА-Яа-я1-4]\s*$/, '')
            : line;
        current.questionText = current.questionText
          ? `${current.questionText}\n${cleanedMatchingLine}`
          : cleanedMatchingLine;
      }
      continue;
    }

    // Check for inline answer marker ("Ответ: B")
    const ansMatch = line.match(ANSWER_MARKER_REGEX);
    if (ansMatch) {
      current.answerLabels = parseAnswerLabels(ansMatch[1]);
      currentSection = 'answer';
      continue;
    }

    // Check for explanation marker ("Пояснение: ...")
    const expMatch = line.match(EXPLANATION_MARKER_REGEX);
    if (expMatch) {
      current.explanation = expMatch[1] || '';
      currentSection = 'explanation';
      continue;
    }

    // Options can only be parsed before the explanation section
    if (currentSection !== 'explanation') {
      // Check for multiple options on a single line (e.g. "A) 1   B) 2   C) 3   D) 4")
      const multiMatches = [...line.matchAll(MULTI_OPTION_LINE_REGEX)];
      if (multiMatches.length >= 2) {
        for (const m of multiMatches) {
          const label = m[1] || m[2] || m[3];
          const optText = (m[4] || '').trim();
          current.rawOptions.push({ label, text: optText });
          current.options.push(optText);
        }
        currentSection = 'option';
        continue;
      }

      // Check for single option start ("A. Option text")
      const optMatch = line.match(OPTION_PREFIX_REGEX);
      if (optMatch) {
        const label = optMatch[1] || optMatch[2] || optMatch[3];
        const optText = (optMatch[4] || '').trim();
        current.rawOptions.push({ label, text: optText });
        current.options.push(optText);
        currentSection = 'option';
        continue;
      }
    }

    // Continuation of current section
    if (currentSection === 'question') {
      current.questionText = current.questionText
        ? `${current.questionText}\n${line}`
        : line;
    } else if (currentSection === 'option' && current.options.length > 0) {
      const lastIdx = current.options.length - 1;
      current.options[lastIdx] = `${current.options[lastIdx]} ${line}`;
      current.rawOptions[lastIdx].text =
        `${current.rawOptions[lastIdx].text} ${line}`;
    } else if (currentSection === 'explanation') {
      current.explanation = current.explanation
        ? `${current.explanation}\n${line}`
        : line;
    }
  }

  finalizeCurrentQuestion();

  return { items, warnings };
}
