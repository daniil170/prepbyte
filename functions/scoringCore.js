/**
 * Canonical UNT (ЕНТ) Evaluation & Answer Sanitization Engine
 *
 * Single source of truth shared between Firebase Cloud Functions (backend)
 * and the PrepByte client UI / export / analytics modules.
 *
 * Implements official National Testing Center of Kazakhstan (НЦТ РК, Приказ МОН РК №204 п.18)
 * scoring rules for profile subjects (Computer Science — 40 tasks / 50 max points):
 * - Block 1 (№ 1–25): Single choice (4 options, 1 correct) — 1 point max (1 or 0)
 * - Block 2 (№ 26–30): Context-based single choice (5 tasks on 1 context) — 1 point max (1 or 0)
 * - Block 3 (№ 31–35): Matching (2 pairs A, B -> numbered options) — 2 points max (2: both right, 1: 1 of 2 right, 0: 0 right)
 * - Block 4 (№ 36–40): Multiple choice (4–6 options, 1–3 correct) — 2 points max:
 *     - 2 points: all C correct selected, 0 wrong selected (k === C && w === 0)
 *     - 1 point: partial accuracy within NTsT tolerance (k >= 1 && (C - k) <= 1 && w <= 1)
 *     - 0 points: otherwise (0 correct, >=2 wrong, or >=2 missing)
 */

const LATIN_OPTION_MAP = Object.freeze({
  A: 0,
  B: 1,
  C: 2,
  D: 3,
  E: 4,
  F: 5,
  G: 6,
  H: 7,
});

const CYRILLIC_OPTION_MAP = Object.freeze({
  А: 0,
  В: 1,
  С: 2,
  Е: 4,
  К: 7,
  Б: 1,
  Г: 3,
  Д: 4,
  Ж: 6,
  И: 7,
});

const HOMOGLYPH_TO_LATIN = Object.freeze({
  А: 'A',
  В: 'B',
  Б: 'B',
  С: 'C',
  Г: 'C',
  Д: 'D',
  Е: 'E',
});

const MATCHING_PAIR_REGEX =
  /([A-Za-zА-Яа-я])\s*[-–—:=]\s*(\d+)|(\d+)\s*[-–—:=]\s*([A-Za-zА-Яа-я])/g;

/**
 * Normalizes single/multiple-choice answer indices from numbers, arrays, strings, or option letters.
 *
 * @param {number|number[]|string|string[]|null|undefined} raw
 * @returns {number[]} Sorted unique 0-based indices.
 */
export function normalizeAnswerIndices(raw) {
  if (raw === null || raw === undefined) return [];
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return [];
  }

  const items = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[,;\s+]+/).filter(Boolean)
      : [raw];

  const indices = [];
  for (const item of items) {
    if (typeof item === 'number' && Number.isInteger(item) && item >= 0) {
      indices.push(item);
    } else if (typeof item === 'string') {
      const trimmed = item.trim().toUpperCase();
      if (/^\d+$/.test(trimmed)) {
        indices.push(parseInt(trimmed, 10));
      } else if (LATIN_OPTION_MAP[trimmed] !== undefined) {
        indices.push(LATIN_OPTION_MAP[trimmed]);
      } else if (CYRILLIC_OPTION_MAP[trimmed] !== undefined) {
        indices.push(CYRILLIC_OPTION_MAP[trimmed]);
      }
    }
  }

  return [...new Set(indices)].sort((a, b) => a - b);
}

/**
 * Checks whether question text asks for establishing correspondence (matching).
 *
 * @param {string} [text='']
 * @returns {boolean}
 */
export function isMatchingPromptText(text = '') {
  if (typeof text !== 'string' || !text) return false;
  const lower = text.toLowerCase();
  return (
    lower.includes('соотнесите') ||
    lower.includes('установите соответствие') ||
    lower.includes('установить соответствие') ||
    lower.includes('соответствие между') ||
    lower.includes('сәйкестендіріңіз') ||
    lower.includes('сәйкестікті анықтаңыз') ||
    lower.includes('сәйкестікті табыңыз')
  );
}

/**
 * Parses a matching pair string such as "А-3, В-2" or "A-1, B-2" into zero-based slot mapping.
 *
 * @param {string} text
 * @returns {Record<number, number>|null} Map of { [leftIndex]: rightIndex (0-based) } or null.
 */
