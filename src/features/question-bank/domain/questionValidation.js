import { detectQuestionTopic, isValidTopic } from './topics.js';
import {
  isMatchingQuestion,
  normalizeMatchingMatches,
  parseMatchingFromQuestion,
} from '#scoring-core';

const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const VALID_TYPES = new Set(['single', 'multiple', 'matching', 'context']);

const GENERIC_EXPLANATIONS = new Set([
  'пояснение к заданию',
  'пояснение к вопросу',
  'правильный ответ указан по официальному ключу варианта ент.',
]);

function validateCommonFields(raw, errors, { requireExplanation = true } = {}) {
  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    errors.push('Поле id обязательно и не должно быть пустым.');
  }

  if (typeof raw.topic !== 'string' || !isValidTopic(raw.topic.trim())) {
    errors.push('Поле topic должно содержать существующий идентификатор темы.');
  }

  if (raw.type !== undefined && !VALID_TYPES.has(raw.type)) {
    errors.push(
      'Поле type должно иметь одно из значений: single, multiple, matching, context.'
    );
  }

  if (typeof raw.questionText !== 'string' || !raw.questionText.trim()) {
    errors.push('Поле questionText обязательно и не должно быть пустым.');
  }

  if (
    requireExplanation &&
    (typeof raw.explanation !== 'string' || !raw.explanation.trim())
  ) {
    errors.push('Поле explanation обязательно и не должно быть пустым.');
  }

  if (!VALID_DIFFICULTIES.has(raw.difficulty)) {
    errors.push(
      'Поле difficulty должно иметь одно из значений: easy, medium, hard.'
    );
  }

  if (
    typeof raw.version !== 'number' ||
    !Number.isInteger(raw.version) ||
    raw.version <= 0
  ) {
    errors.push('Поле version должно быть целым положительным числом.');
  }

  if (
    raw.status !== undefined &&
    !['active', 'archived', 'needs-review'].includes(raw.status)
  ) {
    errors.push(
      'Поле status должно иметь значение active, archived или needs-review.'
    );
  }

  if (
    raw.source !== undefined &&
    raw.source !== null &&
    (typeof raw.source !== 'string' || !raw.source.trim())
  ) {
    errors.push('Поле source должно быть непустой строкой.');
  }

  if (
    raw.createdBy !== undefined &&
    raw.createdBy !== null &&
    (typeof raw.createdBy !== 'string' || !raw.createdBy.trim())
  ) {
    errors.push('Поле createdBy должно быть непустой строкой.');
  }
}

function validateMatchingFields(raw, errors, { requireAnswers = true } = {}) {
  const m = raw.matching;
  if (m && typeof m === 'object') {
    if (!Array.isArray(m.left) || m.left.length < 2 || m.left.length > 6) {
      errors.push('Поле matching.left должно содержать от 2 до 6 элементов.');
    } else {
      const hasEmptyLeft = m.left.some(
        (item) => typeof item !== 'string' || !item.trim()
      );
      if (hasEmptyLeft) {
        errors.push('Все элементы в matching.left должны быть непустыми.');
      }
      const uniqueLeft = new Set(m.left.map((x) => String(x).trim()));
      if (uniqueLeft.size !== m.left.length) {
        errors.push('Элементы в matching.left не должны дублироваться.');
      }
    }

    if (!Array.isArray(m.right) || m.right.length < 2 || m.right.length > 8) {
      errors.push('Поле matching.right должно содержать от 2 до 8 элементов.');
    } else {
      const hasEmptyRight = m.right.some(
        (item) => typeof item !== 'string' || !item.trim()
      );
      if (hasEmptyRight) {
        errors.push('Все элементы в matching.right должны быть непустыми.');
      }
      const uniqueRight = new Set(m.right.map((x) => String(x).trim()));
      if (uniqueRight.size !== m.right.length) {
        errors.push('Элементы в matching.right не должны дублироваться.');
      }
    }

    if (requireAnswers && Array.isArray(m.left) && Array.isArray(m.right)) {
      const parsed = parseMatchingFromQuestion(raw);
      const matches = parsed?.correctMatches || {};
      const allMatched = m.left.every(
        (_, i) =>
          typeof matches[i] === 'number' &&
          matches[i] >= 0 &&
          matches[i] < m.right.length
      );
      if (!allMatched) {
        errors.push(
          'Для задания на соответствие должно быть указано корректное сопоставление для каждого элемента.'
        );
      }
    }
    return;
  }

  // Fallback for legacy combination-option matching format
  if (!Array.isArray(raw.options) || raw.options.length < 2) {
    errors.push(
      'Для задания на соответствие укажите matching ({ left, right }) или варианты комбинаций.'
    );
  }
}

