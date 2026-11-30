export const TEST_QUESTION_COUNT = 40;
export const TEST_DURATION_SEC = 3600;
export const SINGLE_CHOICE_QUESTION_COUNT = 30;
export const MULTI_CHOICE_QUESTION_COUNT = 10;
export const MAX_EXAM_SCORE = 50;

export const SUBJECT_SPECIFICATIONS = Object.freeze({
  informatics: Object.freeze({
    id: 'informatics',
    label: 'Информатика',
    totalQuestions: 40,
    maxScore: 50,
    durationSeconds: 3600,
    passThresholdPercent: 50,
    blocks: Object.freeze({
      single: Object.freeze({ from: 1, to: 25, count: 25, pointsPerQuestion: 1 }),
      context: Object.freeze({
        from: 26,
        to: 30,
        count: 5,
        pointsPerQuestion: 1,
        contiguousSameContext: true,
      }),
      matching: Object.freeze({ from: 31, to: 35, count: 5, pointsPerQuestion: 2 }),
      multiple: Object.freeze({ from: 36, to: 40, count: 5, pointsPerQuestion: 2 }),
    }),
  }),
  history_kz: Object.freeze({
    id: 'history_kz',
    label: 'История Казахстана',
    totalQuestions: 20,
    maxScore: 20,
    durationSeconds: 1800,
    passThresholdPercent: 25,
    blocks: Object.freeze({
      single: Object.freeze({ from: 1, to: 10, count: 10, pointsPerQuestion: 1 }),
      context: Object.freeze({
        from: 11,
        to: 20,
        count: 10,
        pointsPerQuestion: 1,
        contiguousSameContext: true,
      }),
    }),
  }),
  math_literacy: Object.freeze({
    id: 'math_literacy',
    label: 'Математическая грамотность',
    totalQuestions: 10,
    maxScore: 10,
    durationSeconds: 1200,
    passThresholdPercent: 30,
    blocks: Object.freeze({
      single: Object.freeze({ from: 1, to: 10, count: 10, pointsPerQuestion: 1 }),
    }),
  }),
  reading_literacy: Object.freeze({
    id: 'reading_literacy',
    label: 'Грамотность чтения',
    totalQuestions: 10,
    maxScore: 10,
    durationSeconds: 1200,
    passThresholdPercent: 30,
    blocks: Object.freeze({
      context: Object.freeze({
        from: 1,
        to: 10,
        count: 10,
        pointsPerQuestion: 1,
        contiguousSameContext: true,
      }),
    }),
  }),
  generic: Object.freeze({
    id: 'generic',
    label: 'Универсальный тест',
    totalQuestions: 40,
    maxScore: 50,
    durationSeconds: 3600,
    passThresholdPercent: 50,
    blocks: Object.freeze({
      single: Object.freeze({ from: 1, to: 30, count: 30, pointsPerQuestion: 1 }),
      multiple: Object.freeze({ from: 31, to: 40, count: 10, pointsPerQuestion: 2 }),
    }),
  }),
});

/**
 * Returns the official UNT specification for a given subject slug.
 * Never silently applies Informatics structure to unrelated subjects.
 *
 * @param {string} [subject='informatics']
 * @returns {object}
 */
export function getSubjectSpecification(subject = 'informatics') {
  const key = typeof subject === 'string' ? subject.trim().toLowerCase() : 'informatics';
  return SUBJECT_SPECIFICATIONS[key] || SUBJECT_SPECIFICATIONS.generic;
}
