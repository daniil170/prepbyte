import { useCallback, useContext, useState } from 'react';
import { AuthContext } from '@features/auth';
import { questionReportRepository as defaultReportRepo } from '../data/questionReportRepository';

export function useQuestionReport(repository = defaultReportRepo) {
  const authContext = useContext(AuthContext);
  const [submittingId, setSubmittingId] = useState(null);
  const [reportedIds, setReportedIds] = useState(() => new Set());
  const [reportError, setReportError] = useState(null);

  const submitReport = useCallback(
    async ({ sessionId, questionId, reason, details = '' }) => {
      const userId = authContext?.user?.id || authContext?.user?.uid;
      if (!userId) {
        throw new Error('Для отправки жалобы необходимо авторизоваться.');
      }
      setSubmittingId(questionId);
      setReportError(null);
      try {
        await repository.submitReport({
          userId,
          sessionId,
          questionId,
          reason,
          details,
        });
        setReportedIds((prev) => new Set([...prev, questionId]));
        return true;
      } catch (err) {
        setReportError(
          err instanceof Error
            ? err.message
            : 'Не удалось отправить сообщение об ошибке.'
        );
        return false;
      } finally {
        setSubmittingId(null);
      }
    },
    [authContext?.user, repository]
  );

  return {
    submitReport,
    submittingId,
    reportedIds,
    reportError,
  };
}
