import { calculateExtendedKPIs, calculateKPIs } from './kpiCalculator';
import { calculateTopicMastery } from './topicMasteryCalculator';
import { computeScoreTimeline } from './scoreTimelineCalculator';
import { calculateTaskTypeAnalytics } from './taskTypeAnalyticsCalculator';
import { calculateTimeAnalytics } from './timeAnalyticsCalculator';

function summarizeAttemptCounts(attempt) {
  const snaps = Array.isArray(attempt?.questionSnapshots)
    ? attempt.questionSnapshots
    : null;
  if (snaps && snaps.length > 0) {
    let correctCount = 0;
    let partialCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;
    for (const s of snaps) {
      const maxPts = s.maxPoints || 1;
      const awarded = s.pointsAwarded || 0;
      if (s.isCorrect || (maxPts > 0 && awarded === maxPts)) {
        correctCount++;
      } else if (s.isPartiallyCorrect || (awarded > 0 && awarded < maxPts)) {
        partialCount++;
      } else if (s.isUnanswered) {
        unansweredCount++;
      } else {
        incorrectCount++;
      }
    }
    return { correctCount, partialCount, incorrectCount, unansweredCount };
  }

  const score = attempt?.score;
  if (score && typeof score.correctAnswersCount === 'number') {
    return {
      correctCount: score.correctAnswersCount || 0,
      partialCount: score.partialAnswersCount || 0,
      incorrectCount: score.incorrectAnswersCount || 0,
      unansweredCount: score.unansweredCount || 0,
    };
  }
  return null;
}

/**
 * Aggregates all learning analytics for a student from their raw session history.
 *
 * @param {Array<object>} sessions - List of test session documents.
 * @param {object} [options]
 * @param {Date|number} [options.referenceTime=new Date()]
 * @param {number} [options.timelineLimit=30]
 * @param {'7d'|'30d'|'90d'|'all'} [options.timelineRange='all']
 * @returns {object}
 */
export function buildStudentAnalytics(sessions, options = {}) {
  const safeSessions = Array.isArray(sessions) ? [...sessions] : [];

  // Sort descending by startedAt for recent attempts list
  const recentAttempts = [...safeSessions]
    .sort((a, b) => {
      const timeA = a.startedAt || 0;
      const timeB = b.startedAt || 0;
      return timeB - timeA;
    })
    .map((attempt) => {
      const durationSec =
        typeof attempt.startedAt === 'number' &&
        typeof attempt.finishedAt === 'number' &&
        attempt.finishedAt >= attempt.startedAt
          ? Math.round((attempt.finishedAt - attempt.startedAt) / 1000)
          : null;
      return {
        ...attempt,
        variantTitle: attempt.variantTitle || 'Пробный вариант ЕНТ',
        durationSec,
        counts: summarizeAttemptCounts(attempt),
      };
    });

  const kpis = calculateKPIs(safeSessions, options);
  const extendedKpis = calculateExtendedKPIs(safeSessions, options);
  const topicMastery = calculateTopicMastery(safeSessions);
  const scoreTimeline = computeScoreTimeline(safeSessions, {
    limit: options.timelineLimit ?? 30,
    range: options.timelineRange ?? 'all',
    referenceTime: options.referenceTime,
  });
  const taskTypeAnalytics = calculateTaskTypeAnalytics(safeSessions);
  const timeAnalytics = calculateTimeAnalytics(safeSessions);

  return {
    kpis,
    extendedKpis,
    topicMastery,
    scoreTimeline,
    taskTypeAnalytics,
    timeAnalytics,
    recentAttempts,
    hasAttempts: safeSessions.length > 0,
    hasCompletedAttempts: kpis.completedTests > 0,
  };
}
