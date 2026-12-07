import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db as defaultDb } from '@infrastructure/firebase/firestore';

export function createQuestionReportRepository(firestore = defaultDb) {
  const collectionName = 'question_reports';

  async function submitReport({
    userId,
    sessionId = null,
    questionId,
    reason,
    details = '',
  }) {
    if (!userId || typeof userId !== 'string') {
      throw new Error('Требуется авторизация для отправки сообщения.');
    }
    if (!questionId || typeof questionId !== 'string') {
      throw new Error('Идентификатор задания обязателен.');
    }
    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    if (!cleanReason) {
      throw new Error('Укажите причину сообщения об ошибке.');
    }

    const payload = {
      userId,
      questionId: questionId.trim().slice(0, 128),
      ...(sessionId ? { sessionId: String(sessionId).slice(0, 128) } : {}),
      reason: cleanReason.slice(0, 1000),
      details:
        typeof details === 'string' && details.trim()
          ? details.trim().slice(0, 2000)
          : null,
      status: 'open',
      createdAt: serverTimestamp(),
    };

    const docRef = await addDoc(collection(firestore, collectionName), payload);
    return { id: docRef.id, ...payload };
  }

  return { submitReport };
}

export const questionReportRepository = createQuestionReportRepository();
