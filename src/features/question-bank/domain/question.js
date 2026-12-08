import { validateQuestion, validatePublicQuestion } from './questionValidation';
import {
  getQuestionType,
  isMatchingQuestion,
  parseMatchingFromQuestion,
} from '#scoring-core';

export class QuestionDomainError extends Error {
  constructor(message, errors = []) {
    super(message);
    this.name = 'QuestionDomainError';
    this.errors = errors;
  }
}

export function createQuestion(raw) {
  let normalizedRaw = raw;
  if (raw && typeof raw === 'object') {
    const rawAnswers =
      raw.correctAnswers !== undefined
        ? raw.correctAnswers
        : raw.correctAnswer !== undefined
          ? Array.isArray(raw.correctAnswer)
            ? raw.correctAnswer
            : [raw.correctAnswer]
          : raw.correct_answers !== undefined
            ? raw.correct_answers
            : undefined;

    if (rawAnswers !== undefined && raw.correctAnswers === undefined) {
      normalizedRaw = {
        ...raw,
        correctAnswers: rawAnswers,
      };
    }
  }

  const isPublicOnly =
    !normalizedRaw ||
    (normalizedRaw.correctAnswers === undefined &&
      normalizedRaw.correctMatches === undefined);
  const errors = isPublicOnly
    ? validatePublicQuestion(normalizedRaw)
    : validateQuestion(normalizedRaw);
  if (errors.length > 0) {
    throw new QuestionDomainError(
      `Некорректные данные вопроса: ${errors.join(' ')}`,
      errors
    );
  }

  const questionType = getQuestionType(normalizedRaw);
  const matchingInfo =
    questionType === 'matching'
      ? parseMatchingFromQuestion(normalizedRaw)
      : null;

  const base = {
    id: String(normalizedRaw.id).trim(),
    topic: String(normalizedRaw.topic).trim(),
    type: questionType,
    questionText: String(normalizedRaw.questionText),
    options: Object.freeze(
      Array.isArray(normalizedRaw.options)
        ? normalizedRaw.options.map((opt) => String(opt).trim())
        : []
    ),
    multiple: Boolean(
      questionType === 'multiple' ||
        (questionType !== 'matching' &&
          questionType !== 'single' &&
          questionType !== 'context' &&
          (normalizedRaw.multiple ||
            (Array.isArray(normalizedRaw.correctAnswers) &&
              normalizedRaw.correctAnswers.length > 1)))
    ),
    difficulty: normalizedRaw.difficulty,
    version: normalizedRaw.version || 1,
    status:
      normalizedRaw.status === 'archived'
        ? 'archived'
        : normalizedRaw.status === 'needs-review'
          ? 'needs-review'
          : 'active',
    createdBy: normalizedRaw.createdBy
      ? String(normalizedRaw.createdBy).trim()
      : null,
    createdAt: normalizedRaw.createdAt || null,
    updatedAt: normalizedRaw.updatedAt || null,
  };

  if (typeof normalizedRaw.number === 'number') {
    base.number = normalizedRaw.number;
  }
  if (normalizedRaw.source) {
    base.source = String(normalizedRaw.source).trim();
  }

  if (matchingInfo) {
    base.matching = Object.freeze({
      prompt: matchingInfo.prompt || '',
      left: Object.freeze([...matchingInfo.left]),
      right: Object.freeze([...matchingInfo.right]),
    });
  } else if (normalizedRaw.matching && typeof normalizedRaw.matching === 'object') {
    base.matching = Object.freeze({
      prompt: normalizedRaw.matching.prompt || '',
      left: Object.freeze([...(normalizedRaw.matching.left || [])]),
      right: Object.freeze([...(normalizedRaw.matching.right || [])]),
    });
  }

  if (normalizedRaw.contextId) {
    base.contextId = String(normalizedRaw.contextId).trim();
  }
  if (normalizedRaw.contextTitle) {
    base.contextTitle = String(normalizedRaw.contextTitle).trim();
  }
  if (normalizedRaw.contextText) {
    base.contextText = String(normalizedRaw.contextText);
  }
  if (typeof normalizedRaw.contextOrder === 'number') {
    base.contextOrder = normalizedRaw.contextOrder;
  }
  if (normalizedRaw.needsModeration) {
    base.needsModeration = true;
    base.moderationReasons = Object.freeze(
      Array.isArray(normalizedRaw.moderationReasons)
        ? [...normalizedRaw.moderationReasons]
        : []
    );
  }

  if (!isPublicOnly) {
    base.correctAnswers = Object.freeze([...(normalizedRaw.correctAnswers || [])]);
    if (matchingInfo && Object.keys(matchingInfo.correctMatches || {}).length > 0) {
      base.correctMatches = Object.freeze({ ...matchingInfo.correctMatches });
    } else if (
      normalizedRaw.correctMatches &&
      typeof normalizedRaw.correctMatches === 'object'
    ) {
      base.correctMatches = Object.freeze({ ...normalizedRaw.correctMatches });
    }
    base.explanation = String(normalizedRaw.explanation || '');
  }

  return Object.freeze(base);
}

export function isMatchingAnswer(question) {
  return isMatchingQuestion(question);
}

export function isMultipleAnswer(question) {
  if (!question) {
    return false;
  }
  if (isMatchingQuestion(question)) {
    return false;
  }
  if (question.type === 'multiple') {
    return true;
  }
  if (question.type === 'single' || question.type === 'context') {
    return false;
  }
  if (typeof question.multiple === 'boolean') {
    return question.multiple;
  }
  if (Array.isArray(question.correctAnswers)) {
    return question.correctAnswers.length > 1;
  }
  return false;
}
