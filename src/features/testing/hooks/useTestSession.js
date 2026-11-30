import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@features/auth';
import { isMultipleAnswer } from '@features/question-bank';
import { submitExamSessionClient as defaultSubmitExamSession } from '@features/teacher';
import {
  finishSession as domainFinishSession,
  goToQuestion as domainGoToQuestion,
  isExpired,
  selectAnswer as domainSelectAnswer,
  toggleFlag as domainToggleFlag,
} from '../domain/testSession';
import { useTestingDependencies } from './useTestingDependencies';

/**
 * Orchestration hook for loading, running, autosaving, and finishing a test session.
 *
 * @param {string} sessionId
 * @returns {{
 *   status: 'loading'|'ready'|'not-found'|'error',
 *   session: object|null,
 *   questions: object[],
 *   currentQuestion: object|null,
 *   actions: {
 *     select: (optionIndex: number) => void,
 *     toggleFlag: () => void,
 *     goTo: (index: number) => void,
 *     finish: () => Promise<void>
 *   },
 *   saveState: 'saved'|'saving'|'error',
 *   errorMessage: string|null
 * }}
 */
export function useTestSession(sessionId) {
  const { user } = useAuth();
  const {
    sessionRepository,
    questionRepository,
    submitExamSession: injectedSubmitSession,
    now,
  } = useTestingDependencies();
  const submitSessionFn = injectedSubmitSession || defaultSubmitExamSession;

  const [status, setStatus] = useState('loading');
  const [session, setSession] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [saveState, setSaveState] = useState('saved');
  const [errorMessage, setErrorMessage] = useState(null);

  // Autosave and concurrency state
  const sessionRef = useRef(session);
  const versionRef = useRef(0);
  const lastSavedVersionRef = useRef(0);
  const debounceTimerRef = useRef(null);
  const retryTimerRef = useRef(null);
  const hasAutoFinishedRef = useRef(false);
  const doSaveRef = useRef(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Perform save to Firestore repository with concurrency guard
  const doSave = useCallback(
    async (versionToSave) => {
      const currentSession = sessionRef.current;
      if (!currentSession || currentSession.status !== 'in_progress') {
        return;
      }

      setSaveState('saving');
      try {
        await sessionRepository.saveProgress(currentSession);

        // Guard against stale response overwriting a newer version
        if (versionToSave >= lastSavedVersionRef.current) {
          lastSavedVersionRef.current = versionToSave;
          if (versionToSave === versionRef.current) {
            setSaveState('saved');
          }
        }
      } catch {
        setSaveState('error');
        // Retry after 5 seconds
        if (retryTimerRef.current) {
          clearTimeout(retryTimerRef.current);
        }
        retryTimerRef.current = setTimeout(() => {
          doSaveRef.current?.(versionRef.current);
        }, 5000);
      }
    },
    [sessionRepository]
  );

  useEffect(() => {
    doSaveRef.current = doSave;
  }, [doSave]);

  // Queue autosave debounced at 800ms
  const queueAutosave = useCallback(
    (newSession) => {
      sessionRef.current = newSession;
      versionRef.current += 1;
      const nextVersion = versionRef.current;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }

      debounceTimerRef.current = setTimeout(() => {
        doSave(nextVersion);
      }, 800);
    },
    [doSave]
  );

  const questionsRef = useRef(questions);
  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  // Finish session handler: authoritative server evaluation via submitExamSession Cloud Function
  const finish = useCallback(async () => {
    const current = sessionRef.current;
    if (!current || current.status !== 'in_progress') {
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
    }

    setSaveState('saving');

    try {
      const evaluationResult = await submitSessionFn({
        sessionId: current.id,
        answers: current.answers || {},
      });

      const score = {
        totalScore: evaluationResult.totalScore ?? 0,
        part1Score: evaluationResult.part1Score ?? 0,
        part2Score: evaluationResult.part2Score ?? 0,
        part1MaxScore: evaluationResult.part1MaxScore ?? 30,
        part2MaxScore: evaluationResult.part2MaxScore ?? 20,
        maxPossibleScore: evaluationResult.maxPossibleScore ?? 50,
        percentage: evaluationResult.percentage ?? 0,
        passed: Boolean(evaluationResult.passed),
        correctAnswersCount: evaluationResult.correctAnswersCount ?? 0,
        partialAnswersCount: evaluationResult.partialAnswersCount ?? 0,
        incorrectAnswersCount: evaluationResult.incorrectAnswersCount ?? 0,
        unansweredCount: evaluationResult.unansweredCount ?? 0,
        byTopicBreakdown: evaluationResult.byTopicBreakdown || {},
      };
      const questionSnapshots = evaluationResult.questionResults || [];

      const completed = domainFinishSession(current, now, {
        score,
        questionSnapshots,
      });
      sessionRef.current = completed;
      setSession(completed);

      if (
        !evaluationResult.serverPersisted &&
        typeof sessionRepository?.finishSession === 'function'
      ) {
        await sessionRepository.finishSession(completed);
      }

      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Не удалось отправить результаты тестирования.'
      );
    }
  }, [submitSessionFn, sessionRepository, now]);

  // Initial load effect
  useEffect(() => {
    let isCancelled = false;

    async function loadData() {
      if (!sessionId) {
        setStatus('not-found');
        return;
      }

      setStatus('loading');
      setErrorMessage(null);

      try {
        let loadedSession = await sessionRepository.getSessionById(sessionId);

        if (isCancelled) return;

        if (!loadedSession) {
          setStatus('not-found');
          return;
        }

        // Validate session ownership
        const currentUserId = user ? user.id || user.uid : null;
        if (currentUserId && loadedSession.userId !== currentUserId) {
          setStatus('not-found');
          return;
        }

        // Load questions: prefer immutable questionSnapshots if session is completed
        let loadedQuestions = [];
        if (loadedSession.status === 'completed') {
          const existingSnaps = Array.isArray(loadedSession.questionSnapshots) &&
            loadedSession.questionSnapshots.length > 0
              ? loadedSession.questionSnapshots
              : Array.isArray(loadedSession.questionResults)
                ? loadedSession.questionResults
                : [];
          const missingReviewAnswers =
            existingSnaps.length === 0 ||
            existingSnaps.some(
              (s) => !Array.isArray(s.correctAnswers) && !s.correctMatches
            );

          if (missingReviewAnswers && typeof submitSessionFn === 'function') {
            try {
              const review = await submitSessionFn({
                sessionId: loadedSession.id,
                answers: loadedSession.answers || {},
              });
              if (
                review &&
                Array.isArray(review.questionResults) &&
                review.questionResults.length > 0
              ) {
                loadedSession = {
                  ...loadedSession,
                  score: {
                    ...(typeof loadedSession.score === 'object'
                      ? loadedSession.score
                      : {}),
                    totalScore: review.totalScore ?? loadedSession.score?.totalScore ?? 0,
                    part1Score: review.part1Score ?? loadedSession.score?.part1Score ?? 0,
                    part2Score: review.part2Score ?? loadedSession.score?.part2Score ?? 0,
                    maxPossibleScore:
                      review.maxPossibleScore ?? loadedSession.score?.maxPossibleScore ?? 50,
                    percentage: review.percentage ?? loadedSession.score?.percentage ?? 0,
                    passed: Boolean(review.passed ?? loadedSession.score?.passed),
                    byTopicBreakdown:
                      review.byTopicBreakdown ?? loadedSession.score?.byTopicBreakdown ?? {},
                  },
                  questionSnapshots: review.questionResults,
                };
              }
            } catch {
              // Ignore hydration error for offline unit tests
            }
          }

          if (
            Array.isArray(loadedSession.questionSnapshots) &&
            loadedSession.questionSnapshots.length > 0
          ) {
            loadedQuestions = loadedSession.questionSnapshots;
          } else if (Array.isArray(loadedSession.questionIds)) {
            loadedQuestions = await questionRepository.getQuestionsByIds(
              loadedSession.questionIds
            );
          }
        } else if (Array.isArray(loadedSession.questionIds)) {
          loadedQuestions = await questionRepository.getQuestionsByIds(
            loadedSession.questionIds
          );
        }

        if (isCancelled) return;

        // Auto-finish if already expired on load
        if (
          loadedSession.status === 'in_progress' &&
          isExpired(loadedSession, now)
        ) {
          let wasServerPersisted = false;
          try {
            const evaluationResult = await submitSessionFn({
              sessionId: loadedSession.id,
              answers: loadedSession.answers || {},
            });
            wasServerPersisted = Boolean(evaluationResult?.serverPersisted);
            const score = {
              totalScore: evaluationResult.totalScore ?? 0,
              part1Score: evaluationResult.part1Score ?? 0,
              part2Score: evaluationResult.part2Score ?? 0,
              part1MaxScore: evaluationResult.part1MaxScore ?? 30,
              part2MaxScore: evaluationResult.part2MaxScore ?? 20,
              maxPossibleScore: evaluationResult.maxPossibleScore ?? 50,
              percentage: evaluationResult.percentage ?? 0,
              passed: Boolean(evaluationResult.passed),
              byTopicBreakdown: evaluationResult.byTopicBreakdown || {},
            };
            loadedSession = domainFinishSession(loadedSession, now, {
              score,
              questionSnapshots: evaluationResult.questionResults || [],
            });
          } catch {
            loadedSession = domainFinishSession(loadedSession, now);
          }
          if (
            !wasServerPersisted &&
            typeof sessionRepository?.finishSession === 'function'
          ) {
            await sessionRepository.finishSession(loadedSession);
          }
        }

        setSession(loadedSession);
        sessionRef.current = loadedSession;
        setQuestions(loadedQuestions);
        questionsRef.current = loadedQuestions;
        setStatus('ready');
        setSaveState('saved');
      } catch (err) {
        if (isCancelled) return;
        setStatus('error');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Не удалось загрузить данные варианта.'
        );
      }
    }

    loadData();

    return () => {
      isCancelled = true;
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [
    sessionId,
    user,
    sessionRepository,
    questionRepository,
    submitSessionFn,
    now,
  ]);

  // Flush pending save on visibilitychange or pagehide
  useEffect(() => {
    const handleFlush = () => {
      if (
        versionRef.current > lastSavedVersionRef.current &&
        sessionRef.current &&
        sessionRef.current.status === 'in_progress'
      ) {
        sessionRepository.saveProgress(sessionRef.current).catch(() => {});
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        handleFlush();
      }
    };

    window.addEventListener('pagehide', handleFlush);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('pagehide', handleFlush);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [sessionRepository]);

  // Real-time expiry check to trigger automatic finish
  useEffect(() => {
    if (!session || session.status !== 'in_progress') {
      return;
    }

    if (isExpired(session, now)) {
      if (!hasAutoFinishedRef.current) {
        hasAutoFinishedRef.current = true;
        finish();
      }
      return;
    }

    hasAutoFinishedRef.current = false;
    const interval = setInterval(() => {
      if (isExpired(sessionRef.current, now)) {
        if (!hasAutoFinishedRef.current) {
          hasAutoFinishedRef.current = true;
          finish();
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [session, now, finish]);

  // Derived current question
  const currentQuestion =
    session && questions.length > 0
      ? questions[session.currentIndex] || null
      : null;

  // Actions
  const select = useCallback(
    (optionIndex, meta = {}) => {
      if (!sessionRef.current || !currentQuestion) {
        return;
      }
      const multiple = isMultipleAnswer(currentQuestion);
      const updated = domainSelectAnswer(
        sessionRef.current,
        currentQuestion.id,
        optionIndex,
        { multiple, leftIndex: meta?.leftIndex }
      );
      if (updated !== sessionRef.current) {
        setSession(updated);
        queueAutosave(updated);
      }
    },
    [currentQuestion, queueAutosave]
  );

  const toggleFlag = useCallback(() => {
    if (!sessionRef.current || !currentQuestion) {
      return;
    }
    const updated = domainToggleFlag(sessionRef.current, currentQuestion.id);
    if (updated !== sessionRef.current) {
      setSession(updated);
      queueAutosave(updated);
    }
  }, [currentQuestion, queueAutosave]);

  const goTo = useCallback(
    (index) => {
      if (!sessionRef.current) {
        return;
      }
      const updated = domainGoToQuestion(sessionRef.current, index);
      if (updated !== sessionRef.current) {
        setSession(updated);
        queueAutosave(updated);
      }
    },
    [queueAutosave]
  );

  return {
    status,
    session,
    questions,
    currentQuestion,
    actions: {
      select,
      toggleFlag,
      goTo,
      finish,
    },
    saveState,
    errorMessage,
  };
}
