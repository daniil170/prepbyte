import { describe, it, expect } from 'vitest';
import {
  buildMistakeRecommendations,
  evaluateMistakeAttempt,
  extractMistakeItems,
  filterMistakeItems,
  summarizeMistakesByTopic,
} from './mistakeReview';

const SESSIONS = [
  {
    id: 's1',
    status: 'completed',
    startedAt: 1000,
    finishedAt: 2000,
    variantTitle: 'Вариант #1',
    questionSnapshots: [
      {
        id: 'q1',
        topic: 'algorithms',
        questionText: 'Что выведет алгоритм?',
        options: ['1', '2', '3', '4'],
        correctAnswers: [1],
        pointsAwarded: 0,
        maxPoints: 1,
        isCorrect: false,
        explanation: 'Ответ: 2',
      },
      {
        id: 'q2',
        topic: 'python',
        questionText: 'Выберите два верных утверждения',
        options: ['A', 'B', 'C', 'D', 'E', 'F'],
        isMultipleChoice: true,
        correctAnswers: [0, 2],
        pointsAwarded: 1,
        maxPoints: 2,
        isCorrect: false,
        isPartiallyCorrect: true,
        explanation: 'Верны A и C',
      },
      {
        id: 'q3',
        topic: 'databases',
        questionText: 'SQL SELECT?',
        options: ['Да', 'Нет'],
        correctAnswers: [0],
        pointsAwarded: 1,
        maxPoints: 1,
        isCorrect: true,
      },
    ],
  },
  {
    id: 's2',
    status: 'completed',
    startedAt: 3000,
    finishedAt: 4000,
    variantTitle: 'Вариант #2',
    questionSnapshots: [
      {
        id: 'q1',
        topic: 'algorithms',
        questionText: 'Что выведет алгоритм?',
        options: ['1', '2', '3', '4'],
        correctAnswers: [1],
        pointsAwarded: 1,
        maxPoints: 1,
        isCorrect: true,
      },
      {
        id: 'q4',
        topic: 'logic',
        type: 'matching',
        isMatching: true,
        questionText: 'Соотнесите логические элементы',
        matching: {
          left: ['AND', 'OR'],
          right: ['Конъюнкция', 'Дизъюнкция', 'Инверсия'],
        },
        correctMatches: { 0: 0, 1: 1 },
        pointsAwarded: 0,
        maxPoints: 2,
        isCorrect: false,
        isUnanswered: true,
        explanation: 'AND -> Конъюнкция, OR -> Дизъюнкция',
      },
    ],
  },
];

describe('mistakeReview domain', () => {
  it('extracts mistakes across completed sessions and auto-resolves if later solved completely', () => {
    const items = extractMistakeItems(SESSIONS);
    // q1 was wrong in s1 then solved in s2 -> resolvedByExam = true
    // q2 partial in s1 -> active
    // q4 unanswered in s2 -> active
    expect(items).toHaveLength(3);

    const q1 = items.find((i) => i.questionId === 'q1');
    const q2 = items.find((i) => i.questionId === 'q2');
    const q4 = items.find((i) => i.questionId === 'q4');

    expect(q1.isResolved).toBe(true);
    expect(q1.resolvedByExam).toBe(true);
    expect(q2.isResolved).toBe(false);
    expect(q2.isPartiallyCorrect).toBe(true);
    expect(q2.lostPoints).toBe(1);
    expect(q4.isResolved).toBe(false);
    expect(q4.isUnanswered).toBe(true);
    expect(q4.lostPoints).toBe(2);
  });

  it('respects persisted reviewState unless a newer exam failed the same question again', () => {
    const items = extractMistakeItems(SESSIONS, {
      items: {
        q2: { resolved: true, attemptsCount: 1, lastReviewedAt: 5000 },
        // q4 reviewed BEFORE s2 failed it again
        q4: { resolved: true, attemptsCount: 1, lastReviewedAt: 1500 },
      },
    });

    const q2 = items.find((i) => i.questionId === 'q2');
    const q4 = items.find((i) => i.questionId === 'q4');

    expect(q2.isResolved).toBe(true);
    expect(q2.reviewAttemptsCount).toBe(1);
    expect(q4.isResolved).toBe(false);
  });

  it('filters by topic and status and summarizes counts', () => {
    const items = extractMistakeItems(SESSIONS);
    const summary = summarizeMistakesByTopic(items);
    expect(summary.totalCount).toBe(3);
    expect(summary.activeCount).toBe(2);
    expect(summary.resolvedCount).toBe(1);

    const activePython = filterMistakeItems(items, {
      topic: 'python',
      status: 'active',
    });
    expect(activePython).toHaveLength(1);
    expect(activePython[0].questionId).toBe('q2');

    const resolvedAll = filterMistakeItems(items, {
      topic: 'all',
      status: 'resolved',
    });
    expect(resolvedAll).toHaveLength(1);
    expect(resolvedAll[0].questionId).toBe('q1');
  });

  it('evaluates single, multiple, and matching retries accurately', () => {
    const items = extractMistakeItems(SESSIONS);
    const q2 = items.find((i) => i.questionId === 'q2');
    const q4 = items.find((i) => i.questionId === 'q4');

    const resPartial = evaluateMistakeAttempt(q2.question, [0]);
    expect(resPartial.pointsAwarded).toBe(1);
    expect(resPartial.isCorrect).toBe(false);

    const resCorrect = evaluateMistakeAttempt(q2.question, [0, 2]);
    expect(resCorrect.pointsAwarded).toBe(2);
    expect(resCorrect.isCorrect).toBe(true);

    const matchCorrect = evaluateMistakeAttempt(q4.question, { 0: 0, 1: 1 });
    expect(matchCorrect.pointsAwarded).toBe(2);
    expect(matchCorrect.isCorrect).toBe(true);
  });

  it('builds actionable recommendations ordered by active mistake count & lost points', () => {
    const items = extractMistakeItems(SESSIONS);
    const recs = buildMistakeRecommendations(items, {
      logic: 'Логика и основы алгоритмизации',
      python: 'Программирование на Python',
    });
    expect(recs).toHaveLength(2);
    expect(recs[0].topic).toBe('logic');
    expect(recs[0].lostPoints).toBe(2);
    expect(recs[1].topic).toBe('python');
  });
});