export function parseMatchingPairString(text) {
  if (typeof text !== 'string' || !text.trim()) return null;

  const result = {};
  let count = 0;
  const matches = text.matchAll(MATCHING_PAIR_REGEX);

  for (const match of matches) {
    const rawLetter = (match[1] || match[4] || '').trim().toUpperCase();
    const rawDigit = (match[2] || match[3] || '').trim();
    const latinLetter = HOMOGLYPH_TO_LATIN[rawLetter] || rawLetter;
    const leftIdx = LATIN_OPTION_MAP[latinLetter];
    const rightNum = parseInt(rawDigit, 10);

    if (
      typeof leftIdx === 'number' &&
      leftIdx >= 0 &&
      !Number.isNaN(rightNum) &&
      rightNum >= 1
    ) {
      result[leftIdx] = rightNum - 1;
      count++;
    }
  }

  return count >= 2 ? result : null;
}

/**
 * Parses structured left and right items from a matching question text.
 * Supports patterns like:
 * "• Категории:\nA) ...\nB) ...\n• Варианты:\n1) ...\n2) ...\n3) ..."
 * or "○ А ) PAN\n○ В ) WAN\na. Персональная...\nb. Всемирная..."
 *
 * @param {string} [questionText='']
 * @returns {{ prompt: string, left: string[], right: string[] } | null}
 */
export function extractMatchingItemsFromText(questionText = '') {
  if (typeof questionText !== 'string' || !questionText.trim()) return null;

  const lines = questionText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const left = [];
  const right = [];
  const promptLines = [];
  let section = 'prompt';

  for (const line of lines) {
    if (/^[•\-*]?\s*категори[ия]/i.test(line)) {
      section = 'left';
      continue;
    }
    if (/^[•\-*]?\s*вариант[ы]?/i.test(line)) {
      section = 'right';
      continue;
    }

    const leftMatch = line.match(
      /^(?:[○●•*▪▫◦-]\s*)?([A-DАБВГ])\s*[).:]\s*(.+)$/i
    );
    const digitRightMatch = line.match(/^(\d+)\s*[).:]\s*(.+)$/);
    const lowerAlphaRightMatch = line.match(/^([a-f])\s*[).]\s*(.+)$/);

    const cleanMatchingText = (val) =>
      String(val || '')
        .replace(
          /\s*(?:---|—+|названия:|варианты:|определения:|значения:|категории:)\s*$/i,
          ''
        )
        .trim();

    if (
      leftMatch &&
      (section === 'left' || section === 'prompt') &&
      left.length < 4 &&
      line[0] !== line[0].toLowerCase()
    ) {
      left.push(cleanMatchingText(leftMatch[2]));
      section = 'left';
      continue;
    }

    // Handle bullet lines like "○ А ) PAN"
    const bulletUpperLeft = line.match(/^[○●•*▪▫◦]\s*([A-DАБВГ])\s*[).]\s*(.+)$/);
    if (bulletUpperLeft && left.length < 4) {
      left.push(cleanMatchingText(bulletUpperLeft[2]));
      section = 'left';
      continue;
    }

    if (digitRightMatch) {
      right.push(cleanMatchingText(digitRightMatch[2]));
      section = 'right';
      continue;
    }

    if (lowerAlphaRightMatch && (left.length > 0 || section === 'right')) {
      right.push(cleanMatchingText(lowerAlphaRightMatch[2]));
      section = 'right';
      continue;
    }

    if (section === 'prompt') {
      promptLines.push(line);
    }
  }

  if (left.length >= 2 && right.length >= 2) {
    return {
      prompt: promptLines[0] || lines[0] || questionText,
      left,
      right,
    };
  }

  return null;
}

/**
 * Determines whether a question is a matching question (native or legacy pair-combo).
 *
 * @param {object|null|undefined} question
 * @returns {boolean}
 */
