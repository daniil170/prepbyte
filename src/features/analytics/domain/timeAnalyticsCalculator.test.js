import { describe, expect, it } from 'vitest';
import { calculateTimeAnalytics } from './timeAnalyticsCalculator';

describe('timeAnalyticsCalculator', () => {
  it('returns null timing metrics without fabricating data when legacy sessions lack timings', () => {
    const legacy = [
      {
        id: 's-old',
        status: 'completed',
        questionSnapshots: [{ id: 'q1', topic: 'python_loops', isCorrect: true }],
      },
    ];

    const res = calculateTimeAnalytics(legacy);
    expect(res.hasQuestionTimings).toBe(false);
    expect(res.hasDurationData).toBe(false);
    expect(res.avgTimePerQuestionSec).toBeNull();
    expect(res.slowestQuestions).toEqual([]);
  });

  it('computes active time, slowest topics, and slowest questions when timings exist', () => {
    const sessions = [
      {
        id: 's-1',
        status: 'completed',
        startedAt: 1000,
        finishedAt: 1001000,
        activeDurationSec: 300,
        questionSnapshots: [
          {
            id: 'q1',
            topic: 'python_loops',
            questionText: 'Fast',
            timeSpentSec: 20,
            isCorrect: true,
          },
          {
            id: 'q2',
            topic: 'sql_joins',
            questionText: 'Slow SQL',
            timeSpentSec: 120,
            isCorrect: false,
            maxPoints: 2,
            isMultipleChoice: true,
          },
        ],
      },
    ];

    const res = calculateTimeAnalytics(sessions);
    expect(res.hasQuestionTimings).toBe(true);
    expect(res.hasDurationData).toBe(true);
    expect(res.avgTimePerQuestionSec).toBe(70);
    expect(res.mostTimeConsumingTopics[0].topic).toBe('sql_joins');
    expect(res.slowestQuestions[0].questionId).toBe('q2');
    expect(res.attemptTimeComparison[0].activeDurationSec).toBe(300);
    expect(res.partDistribution.part1AvgSec).toBe(20);
    expect(res.partDistribution.part2AvgSec).toBe(120);
  });
});
