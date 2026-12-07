import {
  evaluateQuestion,
  getQuestionType,
  isMatchingQuestion,
  parseMatchingFromQuestion,
} from '#scoring-core';

function toTimestampMs(value) {
  if (typeof value === 'number' && !Number.isNaN(value)) {
    return value;
  }
  if (value && typeof value.toMillis === 'function') {
    return value.toMillis();
  }
  return 0;
}

function getMistakeKey(snapshot, sessionId, index) {
  if (snapshot && typeof snapshot.id === 'string' && snapshot.id.trim()) {
    return snapshot.id.trim();
  }
  return `${sessionId || 'session'}:${index}`;
}

function buildQuestionPayload(snapshot, fallbackId) {
  const isMatching =
    Boolean(snapshot.isMatching) || isMatchingQuestion(snapshot);
  const matching =
    snapshot.matching &&
    Array.isArray(snapshot.matching.left) &&
    Array.isArray(snapshot.matching.right)
      ? snapshot.matching
      : isMatching
        ? parseMatchingFromQuestion(snapshot)
        : null;

  const options = Array.isArray(snapshot.options) ? snapshot.options : [];
  const correctAnswers = Array.isArray(snapshot.correctAnswers)
    ? snapshot.correctAnswers
    : [];
  const isMultipleChoice =
    typeof snapshot.isMultipleChoice === 'boolean'
      ? snapshot.isMultipleChoice
      : correctAnswers.length > 1;

  return {
    id: snapshot.id || fallbackId,
    topic: snapshot.topic || 'general',
    type: snapshot.type || getQuestionType(snapshot),
    questionText: snapshot.questionText || '',
    contextId: snapshot.contextId || null,
    contextTitle: snapshot.contextTitle || '',
    contextText: snapshot.contextText || '',
    options,
    matching,
    isMatching,
    isMultipleChoice,
    correctAnswers,
    correctMatches:
      snapshot.correctMatches && typeof snapshot.correctMatches === 'object'
        ? snapshot.correctMatches
        : null,
    explanation: snapshot.explanation || '',
    points: snapshot.maxPoints || snapshot.points || undefined,
  };
}

/**
 * Extracts all questions from completed sessions where the student made a mistake,
 * received partial credit, or left the question unanswered, merged with persisted review progress.
 *
 * @param {Array<object>} sessions
 * @param {object|null} reviewState
 * @returns {Array<object>}
 */
export function extractMistakeItems(sessions, reviewState = null) {
  if (!Array.isArray(sessions) || sessions.length === 0) {
    return [];
  }

  const completed = sessions
    .filter((s) => s && s.status === 'completed')
    .slice()
    .sort(
      (a, b) =>
        (toTimestampMs(a.finishedAt) || toTimestampMs(a.startedAt)) -
        (toTimestampMs(b.finishedAt) || toTimestampMs(b.startedAt))
    );

  const reviewItems =
    reviewState &&
    reviewState.items &&
    typeof reviewState.items === 'object' &&
    !Array.isArray(reviewState.items)
      ? reviewState.items
      : {};

  const byQuestionId = new Map();

  for (const session of completed) {
    const snaps = Array.isArray(session.questionSnapshots)
      ? session.questionSnapshots
      : null;
    if (!snaps || snaps.length === 0) {
      continue;
    }

    const attemptAt =
      toTimestampMs(session.finishedAt) || toTimestampMs(session.startedAt);

    for (let i = 0; i < snaps.length; i += 1) {
      const snap = snaps[i];
      if (!snap || typeof snap !== 'object') continue;

      const key = getMistakeKey(snap, session.id, i);
      const maxPoints =
        typeof snap.maxPoints === 'number' && snap.maxPoints > 0
          ? snap.maxPoints
          : 1;
      const awarded =
        typeof snap.pointsAwarded === 'number' ? snap.pointsAwarded : 0;
      const isFullyCorrect =
        !snap.isPartiallyCorrect &&
        (snap.isCorrect === true || awarded >= maxPoints);

      if (isFullyCorrect) {
        const existing = byQuestionId.get(key);
        if (existing) {
          existing.autoResolvedAt = attemptAt;
          existing.latestAnswerAt = attemptAt;
        }
        continue;
      }

      const prev = byQuestionId.get(key);
      const questionPayload = buildQuestionPayload(snap, key);

      if (!prev) {
        byQuestionId.set(key, {
          questionId: key,
          topic: questionPayload.topic,
          question: questionPayload,
          mistakeCount: 1,
          lastMistakeAt: attemptAt,
          autoResolvedAt: 0,
          latestAnswerAt: attemptAt,
          lastSessionId: session.id || null,
          lastVariantTitle: session.variantTitle || 'Пробный вариант ЕНТ',
          lastPointsAwarded: awarded,
          maxPoints,
          isPartiallyCorrect: Boolean(snap.isPartiallyCorrect || (awarded > 0 && awarded < maxPoints)),
          isUnanswered: Boolean(snap.isUnanswered),
        });
      } else {
        prev.question = questionPayload;
        prev.topic = questionPayload.topic;
        prev.mistakeCount += 1;
        prev.lastMistakeAt = attemptAt;
        prev.autoResolvedAt = 0;
        prev.latestAnswerAt = attemptAt;
        prev.lastSessionId = session.id || prev.lastSessionId;
        prev.lastVariantTitle =
          session.variantTitle || prev.lastVariantTitle || 'Пробный вариант ЕНТ';
        prev.lastPointsAwarded = awarded;
        prev.maxPoints = maxPoints;
        prev.isPartiallyCorrect = Boolean(
          snap.isPartiallyCorrect || (awarded > 0 && awarded < maxPoints)
        );
        prev.isUnanswered = Boolean(snap.isUnanswered);
      }
    }
  }

  const items = Array.from(byQuestionId.values()).map((entry) => {
    const review = reviewItems[entry.questionId];
    const lastReviewedAt =
      review && typeof review.lastReviewedAt === 'number'
        ? review.lastReviewedAt
        : null;
    const manuallyResolved = Boolean(
      review &&
        review.resolved === true &&
        (lastReviewedAt === null || lastReviewedAt >= entry.lastMistakeAt)
    );
    const autoResolved = entry.autoResolvedAt > entry.lastMistakeAt;

    return {
      questionId: entry.questionId,
      topic: entry.topic,
      question: entry.question,
      mistakeCount: entry.mistakeCount,
      lastMistakeAt: entry.lastMistakeAt,
      lastSessionId: entry.lastSessionId,
      lastVariantTitle: entry.lastVariantTitle,
      lastPointsAwarded: entry.lastPointsAwarded,
      maxPoints: entry.maxPoints,
      lostPoints: Math.max(0, entry.maxPoints - entry.lastPointsAwarded),
      isPartiallyCorrect: entry.isPartiallyCorrect,
      isUnanswered: entry.isUnanswered,
      reviewAttemptsCount:
        review && typeof review.attemptsCount === 'number'
          ? review.attemptsCount
          : 0,
      lastReviewedAt,
      resolvedByExam: autoResolved,
      isResolved: manuallyResolved || autoResolved,
    };
  });

  items.sort((a, b) => {
    if (a.isResolved !== b.isResolved) {
      return a.isResolved ? 1 : -1;
    }
    if (b.mistakeCount !== a.mistakeCount) {
      return b.mistakeCount - a.mistakeCount;
    }
    return (b.lastMistakeAt || 0) - (a.lastMistakeAt || 0);
  });

  return items;
}

