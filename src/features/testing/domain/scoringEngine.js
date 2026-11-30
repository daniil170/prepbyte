import {
  evaluateAnswers as evaluateAnswersCore,
  evaluateQuestion as evaluateQuestionCore,
  getQuestionType as getQuestionTypeCore,
  isMatchingPromptText,
  isMatchingQuestion as isMatchingQuestionCore,
  normalizeAnswerIndices as normalizeAnswerIndicesCore,
  normalizeMatchingMatches as normalizeMatchingMatchesCore,
  parseMatchingFromQuestion as parseMatchingFromQuestionCore,
  parseMatchingPairString,
  sanitizeStudentAnswers as sanitizeStudentAnswersCore,
} from '#scoring-core';

export const normalizeAnswerIndices = normalizeAnswerIndicesCore;
export const normalizeMatchingMatches = normalizeMatchingMatchesCore;
export const isMatchingQuestion = isMatchingQuestionCore;
export const parseMatchingFromQuestion = parseMatchingFromQuestionCore;
export const getQuestionType = getQuestionTypeCore;
export const sanitizeStudentAnswers = sanitizeStudentAnswersCore;
export { isMatchingPromptText, parseMatchingPairString };

/**
 * Evaluates a single question against user answers using official UNT (ЕНТ) grading rules.
 * Uses the centralized shared scoring engine in functions/scoringCore.js.
 *
 * @param {object} params
 * @param {object} params.question - Question entity or snapshot.
 * @param {number[]|object|string} [params.userAnswers=[]] - Selected indices or matching map.
 * @param {boolean} [params.includeCorrect=true]
 * @returns {object} Detailed evaluation for the question.
 */
export function evaluateQuestion({
  question,
  userAnswers = [],
  includeCorrect = true,
}) {
  return evaluateQuestionCore({ question, userAnswers, includeCorrect });
}

/**
 * Calculates exam-wide score, topic breakdown, and question snapshots.
 * Delegates directly to the canonical shared scoring engine.
 *
 * @param {object} session - Test session object containing user answers.
 * @param {Array<object>} questions - Questions in the exam variant.
 * @returns {object} Score summary and detailedResults.
 */
export function calculateExamScore(session, questions) {
  const answersMap =
    session && session.answers && typeof session.answers === 'object'
      ? session.answers
      : {};

  return evaluateAnswersCore(answersMap, questions, { includeCorrect: true });
}
