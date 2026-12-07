import { describe, expect, it } from 'vitest';
import { calculateTaskTypeAnalytics } from './taskTypeAnalyticsCalculator';

describe('taskTypeAnalyticsCalculator', () => {
  it('breaks down single, context, matching, and multiple questions and identifies highest loss type', () => {
    const sessions = [
      {
        status: 'completed',
        questionSnapshots: [
          {
            id: 'q1',
            questionType: 'single',
            maxPoints: 1,
            pointsAwarded: 1,
            isCorrect: true,
          },
          {
            id: 'q2',
            questionType: 'context',
            contextId: 'ctx-1',
            maxPoints: 1,
            pointsAwarded: 0,
            isCorrect: false,
            isUnanswered: false,
          },
          {
            id: 'q3',
            questionType: 'matching',
            isMatching: true,
            maxPoints: 2,
            pointsAwarded: 1,
            isPartiallyCorrect: true,
          },
          {
            id: 'q4',
            questionType: 'multiple',
            isMultipleChoice: true,
            maxPoints: 2,
            pointsAwarded: 0,
            isCorrect: false,
          },
        ],
      },
    ];

    const res = calculateTaskTypeAnalytics(sessions);
    expect(res.hasData).toBe(true);
    expect(res.highestLossType.id).toBe('multiple');
    expect(res.highestLossType.lostPoints).toBe(2);

    const matching = res.byType.find((t) => t.id === 'matching');
    expect(matching.partialCount).toBe(1);
    expect(matching.lostPoints).toBe(1);

    const onePt = res.byPointWeight.find((w) => w.maxPoints === 1);
    const twoPt = res.byPointWeight.find((w) => w.maxPoints === 2);
    expect(onePt.earnedPoints).toBe(1);
    expect(onePt.maxTotalPoints).toBe(2);
    expect(twoPt.earnedPoints).toBe(1);
    expect(twoPt.maxTotalPoints).toBe(4);
  });
});
