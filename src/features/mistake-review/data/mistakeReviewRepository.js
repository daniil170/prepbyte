import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db as defaultDb } from '@infrastructure/firebase/firestore';

const COLLECTION_NAME = 'mistake_reviews';

/**
 * Repository for reading and persisting per-user mistake review progress.
 * Never mutates original completed `test_sessions` documents.
 */
export function createMistakeReviewRepository(firestore = defaultDb) {
  async function getMistakeReviewState(userId) {
    if (!userId || typeof userId !== 'string' || !userId.trim()) {
      return { userId: '', items: {} };
    }

    const uid = userId.trim();
    const docRef = doc(firestore, COLLECTION_NAME, uid);
    const snap = await getDoc(docRef);

    if (!snap.exists()) {
      return { userId: uid, items: {} };
    }

    const data = snap.data() || {};
    return {
      userId: typeof data.userId === 'string' ? data.userId : uid,
      items:
        data.items && typeof data.items === 'object' && !Array.isArray(data.items)
          ? data.items
          : {},
    };
  }

  async function saveMistakeReviewItem({
    userId,
    questionId,
    resolved,
    lastPointsAwarded,
    maxPoints,
    previousAttemptsCount = 0,
    reviewedAt = Date.now(),
  }) {
    if (!userId || typeof userId !== 'string' || !userId.trim()) {
      throw new Error('Требуется авторизация для сохранения прогресса.');
    }
    if (!questionId || typeof questionId !== 'string' || !questionId.trim()) {
      throw new Error('Идентификатор вопроса обязателен.');
    }

    const uid = userId.trim();
    const qid = questionId.trim();
    const entry = {
      resolved: Boolean(resolved),
      attemptsCount:
        typeof previousAttemptsCount === 'number' && previousAttemptsCount >= 0
          ? previousAttemptsCount + 1
          : 1,
      lastReviewedAt: reviewedAt,
      lastPointsAwarded:
        typeof lastPointsAwarded === 'number' ? lastPointsAwarded : 0,
      maxPoints: typeof maxPoints === 'number' && maxPoints > 0 ? maxPoints : 1,
    };

    const docRef = doc(firestore, COLLECTION_NAME, uid);
    await setDoc(
      docRef,
      {
        userId: uid,
        items: {
          [qid]: entry,
        },
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    return { questionId: qid, entry };
  }

  return {
    getMistakeReviewState,
    saveMistakeReviewItem,
  };
}

export const mistakeReviewRepository = createMistakeReviewRepository();