export function isMatchingQuestion(question) {
  if (!question || typeof question !== 'object') return false;
  if (question.type === 'matching') return true;
  if (
    question.matching &&
    Array.isArray(question.matching.left) &&
    question.matching.left.length >= 2 &&
    Array.isArray(question.matching.right) &&
    question.matching.right.length >= 2
  ) {
    return true;
  }

  if (Array.isArray(question.options) && question.options.length >= 2) {
    const comboCount = question.options.filter(
      (opt) => parseMatchingPairString(opt) !== null
    ).length;
    if (comboCount >= 2 && isMatchingPromptText(question.questionText || '')) {
      return true;
    }
    if (comboCount === question.options.length) {
      return true;
    }
  }

  return false;
}

/**
 * Resolves unified matching metadata for both native `type: 'matching'`
 * and backward-compatible legacy combination-option matching questions.
 *
 * @param {object} question
 * @param {Array|object|undefined} [overrideCorrect]
 * @returns {object|null}
 */
export function parseMatchingFromQuestion(question, overrideCorrect) {
  if (!isMatchingQuestion(question)) return null;

  // 1. Native matching structure
  if (
    question.matching &&
    Array.isArray(question.matching.left) &&
    question.matching.left.length >= 2 &&
    Array.isArray(question.matching.right) &&
    question.matching.right.length >= 2
  ) {
    const sanitizeItem = (x) =>
      String(x)
        .replace(
          /\s*(?:---|—+|названия:|варианты:|определения:|значения:|категории:)\s*$/i,
          ''
        )
        .trim();
    const left = question.matching.left.map(sanitizeItem);
    const right = question.matching.right.map(sanitizeItem);
    const rawCorrect =
      overrideCorrect !== undefined
        ? overrideCorrect
        : question.correctMatches !== undefined
          ? question.correctMatches
          : question.matching.correctMatches !== undefined
            ? question.matching.correctMatches
            : question.correctAnswers;

    const normalizedCorrect = normalizeMatchingMatches(
      rawCorrect,
      left.length,
      right.length
    );

    return {
      isNative: true,
      prompt: question.matching.prompt || '',
      left,
      right,
      correctMatches: normalizedCorrect,
      parsedOptionCombos: null,
    };
  }

  // 2. Legacy matching question encoded with combination strings ["А-2, В-3", ...]
  const options = Array.isArray(question.options) ? question.options : [];
  const parsedOptionCombos = options.map((opt) => parseMatchingPairString(opt));
  const extracted = extractMatchingItemsFromText(question.questionText || '');

  const rawCorrect =
    overrideCorrect !== undefined
      ? overrideCorrect
      : question.correctMatches !== undefined
        ? question.correctMatches
        : question.correctAnswers;

  let correctMatches = {};
  if (
    rawCorrect &&
    typeof rawCorrect === 'object' &&
    !Array.isArray(rawCorrect)
  ) {
    correctMatches = normalizeMatchingMatches(
      rawCorrect,
      extracted?.left?.length || 2,
      extracted?.right?.length || 4
    );
  } else {
    const indices = normalizeAnswerIndices(rawCorrect);
    if (indices.length === 1 && parsedOptionCombos[indices[0]]) {
      correctMatches = parsedOptionCombos[indices[0]];
    }
  }

  const maxRightFromCombos = Math.max(
    0,
    ...parsedOptionCombos.flatMap((c) => (c ? Object.values(c).map((v) => v + 1) : [0])),
    ...Object.values(correctMatches).map((v) => v + 1)
  );

  const left =
    extracted?.left ||
    ['Позиция A', 'Позиция B'];
  const right =
    extracted?.right ||
    Array.from({ length: Math.max(3, maxRightFromCombos) }, (_, i) => `Вариант ${i + 1}`);

  return {
    isNative: false,
    prompt: extracted?.prompt || '',
    left,
    right,
    correctMatches,
    parsedOptionCombos,
  };
}

/**
 * Normalizes matching match selections (object map or positional array) into `{ [leftIdx]: rightIdx }`.
 * Invalid or negative entries are omitted.
 *
 * @param {object|Array|null|undefined} raw
 * @param {number} [leftCount=2]
 * @param {number} [rightCount=10]
 * @returns {Record<number, number>}
 */
