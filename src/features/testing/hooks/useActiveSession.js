import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@features/auth';
import { setActiveExamGuard } from '../data/localAttemptStorage';
import { finishSession, isExpired } from '../domain/testSession';
import { useTestingDependencies } from './useTestingDependencies';

/**
 * Hook to retrieve the current active (in_progress) session for the authenticated user.
 * If an in-progress session is retrieved but has already expired, it finishes it and returns null.
 *
 * @returns {{
 *   activeSession: object|null,
 *   isLoading: boolean,
 *   refresh: () => Promise<void>
 * }}
 */
export function useActiveSession() {
  const { user } = useAuth();
  const { sessionRepository, submitExamSession, now } =
    useTestingDependencies();

  const [activeSession, setActiveSession] = useState(null);
  const [isLoading, setIsLoading] = useState(Boolean(user));
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const refresh = useCallback(() => {
    setIsLoading(true);
    setRefreshTrigger((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let isCancelled = false;

    if (!user) {
      return;
    }

    async function load() {
      try {
        const userId = user.id || user.uid;
        const session = await sessionRepository.getActiveSession(userId);
        if (isCancelled) return;

        if (!session) {
          setActiveExamGuard(null);
          setActiveSession(null);
          return;
        }

        if (session.status === 'in_progress' && isExpired(session, now)) {
          setActiveExamGuard(null);
          let serverPersisted = false;
          if (typeof submitExamSession === 'function') {
            try {
              const res = await submitExamSession({
                sessionId: session.id,
                answers: session.answers || {},
              });
              serverPersisted = Boolean(res?.serverPersisted);
            } catch {
              // Fall back cleanly if Cloud Function is unreachable or mocked
            }
          }
          if (
            !serverPersisted &&
            typeof sessionRepository?.finishSession === 'function'
          ) {
            const completed = finishSession(session, now);
            await sessionRepository.finishSession(completed).catch(() => {});
          }
          if (!isCancelled) {
            setActiveSession(null);
          }
          return;
        }

        if (!isCancelled) {
          setActiveExamGuard(session.id);
          setActiveSession(session);
        }
      } catch {
        if (!isCancelled) {
          setActiveSession(null);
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
  }, [user, sessionRepository, submitExamSession, now, refreshTrigger]);

  return { activeSession, isLoading, refresh };
}
