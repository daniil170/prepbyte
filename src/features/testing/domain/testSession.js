import { TEST_DURATION_SEC } from './testConfig';

function resolveTime(now) {
  if (typeof now === 'function') {
    return now();
  }
  return typeof now === 'number' ? now : Date.now();
}

/**
 * Creates a new test session in 'in_progress' status.
 *
 * @param {object} params
 * @param {string} params.id - Session unique ID.
 * @param {string} params.userId - Authenticated user ID.
 * @param {string[]} params.questionIds - 40 ordered question IDs.
 * @param {number} [params.durationLimitSec=3600] - Session duration in seconds.
 * @param {number|(() => number)} [params.now=Date.now] - Clock injector.
 * @returns {object} Immutable session object.
 */
export function createSession({
  id,
  userId,
  questionIds,
  durationLimitSec = TEST_DURATION_SEC,
  now = Date.now,
  variantTitle = null,
}) {
  if (!id || typeof id !== 'string') {
    throw new Error('Параметр id обязателен для создания сессии.');
  }
  if (!userId || typeof userId !== 'string') {
    throw new Error('Параметр userId обязателен для создания сессии.');
  }
  if (!Array.isArray(questionIds) || questionIds.length === 0) {
    throw new Error(
      'Параметр questionIds должен быть непустым массивом идентификаторов.'
    );
  }

  const startedAt = resolveTime(now);

  return Object.freeze({
    id,
    userId,
    status: 'in_progress',
    questionIds: [...questionIds],
    answers: {},
    flagged: [],
    currentIndex: 0,
    durationLimitSec,
    startedAt,
    finishedAt: null,
    score: null,
    questionSnapshots: null,
    ...(variantTitle ? { variantTitle } : {}),
  });
}

