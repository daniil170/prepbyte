const DRAFT_KEY_PREFIX = 'prepbyte_attempt_draft:';
const CLIENT_ID_KEY = 'prepbyte_client_session_id';
const ACTIVE_EXAM_GUARD_KEY = 'prepbyte_active_exam_guard';

export function setActiveExamGuard(sessionId) {
  if (typeof sessionStorage === 'undefined') return;
  try {
    if (sessionId && typeof sessionId === 'string') {
      sessionStorage.setItem(ACTIVE_EXAM_GUARD_KEY, sessionId);
    } else {
      sessionStorage.removeItem(ACTIVE_EXAM_GUARD_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasActiveExamGuard() {
  if (typeof sessionStorage === 'undefined') return false;
  try {
    return Boolean(sessionStorage.getItem(ACTIVE_EXAM_GUARD_KEY));
  } catch {
    return false;
  }
}

export function hasPendingAttemptDraft() {
  if (typeof localStorage === 'undefined') return false;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DRAFT_KEY_PREFIX)) {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed && parsed.pendingSync) {
          return true;
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}

function buildDraftKey(userId, sessionId) {
  return `${DRAFT_KEY_PREFIX}${userId}:${sessionId}`;
}

export function getClientSessionId() {
  try {
    if (typeof sessionStorage === 'undefined') {
      return 'client_default';
    }
    let id = sessionStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return 'client_default';
  }
}

export function saveLocalAttemptDraft(userId, sessionId, draft) {
  if (!userId || !sessionId || !draft || typeof localStorage === 'undefined') {
    return;
  }
  try {
    const payload = {
      userId,
      sessionId,
      answers: draft.answers || {},
      flagged: Array.isArray(draft.flagged) ? draft.flagged : [],
      currentIndex:
        typeof draft.currentIndex === 'number' ? draft.currentIndex : 0,
      questionTimings:
        draft.questionTimings && typeof draft.questionTimings === 'object'
          ? draft.questionTimings
          : {},
      activeDurationSec:
        typeof draft.activeDurationSec === 'number'
          ? draft.activeDurationSec
          : 0,
      revision: typeof draft.revision === 'number' ? draft.revision : 0,
      clientId: draft.clientId || getClientSessionId(),
      pendingSync: Boolean(draft.pendingSync),
      updatedAtMs: Date.now(),
    };
    localStorage.setItem(buildDraftKey(userId, sessionId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function loadLocalAttemptDraft(userId, sessionId) {
  if (!userId || !sessionId || typeof localStorage === 'undefined') {
    return null;
  }
  try {
    const raw = localStorage.getItem(buildDraftKey(userId, sessionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.userId !== userId ||
      parsed.sessionId !== sessionId
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearLocalAttemptDraft(userId, sessionId) {
  if (!userId || !sessionId || typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.removeItem(buildDraftKey(userId, sessionId));
  } catch {
    // Ignore storage errors
  }
}

export function clearUserAttemptDrafts(userId) {
  if (!userId || typeof localStorage === 'undefined') {
    return;
  }
  try {
    const prefix = `${DRAFT_KEY_PREFIX}${userId}:`;
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}

export function clearAllAttemptDrafts() {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DRAFT_KEY_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}
