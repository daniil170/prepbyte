import { useCallback, useEffect, useState } from 'react';
import { analyticsRepository } from '@features/analytics';
import { useAuth } from '@features/auth';
import { TOPICS } from '@features/question-bank';
import { mistakeReviewRepository as defaultReviewRepo } from '../data/mistakeReviewRepository';
import {
  buildMistakeRecommendations,
  evaluateMistakeAttempt,
  extractMistakeItems,
  filterMistakeItems,
  summarizeMistakesByTopic,
} from '../domain/mistakeReview';

const TOPIC_LABELS_MAP = TOPICS.reduce((acc, t) => {
  acc[t.id] = t.label;
  return acc;
}, {});

function getInitialDraft(question) {
  if (!question) return [];
  return question.isMatching ? {} : [];
}

function hasAnswerSelection(draftAnswer, question) {
  if (!question) return false;
  if (question.isMatching) {
    return (
      draftAnswer &&
      typeof draftAnswer === 'object' &&
      !Array.isArray(draftAnswer) &&
      Object.keys(draftAnswer).length > 0
    );
  }
  return Array.isArray(draftAnswer) && draftAnswer.length > 0;
}

/**
 * Manages loading completed test mistakes, topic/status filtering,
 * interactive retry evaluation, and persisted review progress.
 */
