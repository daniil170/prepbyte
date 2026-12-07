const TYPE_DEFINITIONS = [
  { id: 'single', label: 'Один правильный ответ (1 балл)' },
  { id: 'context', label: 'Контекстные задания (1 балл)' },
  { id: 'matching', label: 'Задания на соответствие (2 балла)' },
  { id: 'multiple', label: 'Несколько правильных ответов (2 балла)' },
];

function resolveSnapshotType(snap) {
  if (snap.isMatching || snap.questionType === 'matching') return 'matching';
  if (snap.isMultipleChoice || snap.questionType === 'multiple') return 'multiple';
  if (
    snap.isContext ||
    snap.questionType === 'context' ||
    Boolean(snap.contextId) ||
    Boolean(snap.contextText)
  ) {
    return 'context';
  }
  return 'single';
}

/**
 * Aggregates performance across UNT question formats and max-point weights.
 * Relies strictly on persisted server-evaluated questionSnapshots.
 *
 * @param {Array<object>} sessions
 * @returns {{
 *   byType: Array<object>,
 *   byPointWeight: Array<object>,
 *   highestLossType: object|null,
 *   hasData: boolean
 * }}
 */
export function calculateTaskTypeAnalytics(sessions) {
  const typeMap = new Map(
    TYPE_DEFINITIONS.map((def) => [
      def.id,
      {
        id: def.id,
        label: def.label,
        totalQuestions: 0,
        earnedPoints: 0,
        maxPoints: 0,
        lostPoints: 0,
        correctCount: 0,
        partialCount: 0,
        incorrectCount: 0,
        unansweredCount: 0,
      },
    ])
  );

  const pointWeightMap = new Map();

  if (Array.isArray(sessions)) {
    for (const session of sessions) {
      if (session?.status !== 'completed') continue;
      const snaps = Array.isArray(session.questionSnapshots)
        ? session.questionSnapshots
        : [];
      for (const snap of snaps) {
        if (!snap || typeof snap !== 'object') continue;
        const typeId = resolveSnapshotType(snap);
        const acc = typeMap.get(typeId);
        const maxPts = typeof snap.maxPoints === 'number' ? snap.maxPoints : 1;
        const earned =
          typeof snap.pointsAwarded === 'number' ? snap.pointsAwarded : 0;
        const lost = Math.max(0, maxPts - earned);

        acc.totalQuestions += 1;
        acc.earnedPoints += earned;
        acc.maxPoints += maxPts;
        acc.lostPoints += lost;

        if (snap.isCorrect || (maxPts > 0 && earned === maxPts)) {
          acc.correctCount += 1;
        } else if (snap.isPartiallyCorrect || (earned > 0 && earned < maxPts)) {
          acc.partialCount += 1;
        } else if (snap.isUnanswered) {
          acc.unansweredCount += 1;
        } else {
          acc.incorrectCount += 1;
        }

        const weightKey = String(maxPts);
        if (!pointWeightMap.has(weightKey)) {
          pointWeightMap.set(weightKey, {
            maxPoints: maxPts,
            label: maxPts === 1 ? 'Задания на 1 балл' : `Задания на ${maxPts} балла`,
            totalQuestions: 0,
            earnedPoints: 0,
            maxTotalPoints: 0,
            lostPoints: 0,
          });
        }
        const pw = pointWeightMap.get(weightKey);
        pw.totalQuestions += 1;
        pw.earnedPoints += earned;
        pw.maxTotalPoints += maxPts;
        pw.lostPoints += lost;
      }
    }
  }

  const byType = Array.from(typeMap.values()).map((entry) => ({
    ...entry,
    percentage:
      entry.maxPoints > 0
        ? Math.round((entry.earnedPoints / entry.maxPoints) * 100)
        : 0,
  }));

  const activeTypes = byType.filter((t) => t.totalQuestions > 0);
  const highestLossType =
    activeTypes.length > 0
      ? [...activeTypes].sort((a, b) => b.lostPoints - a.lostPoints)[0]
      : null;

  const byPointWeight = Array.from(pointWeightMap.values())
    .sort((a, b) => a.maxPoints - b.maxPoints)
    .map((pw) => ({
      ...pw,
      percentage:
        pw.maxTotalPoints > 0
          ? Math.round((pw.earnedPoints / pw.maxTotalPoints) * 100)
          : 0,
    }));

  return {
    byType,
    byPointWeight,
    highestLossType:
      highestLossType && highestLossType.lostPoints > 0 ? highestLossType : null,
    hasData: activeTypes.length > 0,
  };
}
