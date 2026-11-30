import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { evaluateExamAnswers } from '../domain/examSession';
import { sanitizeStudentAnswers } from '#scoring-core';
import { chunk } from '@shared/lib/chunk';
import { functions as defaultFunctions } from '@infrastructure/firebase/functions';

export class SubmitExamSessionError extends Error {
  constructor(message, code = 'INTERNAL') {
    super(message);
    this.name = 'SubmitExamSessionError';
    this.code = code;
  }
}

/**
 * Client submission transport that invokes the Callable Cloud Function.
 * The Cloud Function runs on the secure backend with Admin SDK privileges,
 * verifies authentication, loads protected answers, scores server-authoritatively,
 * and writes immutable results to Firestore.
 *
 * @param {object} payload - Submission payload ({ sessionId, answers })
 * @param {object} functionsInstance - Optional Firebase Functions instance
 * @returns {Promise<object>} Safe score result summary
 */
export async function submitExamSessionClient(
  { sessionId, answers = {} } = {},
  functionsInstance = defaultFunctions,
  { callableFactory = httpsCallable } = {}
) {
  if (!sessionId || typeof sessionId !== 'string' || !sessionId.trim()) {
    throw new SubmitExamSessionError(
      'Идентификатор сессии (sessionId) обязателен.',
      'INVALID_ARGUMENT'
    );
  }

  try {
    const callable = callableFactory(functionsInstance, 'submitExamSession');
    const response = await callable({
      sessionId: sessionId.trim(),
      answers,
    });
    return response.data;
  } catch (err) {
    const message = err.message || 'Ошибка отправки экзамена на сервер.';
    const code = err.code || 'UNKNOWN';
    throw new SubmitExamSessionError(message, code);
  }
}

/**
 * Client session initialization transport that invokes startExamSession Callable Cloud Function.
 */
export async function startExamSessionClient(
  { examId } = {},
  functionsInstance = defaultFunctions,
  { callableFactory = httpsCallable } = {}
) {
  if (!examId || typeof examId !== 'string' || !examId.trim()) {
    throw new SubmitExamSessionError(
      'Идентификатор экзамена (examId) обязателен.',
      'INVALID_ARGUMENT'
    );
  }

  try {
    const callable = callableFactory(functionsInstance, 'startExamSession');
    const response = await callable({
      examId: examId.trim(),
    });
    return response.data;
  } catch (err) {
    const message = err.message || 'Ошибка инициализации сессии экзамена.';
    const code = err.code || 'UNKNOWN';
    throw new SubmitExamSessionError(message, code);
  }
}

/**
 * Server-authoritative submission service for online exams (used in server / test environments).
 *
 * Validates authentication, loads protected correct answers from question_answers,
 * calculates the score on the trusted server/service, and writes immutable results to Firestore.
 *
 * @param {object} firestore - Firestore instance.
 * @param {object} authUser - Authenticated user context ({ uid, role, ... }).
 * @param {object} payload - Submission payload ({ sessionId, answers }).
 * @returns {Promise<object>} Safe score result summary without exposing correct answers.
 */
