import { Suspense, lazy, useContext, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '@features/auth';
import { getTopicLabel } from '@features/question-bank';
import { TutorDrawer, useTutorChat } from '@features/tutor';
import { InlineEducationalText } from '@shared/ui/EducationalContent/EducationalContent';
import { Logo } from '@shared/ui/Logo/Logo';
import { ThemeToggle } from '@shared/theme';
import { TEST_DURATION_SEC } from '../domain/testConfig';
import { createSession } from '../domain/testSession';
import { calculateExamScore, evaluateQuestion } from '../domain/scoringEngine';
import { TestingContext } from '../hooks/testingContext';
import { useQuestionReport } from '../hooks/useQuestionReport';
import { QuestionContent } from './QuestionContent';
import styles from './TestResultsView.module.css';

const TestWorkExportView = lazy(() =>
  import('./TestWorkExportView').then((m) => ({
    default: m.TestWorkExportView,
  }))
);

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function normalizeSessionResultItem(r, questionFromBank) {
  const mergedQuestion = {
    ...(questionFromBank || {}),
    ...r,
    questionText: r.questionText || questionFromBank?.questionText || '',
    options:
      Array.isArray(r.options) && r.options.length > 0
        ? r.options
        : questionFromBank?.options || [],
    topic: r.topic || questionFromBank?.topic || 'unknown',
    explanation: r.explanation || questionFromBank?.explanation || '',
    correctAnswers:
      Array.isArray(r.correctAnswers) && r.correctAnswers.length > 0
        ? r.correctAnswers
        : questionFromBank?.correctAnswers || [],
    correctMatches:
      r.correctMatches ||
      r.matching?.correctMatches ||
      questionFromBank?.correctMatches ||
      questionFromBank?.matching?.correctMatches,
  };

  const hasAuthoritativePoints = typeof r.pointsAwarded === 'number';
  const hasMatchingFlag =
    r.isMatching ||
    r.questionType === 'matching' ||
    mergedQuestion.type === 'matching' ||
    Boolean(mergedQuestion.matching);

  if (hasAuthoritativePoints && (mergedQuestion.correctAnswers.length > 0 || mergedQuestion.correctMatches)) {
    const computed = evaluateQuestion({
      question: mergedQuestion,
      userAnswers:
        r.userMatches && Object.keys(r.userMatches).length > 0
          ? r.userMatches
          : r.userAnswers || [],
      includeCorrect: true,
    });

    return {
      ...computed,
      ...r,
      questionText: mergedQuestion.questionText,
      options: mergedQuestion.options,
      topic: mergedQuestion.topic,
      explanation: mergedQuestion.explanation,
      correctAnswers:
        Array.isArray(r.correctAnswers) && r.correctAnswers.length > 0
          ? r.correctAnswers
          : computed.correctAnswers,
      correctMatches: r.correctMatches || computed.correctMatches,
      pairResults: r.pairResults || computed.pairResults,
      matching: r.matching || computed.matching,
      isMatching: hasMatchingFlag || computed.isMatching,
      isUnanswered:
        typeof r.isUnanswered === 'boolean'
          ? r.isUnanswered
          : computed.isUnanswered,
    };
  }

  return {
    ...mergedQuestion,
    userAnswers: Array.isArray(r.userAnswers) ? r.userAnswers : [],
    correctAnswers: mergedQuestion.correctAnswers,
    isMatching: hasMatchingFlag,
    isUnanswered:
      typeof r.isUnanswered === 'boolean'
        ? r.isUnanswered
        : (!Array.isArray(r.userAnswers) || r.userAnswers.length === 0) &&
          (!r.userMatches || Object.keys(r.userMatches).length === 0),
  };
}

function formatSecLabel(sec) {
  if (typeof sec !== 'number' || Number.isNaN(sec) || sec < 0) return null;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  if (mins === 0) return `${rem} сек`;
  return `${mins} мин ${rem} сек`;
}

export function TestResultsView({
  session,
  questions = [],
  previousSession = null,
  onRetakeMistakes,
  onReportQuestion,
}) {
  const [filter, setFilter] = useState('all'); // 'all' | 'mistakes' | 'partial' | 'unanswered' | 'correct'
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [isTutorOpen, setIsTutorOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isStartingRetake, setIsStartingRetake] = useState(false);
  const [retakeError, setRetakeError] = useState(null);
  const [activeReportQid, setActiveReportQid] = useState(null);
  const [reportReason, setReportReason] = useState('');

  const navigate = useNavigate();
  const authContext = useContext(AuthContext);
  const testingContext = useContext(TestingContext);
  const tutorChat = useTutorChat();
  const {
    submitReport,
    submittingId,
    reportedIds,
    reportError,
  } = useQuestionReport();

  const handleAskTutor = (result) => {
    setIsTutorOpen(true);
    tutorChat.reviewQuestionMistake({
      questionText: result.questionText,
      options: result.options,
      studentAnswerIndices: result.userAnswers || [],
      correctAnswerIndices: result.correctAnswers || [],
      explanation: result.explanation || '',
      topicLabel: getTopicLabel(result.topic) || result.topic,
    });
  };

  // Derive complete score evaluation from session / Cloud Function response
  const scoreData = useMemo(() => {
    if (session?.score) {
      const results =
        Array.isArray(session.questionResults) &&
        session.questionResults.length > 0
          ? session.questionResults
          : Array.isArray(session.questionSnapshots) &&
              session.questionSnapshots.length > 0
            ? session.questionSnapshots
            : [];

      const questionMap = new Map((questions || []).map((q) => [q.id, q]));
      const detailedResults = results.map((r) =>
        normalizeSessionResultItem(r, questionMap.get(r.id))
      );

      const scoreObj =
        typeof session.score === 'object'
          ? session.score
          : { totalScore: session.score };

      let resolvedTopicBreakdown =
        scoreObj.byTopicBreakdown ??
        session.byTopicBreakdown ??
        scoreObj.byTopic ??
        null;

      if (
        (!resolvedTopicBreakdown ||
          Object.keys(resolvedTopicBreakdown).length === 0) &&
        detailedResults.length > 0
      ) {
        const derived = {};
        for (const r of detailedResults) {
          const tId = r.topic || 'unknown';
          if (!derived[tId]) {
            derived[tId] = {
              topic: tId,
              score: 0,
              maxScore: 0,
              totalCount: 0,
              correctCount: 0,
              percentage: 0,
            };
          }
          derived[tId].score += r.pointsAwarded || 0;
          derived[tId].maxScore += r.maxPoints || 1;
          derived[tId].totalCount += 1;
          if (r.isCorrect) derived[tId].correctCount += 1;
        }
        for (const entry of Object.values(derived)) {
          entry.percentage =
            entry.maxScore > 0
              ? Math.round((entry.score / entry.maxScore) * 100)
              : 0;
        }
        resolvedTopicBreakdown = derived;
      }

      return {
        ...scoreObj,
        totalScore: scoreObj.totalScore ?? session.totalScore ?? 0,
        part1Score: scoreObj.part1Score ?? session.part1Score ?? 0,
        part2Score: scoreObj.part2Score ?? session.part2Score ?? 0,
        maxPossibleScore:
          scoreObj.maxPossibleScore ?? session.maxPossibleScore ?? 50,
        percentage: scoreObj.percentage ?? session.percentage ?? 0,
        passed: Boolean(scoreObj.passed ?? session.passed),
        byTopicBreakdown: resolvedTopicBreakdown || {},
        detailedResults,
      };
    }

    return calculateExamScore(session, questions);
  }, [session, questions]);

  const {
    totalScore = 0,
    maxPossibleScore = 50,
    percentage = 0,
    passed = false,
    byTopicBreakdown = {},
    detailedResults = [],
  } = scoreData;

  // Question counts derived strictly from actual detailedResults
  const totalQuestions = detailedResults.length;
  const correctCount = detailedResults.filter((r) => r.isCorrect).length;
  const partialCount = detailedResults.filter(
    (r) => r.isPartiallyCorrect
  ).length;
  const unansweredCount = detailedResults.filter(
    (r) => !r.isCorrect && !r.isPartiallyCorrect && r.isUnanswered
  ).length;
  const incorrectCount = detailedResults.filter(
    (r) => !r.isCorrect && !r.isPartiallyCorrect && !r.isUnanswered
  ).length;

  const mistakeQuestionIds = useMemo(
    () =>
      detailedResults
        .filter((r) => !r.isCorrect && r.id)
        .map((r) => r.id),
    [detailedResults]
  );

  const canRetakeMistakes =
    mistakeQuestionIds.length > 0 &&
    (typeof onRetakeMistakes === 'function' ||
      (authContext?.user && testingContext?.sessionRepository));

  const handleRetakeMistakes = async () => {
    if (mistakeQuestionIds.length === 0 || isStartingRetake) return;
    setRetakeError(null);

    if (typeof onRetakeMistakes === 'function') {
      await onRetakeMistakes(mistakeQuestionIds);
      return;
    }

    const currentUser = authContext?.user;
    const sessionRepo = testingContext?.sessionRepository;
    const nowFn = testingContext?.now || Date.now;
    if (!currentUser || !sessionRepo) return;

    setIsStartingRetake(true);
    try {
      const userId = currentUser.id || currentUser.uid;
      const newSessionId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const retakeSession = createSession({
        id: newSessionId,
        userId,
        questionIds: mistakeQuestionIds.slice(0, 60),
        durationLimitSec: TEST_DURATION_SEC,
        now: nowFn,
      });

      await sessionRepo.startSession(retakeSession);
      navigate(`/test/${retakeSession.id}`);
    } catch (err) {
      setRetakeError(
        err instanceof Error
          ? err.message
          : 'Не удалось запустить работу над ошибками.'
      );
    } finally {
      setIsStartingRetake(false);
    }
  };

  // Filtered results
  const filteredResults = useMemo(() => {
    return detailedResults.filter((result) => {
      if (filter === 'mistakes') {
        return !result.isCorrect && !result.isPartiallyCorrect && !result.isUnanswered;
      }
      if (filter === 'unanswered') {
        return !result.isCorrect && !result.isPartiallyCorrect && result.isUnanswered;
      }
      if (filter === 'partial') {
        return result.isPartiallyCorrect;
      }
      if (filter === 'correct') {
        return result.isCorrect;
      }
      return true;
    });
  }, [detailedResults, filter]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleAll = () => {
    if (expandedIds.size === filteredResults.length) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(filteredResults.map((r) => r.id)));
    }
  };

  const topicEntries = useMemo(() => {
    return Object.values(byTopicBreakdown).sort(
      (a, b) => b.percentage - a.percentage
    );
  }, [byTopicBreakdown]);

  const lostPointsByTopic = useMemo(() => {
    return Object.values(byTopicBreakdown)
      .map((t) => ({
        ...t,
        lostPoints: Math.max(0, (t.maxScore || 0) - (t.score || 0)),
      }))
      .filter((t) => t.lostPoints > 0)
      .sort((a, b) => b.lostPoints - a.lostPoints);
  }, [byTopicBreakdown]);

  const previousDelta = useMemo(() => {
    if (!previousSession?.score || typeof previousSession.score.totalScore !== 'number') {
      return null;
    }
    return totalScore - previousSession.score.totalScore;
  }, [previousSession, totalScore]);

  const timeSummary = useMemo(() => {
    const wallSec =
      typeof session?.startedAt === 'number' &&
      typeof session?.finishedAt === 'number' &&
      session.finishedAt >= session.startedAt
        ? Math.round((session.finishedAt - session.startedAt) / 1000)
        : null;
    const activeSec =
      typeof session?.activeDurationSec === 'number' &&
      session.activeDurationSec >= 0
        ? session.activeDurationSec
        : null;

    const timedItems = detailedResults
      .map((r, idx) => ({
        id: r.id,
        number: idx + 1,
        topic: r.topic,
        timeSpentSec:
          typeof r.timeSpentSec === 'number'
            ? r.timeSpentSec
            : typeof session?.questionTimings?.[r.id] === 'number'
              ? session.questionTimings[r.id]
              : null,
      }))
      .filter((item) => typeof item.timeSpentSec === 'number');

    const avgPerQuestionSec =
      timedItems.length > 0
        ? Math.round(
            timedItems.reduce((acc, item) => acc + item.timeSpentSec, 0) /
              timedItems.length
          )
        : activeSec !== null && totalQuestions > 0
          ? Math.round(activeSec / totalQuestions)
          : wallSec !== null && totalQuestions > 0
            ? Math.round(wallSec / totalQuestions)
            : null;

    const slowest = [...timedItems]
      .sort((a, b) => b.timeSpentSec - a.timeSpentSec)
      .slice(0, 3);

    return {
      hasData: wallSec !== null || activeSec !== null || timedItems.length > 0,
      wallSec,
      activeSec,
      avgPerQuestionSec,
      slowest,
    };
  }, [session, detailedResults, totalQuestions]);

  const recommendations = useMemo(() => {
    const recs = [];
    if (lostPointsByTopic.length > 0) {
      const topLoss = lostPointsByTopic.slice(0, 3).map(
        (t) => `${getTopicLabel(t.topic) || t.topic} (−${t.lostPoints} б.)`
      );
      recs.push(`Повторите темы с наибольшими потерями: ${topLoss.join(', ')}.`);
    }
    if (unansweredCount > 0) {
      recs.push(
        `Осталось без ответа ${unansweredCount} заданий — следите за временем и оставляйте 5 минут на проверку отмеченных вопросов.`
      );
    }
    if (partialCount > 0) {
      recs.push(
        `В ${partialCount} заданиях наберён частичный балл — проверьте задания с множественным выбором и соответствием.`
      );
    }
    if (recs.length === 0 && totalQuestions > 0) {
      recs.push('Отличный результат! Переходите к тренировке новых вариантов для закрепления темпа.');
    }
    return recs;
  }, [lostPointsByTopic, unansweredCount, partialCount, totalQuestions]);

  const handleReportSubmit = async (questionId) => {
    const cleanReason = reportReason.trim();
    if (!cleanReason) return;
    if (typeof onReportQuestion === 'function') {
      await onReportQuestion({
        sessionId: session?.id || null,
        questionId,
        reason: cleanReason,
      });
      setActiveReportQid(null);
      setReportReason('');
      return;
    }
    const ok = await submitReport({
      sessionId: session?.id || null,
      questionId,
      reason: cleanReason,
    });
    if (ok) {
      setActiveReportQid(null);
      setReportReason('');
    }
  };

  return (
    <>
      <div
        className={`${styles.container} ${isExportOpen ? styles.exportModalOpen : ''}`}
      >
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <Link to="/" className={styles.homeLink} title="PrepByte Главная">
              <Logo variant="mark" size={24} />
            </Link>
            <span className={styles.headerTitle}>Результаты тестирования</span>
          </div>

          <div className={styles.headerRight}>
            <ThemeToggle showLabel={false} />
            <button
              type="button"
              className={styles.exportHeaderBtn}
              onClick={() => setIsExportOpen(true)}
              aria-label="Открыть официальный бланк и экспорт работы"
            >
              📄 Бланк ЕНТ / Экспорт
            </button>
            <button
              type="button"
              className={styles.tutorHeaderBtn}
              onClick={() => setIsTutorOpen(true)}
              aria-label="Открыть ИИ-тьютор"
            >
              🤖 ИИ-Тьютор
            </button>
            <Link to="/" className={styles.backHomeButton}>
              ← На главную
            </Link>
          </div>
        </header>

        <main className={styles.mainContent}>
          {/* Score Summary Card */}
          <section
            className={styles.summaryCard}
            aria-label="Итоги тестирования"
          >
            <div className={styles.summaryHeader}>
              <div className={styles.summaryScoreBlock}>
                <span className={styles.summaryLabel}>
                  Итоговый балл (ЕНТ Информатика)
                </span>
                <div className={styles.scoreValueRow}>
                  <span className={styles.scoreNumber}>{totalScore}</span>
                  <span className={styles.scoreMax}>/ {maxPossibleScore}</span>
                  <span className={styles.scorePercentage}>
                    ({percentage}%)
                  </span>
                  {previousDelta !== null ? (
                    <span className={styles.deltaBadge}>
                      {previousDelta > 0
                        ? `+${previousDelta} б. к прошлой`
                        : previousDelta < 0
                          ? `${previousDelta} б. к прошлой`
                          : 'Без изменений'}
                    </span>
                  ) : null}
                </div>
              </div>

              <div
                className={`${styles.statusBadge} ${
                  passed ? styles.statusPassed : styles.statusFailed
                }`}
              >
                <span aria-hidden="true">{passed ? '✓' : '✗'}</span>
                <span>{passed ? 'Тест сдан' : 'Пороговый балл не набран'}</span>
              </div>
            </div>

            <div className={styles.metricsGrid}>
              <div className={styles.metricItem}>
                <span className={styles.metricTitle}>Всего вопросов</span>
                <span className={styles.metricValue}>{totalQuestions}</span>
              </div>
              <div className={styles.metricItem}>
                <span className={styles.metricTitle}>Полный балл</span>
                <span className={styles.metricValue}>{correctCount}</span>
              </div>
              <div className={styles.metricItem}>
                <span className={styles.metricTitle}>Частичный балл</span>
                <span className={styles.metricValue}>{partialCount}</span>
              </div>
              <div className={styles.metricItem}>
                <span className={styles.metricTitle}>Ошибки</span>
                <span className={styles.metricValue}>{incorrectCount}</span>
              </div>
              <div className={styles.metricItem}>
                <span className={styles.metricTitle}>Пропущено</span>
                <span className={styles.metricValue}>{unansweredCount}</span>
              </div>
            </div>

            {canRetakeMistakes ? (
              <div className={styles.retakeBanner}>
                <div className={styles.exportBannerText}>
                  <span className={styles.exportBannerTitle}>
                    🔁 Работа над ошибками
                  </span>
                  <span className={styles.exportBannerDesc}>
                    Пройдите заново только задания с ошибками, частичным баллом и пропусками ({mistakeQuestionIds.length} шт.).
                  </span>
                </div>
                <button
                  type="button"
                  className={styles.retakeBtn}
                  onClick={handleRetakeMistakes}
                  disabled={isStartingRetake}
                >
                  {isStartingRetake
                    ? 'Запуск...'
                    : `Пройти ошибки заново (${mistakeQuestionIds.length})`}
                </button>
              </div>
            ) : null}

            {retakeError ? (
              <div className={styles.retakeError} role="alert">
                {retakeError}
              </div>
            ) : null}

            <div className={styles.exportBanner}>
              <div className={styles.exportBannerText}>
                <span className={styles.exportBannerTitle}>
                  📄 Бланк ответов ЕНТ (Белая страница) & Экспорт работы
                </span>
                <span className={styles.exportBannerDesc}>
                  Официальный протокол с разбором всех заданий (Часть 1:
                  1–30, Часть 2: 31–40). Доступна печать в PDF и выгрузка
                  автономного HTML-файла.
                </span>
              </div>
              <button
                type="button"
                className={styles.exportBannerBtn}
                onClick={() => setIsExportOpen(true)}
              >
                Открыть бланк и разбор →
              </button>
            </div>
          </section>

          {/* Time Analysis, Lost Points & Recommendations */}
          {(timeSummary.hasData || lostPointsByTopic.length > 0 || recommendations.length > 0) ? (
            <section
              className={styles.insightsGrid}
              aria-label="Анализ времени и рекомендации"
            >
              {timeSummary.hasData ? (
                <div className={styles.topicCard}>
                  <h2 className={styles.insightTitle}>Анализ времени</h2>
                  <div className={styles.insightRows}>
                    {timeSummary.wallSec !== null ? (
                      <div className={styles.insightRow}>
                        <span>Общее время экзамена</span>
                        <strong>{formatSecLabel(timeSummary.wallSec)}</strong>
                      </div>
                    ) : null}
                    {timeSummary.activeSec !== null ? (
                      <div className={styles.insightRow}>
                        <span>Активное время</span>
                        <strong>{formatSecLabel(timeSummary.activeSec)}</strong>
                      </div>
                    ) : null}
                    {timeSummary.avgPerQuestionSec !== null ? (
                      <div className={styles.insightRow}>
                        <span>Среднее на вопрос</span>
                        <strong>{formatSecLabel(timeSummary.avgPerQuestionSec)}</strong>
                      </div>
                    ) : null}
                    {timeSummary.slowest.length > 0 ? (
                      <div className={styles.insightRow}>
                        <span>Дольше всего</span>
                        <strong>
                          {timeSummary.slowest
                            .map((s) => `#${s.number} (${formatSecLabel(s.timeSpentSec)})`)
                            .join(', ')}
                        </strong>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {lostPointsByTopic.length > 0 ? (
                <div className={styles.topicCard}>
                  <h2 className={styles.insightTitle}>Потерянные баллы по темам</h2>
                  <div className={styles.insightRows}>
                    {lostPointsByTopic.slice(0, 4).map((item) => (
                      <div key={item.topic} className={styles.insightRow}>
                        <span>{getTopicLabel(item.topic) || item.topic}</span>
                        <strong>−{item.lostPoints} б.</strong>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className={styles.topicCard}>
                <h2 className={styles.insightTitle}>Рекомендации</h2>
                <ul className={styles.recList}>
                  {recommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
                <Link to="/practice" className={styles.reportButton}>
                  Открыть работу над ошибками →
                </Link>
              </div>
            </section>
          ) : null}

          {/* Topic Breakdown Section */}
          {topicEntries.length > 0 ? (
            <section
              className={styles.section}
              aria-label="Распределение баллов по темам"
            >
              <h2 className={styles.sectionHeading}>Результаты по темам</h2>

              <div className={styles.topicsGrid}>
                {topicEntries.map((topicData) => {
                  const label =
                    getTopicLabel(topicData.topic) || topicData.topic;
                  const isStrong = topicData.percentage >= 75;
                  const isWeak = topicData.percentage < 50;

                  return (
                    <div key={topicData.topic} className={styles.topicCard}>
                      <div className={styles.topicCardHeader}>
                        <h3 className={styles.topicName}>{label}</h3>
                        <span className={styles.topicScoreBadge}>
                          {topicData.score} / {topicData.maxScore} б.
                        </span>
                      </div>

                      <div className={styles.progressBarTrack}>
                        <div
                          className={styles.progressBarFill}
                          style={{ width: `${topicData.percentage}%` }}
                        />
                      </div>

                      <div className={styles.topicFooter}>
                        <span>
                          {topicData.correctCount} из {topicData.totalQuestions}{' '}
                          верно
                        </span>
                        <span
                          className={`${styles.topicPerformanceTag} ${
                            isStrong
                              ? styles.strongTopic
                              : isWeak
                                ? styles.weakTopic
                                : ''
                          }`}
                        >
                          {topicData.percentage}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Detailed Question Review */}
          <section
            className={styles.section}
            aria-label="Подробный разбор заданий"
          >
            <div className={styles.sectionHeading}>
              <span>Разбор заданий</span>
              <button
                type="button"
                onClick={toggleAll}
                className={styles.filterButton}
              >
                {expandedIds.size === filteredResults.length
                  ? 'Свернуть все'
                  : 'Развернуть все'}
              </button>
            </div>

            <div className={styles.filterBar} role="tablist">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`${styles.filterButton} ${
                  filter === 'all' ? styles.filterButtonActive : ''
                }`}
              >
                Все ({totalQuestions})
              </button>
              <button
                type="button"
                onClick={() => setFilter('mistakes')}
                className={`${styles.filterButton} ${
                  filter === 'mistakes' ? styles.filterButtonActive : ''
                }`}
              >
                Ошибки ({incorrectCount})
              </button>
              {partialCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setFilter('partial')}
                  className={`${styles.filterButton} ${
                    filter === 'partial' ? styles.filterButtonActive : ''
                  }`}
                >
                  Частично ({partialCount})
                </button>
              ) : null}
              {unansweredCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setFilter('unanswered')}
                  className={`${styles.filterButton} ${
                    filter === 'unanswered' ? styles.filterButtonActive : ''
                  }`}
                >
                  Пропущено ({unansweredCount})
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setFilter('correct')}
                className={`${styles.filterButton} ${
                  filter === 'correct' ? styles.filterButtonActive : ''
                }`}
              >
                Верно ({correctCount})
              </button>
            </div>

            <div className={styles.questionList}>
              {filteredResults.map((result, idx) => {
                const isExpanded =
                  expandedIds.has(result.id) ||
                  (!result.isCorrect && !result.isPartiallyCorrect);
                const pointsClass = result.isCorrect
                  ? styles.pointsFull
                  : result.isPartiallyCorrect
                    ? styles.pointsPartial
                    : styles.pointsZero;

                const pointsText = result.isCorrect
                  ? `+${result.pointsAwarded} / ${result.maxPoints} б.`
                  : result.isPartiallyCorrect
                    ? `+${result.pointsAwarded} / ${result.maxPoints} б.`
                    : `0 / ${result.maxPoints} б.`;

                const topicTitle = getTopicLabel(result.topic) || result.topic;
                const displayNumber =
                  detailedResults.indexOf(result) >= 0
                    ? detailedResults.indexOf(result) + 1
                    : idx + 1;

                const isMatchingResult =
                  result.isMatching &&
                  Array.isArray(result.pairResults) &&
                  result.pairResults.length > 0 &&
                  result.matching;

                return (
                  <article key={result.id} className={styles.reviewCard}>
                    <button
                      type="button"
                      onClick={() => toggleExpand(result.id)}
                      className={styles.reviewCardHeader}
                      aria-expanded={isExpanded}
                    >
                      <div className={styles.reviewHeaderLeft}>
                        <span className={styles.questionNumber}>
                          #{displayNumber}
                        </span>
                        <span className={styles.reviewTopicBadge}>
                          {topicTitle}
                        </span>
                      </div>

                      <div className={styles.reviewHeaderRight}>
                        {typeof result.timeSpentSec === 'number' ||
                        typeof session?.questionTimings?.[result.id] === 'number' ? (
                          <span className={styles.questionTimeBadge}>
                            ⏱{' '}
                            {formatSecLabel(
                              result.timeSpentSec ??
                                session?.questionTimings?.[result.id]
                            )}
                          </span>
                        ) : null}
                        <span
                          className={`${styles.pointsBadge} ${pointsClass}`}
                        >
                          {pointsText}
                        </span>
                        <span
                          className={`${styles.expandIcon} ${
                            isExpanded ? styles.expandIconOpen : ''
                          }`}
                          aria-hidden="true"
                        >
                          ▼
                        </span>
                      </div>
                    </button>

                    {isExpanded ? (
                      <div className={styles.reviewCardBody}>
                        <QuestionContent
                          text={result.questionText}
                          contextText={result.contextText}
                          contextTitle={result.contextTitle}
                        />

                        {isMatchingResult ? (
                          <div className={styles.optionsSection}>
                            <h4 className={styles.optionsTitle}>
                              Соответствия (по парам)
                            </h4>
                            <div className={styles.matchingPairsReview}>
                              {result.pairResults.map((pair) => {
                                const userRightText =
                                  typeof pair.userChoice === 'number' &&
                                  result.matching.right?.[pair.userChoice]
                                    ? `${pair.userChoice + 1}) ${result.matching.right[pair.userChoice]}`
                                    : 'Не выбрано';
                                const correctRightText =
                                  typeof pair.correctChoice === 'number' &&
                                  result.matching.right?.[pair.correctChoice]
                                    ? `${pair.correctChoice + 1}) ${result.matching.right[pair.correctChoice]}`
                                    : '—';

                                const pairClass = pair.isMatch
                                  ? `${styles.optionItem} ${styles.optionSelectedCorrect}`
                                  : pair.userChoice === null
                                    ? `${styles.optionItem} ${styles.optionMissedCorrect}`
                                    : `${styles.optionItem} ${styles.optionSelectedIncorrect}`;

                                return (
                                  <div key={pair.index} className={pairClass}>
                                    <div className={styles.pairReviewContent}>
                                      <div className={styles.pairLeftHeader}>
                                        <span className={styles.optionLetter}>
                                          {pair.label})
                                        </span>
                                        <span className={styles.optionText}>
                                          <InlineEducationalText text={pair.leftText} />
                                        </span>
                                      </div>
                                      <div className={styles.pairAnswerComparison}>
                                        <span>
                                          <strong>Ваш выбор:</strong>{' '}
                                          <InlineEducationalText text={userRightText} />
                                        </span>
                                        {!pair.isMatch ? (
                                          <span>
                                            <strong>Правильно:</strong>{' '}
                                            <InlineEducationalText text={correctRightText} />
                                          </span>
                                        ) : null}
                                      </div>
                                    </div>
                                    <div className={styles.optionTags}>
                                      {pair.isMatch ? (
                                        <span className={styles.tagCorrect}>
                                          ✓ Совпало
                                        </span>
                                      ) : pair.userChoice === null ? (
                                        <span className={styles.tagMissed}>
                                          ★ Пропущено
                                        </span>
                                      ) : (
                                        <span className={styles.tagUserMistake}>
                                          ✗ Ошибка
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <div className={styles.optionsSection}>
                            <h4 className={styles.optionsTitle}>
                              {result.isMultipleChoice
                                ? 'Варианты ответов (множественный выбор)'
                                : 'Варианты ответов'}
                            </h4>

                            {result.options.map((option, optIdx) => {
                              const isUserSelected =
                                Array.isArray(result.userAnswers) &&
                                result.userAnswers.includes(optIdx);
                              const isCorrectOption =
                                Array.isArray(result.correctAnswers) &&
                                result.correctAnswers.includes(optIdx);

                              let optionStyle = styles.optionItem;
                              if (isUserSelected && isCorrectOption) {
                                optionStyle = `${styles.optionItem} ${styles.optionSelectedCorrect}`;
                              } else if (isUserSelected && !isCorrectOption) {
                                optionStyle = `${styles.optionItem} ${styles.optionSelectedIncorrect}`;
                              } else if (!isUserSelected && isCorrectOption) {
                                optionStyle = `${styles.optionItem} ${styles.optionMissedCorrect}`;
                              }

                              return (
                                <div key={optIdx} className={optionStyle}>
                                  <div className={styles.optionLeft}>
                                    <span className={styles.optionLetter}>
                                      {OPTION_LETTERS[optIdx] || optIdx + 1}.
                                    </span>
                                    <span className={styles.optionText}>
                                      <InlineEducationalText text={option} />
                                    </span>
                                  </div>

                                  <div className={styles.optionTags}>
                                    {isUserSelected && isCorrectOption ? (
                                      <span className={styles.tagCorrect}>
                                        ✓ Ваш верный ответ
                                      </span>
                                    ) : null}
                                    {isUserSelected && !isCorrectOption ? (
                                      <span className={styles.tagUserMistake}>
                                        ✗ Ваш ошибочный выбор
                                      </span>
                                    ) : null}
                                    {!isUserSelected && isCorrectOption ? (
                                      <span className={styles.tagMissed}>
                                        ★ Правильный ответ
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {result.explanation ? (
                          <div className={styles.explanationBox}>
                            <h4 className={styles.explanationTitle}>
                              Пояснение к решению
                            </h4>
                            <div className={styles.explanationText}>
                              <QuestionContent text={result.explanation} />
                            </div>
                          </div>
                        ) : null}

                        <div className={styles.tutorActionRow}>
                          <button
                            type="button"
                            className={styles.tutorHelpButton}
                            onClick={() => handleAskTutor(result)}
                            aria-label={`Разобрать задание #${displayNumber} с ИИ-тьютором`}
                          >
                            <span aria-hidden="true">🤖</span>
                            <span>Разобрать ошибку с ИИ-тьютором</span>
                          </button>
                          <button
                            type="button"
                            className={styles.reportButton}
                            disabled={reportedIds.has(result.id)}
                            onClick={() => {
                              setActiveReportQid((prev) =>
                                prev === result.id ? null : result.id
                              );
                              setReportReason('');
                            }}
                          >
                            {reportedIds.has(result.id)
                              ? '✓ Сообщение отправлено'
                              : 'Сообщить об ошибке в задании'}
                          </button>
                        </div>

                        {activeReportQid === result.id ? (
                          <div className={styles.reportBox}>
                            <label
                              htmlFor={`report-${result.id}`}
                              className={styles.reportLabel}
                            >
                              Опишите неточность в условии или ключе ответа:
                            </label>
                            <textarea
                              id={`report-${result.id}`}
                              rows={2}
                              className={styles.reportTextarea}
                              value={reportReason}
                              onChange={(e) => setReportReason(e.target.value)}
                              placeholder="Например: опечатка в условии или неверный вариант..."
                            />
                            {reportError ? (
                              <span className={styles.retakeError}>
                                {reportError}
                              </span>
                            ) : null}
                            <div className={styles.reportActions}>
                              <button
                                type="button"
                                className={styles.filterButton}
                                onClick={() => setActiveReportQid(null)}
                              >
                                Отмена
                              </button>
                              <button
                                type="button"
                                className={styles.retakeBtn}
                                disabled={
                                  !reportReason.trim() ||
                                  submittingId === result.id
                                }
                                onClick={() => handleReportSubmit(result.id)}
                              >
                                {submittingId === result.id
                                  ? 'Отправка...'
                                  : 'Отправить'}
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        </main>
      </div>

      <TutorDrawer
        isOpen={isTutorOpen}
        onClose={() => setIsTutorOpen(false)}
        chatHook={tutorChat}
      />

      {isExportOpen ? (
        <Suspense fallback={null}>
          <TestWorkExportView
            session={session}
            questions={questions}
            scoreData={scoreData}
            onClose={() => setIsExportOpen(false)}
          />
        </Suspense>
      ) : null}
    </>
  );
}
