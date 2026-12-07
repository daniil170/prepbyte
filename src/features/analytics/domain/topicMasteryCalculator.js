import { MASTERY_THRESHOLD_PERCENT, UNT_TOPICS } from './analyticsConstants';

export const MIN_QUESTIONS_FOR_TOPIC_CONCLUSION = 3;

/**
 * Aggregates mastery performance across all 18 UNT Computer Science topics,
 * including correctness breakdown, timing, trend delta, and minimum data guard.
 *
 * @param {Array<object>} sessions - List of test sessions.
 * @returns {object}
 */
export function calculateTopicMastery(sessions) {
  const topicMap = new Map();
  for (const topic of UNT_TOPICS) {
    topicMap.set(topic.id, {
      id: topic.id,
      label: topic.label,
      score: 0,
      maxScore: 0,
      questionsAttempted: 0,
      correctCount: 0,
      partialCount: 0,
      incorrectCount: 0,
      unansweredCount: 0,
      totalTimeSec: 0,
      timedQuestionsCount: 0,
      sessionHistory: [],
    });
  }

  const ensureTopic = (topicId, label) => {
    if (!topicMap.has(topicId)) {
      topicMap.set(topicId, {
        id: topicId,
        label: label || topicId,
        score: 0,
        maxScore: 0,
        questionsAttempted: 0,
        correctCount: 0,
        partialCount: 0,
        incorrectCount: 0,
        unansweredCount: 0,
        totalTimeSec: 0,
        timedQuestionsCount: 0,
        sessionHistory: [],
      });
    }
    return topicMap.get(topicId);
  };

  if (Array.isArray(sessions)) {
    const completed = sessions
      .filter((s) => s && s.status === 'completed')
      .sort((a, b) => (a.finishedAt || a.startedAt || 0) - (b.finishedAt || b.startedAt || 0));

    for (const session of completed) {
      const snaps = Array.isArray(session.questionSnapshots)
        ? session.questionSnapshots
        : null;

      if (snaps && snaps.length > 0) {
        const perSessionTopic = new Map();
        for (const snapshot of snaps) {
          const topicId = snapshot.topic;
          if (!topicId) continue;
          const acc = topicMap.has(topicId)
            ? topicMap.get(topicId)
            : ensureTopic(topicId, snapshot.topicLabel);

          const awarded = snapshot.pointsAwarded || 0;
          const maxPts = snapshot.maxPoints || 1;
          acc.score += awarded;
          acc.maxScore += maxPts;
          acc.questionsAttempted += 1;

          if (snapshot.isCorrect || (maxPts > 0 && awarded === maxPts)) {
            acc.correctCount += 1;
          } else if (snapshot.isPartiallyCorrect || (awarded > 0 && awarded < maxPts)) {
            acc.partialCount += 1;
          } else if (snapshot.isUnanswered) {
            acc.unansweredCount += 1;
          } else {
            acc.incorrectCount += 1;
          }

          const tSec =
            typeof snapshot.timeSpentSec === 'number'
              ? snapshot.timeSpentSec
              : typeof session.questionTimings?.[snapshot.id] === 'number'
                ? session.questionTimings[snapshot.id]
                : null;
          if (tSec !== null && tSec >= 0) {
            acc.totalTimeSec += tSec;
            acc.timedQuestionsCount += 1;
          }

          if (!perSessionTopic.has(topicId)) {
            perSessionTopic.set(topicId, { score: 0, maxScore: 0 });
          }
          const st = perSessionTopic.get(topicId);
          st.score += awarded;
          st.maxScore += maxPts;
        }
        for (const [tid, st] of perSessionTopic.entries()) {
          if (st.maxScore > 0) {
            topicMap.get(tid)?.sessionHistory.push(
              Math.round((st.score / st.maxScore) * 100)
            );
          }
        }
      } else if (session.score?.byTopicBreakdown) {
        for (const [topicId, data] of Object.entries(
          session.score.byTopicBreakdown
        )) {
          const acc = ensureTopic(topicId, data.label || topicId);
          const sScore = data.score || 0;
          const sMax = data.maxScore || 0;
          const sTotal = data.totalQuestions || 0;
          acc.score += sScore;
          acc.maxScore += sMax;
          acc.questionsAttempted += sTotal;
          acc.correctCount += data.correctCount || 0;
          acc.partialCount += data.partialCount || 0;
          acc.unansweredCount += data.unansweredCount || 0;
          const explicitIncorrect = data.incorrectCount || 0;
          acc.incorrectCount += Math.max(
            0,
            explicitIncorrect - (data.unansweredCount || 0)
          );
          if (sMax > 0) {
            acc.sessionHistory.push(Math.round((sScore / sMax) * 100));
          }
        }
      }
    }
  }

  let totalEarned = 0;
  let totalPossible = 0;

  const allTopics = Array.from(topicMap.values()).map((entry) => {
    const percentage =
      entry.maxScore > 0 ? Math.round((entry.score / entry.maxScore) * 100) : 0;
    const hasEnoughData =
      entry.questionsAttempted >= MIN_QUESTIONS_FOR_TOPIC_CONCLUSION;
    const isStrong =
      percentage >= MASTERY_THRESHOLD_PERCENT && entry.maxScore > 0;
    const avgTimeSec =
      entry.timedQuestionsCount > 0
        ? Math.round(entry.totalTimeSec / entry.timedQuestionsCount)
        : null;

    let trendDelta = null;
    if (entry.sessionHistory.length >= 2) {
      const mid = Math.floor(entry.sessionHistory.length / 2);
      const early = entry.sessionHistory.slice(0, mid);
      const late = entry.sessionHistory.slice(mid);
      const avgEarly = early.reduce((a, b) => a + b, 0) / early.length;
      const avgLate = late.reduce((a, b) => a + b, 0) / late.length;
      trendDelta = Math.round(avgLate - avgEarly);
    }

    totalEarned += entry.score;
    totalPossible += entry.maxScore;

    return {
      id: entry.id,
      label: entry.label,
      score: entry.score,
      maxScore: entry.maxScore,
      percentage,
      questionsAttempted: entry.questionsAttempted,
      correctCount: entry.correctCount,
      partialCount: entry.partialCount,
      incorrectCount: entry.incorrectCount,
      unansweredCount: entry.unansweredCount,
      avgTimeSec,
      trendDelta,
      hasEnoughData,
      isStrong,
    };
  });

  const strongTopics = allTopics
    .filter((t) => t.isStrong)
    .sort((a, b) => b.percentage - a.percentage);

  const growthTopics = allTopics
    .filter((t) => !t.isStrong)
    .sort((a, b) => a.percentage - b.percentage);

  const insufficientDataTopics = allTopics.filter((t) => !t.hasEnoughData);

  const overallMastery =
    totalPossible > 0 ? Math.round((totalEarned / totalPossible) * 100) : 0;

  return {
    allTopics,
    strongTopics,
    growthTopics,
    insufficientDataTopics,
    overallMastery,
  };
}
