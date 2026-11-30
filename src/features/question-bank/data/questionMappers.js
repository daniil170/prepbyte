import { createQuestion } from '../domain/question';

export class CorruptedQuestionDocumentError extends Error {
  constructor(id, reason) {
    super(`Corrupted question document [id=${id}]: ${reason}`);
    this.name = 'CorruptedQuestionDocumentError';
    this.documentId = id;
  }
}

export function documentToQuestion(id, data) {
  if (!id || typeof id !== 'string' || !id.trim()) {
    throw new CorruptedQuestionDocumentError(
      id || 'unknown',
      'Document ID is missing or invalid'
    );
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new CorruptedQuestionDocumentError(
      id,
      'Document data must be a non-null object'
    );
  }

  try {
    const raw = {
      id: id.trim(),
      topic: data.topic,
      type: data.type,
      number: data.number,
      questionText: data.questionText,
      options: Array.isArray(data.options) ? data.options : [],
      ...(data.matching ? { matching: data.matching } : {}),
      ...(data.contextId ? { contextId: data.contextId } : {}),
      ...(data.contextTitle ? { contextTitle: data.contextTitle } : {}),
      ...(data.contextText ? { contextText: data.contextText } : {}),
      ...(typeof data.contextOrder === 'number'
        ? { contextOrder: data.contextOrder }
        : {}),
      ...(data.needsModeration ? { needsModeration: true } : {}),
      ...(Array.isArray(data.moderationReasons)
        ? { moderationReasons: data.moderationReasons }
        : {}),
      multiple: data.multiple,
      difficulty: data.difficulty,
      version: data.version ?? 1,
      status: data.status || 'active',
      createdBy: data.createdBy || null,
      createdAt: data.createdAt || null,
      updatedAt: data.updatedAt || null,
    };
    const resolvedCorrectAnswers =
      data.correctAnswers !== undefined
        ? data.correctAnswers
        : data.correctAnswer !== undefined
          ? Array.isArray(data.correctAnswer)
            ? data.correctAnswer
            : [data.correctAnswer]
          : data.correct_answers !== undefined
            ? data.correct_answers
            : undefined;

    if (resolvedCorrectAnswers !== undefined) {
      raw.correctAnswers = resolvedCorrectAnswers;
    }
    if (data.correctMatches !== undefined) {
      raw.correctMatches = data.correctMatches;
    }

    const resolvedExplanation =
      data.explanation ?? data.solution ?? data.comment;
    if (resolvedExplanation !== undefined) {
      const expStr =
        typeof resolvedExplanation === 'string'
          ? resolvedExplanation.trim()
          : '';
      raw.explanation = expStr || 'Пояснение к заданию';
    } else if (resolvedCorrectAnswers !== undefined) {
      raw.explanation = 'Пояснение к заданию';
    }
    return createQuestion(raw);
  } catch (error) {
    throw new CorruptedQuestionDocumentError(id, error.message);
  }
}

export function questionToDocument(question) {
  if (!question || typeof question !== 'object') {
    throw new Error('Invalid question entity provided to questionToDocument');
  }

  // Public question representation stored in /questions/{questionId} (NO correctAnswers / correctMatches)
  const docObj = {
    topic: question.topic,
    type: question.type || (question.multiple ? 'multiple' : 'single'),
    questionText: question.questionText,
    options: Array.isArray(question.options) ? [...question.options] : [],
    multiple: Boolean(question.multiple && question.type !== 'matching'),
    difficulty: question.difficulty,
    version: question.version || 1,
    status: question.status || 'active',
    createdBy: question.createdBy || null,
    ...(typeof question.number === 'number' ? { number: question.number } : {}),
    ...(question.contextId ? { contextId: question.contextId } : {}),
    ...(question.contextTitle ? { contextTitle: question.contextTitle } : {}),
    ...(question.contextText ? { contextText: question.contextText } : {}),
    ...(typeof question.contextOrder === 'number'
      ? { contextOrder: question.contextOrder }
      : {}),
    ...(question.createdAt ? { createdAt: question.createdAt } : {}),
    ...(question.updatedAt ? { updatedAt: question.updatedAt } : {}),
  };

  if (question.matching && typeof question.matching === 'object') {
    docObj.matching = {
      ...(question.matching.prompt ? { prompt: question.matching.prompt } : {}),
      left: Array.isArray(question.matching.left)
        ? [...question.matching.left]
        : [],
      right: Array.isArray(question.matching.right)
        ? [...question.matching.right]
        : [],
    };
  }

  return docObj;
}

export function questionToAnswerDocument(question) {
  if (!question || typeof question !== 'object') {
    throw new Error(
      'Invalid question entity provided to questionToAnswerDocument'
    );
  }

  const resolvedCorrectAnswers = Array.isArray(question.correctAnswers)
    ? question.correctAnswers
        .map((v) => Number(v))
        .filter((n) => !Number.isNaN(n) && n >= 0)
    : [];

  // Protected answer representation stored in /question_answers/{questionId}
  return {
    questionId: question.id,
    correctAnswers: resolvedCorrectAnswers,
    ...(question.correctMatches && typeof question.correctMatches === 'object'
      ? { correctMatches: { ...question.correctMatches } }
      : {}),
    explanation: question.explanation || '',
    version: question.version || 1,
    createdBy: question.createdBy || null,
    ...(question.updatedAt ? { updatedAt: question.updatedAt } : {}),
  };
}

export function documentToQuestionAnswer(id, data) {
  if (!id || !data || typeof data !== 'object') {
    return null;
  }
  return {
    id,
    questionId: data.questionId || id,
    correctAnswers: Array.isArray(data.correctAnswers)
      ? [...data.correctAnswers]
      : [],
    ...(data.correctMatches && typeof data.correctMatches === 'object'
      ? { correctMatches: { ...data.correctMatches } }
      : {}),
    explanation: data.explanation || '',
    version: data.version || 1,
    createdBy: data.createdBy || null,
    updatedAt: data.updatedAt || null,
  };
}