export async function submitExamSessionService(
  firestore,
  authUser,
  { sessionId, answers = {} } = {}
) {
  // 1. Authentication check
  if (!authUser || !authUser.uid) {
    throw new SubmitExamSessionError(
      'Для отправки экзамена требуется аутентификация.',
      'UNAUTHENTICATED'
    );
  }

  if (!sessionId || typeof sessionId !== 'string' || !sessionId.trim()) {
    throw new SubmitExamSessionError(
      'Идентификатор сессии (sessionId) обязателен.',
      'INVALID_ARGUMENT'
    );
  }

  const cleanSessionId = sessionId.trim();

  // 2. Load Session (supports test_sessions and exam_sessions)
  let sessionDocRef = doc(firestore, 'test_sessions', cleanSessionId);
  let sessionSnap = await getDoc(sessionDocRef);
  let isTestSession = true;

  if (!sessionSnap.exists()) {
    sessionDocRef = doc(firestore, 'exam_sessions', cleanSessionId);
    sessionSnap = await getDoc(sessionDocRef);
    isTestSession = false;
  }

  if (!sessionSnap.exists()) {
    throw new SubmitExamSessionError(
      `Сессия экзамена [id=${cleanSessionId}] не найдена.`,
      'NOT_FOUND'
    );
  }

  const sessionData = sessionSnap.data();

  // 3. Verify student ownership
  const ownerId = isTestSession ? sessionData.userId : sessionData.studentId;
  if (ownerId !== authUser.uid) {
    throw new SubmitExamSessionError(
      'Вы не являетесь владельцем этой экзаменационной сессии.',
      'PERMISSION_DENIED'
    );
  }

  // 4. Idempotency check: if already submitted, return the existing authoritative score
  const isSubmitted = isTestSession
    ? sessionData.status === 'completed'
    : sessionData.status === 'submitted';

  if (isSubmitted) {
    const scoreObj =
      typeof sessionData.score === 'object' && sessionData.score !== null
        ? sessionData.score
        : {};
    const existingResults =
      sessionData.questionResults ?? sessionData.questionSnapshots ?? [];
    const needsHydration =
      Array.isArray(existingResults) &&
      existingResults.some(
        (r) => !Array.isArray(r.correctAnswers) && !r.correctMatches
      );

    if (!needsHydration) {
      return {
        sessionId: cleanSessionId,
        status: sessionData.status,
        score:
          sessionData.score?.totalScore ??
          sessionData.totalScore ??
          sessionData.score ??
          0,
        totalScore: sessionData.totalScore ?? scoreObj.totalScore ?? 0,
        part1Score: sessionData.part1Score ?? scoreObj.part1Score ?? 0,
        part2Score: sessionData.part2Score ?? scoreObj.part2Score ?? 0,
        part1MaxScore:
          sessionData.part1MaxScore ?? scoreObj.part1MaxScore ?? 30,
        part2MaxScore:
          sessionData.part2MaxScore ?? scoreObj.part2MaxScore ?? 20,
        maxPossibleScore:
          sessionData.maxPossibleScore ?? scoreObj.maxPossibleScore ?? 50,
        percentage: sessionData.percentage ?? scoreObj.percentage ?? 0,
        correctAnswersCount:
          sessionData.correctAnswersCount ?? scoreObj.correctAnswersCount ?? 0,
        partialAnswersCount:
          sessionData.partialAnswersCount ?? scoreObj.partialAnswersCount ?? 0,
        incorrectAnswersCount:
          sessionData.incorrectAnswersCount ??
          scoreObj.incorrectAnswersCount ??
          0,
        unansweredCount:
          sessionData.unansweredCount ?? scoreObj.unansweredCount ?? 0,
        passed: Boolean(sessionData.passed ?? scoreObj.passed),
        byTopicBreakdown:
          sessionData.byTopicBreakdown ?? scoreObj.byTopicBreakdown ?? {},
        questionResults: existingResults,
        alreadySubmitted: true,
        serverPersisted: true,
      };
    }

    // Backfill correctAnswers / explanation for historical completed sessions
    const legacyIds =
      (Array.isArray(sessionData.questionIds) && sessionData.questionIds) ||
      (Array.isArray(sessionData.questionOrder) && sessionData.questionOrder) ||
      existingResults.map((r) => r.id).filter(Boolean);
    const uniqueLegacyIds = [...new Set(legacyIds)];
    const legacyChunks = chunk(uniqueLegacyIds, 30);
    const ansSnaps = await Promise.all(
      legacyChunks.map(async (idChunk) => {
        const q = query(
          collection(firestore, 'question_answers'),
          where(documentId(), 'in', idChunk)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      })
    );
    const ansById = new Map(ansSnaps.flat().map((a) => [a.id, a]));
    const hydratedResults = existingResults.map((r) => {
      const a = ansById.get(r.id);
      if (!a) return r;
      return {
        ...r,
        correctAnswers: Array.isArray(r.correctAnswers) && r.correctAnswers.length > 0
          ? r.correctAnswers
          : Array.isArray(a.correctAnswers)
            ? a.correctAnswers
            : [],
        ...(a.correctMatches && !r.correctMatches
          ? { correctMatches: a.correctMatches }
          : {}),
        explanation: r.explanation || a.explanation || '',
      };
    });

    return {
      sessionId: cleanSessionId,
      status: sessionData.status,
      score:
        sessionData.score?.totalScore ??
        sessionData.totalScore ??
        sessionData.score ??
        0,
      totalScore: sessionData.totalScore ?? scoreObj.totalScore ?? 0,
      part1Score: sessionData.part1Score ?? scoreObj.part1Score ?? 0,
      part2Score: sessionData.part2Score ?? scoreObj.part2Score ?? 0,
      part1MaxScore: sessionData.part1MaxScore ?? scoreObj.part1MaxScore ?? 30,
      part2MaxScore: sessionData.part2MaxScore ?? scoreObj.part2MaxScore ?? 20,
      maxPossibleScore:
        sessionData.maxPossibleScore ?? scoreObj.maxPossibleScore ?? 50,
      percentage: sessionData.percentage ?? scoreObj.percentage ?? 0,
      correctAnswersCount:
        sessionData.correctAnswersCount ?? scoreObj.correctAnswersCount ?? 0,
      partialAnswersCount:
        sessionData.partialAnswersCount ?? scoreObj.partialAnswersCount ?? 0,
      incorrectAnswersCount:
        sessionData.incorrectAnswersCount ??
        scoreObj.incorrectAnswersCount ??
        0,
      unansweredCount:
        sessionData.unansweredCount ?? scoreObj.unansweredCount ?? 0,
      passed: Boolean(sessionData.passed ?? scoreObj.passed),
      byTopicBreakdown:
        sessionData.byTopicBreakdown ?? scoreObj.byTopicBreakdown ?? {},
      questionResults: hydratedResults,
      alreadySubmitted: true,
      serverPersisted: true,
    };
  }

  if (isTestSession) {
    if (sessionData.status !== 'in_progress') {
      throw new SubmitExamSessionError(
        `Невозможно отправить сессию со статусом [${sessionData.status}].`,
        'FAILED_PRECONDITION'
      );
    }
  } else {
    if (
      sessionData.status !== 'waiting' &&
      sessionData.status !== 'in_progress'
    ) {
      throw new SubmitExamSessionError(
        `Невозможно отправить сессию со статусом [${sessionData.status}].`,
        'FAILED_PRECONDITION'
      );
    }
  }

  // 5. Load Question IDs
  let questionIds = [];
  if (isTestSession) {
    questionIds = Array.isArray(sessionData.questionIds)
      ? sessionData.questionIds
      : [];
  } else {
    const examId = sessionData.examId;
    const examDocRef = doc(firestore, 'exams', examId);
    const examSnap = await getDoc(examDocRef);

    if (!examSnap.exists()) {
      throw new SubmitExamSessionError(
        `Экзамен [id=${examId}] не найден.`,
        'NOT_FOUND'
      );
    }

    const examData = examSnap.data();
    questionIds =
      Array.isArray(sessionData.questionOrder) &&
      sessionData.questionOrder.length > 0
        ? sessionData.questionOrder
        : Array.isArray(examData?.questionIds)
          ? examData.questionIds
          : [];
  }

  if (questionIds.length === 0) {
    throw new SubmitExamSessionError(
      'В экзамене отсутствуют вопросы для оценивания.',
      'FAILED_PRECONDITION'
    );
  }

  // 6. Load protected correct answers from question_answers and topics from questions
  const uniqueIds = [...new Set(questionIds)];
  const chunks = chunk(uniqueIds, 30);
  const answersRef = collection(firestore, 'question_answers');
  const questionsRef = collection(firestore, 'questions');

  const [answersResults, questionsResults] = await Promise.all([
    Promise.all(
      chunks.map(async (idChunk) => {
        const q = query(answersRef, where(documentId(), 'in', idChunk));
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      })
    ),
    Promise.all(
      chunks.map(async (idChunk) => {
        const q = query(questionsRef, where(documentId(), 'in', idChunk));
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({
          id: d.id,
          topic: d.data().topic || 'unknown',
          questionText: d.data().questionText || '',
          options: d.data().options || [],
          matching: d.data().matching || null,
          contextId: d.data().contextId || null,
          contextTitle: d.data().contextTitle || null,
          contextText: d.data().contextText || null,
          difficulty: d.data().difficulty || 'medium',
          multiple: d.data().multiple,
          type: d.data().type,
          number: d.data().number,
          correctAnswers: d.data().correctAnswers,
        }));
      })
    ),
  ]);

  const answerDocsMap = new Map(answersResults.flat().map((a) => [a.id, a]));
  const questionDocsMap = new Map(
    questionsResults.flat().map((q) => [q.id, q])
  );

  // Build protected question items for pure domain evaluation in questionIds order
  const optionsMetaMap = new Map();
  const protectedQuestions = questionIds.map((id, idx) => {
    const ansData = answerDocsMap.get(id);
    const qData = questionDocsMap.get(id);
    const resolvedCorrectAnswers = Array.isArray(ansData?.correctAnswers)
      ? ansData.correctAnswers
      : Array.isArray(qData?.correctAnswers)
        ? qData.correctAnswers
        : [];
    const resolvedCorrectMatches =
      ansData?.correctMatches ?? qData?.matching?.correctMatches;
    const isMatching =
      qData?.type === 'matching' ||
      Boolean(qData?.matching && Array.isArray(qData.matching.left));
    optionsMetaMap.set(
      id,
      isMatching
        ? {
            type: 'matching',
            isNative: Boolean(qData?.matching),
            leftCount: qData?.matching?.left?.length || 2,
            rightCount: qData?.matching?.right?.length || 6,
            optionsCount:
              Array.isArray(qData?.options) && qData.options.length > 0
                ? qData.options.length
                : 10,
          }
        : Array.isArray(qData?.options) && qData.options.length > 0
          ? qData.options.length
          : 10
    );

    return {
      id,
      number: typeof qData?.number === 'number' ? qData.number : idx + 1,
      topic: qData?.topic || 'unknown',
      difficulty: qData?.difficulty || 'medium',
      questionText: qData?.questionText || '',
      options: Array.isArray(qData?.options) ? qData.options : [],
      ...(qData?.matching ? { matching: qData.matching } : {}),
      ...(qData?.contextId ? { contextId: qData.contextId } : {}),
      ...(qData?.contextTitle ? { contextTitle: qData.contextTitle } : {}),
      ...(qData?.contextText ? { contextText: qData.contextText } : {}),
      multiple: qData?.multiple,
      type: qData?.type,
      correctAnswers: resolvedCorrectAnswers,
      ...(resolvedCorrectMatches !== undefined
        ? { correctMatches: resolvedCorrectMatches }
        : {}),
      explanation: ansData?.explanation || qData?.explanation || '',
    };
  });

  // 7. Execute pure server-side evaluation (ignoring any client-supplied scores)
  const rawSubmittedAnswers =
    answers && typeof answers === 'object' && Object.keys(answers).length > 0
      ? answers
      : sessionData.answers || {};

  const sanitizedAnswers = sanitizeStudentAnswers(
    rawSubmittedAnswers,
    uniqueIds,
    optionsMetaMap
  );

  const evaluationResult = evaluateExamAnswers(
    sanitizedAnswers,
    protectedQuestions,
    { includeCorrect: true }
  );

  // 8. Write authoritative immutable result to Firestore
  const patch = {
    status: isTestSession ? 'completed' : 'submitted',
    ...(isTestSession
      ? { finishedAt: serverTimestamp() }
      : { submittedAt: serverTimestamp() }),
    answers: sanitizedAnswers,
    score: isTestSession
      ? {
          totalScore: evaluationResult.totalScore,
          part1Score: evaluationResult.part1Score,
          part2Score: evaluationResult.part2Score,
          part1MaxScore: evaluationResult.part1MaxScore,
          part2MaxScore: evaluationResult.part2MaxScore,
          maxPossibleScore: evaluationResult.maxPossibleScore,
          percentage: evaluationResult.percentage,
          passed: evaluationResult.passed,
          byTopicBreakdown: evaluationResult.byTopicBreakdown,
        }
      : evaluationResult.totalScore,
    totalScore: evaluationResult.totalScore,
    part1Score: evaluationResult.part1Score,
    part2Score: evaluationResult.part2Score,
    part1MaxScore: evaluationResult.part1MaxScore,
    part2MaxScore: evaluationResult.part2MaxScore,
    maxPossibleScore: evaluationResult.maxPossibleScore,
    percentage: evaluationResult.percentage,
    correctAnswersCount: evaluationResult.correctAnswersCount,
    partialAnswersCount: evaluationResult.partialAnswersCount,
    incorrectAnswersCount: evaluationResult.incorrectAnswersCount,
    unansweredCount: evaluationResult.unansweredCount,
    passed: evaluationResult.passed,
    byTopicBreakdown: evaluationResult.byTopicBreakdown,
    questionResults: evaluationResult.questionResults,
    questionSnapshots: evaluationResult.questionResults,
    updatedAt: serverTimestamp(),
  };

  await updateDoc(sessionDocRef, patch);

  // 9. Return post-submission review with revealed correctAnswers & explanations
  return {
    sessionId: cleanSessionId,
    status: isTestSession ? 'completed' : 'submitted',
    score: evaluationResult.totalScore,
    totalScore: evaluationResult.totalScore,
    part1Score: evaluationResult.part1Score,
    part2Score: evaluationResult.part2Score,
    part1MaxScore: evaluationResult.part1MaxScore,
    part2MaxScore: evaluationResult.part2MaxScore,
    maxPossibleScore: evaluationResult.maxPossibleScore,
    percentage: evaluationResult.percentage,
    correctAnswersCount: evaluationResult.correctAnswersCount,
    partialAnswersCount: evaluationResult.partialAnswersCount,
    incorrectAnswersCount: evaluationResult.incorrectAnswersCount,
    unansweredCount: evaluationResult.unansweredCount,
    passed: evaluationResult.passed,
    byTopicBreakdown: evaluationResult.byTopicBreakdown,
    questionResults: evaluationResult.questionResults,
    alreadySubmitted: false,
    serverPersisted: true,
  };
}
