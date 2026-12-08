import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@features/auth';
import { createSession } from '../domain/testSession';
import { TestingProvider } from './TestingProvider';
import { useTestSession } from './useTestSession';

describe('useTestSession', () => {
  let currentTime;
  let mockUser;
  let mockAuthRepo;
  let mockQuestions;

  beforeEach(() => {
    vi.useFakeTimers();
    currentTime = 1700000000000;
    mockUser = { uid: 'u1', email: 'student@prepbyte.kz' };
    mockAuthRepo = {
      subscribeToAuthState: (cb) => {
        cb(mockUser);
        return () => {};
      },
    };
    mockQuestions = [
      {
        id: 'q-1',
        topic: 'python_loops',
        questionText: 'Test question 1',
        options: ['A', 'B'],
        correctAnswers: [0],
        explanation: 'Exp',
        difficulty: 'easy',
        version: 1,
      },
      {
        id: 'q-2',
        topic: 'python_loops',
        questionText: 'Test question 2',
        options: ['X', 'Y', 'Z'],
        correctAnswers: [0, 1],
        explanation: 'Exp',
        difficulty: 'medium',
        version: 1,
      },
    ];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function createWrapper({
    sessionRepo,
    questionRepo = {
      getQuestionsByIds: vi.fn().mockResolvedValue(mockQuestions),
    },
    submitExamSession = vi.fn().mockResolvedValue({
      sessionId: 'sess-mock',
      totalScore: 1,
      part1Score: 1,
      part2Score: 0,
      maxPossibleScore: 2,
      percentage: 50,
      passed: true,
      byTopicBreakdown: {},
      questionResults: [],
    }),
  }) {
    return function Wrapper({ children }) {
      return (
        <AuthProvider repository={mockAuthRepo}>
          <TestingProvider
            sessionRepository={sessionRepo}
            questionRepository={questionRepo}
            submitExamSession={submitExamSession}
            now={() => currentTime}
          >
            {children}
          </TestingProvider>
        </AuthProvider>
      );
    };
  }

  it('debounces autosave by 800ms when answering a question', async () => {
    const session = createSession({
      id: 'sess-1',
      userId: 'u1',
      questionIds: ['q-1', 'q-2'],
      durationLimitSec: 3600,
      now: currentTime,
    });

    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi.fn().mockResolvedValue(undefined),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result } = renderHook(() => useTestSession('sess-1'), { wrapper });

    // Initial load
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.status).toBe('ready');
    expect(result.current.saveState).toBe('saved');

    // Select answer option 1 for q-1
    act(() => {
      result.current.actions.select(1);
    });

    expect(result.current.session.answers['q-1']).toEqual([1]);
    expect(sessionRepo.saveProgress).not.toHaveBeenCalled();

    // Advance 400ms - still debounced
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(sessionRepo.saveProgress).not.toHaveBeenCalled();

    // Advance remaining 400ms (total 800ms)
    await act(async () => {
      vi.advanceTimersByTime(400);
      await Promise.resolve();
    });

    expect(sessionRepo.saveProgress).toHaveBeenCalledTimes(1);
    expect(result.current.saveState).toBe('saved');
  });

  it('retries autosave after 5 seconds on network error', async () => {
    const session = createSession({
      id: 'sess-retry',
      userId: 'u1',
      questionIds: ['q-1'],
      durationLimitSec: 3600,
      now: currentTime,
    });

    let attempts = 0;
    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi.fn().mockImplementation(() => {
        attempts++;
        if (attempts === 1) {
          return Promise.reject(new Error('Network error'));
        }
        return Promise.resolve();
      }),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result } = renderHook(() => useTestSession('sess-retry'), {
      wrapper,
    });

    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      result.current.actions.select(0);
    });

    // Advance through debounce 800ms
    await act(async () => {
      vi.advanceTimersByTime(800);
      await Promise.resolve();
    });

    // Failed first attempt
    expect(result.current.saveState).toBe('error');
    expect(attempts).toBe(1);

    // Advance 5000ms to trigger retry
    await act(async () => {
      vi.advanceTimersByTime(5000);
      await Promise.resolve();
    });

    expect(attempts).toBe(2);
    expect(result.current.saveState).toBe('saved');
  });

  it('finishes immediately on load if session is already expired', async () => {
    const pastStart = currentTime - 5000 * 1000;
    const session = createSession({
      id: 'sess-past',
      userId: 'u1',
      questionIds: ['q-1'],
      durationLimitSec: 3600,
      now: pastStart,
    });

    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi.fn(),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result } = renderHook(() => useTestSession('sess-past'), {
      wrapper,
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.status).toBe('ready');
    expect(result.current.session.status).toBe('completed');
    expect(sessionRepo.finishSession).toHaveBeenCalled();
  });

  it('automatically finishes session when timer reaches 0 during exam', async () => {
    const session = createSession({
      id: 'sess-live',
      userId: 'u1',
      questionIds: ['q-1'],
      durationLimitSec: 10,
      now: currentTime,
    });

    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi.fn(),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result } = renderHook(() => useTestSession('sess-live'), {
      wrapper,
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.session.status).toBe('in_progress');

    // Advance 10s to expire
    await act(async () => {
      currentTime += 10000;
      vi.advanceTimersByTime(10000);
      await Promise.resolve();
    });

    expect(result.current.session.status).toBe('completed');
    expect(sessionRepo.finishSession).toHaveBeenCalled();
  });

  it('does not overwrite newer state when an older response resolves (concurrency guard)', async () => {
    const session = createSession({
      id: 'sess-concurrency',
      userId: 'u1',
      questionIds: ['q-1', 'q-2'],
      durationLimitSec: 3600,
      now: currentTime,
    });

    let resolveFirstSave;
    const firstSavePromise = new Promise((resolve) => {
      resolveFirstSave = resolve;
    });

    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi.fn().mockImplementation((s) => {
        if (s.answers['q-1']?.[0] === 0) {
          return firstSavePromise;
        }
        return Promise.resolve();
      }),
      finishSession: vi.fn(),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result } = renderHook(() => useTestSession('sess-concurrency'), {
      wrapper,
    });

    await act(async () => {
      await Promise.resolve();
    });

    // Action 1
    act(() => {
      result.current.actions.select(0);
    });

    // Debounce triggers action 1 save
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(result.current.saveState).toBe('saving');

    // Action 2 occurs while Action 1 is still in-flight
    act(() => {
      result.current.actions.goTo(1);
    });

    // Debounce triggers action 2 save
    await act(async () => {
      vi.advanceTimersByTime(800);
      await Promise.resolve();
    });

    // Now resolve the older in-flight Action 1 save
    await act(async () => {
      resolveFirstSave();
      await Promise.resolve();
    });

    // Save state stays saved and answers remain latest
    expect(result.current.saveState).toBe('saved');
    expect(result.current.session.currentIndex).toBe(1);
  });

  it('stores local draft when offline and syncs when network recovers', async () => {
    localStorage.clear();
    const onLineSpy = vi.spyOn(navigator, 'onLine', 'get');
    onLineSpy.mockReturnValue(false);

    const session = createSession({
      id: 'sess-offline',
      userId: 'u1',
      questionIds: ['q-1', 'q-2'],
      durationLimitSec: 3600,
      now: currentTime,
    });

    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi.fn().mockResolvedValue(undefined),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result } = renderHook(() => useTestSession('sess-offline'), {
      wrapper,
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.saveState).toBe('offline');

    act(() => {
      result.current.actions.select(1);
    });

    expect(result.current.saveState).toBe('offline');
    expect(sessionRepo.saveProgress).not.toHaveBeenCalled();

    // Network comes back online
    onLineSpy.mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await Promise.resolve();
    });

    expect(sessionRepo.saveProgress).toHaveBeenCalledTimes(1);
    expect(result.current.saveState).toBe('saved');
    onLineSpy.mockRestore();
  });

  it('restores unsynced local draft on reopen and detects multi-device conflict', async () => {
    localStorage.clear();
    const session = {
      ...createSession({
        id: 'sess-conflict',
        userId: 'u1',
        questionIds: ['q-1', 'q-2'],
        durationLimitSec: 3600,
        now: currentTime,
      }),
      revision: 1,
    };

    let subscriberCb = null;
    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi.fn().mockResolvedValue(undefined),
      subscribeToSession: vi.fn().mockImplementation((_id, cb) => {
        subscriberCb = cb;
        return () => {};
      }),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result } = renderHook(() => useTestSession('sess-conflict'), {
      wrapper,
    });

    await act(async () => {
      await Promise.resolve();
    });

    // Make unsynced local edit (debounced)
    act(() => {
      result.current.actions.select(0);
    });

    // Another device updates the session on server while local edit is still pending
    act(() => {
      subscriberCb({
        ...session,
        answers: { 'q-1': [1] },
        revision: 5,
        lastUpdatedByClientId: 'other-device-id',
      });
    });

    expect(result.current.syncConflict).not.toBeNull();
    expect(result.current.syncConflict.remoteSession.answers).toEqual({
      'q-1': [1],
    });

    // Resolve by accepting server version
    act(() => {
      result.current.actions.resolveConflict('remote');
    });

    expect(result.current.syncConflict).toBeNull();
    expect(result.current.session.answers).toEqual({ 'q-1': [1] });
  });

  it('detects simultaneous edit conflict even when remote revision equals local revision and resolves with local overwrite', async () => {
    localStorage.clear();
    const session = {
      ...createSession({
        id: 'sess-eq-rev',
        userId: 'u1',
        questionIds: ['q-1', 'q-2'],
        durationLimitSec: 3600,
        now: currentTime,
      }),
      revision: 3,
    };

    let subscriberCb = null;
    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi.fn().mockResolvedValue(undefined),
      subscribeToSession: vi.fn().mockImplementation((_id, cb) => {
        subscriberCb = cb;
        return () => {};
      }),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result } = renderHook(() => useTestSession('sess-eq-rev'), {
      wrapper,
    });

    await act(async () => {
      await Promise.resolve();
    });

    // Unsynced local edit while debounce is pending
    act(() => {
      result.current.actions.select(0);
    });

    // Another device saves with the same revision (simultaneous write before bump)
    act(() => {
      subscriberCb({
        ...session,
        answers: { 'q-1': [1] },
        revision: 3,
        lastUpdatedByClientId: 'other-device-id',
      });
    });

    expect(result.current.syncConflict).not.toBeNull();

    // Debounce timer should not overwrite server automatically while conflict is open
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(sessionRepo.saveProgress).not.toHaveBeenCalled();

    // Keep local answers -> bumps revision above remote and persists
    await act(async () => {
      result.current.actions.resolveConflict('local');
      await Promise.resolve();
    });

    expect(result.current.syncConflict).toBeNull();
    expect(result.current.session.answers).toEqual({ 'q-1': [0] });
    expect(sessionRepo.saveProgress).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'sess-eq-rev',
        answers: { 'q-1': [0] },
        revision: 5,
      })
    );
  });

  it('prevents duplicate finish() submissions when invoked twice concurrently', async () => {
    const session = createSession({
      id: 'sess-double-finish',
      userId: 'u1',
      questionIds: ['q-1'],
      durationLimitSec: 3600,
      now: currentTime,
    });

    let resolveSubmit;
    const submitExamSession = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSubmit = resolve;
        })
    );

    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi.fn().mockResolvedValue(undefined),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo, submitExamSession });
    const { result } = renderHook(() => useTestSession('sess-double-finish'), {
      wrapper,
    });

    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      result.current.actions.finish();
      result.current.actions.finish();
    });

    expect(submitExamSession).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSubmit({
        sessionId: 'sess-double-finish',
        totalScore: 1,
        maxPossibleScore: 1,
        percentage: 100,
        serverPersisted: true,
        questionResults: [],
      });
      await Promise.resolve();
    });

    expect(result.current.session.status).toBe('completed');
  });

  it('checks getServerSessionById on reconnect and surfaces conflict without overwriting newer server edits', async () => {
    localStorage.clear();
    const session = {
      ...createSession({
        id: 'sess-reconnect-conflict',
        userId: 'u1',
        questionIds: ['q-1', 'q-2'],
        durationLimitSec: 3600,
        now: currentTime,
      }),
      revision: 2,
    };

    const onLineSpy = vi.spyOn(navigator, 'onLine', 'get');
    onLineSpy.mockReturnValue(false);

    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      getServerSessionById: vi.fn().mockResolvedValue({
        ...session,
        answers: { 'q-1': [1] },
        revision: 4,
        lastUpdatedByClientId: 'other-device',
      }),
      saveProgress: vi.fn().mockResolvedValue(undefined),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result } = renderHook(
      () => useTestSession('sess-reconnect-conflict'),
      { wrapper }
    );

    await act(async () => {
      await Promise.resolve();
    });

    // Offline edit
    act(() => {
      result.current.actions.select(0);
    });
    expect(result.current.saveState).toBe('offline');

    // Device reconnects while server holds newer revision 4 from another device
    onLineSpy.mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await Promise.resolve();
    });

    expect(sessionRepo.getServerSessionById).toHaveBeenCalledWith(
      'sess-reconnect-conflict'
    );
    expect(sessionRepo.saveProgress).not.toHaveBeenCalled();
    expect(result.current.syncConflict).not.toBeNull();
    expect(result.current.syncConflict.remoteSession.revision).toBe(4);
    onLineSpy.mockRestore();
  });

  it('surfaces atomic revision-conflict from saveProgress without overwriting and passes forceOverwrite on resolveConflict("local")', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const session = {
      ...createSession({
        id: 'sess-atomic',
        userId: 'u1',
        questionIds: ['q-1', 'q-2'],
        durationLimitSec: 3600,
        now: currentTime,
      }),
      revision: 2,
    };

    const conflictErr = new Error('Конфликт ревизий');
    conflictErr.code = 'revision-conflict';
    conflictErr.remoteSession = {
      ...session,
      answers: { 'q-1': [1] },
      revision: 3,
      lastUpdatedByClientId: 'other-device',
    };

    const sessionRepo = {
      supportsAtomicSave: true,
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi
        .fn()
        .mockRejectedValueOnce(conflictErr)
        .mockResolvedValueOnce(4),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result } = renderHook(() => useTestSession('sess-atomic'), {
      wrapper,
    });

    await act(async () => {
      await Promise.resolve();
    });

    // Local edit -> debounced save hits atomic conflict in transaction
    act(() => {
      result.current.actions.select(0);
    });
    await act(async () => {
      vi.advanceTimersByTime(800);
      await Promise.resolve();
    });

    expect(result.current.syncConflict).not.toBeNull();
    expect(result.current.syncConflict.remoteSession.revision).toBe(3);

    // Choose 'local' -> forceOverwrite: true persists local answer
    await act(async () => {
      result.current.actions.resolveConflict('local');
      await Promise.resolve();
    });

    expect(result.current.syncConflict).toBeNull();
    expect(sessionRepo.saveProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({ answers: { 'q-1': [0] } }),
      expect.objectContaining({ forceOverwrite: true })
    );
    expect(result.current.saveState).toBe('saved');
    sessionStorage.clear();
  });

  it('flushes pending answer on unmount while preserving active exam guard', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const session = createSession({
      id: 'sess-unmount-flush',
      userId: 'u1',
      questionIds: ['q-1'],
      durationLimitSec: 3600,
      now: currentTime,
    });

    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(session),
      saveProgress: vi.fn().mockResolvedValue(undefined),
      finishSession: vi.fn().mockResolvedValue(undefined),
    };

    const wrapper = createWrapper({ sessionRepo });
    const { result, unmount } = renderHook(
      () => useTestSession('sess-unmount-flush'),
      { wrapper }
    );

    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      result.current.actions.select(0);
    });
    expect(sessionStorage.getItem('prepbyte_active_exam_guard')).toBe(
      'sess-unmount-flush'
    );

    unmount();

    expect(sessionRepo.saveProgress).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('prepbyte_active_exam_guard')).toBe(
      'sess-unmount-flush'
    );
    sessionStorage.clear();
  });
});
