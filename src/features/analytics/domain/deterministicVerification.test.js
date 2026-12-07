import { describe, it, expect } from 'vitest';
import { buildStudentAnalytics } from './studentAnalytics';

/**
 * Deterministic verification suite comparing exact hand-calculated analytics metrics
 * against buildStudentAnalytics (different max scores, legacy attempts, partial credit, timings, date filters).
 */
describe('Deterministic Analytics Verification (Hand-Calculated Benchmark)', () => {
  const NOW = 1_750_000_000_000;
  const DAY_MS = 24 * 60 * 60 * 1000;

  const SESSIONS = [
    {
      id: 'legacy-1',
      status: 'completed',
      startedAt: NOW - 45 * DAY_MS,
      finishedAt: NOW - 45 * DAY_MS + 1200 * 1000,
      score: {
        totalScore: 25,
        byTopicBreakdown: {
          python_loops: {
            topic: 'python_loops',
            score: 25,
            maxScore: 50,
            totalQuestions: 5,
            correctCount: 2,
            percentage: 50,
          },
        },
      },
    },
    {
      id: 'att-2',
      status: 'completed',
      startedAt: NOW - 20 * DAY_MS,
      finishedAt: NOW - 20 * DAY_MS + 700 * 1000,
      activeDurationSec: 600,
      variantTitle: 'Вариант А',
      questionTimings: { q1: 40, q2: 80, q3: 100, q4: 50, q5: 120 },
      score: { totalScore: 6, maxPossibleScore: 10, percentage: 60 },
      questionSnapshots: [
        {
          id: 'q1',
          topic: 'python_loops',
          questionText: 'Q1',
          options: ['a', 'b'],
          correctAnswers: [0],
          pointsAwarded: 1,
          maxPoints: 1,
          isCorrect: true,
          timeSpentSec: 40,
        },
        {
          id: 'q2',
          topic: 'python_loops',
          questionText: 'Q2',
          options: ['a', 'b', 'c', 'd'],
          isMultipleChoice: true,
          correctAnswers: [0, 1],
          pointsAwarded: 1,
          maxPoints: 2,
          isCorrect: false,
          isPartiallyCorrect: true,
          timeSpentSec: 80,
        },
        {
          id: 'q3',
          topic: 'sql_queries',
          questionText: 'Q3',
          options: ['a', 'b'],
          correctAnswers: [0],
          pointsAwarded: 0,
          maxPoints: 1,
          isCorrect: false,
          isUnanswered: true,
          timeSpentSec: 100,
        },
        {
          id: 'q4',
          topic: 'sql_queries',
          questionText: 'Q4',
          options: ['a', 'b'],
          correctAnswers: [0],
          pointsAwarded: 1,
          maxPoints: 1,
          isCorrect: true,
          timeSpentSec: 50,
        },
        {
          id: 'q5',
          topic: 'number_systems',
          type: 'matching',
          isMatching: true,
          questionText: 'Q5',
          matching: { left: ['L1', 'L2'], right: ['R1', 'R2', 'R3'] },
          correctMatches: { 0: 0, 1: 1 },
          pointsAwarded: 3,
          maxPoints: 5,
          isCorrect: false,
          isPartiallyCorrect: true,
          timeSpentSec: 120,
        },
      ],
    },
    {
      id: 'att-3',
      status: 'completed',
      startedAt: NOW - 3 * DAY_MS,
      finishedAt: NOW - 3 * DAY_MS + 360 * 1000,
      activeDurationSec: 300,
      variantTitle: 'Вариант Б',
      questionTimings: { q6: 30, q7: 60, q8: 90, q9: 20 },
      score: { totalScore: 4, maxPossibleScore: 5, percentage: 80 },
      questionSnapshots: [
        {
          id: 'q6',
          topic: 'python_loops',
          questionText: 'Q6',
          options: ['a', 'b'],
          correctAnswers: [0],
          pointsAwarded: 1,
          maxPoints: 1,
          isCorrect: true,
          timeSpentSec: 30,
        },
        {
          id: 'q7',
          topic: 'python_loops',
          questionText: 'Q7',
          options: ['a', 'b', 'c', 'd'],
          isMultipleChoice: true,
          correctAnswers: [0, 1],
          pointsAwarded: 2,
          maxPoints: 2,
          isCorrect: true,
          timeSpentSec: 60,
        },
        {
          id: 'q8',
          topic: 'sql_queries',
          questionText: 'Q8',
          options: ['a', 'b'],
          correctAnswers: [0],
          pointsAwarded: 0,
          maxPoints: 1,
          isCorrect: false,
          isUnanswered: false,
          timeSpentSec: 90,
        },
        {
          id: 'q9',
          topic: 'sql_queries',
          questionText: 'Q9',
          options: ['a', 'b'],
          correctAnswers: [0],
          pointsAwarded: 1,
          maxPoints: 1,
          isCorrect: true,
          timeSpentSec: 20,
        },
      ],
    },
    {
      id: 'active-4',
      status: 'in_progress',
      startedAt: NOW - 1 * DAY_MS,
      questionIds: ['q1'],
      answers: {},
    },
  ];

  it('matches exact hand-calculated KPIs, date filters, task types, topic mastery, and time metrics', () => {
    const allView = buildStudentAnalytics(SESSIONS, {
      timelineRange: 'all',
      referenceTime: NOW,
    });

    expect(allView.kpis.totalTests).toBe(4);
    expect(allView.kpis.completedTests).toBe(3);
    expect(allView.kpis.completionRate).toBe(75);
    expect(allView.extendedKpis.averageScore).toBe(11.7);
    expect(allView.extendedKpis.averagePercentage).toBe(63.3);
    expect(allView.extendedKpis.topScore).toBe(25);
    expect(allView.extendedKpis.topScoreMax).toBe(50);
    expect(allView.extendedKpis.averageMaxScore).toBe(21.7);
    expect(allView.extendedKpis.latestScore).toBe(4);
    expect(allView.extendedKpis.latestMaxScore).toBe(5);
    expect(allView.extendedKpis.latestPercentage).toBe(80);
    expect(allView.extendedKpis.latestDelta).toBe(-2);
    expect(allView.extendedKpis.totalDurationSec).toBe(2100);
    expect(allView.extendedKpis.averageDurationSec).toBe(700);

    const view7d = buildStudentAnalytics(SESSIONS, {
      timelineRange: '7d',
      referenceTime: NOW,
    });
    expect(view7d.scoreTimeline.map((p) => p.id)).toEqual(['att-3']);

    const view30d = buildStudentAnalytics(SESSIONS, {
      timelineRange: '30d',
      referenceTime: NOW,
    });
    expect(view30d.scoreTimeline.map((p) => p.id)).toEqual(['att-2', 'att-3']);

    expect(allView.scoreTimeline.map((p) => p.id)).toEqual([
      'legacy-1',
      'att-2',
      'att-3',
    ]);

    const single = allView.taskTypeAnalytics.byType.find(
      (t) => t.id === 'single'
    );
    const multiple = allView.taskTypeAnalytics.byType.find(
      (t) => t.id === 'multiple'
    );
    const matching = allView.taskTypeAnalytics.byType.find(
      (t) => t.id === 'matching'
    );

    expect(single).toMatchObject({
      totalQuestions: 6,
      earnedPoints: 4,
      maxPoints: 6,
      percentage: 67,
    });
    expect(multiple).toMatchObject({
      totalQuestions: 2,
      earnedPoints: 3,
      maxPoints: 4,
      percentage: 75,
    });
    expect(matching).toMatchObject({
      totalQuestions: 1,
      earnedPoints: 3,
      maxPoints: 5,
      percentage: 60,
    });

    const pyTopic = allView.topicMastery.allTopics.find(
      (t) => t.id === 'python_loops'
    );
    const sqlTopic = allView.topicMastery.allTopics.find(
      (t) => t.id === 'sql_queries'
    );
    const numTopic = allView.topicMastery.allTopics.find(
      (t) => t.id === 'number_systems'
    );

    expect(pyTopic).toMatchObject({
      score: 30,
      maxScore: 56,
      questionsAttempted: 9,
      hasEnoughData: true,
      percentage: 54,
    });
    expect(sqlTopic).toMatchObject({
      score: 2,
      maxScore: 4,
      questionsAttempted: 4,
      correctCount: 2,
      unansweredCount: 1,
      incorrectCount: 1,
      hasEnoughData: true,
      percentage: 50,
    });
    expect(numTopic.hasEnoughData).toBe(false);

    expect(allView.timeAnalytics.hasQuestionTimings).toBe(true);
    expect(allView.timeAnalytics.avgTimePerQuestionSec).toBe(66);
  });
});
