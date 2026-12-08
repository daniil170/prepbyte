/**
 * Computes active interaction time vs wall-clock exam time analytics.
 * Never fabricates timing data when historical attempts lack recorded timings.
 *
 * @param {Array<object>} sessions
 * @returns {object}
 */
export function calculateTimeAnalytics(sessions) {
  if (!Array.isArray(sessions) || sessions.length === 0) {
    return {
      hasQuestionTimings: false,
      hasDurationData: false,
      avgTimePerQuestionSec: null,
      mostTimeConsumingTopics: [],
      slowestQuestions: [],
      attemptTimeComparison: [],
      partDistribution: { part1AvgSec: null, part2AvgSec: null },
    };
  }

  const completed = sessions
    .filter((s) => s && s.status === 'completed')
    .sort((a, b) => (a.finishedAt || a.startedAt || 0) - (b.finishedAt || b.startedAt || 0));

  let totalQuestionTimeSec = 0;
  let timedQuestionCount = 0;
  const topicTimers = new Map();
  const questionTimingsList = [];
  const attemptTimeComparison = [];

  let part1TotalSec = 0;
  let part1Count = 0;
  let part2TotalSec = 0;
  let part2Count = 0;

  for (const session of completed) {
    const wallDurationSec =
      typeof session.startedAt === 'number' &&
      typeof session.finishedAt === 'number' &&
      session.finishedAt >= session.startedAt
        ? Math.round((session.finishedAt - session.startedAt) / 1000)
        : null;

    const activeDurationSec =
      typeof session.activeDurationSec === 'number' &&
      session.activeDurationSec >= 0
        ? session.activeDurationSec
        : null;

    const snaps = Array.isArray(session.questionSnapshots)
      ? session.questionSnapshots
      : [];

    let sessionTimedQCount = 0;
    let sessionTimedQSum = 0;

    snaps.forEach((snap, idx) => {
      if (!snap || !snap.id) return;
      const tSec =
        typeof snap.timeSpentSec === 'number'
          ? snap.timeSpentSec
          : typeof session.questionTimings?.[snap.id] === 'number'
            ? session.questionTimings[snap.id]
            : null;

      if (tSec === null || tSec < 0) return;

      totalQuestionTimeSec += tSec;
      timedQuestionCount += 1;
      sessionTimedQCount += 1;
      sessionTimedQSum += tSec;

      const isPart2 =
        snap.isMatching ||
        snap.isMultipleChoice ||
        idx >= 30 ||
        (snap.maxPoints || 1) >= 2;
      if (isPart2) {
        part2TotalSec += tSec;
        part2Count += 1;
      } else {
        part1TotalSec += tSec;
        part1Count += 1;
      }

      const topicId = snap.topic || 'unknown';
      if (!topicTimers.has(topicId)) {
        topicTimers.set(topicId, { topic: topicId, totalSec: 0, count: 0 });
      }
      const tt = topicTimers.get(topicId);
      tt.totalSec += tSec;
      tt.count += 1;

      questionTimingsList.push({
        sessionId: session.id,
        questionId: snap.id,
        topic: topicId,
        questionText: snap.questionText || '',
        timeSpentSec: tSec,
        isCorrect: Boolean(snap.isCorrect),
      });
    });

    if (wallDurationSec !== null || activeDurationSec !== null) {
      const dateMs = session.finishedAt || session.startedAt;
      const d = dateMs ? new Date(dateMs) : null;
      const formattedDate = d
        ? `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`
        : '—';

      const qCount = snaps.length || session.questionIds?.length || 0;
      const effectiveSec = activeDurationSec ?? wallDurationSec;
      const avgPerQuestionSec =
        sessionTimedQCount > 0
          ? Math.round(sessionTimedQSum / sessionTimedQCount)
          : effectiveSec !== null && qCount > 0
            ? Math.round(effectiveSec / qCount)
            : null;

      attemptTimeComparison.push({
        id: session.id,
        formattedDate,
        wallDurationSec,
        activeDurationSec,
        avgPerQuestionSec,
      });
    }
  }

  const mostTimeConsumingTopics = Array.from(topicTimers.values())
    .map((t) => ({
      topic: t.topic,
      totalSec: t.totalSec,
      count: t.count,
      avgSec: Math.round(t.totalSec / t.count),
    }))
    .sort((a, b) => b.avgSec - a.avgSec)
    .slice(0, 5);

  const slowestQuestions = [...questionTimingsList]
    .sort((a, b) => b.timeSpentSec - a.timeSpentSec)
    .slice(0, 5);

  return {
    hasQuestionTimings: timedQuestionCount > 0,
    hasDurationData: attemptTimeComparison.length > 0,
    avgTimePerQuestionSec:
      timedQuestionCount > 0
        ? Math.round(totalQuestionTimeSec / timedQuestionCount)
        : null,
    mostTimeConsumingTopics,
    slowestQuestions,
    attemptTimeComparison: attemptTimeComparison.slice(-10),
    partDistribution: {
      part1AvgSec:
        part1Count > 0 ? Math.round(part1TotalSec / part1Count) : null,
      part2AvgSec:
        part2Count > 0 ? Math.round(part2TotalSec / part2Count) : null,
    },
  };
}