function validateOptionsFields(raw, errors) {
  if (!Array.isArray(raw.options)) {
    errors.push('Поле options должно быть массивом строк.');
    return;
  }

  if (raw.options.length < 2 || raw.options.length > 6) {
    errors.push(
      'Количество вариантов ответа (options) должно быть от 2 до 6.'
    );
  }

  const hasEmptyOption = raw.options.some(
    (opt) => typeof opt !== 'string' || !opt.trim()
  );
  if (hasEmptyOption) {
    errors.push(
      'Все варианты ответа в options должны быть непустыми строками.'
    );
  }

  const uniqueOptions = new Set(
    raw.options.map((opt) => (typeof opt === 'string' ? opt.trim() : opt))
  );
  if (uniqueOptions.size !== raw.options.length) {
    errors.push('Варианты ответа в options не должны дублироваться.');
  }
}

export function validateQuestion(raw) {
  const errors = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return ['Данные вопроса должны быть объектом.'];
  }

  validateCommonFields(raw, errors, { requireExplanation: true });

  const isNativeMatching =
    (raw.type === 'matching' || Boolean(raw.matching)) &&
    raw.matching &&
    Array.isArray(raw.matching.left);

  if (isNativeMatching) {
    validateMatchingFields(raw, errors, { requireAnswers: true });
    return errors;
  }

  if (raw.type === 'matching') {
    validateMatchingFields(raw, errors, { requireAnswers: true });
  } else {
    validateOptionsFields(raw, errors);
  }

  const isMultiple =
    raw.type === 'single' || raw.type === 'context' || raw.multiple === false
      ? false
      : Boolean(
          raw.type === 'multiple' ||
            raw.multiple ||
            (Array.isArray(raw.correctAnswers) && raw.correctAnswers.length > 1)
        );

  if (!Array.isArray(raw.correctAnswers)) {
    errors.push('Поле correctAnswers должно быть массивом индексов.');
  } else {
    if (raw.correctAnswers.length === 0) {
      errors.push('Массив correctAnswers не должен быть пустым.');
    }

    if (!isMultiple && raw.correctAnswers.length > 1) {
      errors.push(
        'Для вопроса с одним выбором ответа (single) должен быть указан ровно один правильный вариант.'
      );
    }

    const uniqueAnswers = new Set(raw.correctAnswers);
    if (uniqueAnswers.size !== raw.correctAnswers.length) {
      errors.push('Массив correctAnswers не должен содержать дубликатов.');
    }

    const maxIndex = Array.isArray(raw.options) ? raw.options.length - 1 : -1;
    const hasInvalidIndex = raw.correctAnswers.some(
      (idx) =>
        typeof idx !== 'number' ||
        !Number.isInteger(idx) ||
        idx < 0 ||
        idx > maxIndex
    );

    if (hasInvalidIndex) {
      errors.push(
        'Каждый элемент correctAnswers должен быть корректным индексом из диапазона options.'
      );
    }
  }

  return errors;
}