export function isQuestionAnswerSelected(answerValue) {
  if (Array.isArray(answerValue)) {
    return answerValue.length > 0;
  }
  if (answerValue && typeof answerValue === 'object') {
    return Object.values(answerValue).some(
      (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0
    );
  }
  return false;
}

/**
 * Selects an option index (or matching pair map) for a question.
 * In single-choice mode, replaces previous answer.
 * In multi-choice mode, toggles the option index, maintaining sorted uniqueness.
 * In matching mode (`leftIndex` provided or `optionIndex` is an object map), updates pair choice.
 * Ignored if session is not 'in_progress'.
 *
 * @param {object} session
 * @param {string} questionId
 * @param {number|object} optionIndex
 * @param {object} [options]
 * @param {boolean} [options.multiple=false]
 * @param {number} [options.leftIndex]
 * @returns {object} New session object.
 */
export function selectAnswer(
  session,
  questionId,
  optionIndex,
  { multiple = false, leftIndex } = {}
) {
  if (!session || session.status !== 'in_progress') {
    return session;
  }
  if (!session.questionIds.includes(questionId)) {
    return session;
  }

  // Matching pair update: selectAnswer(session, qid, rightIndex, { leftIndex })
  if (typeof leftIndex === 'number' && Number.isInteger(leftIndex) && leftIndex >= 0) {
    const prevRaw = session.answers[questionId];
    const currentMap =
      prevRaw && typeof prevRaw === 'object' && !Array.isArray(prevRaw)
        ? { ...prevRaw }
        : {};
    const key = String(leftIndex);

    if (optionIndex === null || optionIndex === undefined || optionIndex < 0) {
      delete currentMap[key];
    } else if (typeof optionIndex === 'number' && Number.isInteger(optionIndex)) {
      if (currentMap[key] === optionIndex) {
        delete currentMap[key];
      } else {
        currentMap[key] = optionIndex;
      }
    }

    return Object.freeze({
      ...session,
      answers: {
        ...session.answers,
        [questionId]: currentMap,
      },
    });
  }

  if (
    optionIndex &&
    typeof optionIndex === 'object' &&
    !Array.isArray(optionIndex)
  ) {
    return Object.freeze({
      ...session,
      answers: {
        ...session.answers,
        [questionId]: { ...optionIndex },
      },
    });
  }

  if (typeof optionIndex !== 'number' || optionIndex < 0) {
    return session;
  }

  const currentAnswers = Array.isArray(session.answers[questionId])
    ? session.answers[questionId]
    : [];
  let updatedOptions;

  if (multiple) {
    if (currentAnswers.includes(optionIndex)) {
      updatedOptions = currentAnswers.filter((idx) => idx !== optionIndex);
    } else {
      updatedOptions = [...currentAnswers, optionIndex];
    }
    updatedOptions.sort((a, b) => a - b);
  } else {
    updatedOptions = [optionIndex];
  }

  return Object.freeze({
    ...session,
    answers: {
      ...session.answers,
      [questionId]: updatedOptions,
    },
  });
}

/**
 * Toggles review flag for a question.
 * Ignored if session is not 'in_progress'.
 *
 * @param {object} session
 * @param {string} questionId
 * @returns {object} New session object.
 */
export function toggleFlag(session, questionId) {
  if (!session || session.status !== 'in_progress') {
    return session;
  }
  if (!session.questionIds.includes(questionId)) {
    return session;
  }

  const isFlagged = session.flagged.includes(questionId);
  const newFlagged = isFlagged
    ? session.flagged.filter((id) => id !== questionId)
    : [...session.flagged, questionId];

  return Object.freeze({
    ...session,
    flagged: newFlagged,
  });
}

/**
 * Changes current question index, clamped within [0, questionIds.length - 1].
 * Ignored if session is not 'in_progress'.
 *
 * @param {object} session
 * @param {number} index
 * @returns {object} New session object.
 */
export function goToQuestion(session, index) {
  if (!session || session.status !== 'in_progress') {
    return session;
  }
  if (typeof index !== 'number' || Number.isNaN(index)) {
    return session;
  }
  if (session.questionIds.length === 0) {
    return session;
  }

  const clampedIndex = Math.max(
    0,
    Math.min(Math.floor(index), session.questionIds.length - 1)
  );

  if (clampedIndex === session.currentIndex) {
    return session;
  }

  return Object.freeze({
    ...session,
    currentIndex: clampedIndex,
  });
}

/**
 * Completes an in-progress session.
 *
 * @param {object} session
 * @param {number|(() => number)} [now=Date.now]
 * @param {object} [options]
 * @param {object|null} [options.score=null]
 * @param {Array<object>|null} [options.questionSnapshots=null]
 * @returns {object} New session object.
 */
export function finishSession(
  session,
  now = Date.now,
  { score = null, questionSnapshots = null } = {}
) {
  if (!session || session.status !== 'in_progress') {
    return session;
  }

  return Object.freeze({
    ...session,
    status: 'completed',
    finishedAt: resolveTime(now),
    score: score || session.score || null,
    questionSnapshots: questionSnapshots || session.questionSnapshots || null,
  });
}

/**
 * Abandons an in-progress session.
 *
 * @param {object} session
 * @returns {object} New session object.
 */
export function abandonSession(session) {
  if (!session || session.status !== 'in_progress') {
    return session;
  }

  return Object.freeze({
    ...session,
    status: 'abandoned',
  });
}

/**
 * Computes absolute deadline timestamp in milliseconds.
 *
 * @param {object} session
 * @returns {number} Deadline in epoch ms.
 */
export function getDeadline(session) {
  if (!session || typeof session.startedAt !== 'number') {
    return 0;
  }
  return session.startedAt + session.durationLimitSec * 1000;
}

/**
 * Returns remaining seconds until session expiration (never negative).
 *
 * @param {object} session
 * @param {number|(() => number)} [now=Date.now]
 * @returns {number} Remaining seconds.
 */
export function getRemainingSeconds(session, now = Date.now) {
  if (!session) {
    return 0;
  }
  const currentTime = resolveTime(now);
  const deadline = getDeadline(session);
  const diffMs = deadline - currentTime;
  return Math.max(0, Math.ceil(diffMs / 1000));
}

/**
 * Checks whether the session timer has expired.
 *
 * @param {object} session
 * @param {number|(() => number)} [now=Date.now]
 * @returns {boolean}
 */
export function isExpired(session, now = Date.now) {
  return getRemainingSeconds(session, now) === 0;
}

/**
 * Counts how many questions have at least one chosen answer option.
 *
 * @param {object} session
 * @returns {number}
 */
export function countAnswered(session) {
  if (!session || !session.answers || !Array.isArray(session.questionIds)) {
    return 0;
  }

  let count = 0;
  for (const qId of session.questionIds) {
    if (isQuestionAnswerSelected(session.answers[qId])) {
      count++;
    }
  }
  return count;
}

/**
 * Returns the navigation status for question at given index.
 *
 * @param {object} session
 * @param {number} index
 * @returns {{ answered: boolean, flagged: boolean, current: boolean }}
 */
export function getQuestionStatus(session, index) {
  if (!session || !Array.isArray(session.questionIds)) {
    return { answered: false, flagged: false, current: false };
  }

  const questionId = session.questionIds[index];
  if (!questionId) {
    return { answered: false, flagged: false, current: false };
  }

  const answers = session.answers ? session.answers[questionId] : undefined;
  const answered = isQuestionAnswerSelected(answers);
  const flagged = Array.isArray(session.flagged)
    ? session.flagged.includes(questionId)
    : false;
  const current = session.currentIndex === index;

  return { answered, flagged, current };
}
