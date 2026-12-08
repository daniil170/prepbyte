import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@features/auth';
import { isMultipleAnswer } from '@features/question-bank';
import { submitExamSessionClient as defaultSubmitExamSession } from '@features/teacher';
import {
  clearLocalAttemptDraft,
  getClientSessionId,
  loadLocalAttemptDraft,
  saveLocalAttemptDraft,
  setActiveExamGuard,
} from '../data/localAttemptStorage';
import {
  finishSession as domainFinishSession,
  goToQuestion as domainGoToQuestion,
  isExpired,
  selectAnswer as domainSelectAnswer,
  toggleFlag as domainToggleFlag,
} from '../domain/testSession';
import { useTestingDependencies } from './useTestingDependencies';

const INACTIVITY_PAUSE_MS = 60 * 1000;

function isBrowserOnline() {
  return typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean'
    ? true
    : navigator.onLine;
}

/**
 * Orchestration hook for loading, running, autosaving, syncing, and finishing a test session.
 *
 * @param {string} sessionId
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
  const [syncConflict, setSyncConflict] = useState(null);

  // Autosave, active timing, and concurrency state
  const sessionRef = useRef(session);
  const versionRef = useRef(0);
  const lastSavedVersionRef = useRef(0);
  const debounceTimerRef = useRef(null);
  const retryTimerRef = useRef(null);
  const hasAutoFinishedRef = useRef(false);
  const isFinishingRef = useRef(false);
  const doSaveRef = useRef(null);
  const syncConflictRef = useRef(null);
  const knownServerRevisionRef = useRef(0);
  const needsReconnectCheckRef = useRef(false);
  const forceOverwriteRef = useRef(false);
  const clientIdRef = useRef(getClientSessionId());
  const activeDurationRef = useRef(0);
  const questionTimingsRef = useRef({});
  const lastActivityMsRef = useRef(0);

  const currentUserId = user ? user.id || user.uid : null;

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    syncConflictRef.current = syncConflict;
  }, [syncConflict]);

  const persistDraftLocally = useCallback(
    (targetSession, pendingSync) => {
      if (!currentUserId || !targetSession?.id) return;
      saveLocalAttemptDraft(currentUserId, targetSession.id, {
        answers: targetSession.answers,
        flagged: targetSession.flagged,
        currentIndex: targetSession.currentIndex,
        questionTimings: questionTimingsRef.current,
        activeDurationSec: activeDurationRef.current,
        revision: targetSession.revision ?? versionRef.current,
        clientId: clientIdRef.current,
        pendingSync,
      });
    },
    [currentUserId]
  );

  // Perform save to Firestore repository with concurrency guard
  const doSave = useCallback(
    async (versionToSave) => {
      const currentSession = sessionRef.current;
      if (!currentSession || currentSession.status !== 'in_progress') {
        return;
      }

      if (!isBrowserOnline()) {
        needsReconnectCheckRef.current = true;
        persistDraftLocally(currentSession, true);
        setSaveState('offline');
        return;
      }

      if (syncConflictRef.current) {
        setSaveState('pending');
        return;
      }

      setSaveState('saving');
      try {
        const readRemoteSession =
          typeof sessionRepository.getServerSessionById === 'function'
            ? sessionRepository.getServerSessionById
            : sessionRepository.getSessionById;
        if (
          needsReconnectCheckRef.current &&
          typeof readRemoteSession === 'function'
        ) {
          needsReconnectCheckRef.current = false;
          const latestRemote = await readRemoteSession(currentSession.id);
          if (latestRemote) {
            if (latestRemote.status !== 'in_progress') {
              sessionRef.current = latestRemote;
              setSession(latestRemote);
              syncConflictRef.current = null;
              setSyncConflict(null);
              setActiveExamGuard(null);
              if (currentUserId) {
                clearLocalAttemptDraft(currentUserId, latestRemote.id);
              }
              return;
            }
            const remoteRev = Number(latestRemote.revision) || 0;
            const otherClient =
              latestRemote.lastUpdatedByClientId &&
              latestRemote.lastUpdatedByClientId !== clientIdRef.current;
            if (otherClient && remoteRev > knownServerRevisionRef.current) {
              const conflict = { remoteSession: latestRemote };
              syncConflictRef.current = conflict;
              setSyncConflict(conflict);
              setSaveState('pending');
              return;
            }
          }
        }

        const nextRevision = Math.max(
          Number(currentSession.revision) || 0,
          versionToSave
        );
        const sessionToPersist = {
          ...currentSession,
          revision: nextRevision,
          lastUpdatedByClientId: clientIdRef.current,
          questionTimings: { ...questionTimingsRef.current },
          activeDurationSec: activeDurationRef.current,
        };

        const forceOverwrite = forceOverwriteRef.current;
        const savedRev = sessionRepository.supportsAtomicSave
          ? await sessionRepository.saveProgress(sessionToPersist, {
              expectedBaseRevision: knownServerRevisionRef.current,
              forceOverwrite,
            })
          : await sessionRepository.saveProgress(sessionToPersist);
        forceOverwriteRef.current = false;
        const authoritativeRev =
          typeof savedRev === 'number' ? savedRev : nextRevision;
        knownServerRevisionRef.current = Math.max(
          knownServerRevisionRef.current,
          authoritativeRev
        );

        // Guard against stale response overwriting a newer version
        if (versionToSave >= lastSavedVersionRef.current) {
          lastSavedVersionRef.current = versionToSave;
          if (versionToSave === versionRef.current) {
            if (currentUserId) {
              clearLocalAttemptDraft(currentUserId, currentSession.id);
            }
            setSaveState('saved');
          }
        }
      } catch (err) {
        if (err?.code === 'revision-conflict' && err.remoteSession) {
          forceOverwriteRef.current = false;
          const conflict = { remoteSession: err.remoteSession };
          syncConflictRef.current = conflict;
          setSyncConflict(conflict);
          persistDraftLocally(currentSession, true);
          setSaveState('pending');
          return;
        }
        if (err?.code === 'session-not-active' && err.remoteSession) {
          forceOverwriteRef.current = false;
          sessionRef.current = err.remoteSession;
          setSession(err.remoteSession);
          syncConflictRef.current = null;
          setSyncConflict(null);
          setActiveExamGuard(null);
          if (currentUserId) {
            clearLocalAttemptDraft(currentUserId, err.remoteSession.id);
          }
          setSaveState('saved');
          return;
        }
        needsReconnectCheckRef.current = true;
        persistDraftLocally(currentSession, true);
        setSaveState(isBrowserOnline() ? 'error' : 'offline');
        // Retry after 5 seconds when online
        if (retryTimerRef.current) {
          clearTimeout(retryTimerRef.current);
        }
        if (isBrowserOnline()) {
          retryTimerRef.current = setTimeout(() => {
            doSaveRef.current?.(versionRef.current);
          }, 5000);
        }
      }
    },
    [sessionRepository, currentUserId, persistDraftLocally]
  );

  useEffect(() => {
    doSaveRef.current = doSave;
  }, [doSave]);

  // Queue autosave debounced at 800ms
  const queueAutosave = useCallback(
    (newSession) => {
      const nextRevision =
        Math.max(Number(newSession.revision) || 0, versionRef.current) + 1;
      const stampedSession = {
        ...newSession,
        revision: nextRevision,
        lastUpdatedByClientId: clientIdRef.current,
      };
      sessionRef.current = stampedSession;
      versionRef.current = nextRevision;

      persistDraftLocally(stampedSession, true);

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }

      if (!isBrowserOnline()) {
        needsReconnectCheckRef.current = true;
        setSaveState('offline');
        return;
      }

      if (syncConflictRef.current) {
        setSaveState('pending');
        return;
      }

      setSaveState('pending');
      debounceTimerRef.current = setTimeout(() => {
        doSave(nextRevision);
      }, 800);
    },
    [doSave, persistDraftLocally]
  );

  const retrySync = useCallback(() => {
    if (!isBrowserOnline()) {
      setSaveState('offline');
      return;
    }
    setSaveState('pending');
    doSaveRef.current?.(versionRef.current);
  }, []);

  const questionsRef = useRef(questions);
  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  // Finish session handler: authoritative server evaluation via submitExamSession Cloud Function
  const finish = useCallback(async () => {
    const current = sessionRef.current;
    if (
      !current ||
      current.status !== 'in_progress' ||
      isFinishingRef.current
    ) {
      return;
    }
    isFinishingRef.current = true;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
    }

    if (!isBrowserOnline()) {
      persistDraftLocally(current, true);
      setSaveState('offline');
      setErrorMessage(
        'Нет подключения к интернету. Ваши ответы сохранены локально — отправьте тест после восстановления сети.'
      );
      return;
    }

    setSaveState('saving');

    try {
      const evaluationResult = await submitSessionFn({
        sessionId: current.id,
        answers: current.answers || {},
        questionTimings: { ...questionTimingsRef.current },
        activeDurationSec: activeDurationRef.current,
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
      setSyncConflict(null);
      setActiveExamGuard(null);

      if (currentUserId) {
        clearLocalAttemptDraft(currentUserId, current.id);
      }

      if (
        !evaluationResult.serverPersisted &&
        typeof sessionRepository?.finishSession === 'function'
      ) {
        await sessionRepository.finishSession(completed);
      }

      setSaveState('saved');
    } catch (err) {
      persistDraftLocally(current, true);
      setSaveState(isBrowserOnline() ? 'error' : 'offline');
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Не удалось отправить результаты тестирования.'
      );
    } finally {
      isFinishingRef.current = false;
    }
  }, [submitSessionFn, sessionRepository, now, currentUserId, persistDraftLocally]);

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
      setSyncConflict(null);

      try {
        let loadedSession = await sessionRepository.getSessionById(sessionId);

        if (isCancelled) return;

        if (!loadedSession) {
          setStatus('not-found');
          return;
        }

        // Validate session ownership
        if (currentUserId && loadedSession.userId !== currentUserId) {
          setStatus('not-found');
          return;
        }

        // Restore local pending draft if it is newer than the server revision
        const draftOwner = currentUserId || loadedSession.userId;
        const localDraft = draftOwner
          ? loadLocalAttemptDraft(draftOwner, loadedSession.id)
          : null;

        let restoredPending = false;
        if (loadedSession.status === 'in_progress') {
          activeDurationRef.current =
            typeof loadedSession.activeDurationSec === 'number'
              ? loadedSession.activeDurationSec
              : 0;
          questionTimingsRef.current =
            loadedSession.questionTimings &&
            typeof loadedSession.questionTimings === 'object'
              ? { ...loadedSession.questionTimings }
              : {};

          const serverRev = Number(loadedSession.revision) || 0;
          knownServerRevisionRef.current = serverRev;
          versionRef.current = serverRev;
          lastSavedVersionRef.current = serverRev;

          if (localDraft && localDraft.pendingSync) {
            const draftRev = Number(localDraft.revision) || 0;
            if (draftRev >= serverRev) {
              loadedSession = {
                ...loadedSession,
                answers: localDraft.answers || loadedSession.answers,
                flagged: Array.isArray(localDraft.flagged)
                  ? localDraft.flagged
                  : loadedSession.flagged,
                currentIndex:
                  typeof localDraft.currentIndex === 'number'
                    ? localDraft.currentIndex
                    : loadedSession.currentIndex,
                revision: Math.max(serverRev + 1, draftRev),
              };
              if (
                localDraft.questionTimings &&
                typeof localDraft.questionTimings === 'object'
              ) {
                questionTimingsRef.current = {
                  ...questionTimingsRef.current,
                  ...localDraft.questionTimings,
                };
              }
              if (typeof localDraft.activeDurationSec === 'number') {
                activeDurationRef.current = Math.max(
                  activeDurationRef.current,
                  localDraft.activeDurationSec
                );
              }
              versionRef.current = loadedSession.revision;
              restoredPending = true;
            }
          }
        } else if (draftOwner) {
          clearLocalAttemptDraft(draftOwner, loadedSession.id);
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
              questionTimings: { ...questionTimingsRef.current },
              activeDurationSec: activeDurationRef.current,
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
          if (draftOwner) {
            clearLocalAttemptDraft(draftOwner, loadedSession.id);
          }
          if (
            !wasServerPersisted &&
            typeof sessionRepository?.finishSession === 'function'
          ) {
            await sessionRepository.finishSession(loadedSession);
          }
        }

        setActiveExamGuard(
          loadedSession.status === 'in_progress' ? loadedSession.id : null
        );
        setSession(loadedSession);
        sessionRef.current = loadedSession;
        setQuestions(loadedQuestions);
        questionsRef.current = loadedQuestions;
        setStatus('ready');

        if (restoredPending && loadedSession.status === 'in_progress') {
          if (isBrowserOnline()) {
            setSaveState('pending');
            doSaveRef.current?.(versionRef.current);
          } else {
            setSaveState('offline');
          }
        } else {
          setSaveState(isBrowserOnline() ? 'saved' : 'offline');
        }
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
    currentUserId,
    sessionRepository,
    questionRepository,
    submitSessionFn,
    now,
  ]);

  // Multi-device real-time sync & conflict detection via repository subscription
  useEffect(() => {
    if (
      status !== 'ready' ||
      !sessionId ||
      typeof sessionRepository?.subscribeToSession !== 'function'
    ) {
      return undefined;
    }

    const unsubscribe = sessionRepository.subscribeToSession(
      sessionId,
      (remoteSession) => {
        if (!remoteSession) return;
        const local = sessionRef.current;
        if (!local) return;

        // If completed/abandoned on another device, sync immediately
        if (
          remoteSession.status !== 'in_progress' &&
          local.status === 'in_progress'
        ) {
          sessionRef.current = remoteSession;
          setSession(remoteSession);
          syncConflictRef.current = null;
          setSyncConflict(null);
          setActiveExamGuard(null);
          if (currentUserId) {
            clearLocalAttemptDraft(currentUserId, remoteSession.id);
          }
          return;
        }

        const isFromOtherClient =
          remoteSession.lastUpdatedByClientId &&
          remoteSession.lastUpdatedByClientId !== clientIdRef.current;
        const remoteRev = Number(remoteSession.revision) || 0;
        const localRev = Number(local.revision) || 0;
        const hasPendingLocalChanges =
          versionRef.current > lastSavedVersionRef.current;

        if (
          isFromOtherClient &&
          (remoteRev > localRev ||
            (remoteRev === localRev && hasPendingLocalChanges))
        ) {
          if (!hasPendingLocalChanges && remoteRev > localRev) {
            knownServerRevisionRef.current = Math.max(
              knownServerRevisionRef.current,
              remoteRev
            );
            sessionRef.current = remoteSession;
            versionRef.current = remoteRev;
            lastSavedVersionRef.current = remoteRev;
            setSession(remoteSession);
            setSyncConflict(null);
            setSaveState('saved');
          } else {
            if (debounceTimerRef.current) {
              clearTimeout(debounceTimerRef.current);
            }
            const conflict = { remoteSession };
            syncConflictRef.current = conflict;
            setSyncConflict(conflict);
          }
        }
      }
    );

    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [status, sessionId, sessionRepository, currentUserId]);

  const resolveConflict = useCallback(
    (choice) => {
      if (!syncConflict?.remoteSession) return;
      if (choice === 'remote') {
        const remote = syncConflict.remoteSession;
        const remoteRev = Number(remote.revision) || 0;
        knownServerRevisionRef.current = remoteRev;
        needsReconnectCheckRef.current = false;
        sessionRef.current = remote;
        versionRef.current = remoteRev;
        lastSavedVersionRef.current = remoteRev;
        setSession(remote);
        syncConflictRef.current = null;
        setSyncConflict(null);
        if (currentUserId) {
          clearLocalAttemptDraft(currentUserId, remote.id);
        }
        setSaveState('saved');
      } else if (choice === 'local') {
        const local = sessionRef.current;
        const nextRev =
          Math.max(
            Number(local?.revision) || 0,
            Number(syncConflict.remoteSession.revision) || 0,
            versionRef.current
          ) + 1;
        const bumped = local
          ? {
              ...local,
              revision: nextRev,
              lastUpdatedByClientId: clientIdRef.current,
            }
          : local;
        if (bumped) {
          sessionRef.current = bumped;
          setSession(bumped);
          persistDraftLocally(bumped, true);
        }
        versionRef.current = nextRev;
        knownServerRevisionRef.current =
          Number(syncConflict.remoteSession.revision) || 0;
        needsReconnectCheckRef.current = false;
        forceOverwriteRef.current = true;
        syncConflictRef.current = null;
        setSyncConflict(null);
        setSaveState('pending');
        doSaveRef.current?.(nextRev);
      }
    },
    [syncConflict, currentUserId, persistDraftLocally]
  );

  // Flush pending save on visibilitychange, pagehide, and network reconnect
  useEffect(() => {
    const handleFlush = () => {
      if (
        versionRef.current > lastSavedVersionRef.current &&
        sessionRef.current &&
        sessionRef.current.status === 'in_progress'
      ) {
        persistDraftLocally(sessionRef.current, true);
        if (isBrowserOnline() && !syncConflictRef.current) {
          const payload = {
            ...sessionRef.current,
            questionTimings: { ...questionTimingsRef.current },
            activeDurationSec: activeDurationRef.current,
          };
          const savePromise = sessionRepository.supportsAtomicSave
            ? sessionRepository.saveProgress(payload, {
                expectedBaseRevision: knownServerRevisionRef.current,
                forceOverwrite: forceOverwriteRef.current,
              })
            : sessionRepository.saveProgress(payload);
          savePromise.catch(() => {});
        }
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        handleFlush();
      }
    };

    const handleOnline = () => {
      if (
        versionRef.current > lastSavedVersionRef.current &&
        sessionRef.current &&
        sessionRef.current.status === 'in_progress'
      ) {
        setSaveState('pending');
        doSaveRef.current?.(versionRef.current);
      } else {
        setSaveState('saved');
      }
    };

    const handleOffline = () => {
      if (sessionRef.current && sessionRef.current.status === 'in_progress') {
        needsReconnectCheckRef.current = true;
        persistDraftLocally(
          sessionRef.current,
          versionRef.current > lastSavedVersionRef.current
        );
        setSaveState('offline');
      }
    };

    window.addEventListener('pagehide', handleFlush);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      handleFlush();
      window.removeEventListener('pagehide', handleFlush);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [sessionRepository, persistDraftLocally]);

  const activeSessionStatus = session?.status || null;

  // Active per-question timing tracker (pauses during background or >60s inactivity)
  useEffect(() => {
    if (status !== 'ready' || activeSessionStatus !== 'in_progress') {
      return undefined;
    }

    const markActivity = () => {
      lastActivityMsRef.current = typeof now === 'function' ? now() : Date.now();
    };
    markActivity();

    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity);

    const timer = setInterval(() => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return;
      }
      const currentNow = typeof now === 'function' ? now() : Date.now();
      if (currentNow - lastActivityMsRef.current > INACTIVITY_PAUSE_MS) {
        return;
      }

      const activeSess = sessionRef.current;
      const activeQ =
        activeSess && questionsRef.current.length > 0
          ? questionsRef.current[activeSess.currentIndex]
          : null;
      if (!activeSess || activeSess.status !== 'in_progress' || !activeQ?.id) {
        return;
      }

      activeDurationRef.current += 1;
      questionTimingsRef.current[activeQ.id] =
        (questionTimingsRef.current[activeQ.id] || 0) + 1;
    }, 1000);

    return () => {
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('keydown', markActivity);
      clearInterval(timer);
    };
  }, [status, activeSessionStatus, now]);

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
      lastActivityMsRef.current = typeof now === 'function' ? now() : Date.now();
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
    [currentQuestion, queueAutosave, now]
  );

  const toggleFlag = useCallback(() => {
    if (!sessionRef.current || !currentQuestion) {
      return;
    }
    lastActivityMsRef.current = typeof now === 'function' ? now() : Date.now();
    const updated = domainToggleFlag(sessionRef.current, currentQuestion.id);
    if (updated !== sessionRef.current) {
      setSession(updated);
      queueAutosave(updated);
    }
  }, [currentQuestion, queueAutosave, now]);

  const goTo = useCallback(
    (index) => {
      if (!sessionRef.current) {
        return;
      }
      lastActivityMsRef.current = typeof now === 'function' ? now() : Date.now();
      const updated = domainGoToQuestion(sessionRef.current, index);
      if (updated !== sessionRef.current) {
        setSession(updated);
        queueAutosave(updated);
      }
    },
    [queueAutosave, now]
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
      retrySync,
      resolveConflict,
    },
    saveState,
    syncConflict,
    errorMessage,
  };
}