export function normalizeMatchingMatches(raw, leftCount = 2, rightCount = 10) {
  const normalized = {};
  if (raw === null || raw === undefined) return normalized;

  if (Array.isArray(raw)) {
    for (let i = 0; i < Math.min(raw.length, leftCount); i++) {
      const val = raw[i];
      if (
        typeof val === 'number' &&
        Number.isInteger(val) &&
        val >= 0 &&
        val < rightCount
      ) {
        normalized[i] = val;
      }
    }
    return normalized;
  }

  if (typeof raw === 'object') {
    const source =
      raw.matches && typeof raw.matches === 'object' ? raw.matches : raw;

    if (Array.isArray(source)) {
      return normalizeMatchingMatches(source, leftCount, rightCount);
    }

    for (const [k, v] of Object.entries(source)) {
      let leftIdx = -1;
      if (/^\d+$/.test(k.trim())) {
        leftIdx = parseInt(k.trim(), 10);
      } else {
        const up = k.trim().toUpperCase();
        const latin = HOMOGLYPH_TO_LATIN[up] || up;
        if (LATIN_OPTION_MAP[latin] !== undefined) {
          leftIdx = LATIN_OPTION_MAP[latin];
        }
      }

      if (leftIdx >= 0 && leftIdx < leftCount) {
        let rightIdx = -1;
        if (typeof v === 'number' && Number.isInteger(v)) {
          rightIdx = v;
        } else if (typeof v === 'string' && /^\d+$/.test(v.trim())) {
          // 1-based human digits in string keys/values if given as string > 0
          rightIdx = parseInt(v.trim(), 10);
        }
        if (rightIdx >= 0 && rightIdx < rightCount) {
          normalized[leftIdx] = rightIdx;
        }
      }
    }
  }

  return normalized;
}

/**
 * Resolves the effective question type ('single' | 'multiple' | 'matching' | 'context').
 *
 * @param {object} question
 * @returns {'single'|'multiple'|'matching'|'context'}
 */
export function getQuestionType(question) {
  if (!question || typeof question !== 'object') return 'single';
  if (isMatchingQuestion(question)) return 'matching';

  const rawCorrect =
    question.correctAnswers !== undefined
      ? question.correctAnswers
      : question.correctAnswer !== undefined
        ? question.correctAnswer
        : question.correct_answers;
  const correctIndices = normalizeAnswerIndices(rawCorrect);

  if (question.type === 'multiple') return 'multiple';
  if (question.multiple === true) return 'multiple';
  if (correctIndices.length > 1) return 'multiple';

  if (
    question.type === 'context' ||
    Boolean(question.contextId) ||
    Boolean(question.contextText)
  ) {
    return 'context';
  }

  if (question.type === 'single' || question.multiple === false) {
    return 'single';
  }

  if (
    typeof question.number === 'number' &&
    question.number >= 31 &&
    question.number <= 40
  ) {
    return 'multiple';
  }

  return 'single';
}

/**
 * Evaluates a single question using canonical Kazakhstan UNT rules.
 *
 * @param {object} params
 * @param {object} params.question
 * @param {number[]|object|string} [params.userAnswers=[]]
 * @param {boolean} [params.includeCorrect=true]
 * @returns {object}
 */
