import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAllAttemptDrafts,
  clearLocalAttemptDraft,
  clearUserAttemptDrafts,
  loadLocalAttemptDraft,
  saveLocalAttemptDraft,
} from './localAttemptStorage';

describe('localAttemptStorage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('isolates drafts per userId and sessionId', () => {
    saveLocalAttemptDraft('u1', 's1', {
      answers: { 'q-1': [2] },
      flagged: ['q-1'],
      currentIndex: 3,
      revision: 4,
      pendingSync: true,
    });
    saveLocalAttemptDraft('u2', 's1', {
      answers: { 'q-1': [0] },
      flagged: [],
      currentIndex: 1,
      revision: 2,
      pendingSync: true,
    });

    expect(loadLocalAttemptDraft('u1', 's1')?.answers).toEqual({ 'q-1': [2] });
    expect(loadLocalAttemptDraft('u2', 's1')?.answers).toEqual({ 'q-1': [0] });
    expect(loadLocalAttemptDraft('u1', 's2')).toBeNull();
  });

  it('clears specific draft, user drafts, and all drafts on logout', () => {
    saveLocalAttemptDraft('u1', 's1', { answers: { a: [1] }, pendingSync: true });
    saveLocalAttemptDraft('u1', 's2', { answers: { b: [2] }, pendingSync: true });
    saveLocalAttemptDraft('u2', 's3', { answers: { c: [3] }, pendingSync: true });

    clearLocalAttemptDraft('u1', 's1');
    expect(loadLocalAttemptDraft('u1', 's1')).toBeNull();
    expect(loadLocalAttemptDraft('u1', 's2')).not.toBeNull();

    clearUserAttemptDrafts('u1');
    expect(loadLocalAttemptDraft('u1', 's2')).toBeNull();
    expect(loadLocalAttemptDraft('u2', 's3')).not.toBeNull();

    clearAllAttemptDrafts();
    expect(loadLocalAttemptDraft('u2', 's3')).toBeNull();
  });
});