/**
 * Summarizes mistake items globally and per topic.
 *
 * @param {Array<object>} items
 * @returns {object}
 */
export function summarizeMistakesByTopic(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      totalCount: 0,
      activeCount: 0,
      resolvedCount: 0,
      topicSummary: [],
    };
  }

  let activeCount = 0;
  let resolvedCount = 0;
  const topicMap = new Map();

  for (const item of items) {
    if (item.isResolved) {
      resolvedCount += 1;
    } else {
      activeCount += 1;
    }

    const topicId = item.topic || 'general';
    if (!topicMap.has(topicId)) {
      topicMap.set(topicId, {
        topic: topicId,
        totalCount: 0,
        activeCount: 0,
        resolvedCount: 0,
        lostPoints: 0,
      });
    }
    const acc = topicMap.get(topicId);
    acc.totalCount += 1;
    if (item.isResolved) {
      acc.resolvedCount += 1;
    } else {
      acc.activeCount += 1;
      acc.lostPoints += item.lostPoints || 0;
    }
  }

  const topicSummary = Array.from(topicMap.values()).sort((a, b) => {
    if (b.activeCount !== a.activeCount) {
      return b.activeCount - a.activeCount;
    }
    if (b.lostPoints !== a.lostPoints) {
      return b.lostPoints - a.lostPoints;
    }
    return b.totalCount - a.totalCount;
  });

  return {
    totalCount: items.length,
    activeCount,
    resolvedCount,
    topicSummary,
  };
}

/**
 * Filters mistake items by topic and resolution status.
 *
 * @param {Array<object>} items
 * @param {object} [options]
 * @returns {Array<object>}
 */
export function filterMistakeItems(
  items,
  { topic = 'all', status = 'active' } = {}
) {
  if (!Array.isArray(items)) return [];

  return items.filter((item) => {
    if (topic && topic !== 'all' && item.topic !== topic) {
      return false;
    }
    if (status === 'active' && item.isResolved) {
      return false;
    }
    if (status === 'resolved' && !item.isResolved) {
      return false;
    }
    return true;
  });
}

/**
 * Evaluates a practice retry on a historical mistake snapshot without mutating exam history.
 *
 * @param {object} questionSnapshot
 * @param {number[]|Record<string, number>} userAnswers
 * @returns {object}
 */
export function evaluateMistakeAttempt(questionSnapshot, userAnswers) {
  if (!questionSnapshot || typeof questionSnapshot !== 'object') {
    throw new Error('Вопрос для проверки не найден');
  }
  return evaluateQuestion({
    question: questionSnapshot,
    userAnswers,
    includeCorrect: true,
  });
}

/**
 * Generates transparent study recommendations from active mistakes.
 *
 * @param {Array<object>} items
 * @param {Record<string, string>} [topicLabels={}]
 * @returns {Array<object>}
 */
export function buildMistakeRecommendations(items, topicLabels = {}) {
  const summary = summarizeMistakesByTopic(items);
  const activeTopics = summary.topicSummary.filter((t) => t.activeCount > 0);
  if (activeTopics.length === 0) {
    return [];
  }

  const recommendations = [];
  for (const t of activeTopics.slice(0, 3)) {
    const label = topicLabels[t.topic] || t.topic;
    recommendations.push({
      id: `topic-${t.topic}`,
      topic: t.topic,
      topicLabel: label,
      activeCount: t.activeCount,
      lostPoints: t.lostPoints,
      title: `Проработать тему «${label}»`,
      description: `Активных ошибок: ${t.activeCount} (потеряно ${t.lostPoints} б. в последних попытках). Решите задания повторно до полного балла.`,
    });
  }

  return recommendations;
}