export function evaluateQuestion({
  question,
  userAnswers = [],
  includeCorrect = true,
}) {
  if (!question || typeof question !== 'object') {
    throw new Error('Вопрос обязателен для проверки.');
  }

  const questionType = getQuestionType(question);
  const isMatching = questionType === 'matching';
  const isMultipleChoice = questionType === 'multiple';
  const isContext =
    questionType === 'context' ||
    Boolean(question.contextId) ||
    Boolean(question.contextText);

  const defaultMaxPoints = isMatching || isMultipleChoice ? 2 : 1;
  const maxPoints =
    typeof question.maxPoints === 'number'
      ? question.maxPoints
      : typeof question.points === 'number'
        ? question.points
        : defaultMaxPoints;

  let pointsAwarded = 0;
  let normalizedUserIndices = [];
  let normalizedCorrectIndices = [];
  let userMatches = null;
  let correctMatches = null;
  let pairResults = null;
  let matchingMeta = null;
  let isUnanswered = false;

  if (isMatching) {
    matchingMeta = parseMatchingFromQuestion(question);
    const leftCount = matchingMeta.left.length;
    const rightCount = matchingMeta.right.length;
    correctMatches = matchingMeta.correctMatches;

    // Accept both new object/array matching format AND legacy single-choice option index
    if (
      !matchingMeta.isNative &&
      (Array.isArray(userAnswers) || typeof userAnswers === 'number') &&
      matchingMeta.parsedOptionCombos
    ) {
      const legacyIndices = normalizeAnswerIndices(userAnswers);
      normalizedUserIndices = legacyIndices;
      if (legacyIndices.length === 1 && matchingMeta.parsedOptionCombos[legacyIndices[0]]) {
        userMatches = { ...matchingMeta.parsedOptionCombos[legacyIndices[0]] };
      } else {
        userMatches = normalizeMatchingMatches(userAnswers, leftCount, rightCount);
      }
      normalizedCorrectIndices = normalizeAnswerIndices(question.correctAnswers);
    } else {
      userMatches = normalizeMatchingMatches(userAnswers, leftCount, rightCount);
      normalizedUserIndices = Array.from(
        { length: leftCount },
        (_, i) => (userMatches[i] !== undefined ? userMatches[i] : -1)
      );
      normalizedCorrectIndices = Array.from(
        { length: leftCount },
        (_, i) => (correctMatches[i] !== undefined ? correctMatches[i] : -1)
      );
    }

    const chosenCount = Object.keys(userMatches).length;
    const requiredCount = Object.keys(correctMatches).length;
    isUnanswered = chosenCount === 0;

    pairResults = matchingMeta.left.map((leftLabel, i) => {
      const uChoice =
        userMatches[i] !== undefined ? userMatches[i] : null;
      const cChoice =
        correctMatches[i] !== undefined ? correctMatches[i] : null;
      const isMatch = cChoice !== null && uChoice === cChoice;
      return {
        index: i,
        label: String.fromCharCode(65 + i),
        leftText: leftLabel,
        userChoice: uChoice,
        correctChoice: includeCorrect ? cChoice : undefined,
        isMatch,
      };
    });

    const matchedPairsCount = pairResults.filter((p) => p.isMatch).length;
    if (chosenCount === 0 || requiredCount === 0) {
      pointsAwarded = 0;
    } else if (matchedPairsCount === requiredCount) {
      pointsAwarded = maxPoints;
    } else if (matchedPairsCount >= 1 && matchedPairsCount >= requiredCount - 1) {
      pointsAwarded = Math.min(1, maxPoints);
    } else {
      pointsAwarded = 0;
    }
  } else {
    normalizedUserIndices = normalizeAnswerIndices(userAnswers);
    const userSet = new Set(normalizedUserIndices);

    const rawCorrect =
      question.correctAnswers !== undefined
        ? question.correctAnswers
        : question.correctAnswer !== undefined
          ? question.correctAnswer
          : question.correct_answers !== undefined
            ? question.correct_answers
            : [];
    normalizedCorrectIndices = normalizeAnswerIndices(rawCorrect);
    const correctSet = new Set(normalizedCorrectIndices);

    isUnanswered = userSet.size === 0;

    if (userSet.size === 0 || correctSet.size === 0) {
      pointsAwarded = 0;
    } else if (!isMultipleChoice) {
      const singleCorrect = normalizedCorrectIndices[0];
      pointsAwarded =
        userSet.size === 1 && userSet.has(singleCorrect) ? maxPoints : 0;
    } else {
      // Official Kazakhstan UNT (НЦТ РК Приказ №204 п.18) partial credit formula:
      // C = total correct answers (1..3), k = correctly chosen, w = wrongly chosen
      const totalCorrect = correctSet.size;
      let correctChosen = 0;
      for (const ans of correctSet) {
        if (userSet.has(ans)) correctChosen++;
      }
      let wrongChosen = 0;
      for (const ans of userSet) {
        if (!correctSet.has(ans)) wrongChosen++;
      }

      const omissions = totalCorrect - correctChosen;
      if (omissions === 0 && wrongChosen === 0) {
        pointsAwarded = maxPoints;
      } else if (correctChosen >= 1 && omissions <= 1 && wrongChosen <= 1) {
        pointsAwarded = Math.min(1, maxPoints);
      } else {
        pointsAwarded = 0;
      }
    }
  }

  const isCorrect = maxPoints > 0 && pointsAwarded === maxPoints;
  const isPartiallyCorrect = pointsAwarded > 0 && pointsAwarded < maxPoints;

  const baseResult = {
    id: question.id,
    ...(typeof question.number === 'number' ? { number: question.number } : {}),
    topic: question.topic || 'unknown',
    questionType,
    isMultipleChoice,
    isMatching,
    isContext,
    ...(question.contextId ? { contextId: question.contextId } : {}),
    ...(question.contextTitle ? { contextTitle: question.contextTitle } : {}),
    ...(question.contextText ? { contextText: question.contextText } : {}),
    questionText: question.questionText || '',
    options: Array.isArray(question.options) ? [...question.options] : [],
    ...(matchingMeta
      ? {
          matching: {
            prompt: matchingMeta.prompt,
            left: [...matchingMeta.left],
            right: [...matchingMeta.right],
            ...(includeCorrect
              ? { correctMatches: { ...correctMatches } }
              : {}),
          },
        }
      : {}),
    userAnswers: normalizedUserIndices,
    ...(userMatches !== null ? { userMatches: { ...userMatches } } : {}),
    ...(pairResults !== null ? { pairResults } : {}),
    ...(includeCorrect
      ? {
          correctAnswers: normalizedCorrectIndices,
          ...(correctMatches !== null
            ? { correctMatches: { ...correctMatches } }
            : {}),
          explanation: question.explanation || '',
        }
      : {}),
    difficulty: question.difficulty || 'medium',
    pointsAwarded,
    maxPoints,
    isCorrect,
    isPartiallyCorrect,
    isUnanswered,
  };

  return baseResult;
}