export function validateQuestionFormData(formData) {
  const errors = {};

  if (!formData || typeof formData !== 'object') {
    return { isValid: false, errors: { general: 'Некорректная форма.' } };
  }

  if (!formData.questionText || !formData.questionText.trim()) {
    errors.questionText = 'Введите текст вопроса.';
  }

  if (!formData.topic || !isValidTopic(formData.topic.trim())) {
    errors.topic = 'Выберите тему из списка.';
  }

  if (!['easy', 'medium', 'hard'].includes(formData.difficulty)) {
    errors.difficulty = 'Укажите сложность вопроса.';
  }

  if (!['single', 'multiple', 'matching', 'context'].includes(formData.type)) {
    errors.type = 'Укажите тип вопроса.';
  }

  if (formData.type === 'matching') {
    const left = Array.isArray(formData.matching?.left)
      ? formData.matching.left
      : [];
    const right = Array.isArray(formData.matching?.right)
      ? formData.matching.right
      : [];
    const correctMatches = normalizeMatchingMatches(
      formData.correctMatches ?? formData.matching?.correctMatches,
      left.length,
      right.length
    );

    if (left.length < 2 || left.some((l) => !String(l || '').trim())) {
      errors.matchingLeft = 'Укажите минимум 2 непустых элемента слева (A, B...).';
    }
    if (right.length < 2 || right.some((r) => !String(r || '').trim())) {
      errors.matchingRight = 'Укажите минимум 2 непустых варианта справа (1, 2...).';
    }
    if (
      Object.keys(correctMatches).length !== left.length ||
      left.some((_, i) => correctMatches[i] === undefined)
    ) {
      errors.correctMatches =
        'Укажите правильное соответствие для каждого элемента слева.';
    }

    return {
      isValid: Object.keys(errors).length === 0,
      errors,
    };
  }

  const options = formData.options || [];
  if (options.length < 2) {
    errors.options = 'Минимум 2 варианта ответа.';
  } else if (options.length > 6) {
    errors.options = 'Максимум 6 вариантов ответа.';
  } else {
    const optionErrors = options.map((opt) =>
      typeof opt !== 'string' || !opt.trim()
        ? 'Текст варианта не может быть пустым.'
        : ''
    );
    if (optionErrors.some(Boolean)) {
      errors.optionItems = optionErrors;
    }

    const trimmedOpts = options.map((o) =>
      typeof o === 'string' ? o.trim() : ''
    );
    const uniqueOpts = new Set(trimmedOpts);
    if (uniqueOpts.size !== options.length) {
      errors.optionsDuplicate = 'Варианты ответа не должны дублироваться.';
    }
  }

  const correctAnswers = formData.correctAnswers || [];
  if (formData.type === 'single' || formData.type === 'context') {
    if (correctAnswers.length !== 1) {
      errors.correctAnswers =
        'Для вопроса с одним ответом выберите ровно один правильный вариант.';
    }
  } else if (formData.type === 'multiple') {
    if (correctAnswers.length < 1) {
      errors.correctAnswers =
        'Для вопроса с несколькими ответами выберите хотя бы один правильный вариант.';
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validatePublicQuestion(raw) {
  const errors = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return ['Данные вопроса должны быть объектом.'];
  }

  validateCommonFields(raw, errors, { requireExplanation: false });

  if (
    (raw.type === 'matching' || Boolean(raw.matching)) &&
    raw.matching &&
    Array.isArray(raw.matching.left)
  ) {
    validateMatchingFields(raw, errors, { requireAnswers: false });
  } else {
    validateOptionsFields(raw, errors);
  }

  return errors;
}

/**
 * Performs comprehensive structural AND semantic quality audit of a question item.
 * Flags suspicious issues for manual moderation rather than blindly rewriting answers.
 *
 * @param {object} raw
 * @returns {{
 *   isValid: boolean,
 *   needsModeration: boolean,
 *   structuralErrors: string[],
 *   qualityWarnings: string[],
 * }}
 */
export function auditQuestionQuality(raw) {
  const structuralErrors = validateQuestion(raw);
  const qualityWarnings = [];

  if (!raw || typeof raw !== 'object') {
    return {
      isValid: false,
      needsModeration: true,
      structuralErrors,
      qualityWarnings,
    };
  }

  const text = String(raw.questionText || '');
  const lower = text.toLowerCase();
  const options = Array.isArray(raw.options) ? raw.options : [];
  const explanation = String(raw.explanation || '').trim();

  // 1. Dangling external references without embedded image/table/context
  const hasInlineTable = /\|[^\n]+\|/.test(text) || /\|[^\n]+\|/.test(String(raw.contextText || ''));
  const hasImage = Boolean(raw.imageUrl || /!\[[^\]]*\]\([^)]+\)/.test(text));
  if (
    /(?:на рисунке|см\.\s*рисун|на картинке|на схеме|изображ[её]н на рисунке)/i.test(
      lower
    ) &&
    !hasImage
  ) {
    qualityWarnings.push('Ссылка на отсутствующий рисунок или схему.');
  }
  if (
    /(?:в приведенной таблиц|в приведённой таблиц|по таблице ниже|рассмотрите таблицу)/i.test(
      lower
    ) &&
    !hasInlineTable
  ) {
    qualityWarnings.push('Ссылка на таблицу при отсутствии табличных данных.');
  }

  // 2. Hardcoded block numbering inside question text ("Контекст для заданий 26–30")
  if (/контекст\s+для\s+заданий\s+\d+\s*[-–—]\s*\d+/i.test(text)) {
    qualityWarnings.push(
      'В тексте захардкожен номер блока ("Контекст для заданий 26–30"); используйте метаданные contextText/contextId.'
    );
  }

  // 3. Collapsed inline Python code without line breaks
  if (
    /\bdef\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*:.*\breturn\b/i.test(text) &&
    !text.includes('\n') &&
    !text.includes('```')
  ) {
    qualityWarnings.push(
      'Фрагмент кода Python записан в одну строку без переносов и code fence.'
    );
  }

  // 4. Generic or missing explanation
  if (!explanation || GENERIC_EXPLANATIONS.has(explanation.toLowerCase())) {
    qualityWarnings.push('Отсутствует развёрнутое пояснение к решению.');
  }

  // 5. Legacy matching still stored as combo options instead of native matching
  if (
    isMatchingQuestion(raw) &&
    !(raw.matching && Array.isArray(raw.matching.left) && raw.matching.left.length >= 2)
  ) {
    qualityWarnings.push(
      'Задание на соответствие хранится в устаревшем формате готовых комбинаций.'
    );
  }

  // 6. Topic consistency check (critical misclassifications like Business Model Canvas in spreadsheet_charts)
  const inferredTopic = detectQuestionTopic(text, options);
  if (
    raw.topic === 'spreadsheet_charts' &&
    inferredTopic === 'it_startups'
  ) {
    qualityWarnings.push(
      `Вероятно неверная тема: "${raw.topic}" вместо "${inferredTopic}" (вопрос про стартапы/бизнес-модели).`
    );
  } else if (
    inferredTopic === 'computer_graphics' &&
    raw.topic === 'spreadsheet_charts'
  ) {
    qualityWarnings.push(
      `Вероятно неверная тема: "${raw.topic}" вместо "${inferredTopic}" (компьютерная графика).`
    );
  }

  // 7. Multiple choice answer count > 3 (UNT spec expects 1..3 correct options)
  if (
    (raw.type === 'multiple' || raw.multiple) &&
    Array.isArray(raw.correctAnswers) &&
    raw.correctAnswers.length > 3
  ) {
    qualityWarnings.push(
      `Для множественного выбора на ЕНТ допускается 1–3 верных ответа (указано: ${raw.correctAnswers.length}).`
    );
  }

  return {
    isValid: structuralErrors.length === 0,
    needsModeration: structuralErrors.length > 0 || qualityWarnings.length > 0,
    structuralErrors,
    qualityWarnings,
  };
}