export function useMistakeReview({
  initialTopic = 'all',
  sessionsRepo = analyticsRepository,
  reviewRepo = defaultReviewRepo,
} = {}) {
  const { user, isLoading: isAuthLoading } = useAuth();
  const uid = user?.uid || '';

  const [sessions, setSessions] = useState([]);
  const [reviewState, setReviewState] = useState({ userId: '', items: {} });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const [topicFilter, setTopicFilter] = useState(initialTopic || 'all');
  const [prevInitialTopic, setPrevInitialTopic] = useState(initialTopic);
  if (prevInitialTopic !== initialTopic) {
    setPrevInitialTopic(initialTopic);
    if (initialTopic) {
      setTopicFilter(initialTopic);
    }
  }
  const [statusFilter, setStatusFilter] = useState('active');
  const [selectedQuestionId, setSelectedQuestionId] = useState(null);
  const [draftAnswer, setDraftAnswer] = useState([]);
  const [lastEvaluation, setLastEvaluation] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const loadMistakes = useCallback(async () => {
    if (!uid) {
      setSessions([]);
      setReviewState({ userId: '', items: {} });
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const [userSessions, persistedReview] = await Promise.all([
        sessionsRepo.getUserSessions(uid),
        reviewRepo.getMistakeReviewState(uid),
      ]);
      setSessions(Array.isArray(userSessions) ? userSessions : []);
      setReviewState(
        persistedReview && typeof persistedReview === 'object'
          ? persistedReview
          : { userId: uid, items: {} }
      );
    } catch (err) {
      setError(
        err?.message || 'Не удалось загрузить историю ошибок. Попробуйте снова.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [uid, sessionsRepo, reviewRepo]);

  useEffect(() => {
    if (isAuthLoading) {
      return undefined;
    }

    let isCancelled = false;

    async function load() {
      if (!uid) {
        if (!isCancelled) {
          setSessions([]);
          setReviewState({ userId: '', items: {} });
          setIsLoading(false);
        }
        return;
      }

      if (!isCancelled) {
        setIsLoading(true);
        setError(null);
      }

      try {
        const [userSessions, persistedReview] = await Promise.all([
          sessionsRepo.getUserSessions(uid),
          reviewRepo.getMistakeReviewState(uid),
        ]);
        if (!isCancelled) {
          setSessions(Array.isArray(userSessions) ? userSessions : []);
          setReviewState(
            persistedReview && typeof persistedReview === 'object'
              ? persistedReview
              : { userId: uid, items: {} }
          );
        }
      } catch (err) {
        if (!isCancelled) {
          setError(
            err?.message || 'Не удалось загрузить историю ошибок. Попробуйте снова.'
          );
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    load();
    return () => {
      isCancelled = true;
    };
  }, [isAuthLoading, uid, sessionsRepo, reviewRepo]);

  const completedSessionsCount = sessions.filter(
    (s) => s && s.status === 'completed'
  ).length;

  const allItems = extractMistakeItems(sessions, reviewState);
  const summary = summarizeMistakesByTopic(allItems);
  const recommendations = buildMistakeRecommendations(allItems, TOPIC_LABELS_MAP);
  const filteredItems = filterMistakeItems(allItems, {
    topic: topicFilter,
    status: statusFilter,
  });

  const selectedInAll = selectedQuestionId
    ? allItems.find((item) => item.questionId === selectedQuestionId) || null
    : null;
  const activeItem =
    filteredItems.find((item) => item.questionId === selectedQuestionId) ||
    (lastEvaluation && selectedInAll ? selectedInAll : null) ||
    filteredItems[0] ||
    null;

  const selectQuestion = useCallback(
    (questionId) => {
      const target =
        allItems.find((item) => item.questionId === questionId) || null;
      setSelectedQuestionId(questionId);
      setDraftAnswer(getInitialDraft(target?.question));
      setLastEvaluation(null);
      setSaveError(null);
    },
    [allItems]
  );

  const changeTopicFilter = useCallback(
    (nextTopic) => {
      setTopicFilter(nextTopic);
      const nextList = filterMistakeItems(allItems, {
        topic: nextTopic,
        status: statusFilter,
      });
      const nextFirst = nextList[0] || null;
      setSelectedQuestionId(nextFirst ? nextFirst.questionId : null);
      setDraftAnswer(getInitialDraft(nextFirst?.question));
      setLastEvaluation(null);
      setSaveError(null);
    },
    [allItems, statusFilter]
  );

  const changeStatusFilter = useCallback(
    (nextStatus) => {
      setStatusFilter(nextStatus);
      const nextList = filterMistakeItems(allItems, {
        topic: topicFilter,
        status: nextStatus,
      });
      const nextFirst = nextList[0] || null;
      setSelectedQuestionId(nextFirst ? nextFirst.questionId : null);
      setDraftAnswer(getInitialDraft(nextFirst?.question));
      setLastEvaluation(null);
      setSaveError(null);
    },
    [allItems, topicFilter]
  );

  const selectOption = useCallback(
    (optionIndex, meta) => {
      if (!activeItem || lastEvaluation) return;
      const q = activeItem.question;
      if (q.isMatching && meta && typeof meta.leftIndex === 'number') {
        setDraftAnswer((prev) => {
          const base =
            prev && typeof prev === 'object' && !Array.isArray(prev) ? prev : {};
          return {
            ...base,
            [meta.leftIndex]: optionIndex,
          };
        });
        return;
      }

      if (q.isMultipleChoice) {
        setDraftAnswer((prev) => {
          const list = Array.isArray(prev) ? prev : [];
          if (list.includes(optionIndex)) {
            return list.filter((i) => i !== optionIndex);
          }
          return [...list, optionIndex].sort((a, b) => a - b);
        });
        return;
      }

      setDraftAnswer([optionIndex]);
    },
    [activeItem, lastEvaluation]
  );

  const resetCurrentAttempt = useCallback(() => {
    if (!activeItem) return;
    setDraftAnswer(getInitialDraft(activeItem.question));
    setLastEvaluation(null);
    setSaveError(null);
  }, [activeItem]);

  const checkAnswer = useCallback(async () => {
    if (!activeItem) return null;
    setSelectedQuestionId(activeItem.questionId);
    const evaluation = evaluateMistakeAttempt(activeItem.question, draftAnswer);
    setLastEvaluation(evaluation);
    setSaveError(null);

    const willResolve =
      Boolean(evaluation.isCorrect) ||
      (evaluation.maxPoints > 0 &&
        evaluation.pointsAwarded >= evaluation.maxPoints);

    if (uid) {
      setIsSaving(true);
      try {
        const result = await reviewRepo.saveMistakeReviewItem({
          userId: uid,
          questionId: activeItem.questionId,
          resolved: willResolve,
          lastPointsAwarded: evaluation.pointsAwarded,
          maxPoints: evaluation.maxPoints,
          previousAttemptsCount: activeItem.reviewAttemptsCount || 0,
        });
        setReviewState((prev) => ({
          userId: uid,
          items: {
            ...(prev?.items || {}),
            [result.questionId]: result.entry,
          },
        }));
      } catch (err) {
        setSaveError(
          err?.message ||
            'Ответ проверен локально, но не удалось сохранить прогресс в облаке.'
        );
      } finally {
        setIsSaving(false);
      }
    }

    return evaluation;
  }, [activeItem, draftAnswer, uid, reviewRepo]);

  const goToNextMistake = useCallback(() => {
    if (filteredItems.length === 0) return;
    if (!activeItem) {
      const first = filteredItems[0];
      setSelectedQuestionId(first.questionId);
      setDraftAnswer(getInitialDraft(first.question));
      setLastEvaluation(null);
      return;
    }

    const idx = filteredItems.findIndex(
      (item) => item.questionId === activeItem.questionId
    );
    const nextItem =
      idx >= 0 && idx + 1 < filteredItems.length
        ? filteredItems[idx + 1]
        : filteredItems[0];

    setSelectedQuestionId(nextItem.questionId);
    setDraftAnswer(getInitialDraft(nextItem.question));
    setLastEvaluation(null);
    setSaveError(null);
  }, [filteredItems, activeItem]);

  return {
    isLoading: isAuthLoading || isLoading,
    error,
    completedSessionsCount,
    allItems,
    filteredItems,
    summary,
    recommendations,
    topicFilter,
    statusFilter,
    activeItem,
    draftAnswer: activeItem?.question?.isMatching
      ? draftAnswer && !Array.isArray(draftAnswer)
        ? draftAnswer
        : {}
      : Array.isArray(draftAnswer)
        ? draftAnswer
        : [],
    canCheck:
      Boolean(activeItem) &&
      !lastEvaluation &&
      hasAnswerSelection(draftAnswer, activeItem?.question),
    lastEvaluation,
    isSaving,
    saveError,
    refetch: loadMistakes,
    selectQuestion,
    setTopicFilter: changeTopicFilter,
    setStatusFilter: changeStatusFilter,
    selectOption,
    checkAnswer,
    resetCurrentAttempt,
    goToNextMistake,
  };
}