/**
 * Authoritatively evaluates an entire exam or practice session.
 * Single entry point for both backend Cloud Functions (`evaluateAnswers`) and frontend (`calculateExamScore`).
 *
 * @param {Record<string, any>} answers
 * @param {Array<object>} questions
 * @param {object} [options]
 * @param {boolean} [options.includeCorrect=true]
 * @returns {object}
 */
export function evaluateAnswers(
  answers = {},
  questions = [],
  { includeCorrect = true } = {}
) {
  if (!Array.isArray(questions)) {
    throw new Error('Список вопросов должен быть массивом.');
  }

  const answersMap =
    answers && typeof answers === 'object' && !Array.isArray(answers)
      ? answers
      : {};

  let totalScore = 0;
  let maxPossibleScore = 0;
  let correctAnswersCount = 0;
  let partialAnswersCount = 0;
  let incorrectAnswersCount = 0;
  let unansweredCount = 0;
  let part1Score = 0;
  let part2Score = 0;
  let part1MaxScore = 0;
  let part2MaxScore = 0;
  const byTopicBreakdown = {};
  const questionResults = [];

  for (let idx = 0; idx < questions.length; idx++) {
    const question = questions[idx];
    if (!question || !question.id) continue;

    const rawUserAnswer = answersMap[question.id];
    const result = evaluateQuestion({
      question,
      userAnswers: rawUserAnswer !== undefined ? rawUserAnswer : [],
      includeCorrect,
    });

    questionResults.push(result);
    totalScore += result.pointsAwarded;
    maxPossibleScore += result.maxPoints;

    if (result.isCorrect) {
      correctAnswersCount++;
    } else if (result.isPartiallyCorrect) {
      partialAnswersCount++;
    } else if (result.isUnanswered) {
      unansweredCount++;
    } else {
      incorrectAnswersCount++;
    }

    // Part 1: questions 1..30 (or idx < 30), Part 2: questions 31..40 (or idx >= 30)
    const isPart2 =
      result.isMatching ||
      result.isMultipleChoice ||
      idx >= 30 ||
      result.maxPoints >= 2;
    if (!isPart2 && idx < 30) {
      part1Score += result.pointsAwarded;
      part1MaxScore += result.maxPoints;
    } else {
      part2Score += result.pointsAwarded;
      part2MaxScore += result.maxPoints;
    }

    const topic = result.topic;
    if (!byTopicBreakdown[topic]) {
      byTopicBreakdown[topic] = {
        topic,
        score: 0,
        maxScore: 0,
        percentage: 0,
        totalQuestions: 0,
        correctCount: 0,
        partialCount: 0,
        incorrectCount: 0,
        unansweredCount: 0,
      };
    }

    const topicEntry = byTopicBreakdown[topic];
    topicEntry.score += result.pointsAwarded;
    topicEntry.maxScore += result.maxPoints;
    topicEntry.totalQuestions += 1;

    if (result.isCorrect) {
      topicEntry.correctCount += 1;
    } else if (result.isPartiallyCorrect) {
      topicEntry.partialCount += 1;
    } else if (result.isUnanswered) {
      topicEntry.unansweredCount += 1;
      topicEntry.incorrectCount += 1;
    } else {
      topicEntry.incorrectCount += 1;
    }
  }

  for (const topic of Object.keys(byTopicBreakdown)) {
    const entry = byTopicBreakdown[topic];
    entry.percentage =
      entry.maxScore > 0 ? Math.round((entry.score / entry.maxScore) * 100) : 0;
  }

  const percentage =
    maxPossibleScore > 0
      ? Math.round((totalScore / maxPossibleScore) * 100)
      : 0;
  const passed = percentage >= 50;

  return {
    totalScore,
    part1Score,
    part2Score,
    part1MaxScore,
    part2MaxScore,
    maxPossibleScore,
    percentage,
    passed,
    correctAnswersCount,
    partialAnswersCount,
    incorrectAnswersCount,
    unansweredCount,
    byTopicBreakdown,
    questionResults,
    detailedResults: questionResults,
  };
}

