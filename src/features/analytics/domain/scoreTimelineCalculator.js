const RANGE_DAYS = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

/**
 * Computes chronological score timeline for completed test sessions.
 *
 * @param {Array<object>} sessions
 * @param {number|object} [limitOrOptions=15]
 * @returns {Array<object>}
 */
export function computeScoreTimeline(sessions, limitOrOptions = 15) {
  if (!Array.isArray(sessions)) {
    return [];
  }

  const options =
    typeof limitOrOptions === 'object' && limitOrOptions !== null
      ? limitOrOptions
      : { limit: limitOrOptions };
  const limit = typeof options.limit === 'number' ? options.limit : 30;
  const range = options.range || 'all';
  const referenceMs =
    typeof options.referenceTime === 'number'
      ? options.referenceTime
      : options.referenceTime instanceof Date
        ? options.referenceTime.getTime()
        : Date.now();

  const cutoffMs =
    RANGE_DAYS[range] !== undefined
      ? referenceMs - RANGE_DAYS[range] * 24 * 60 * 60 * 1000
      : null;

  const completed = sessions.filter((s) => {
    if (!s || s.status !== 'completed' || typeof s.startedAt !== 'number') {
      return false;
    }
    const pointTime = s.finishedAt || s.startedAt;
    if (cutoffMs !== null && pointTime < cutoffMs) {
      return false;
    }
    return true;
  });

  // Sort chronologically ascending
  completed.sort((a, b) => a.startedAt - b.startedAt);

  const selected = limit > 0 ? completed.slice(-limit) : completed;

  return selected.map((session) => {
    const started = session.startedAt;
    const finished = session.finishedAt || started;
    const durationSec = Math.max(0, Math.round((finished - started) / 1000));
    const activeDurationSec =
      typeof session.activeDurationSec === 'number'
        ? session.activeDurationSec
        : null;

    const dateObj = new Date(finished);
    const day = String(dateObj.getDate()).padStart(2, '0');
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const formattedDate = `${day}.${month}`;
    const fullDateLabel = dateObj.toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    const score = session.score?.totalScore ?? 0;
    const maxScore = session.score?.maxPossibleScore ?? 50;
    const percentage =
      session.score?.percentage ??
      (maxScore > 0 ? Math.round((score / maxScore) * 100) : 0);

    return {
      id: session.id,
      timestamp: finished,
      formattedDate,
      fullDateLabel,
      score,
      maxScore,
      percentage,
      durationSec,
      activeDurationSec,
      variantTitle: session.variantTitle || 'Пробный вариант ЕНТ',
    };
  });
}