/**
 * Sanitizes student answers safely on the backend for single, multiple, and matching questions.
 *
 * @param {object} rawAnswers
 * @param {string[]} authorizedQuestionIds
 * @param {Map<string, number|object>} [questionOptionsMap]
 * @returns {Record<string, number[]|Record<string, number>>}
 */
export function sanitizeStudentAnswers(
  rawAnswers,
  authorizedQuestionIds,
  questionOptionsMap = new Map()
) {
  const sanitized = {};
  const answersObj =
    rawAnswers && typeof rawAnswers === 'object' && !Array.isArray(rawAnswers)
      ? rawAnswers
      : {};

  for (const qid of authorizedQuestionIds) {
    const meta = questionOptionsMap.get(qid);
    const isMatchingMeta =
      meta && typeof meta === 'object' && meta.type === 'matching';
    const maxOptions = isMatchingMeta
      ? meta.rightCount || 10
      : typeof meta === 'number'
        ? meta
        : 10;
    const rawVal = answersObj[qid];

    if (isMatchingMeta) {
      const leftCount = meta.leftCount || 2;
      const matches = normalizeMatchingMatches(rawVal, leftCount, maxOptions);
      if (Object.keys(matches).length > 0) {
        const cleanMap = {};
        for (const [lk, rv] of Object.entries(matches)) {
          cleanMap[String(lk)] = rv;
        }
        sanitized[qid] = cleanMap;
      } else if (Array.isArray(rawVal) && rawVal.length === 1 && !meta.isNative) {
        // Legacy combination-option matching answer ([optionIndex])
        const idx = rawVal[0];
        sanitized[qid] =
          typeof idx === 'number' &&
          Number.isInteger(idx) &&
          idx >= 0 &&
          idx < (meta.optionsCount || 10)
            ? [idx]
            : [];
      } else {
        sanitized[qid] = {};
      }
      continue;
    }

    // Also allow plain matching map when questionOptionsMap only passed number (legacy callers)
    if (
      rawVal &&
      typeof rawVal === 'object' &&
      !Array.isArray(rawVal)
    ) {
      const matches = normalizeMatchingMatches(rawVal, 6, maxOptions);
      if (Object.keys(matches).length > 0) {
        const cleanMap = {};
        for (const [lk, rv] of Object.entries(matches)) {
          cleanMap[String(lk)] = rv;
        }
        sanitized[qid] = cleanMap;
        continue;
      }
    }

    if (Array.isArray(rawVal)) {
      const validIndices = rawVal.filter(
        (idx) =>
          typeof idx === 'number' &&
          Number.isInteger(idx) &&
          idx >= 0 &&
          idx < maxOptions
      );
      sanitized[qid] = [...new Set(validIndices)].sort((a, b) => a - b);
    } else if (
      typeof rawVal === 'number' &&
      Number.isInteger(rawVal) &&
      rawVal >= 0 &&
      rawVal < maxOptions
    ) {
      sanitized[qid] = [rawVal];
    } else {
      sanitized[qid] = [];
    }
  }

  return sanitized;
}
