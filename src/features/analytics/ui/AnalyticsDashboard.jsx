import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '@shared/ui/Logo/Logo';
import { ThemeToggle } from '@shared/theme';
import { getTopicLabel } from '@features/question-bank';
import { computeScoreTimeline } from '../domain/scoreTimelineCalculator';
import { useStudentAnalytics } from '../hooks/useStudentAnalytics';
import { StreakFlame } from './StreakFlame';
import styles from './AnalyticsDashboard.module.css';

const EMPTY_ARRAY = [];

function buildFilteredTimeline({
  sessions,
  rawTimeline,
  timelineRange,
  referenceTime,
}) {
  if (Array.isArray(sessions) && sessions.length > 0) {
    return computeScoreTimeline(sessions, {
      range: timelineRange,
      limit: 30,
      referenceTime,
    });
  }
  if (timelineRange === 'all') {
    return rawTimeline;
  }
  const daysMap = { '7d': 7, '30d': 30, '90d': 90 };
  const days = daysMap[timelineRange];
  if (!days) return rawTimeline;
  const cutoff = referenceTime - days * 24 * 60 * 60 * 1000;
  return rawTimeline.filter(
    (item) => typeof item.timestamp !== 'number' || item.timestamp >= cutoff
  );
}

function buildFilteredAttempts({
  recentAttempts,
  historyStatusFilter,
  historySort,
}) {
  const base = recentAttempts.filter((a) => {
    if (historyStatusFilter === 'all') return true;
    return a.status === historyStatusFilter;
  });
  return [...base].sort((a, b) => {
    if (historySort === 'date-asc') {
      return (a.startedAt || 0) - (b.startedAt || 0);
    }
    if (historySort === 'score-desc') {
      return (b.score?.totalScore ?? -1) - (a.score?.totalScore ?? -1);
    }
    if (historySort === 'score-asc') {
      return (a.score?.totalScore ?? 999) - (b.score?.totalScore ?? 999);
    }
    return (b.startedAt || 0) - (a.startedAt || 0);
  });
}

function formatDate(timestamp) {
  if (!timestamp) return '—';
  const d = new Date(timestamp);
  return d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDurationSec(totalSec) {
  if (typeof totalSec !== 'number' || Number.isNaN(totalSec) || totalSec < 0) {
    return '—';
  }
  const mins = Math.floor(totalSec / 60);
  const secs = Math.round(totalSec % 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs} ч ${remMins} мин`;
  }
  return `${mins} мин ${secs} сек`;
}

function formatDuration(startedAt, finishedAt, activeDurationSec = null) {
  if (typeof activeDurationSec === 'number' && activeDurationSec > 0) {
    return formatDurationSec(activeDurationSec);
  }
  if (!startedAt || !finishedAt) return '';
  const diffSec = Math.max(0, Math.round((finishedAt - startedAt) / 1000));
  return formatDurationSec(diffSec);
}

export function AnalyticsDashboard({ hook = useStudentAnalytics }) {
  const { analytics, sessions, isLoading, error, refetch } = hook();
  const [topicFilter, setTopicFilter] = useState('all'); // 'all' | 'strong' | 'growth' | 'insufficient'
  const [timelineRange, setTimelineRange] = useState('all'); // '7d' | '30d' | '90d' | 'all'
  const [selectedPointId, setSelectedPointId] = useState(null);
  const [historyStatusFilter, setHistoryStatusFilter] = useState('all'); // 'all' | 'completed' | 'in_progress' | 'abandoned'
  const [historySort, setHistorySort] = useState('date-desc'); // 'date-desc' | 'date-asc' | 'score-desc' | 'score-asc'
  const [referenceTime] = useState(() => Date.now());

  const kpis = analytics?.kpis || {};
  const extendedKpis = analytics?.extendedKpis || null;
  const topicMastery = analytics?.topicMastery || {
    allTopics: EMPTY_ARRAY,
    strongTopics: EMPTY_ARRAY,
    growthTopics: EMPTY_ARRAY,
  };
  const rawTimeline = analytics?.scoreTimeline || EMPTY_ARRAY;
  const taskTypeAnalytics = analytics?.taskTypeAnalytics || null;
  const timeAnalytics = analytics?.timeAnalytics || null;
  const recentAttempts = analytics?.recentAttempts || EMPTY_ARRAY;
  const hasAttempts = Boolean(analytics?.hasAttempts);

  const filteredTimeline = buildFilteredTimeline({
    sessions,
    rawTimeline,
    timelineRange,
    referenceTime,
  });

  const activeTimelinePoint =
    filteredTimeline.length === 0
      ? null
      : filteredTimeline.find((item) => item.id === selectedPointId) ||
        filteredTimeline[filteredTimeline.length - 1];

  const filteredAttempts = buildFilteredAttempts({
    recentAttempts,
    historyStatusFilter,
    historySort,
  });

  if (isLoading) {
    return (
      <div className={styles.container}>
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <Link to="/" className={styles.homeLink} title="PrepByte Главная">
              <Logo variant="mark" size={24} />
            </Link>
            <span className={styles.headerTitle}>Аналитика</span>
          </div>
        </header>

        <div className={styles.statusCard}>
          <Logo variant="mark" size={32} />
          <h2 className={styles.statusTitle}>Загрузка аналитики...</h2>
          <p className={styles.statusDescription}>
            Сбор истории попыток и вычисление статистики мастерства.
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.container}>
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <Link to="/" className={styles.homeLink} title="PrepByte Главная">
              <Logo variant="mark" size={24} />
            </Link>
            <span className={styles.headerTitle}>Аналитика</span>
          </div>
        </header>

        <div className={styles.statusCard}>
          <h2 className={styles.statusTitle}>Ошибка загрузки</h2>
          <p className={styles.statusDescription}>{error}</p>
          <button
            type="button"
            onClick={refetch}
            className={styles.primaryButton}
          >
            Повторить попытку
          </button>
        </div>
      </div>
    );
  }

  const ext = extendedKpis || {};
  const avgMaxScore = ext.averageMaxScore > 0 ? ext.averageMaxScore : 50;
  const topMaxScore = ext.topScoreMax > 0 ? ext.topScoreMax : 50;
  const latestScore = ext.latestScore ?? null;
  const latestMaxScore = ext.latestMaxScore ?? 50;
  const latestDelta = ext.latestDelta ?? null;
  const avgPct = ext.averagePercentage ?? null;
  const avgDurationSec = ext.averageDurationSec ?? null;
  const totalDurationSec = ext.totalDurationSec ?? 0;

  const insufficientTopics =
    topicMastery.insufficientDataTopics ||
    topicMastery.allTopics.filter((t) => t.hasEnoughData === false);

  // Filtered topics
  let displayedTopics = topicMastery.allTopics;
  if (topicFilter === 'strong') {
    displayedTopics = topicMastery.strongTopics;
  } else if (topicFilter === 'growth') {
    displayedTopics = topicMastery.growthTopics;
  } else if (topicFilter === 'insufficient') {
    displayedTopics = insufficientTopics;
  }

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <Link to="/" className={styles.homeLink} title="PrepByte Главная">
            <Logo variant="full" size={24} />
          </Link>
          <span className={styles.headerTitle}>Учебный дашборд</span>
        </div>

        <div className={styles.headerRight}>
          <ThemeToggle showLabel={false} />
          <Link
            to="/practice"
            className={`${styles.navLink} ${styles.desktopOnlyNavLink}`}
          >
            Работа над ошибками
          </Link>
          <Link to="/" className={styles.navLink}>
            ← К тестированию
          </Link>
        </div>
      </header>

      <main className={styles.mainContent}>
        <div className={styles.titleArea}>
          <h1 className={styles.pageTitle}>Аналитика подготовки</h1>
          <p className={styles.pageSubtitle}>
            Индивидуальные метрики прогресса, профилирование сильных тем и
            динамика баллов.
          </p>
        </div>

        {!hasAttempts ? (
          <div className={styles.statusCard} aria-label="Нет пройденных тестов">
            <Logo variant="mark" size={36} />
            <h2 className={styles.statusTitle}>Пока нет пройденных тестов</h2>
            <p className={styles.statusDescription}>
              Пройдите пробный вариант ЕНТ по информатике, чтобы сформировать
              карту знаний и отслеживать динамику подготовки.
            </p>
            <Link to="/" className={styles.primaryButton}>
              Начать первый тест →
            </Link>
          </div>
        ) : (
          <>
            {/* KPI Cards Grid */}
            <section aria-label="Ключевые показатели">
              <div className={styles.kpiGrid}>
                <div className={styles.kpiCard}>
                  <div className={styles.kpiHeader}>
                    <span className={styles.kpiLabel}>Всего тестов</span>
                  </div>
                  <div className={styles.kpiValueRow}>
                    <span className={styles.kpiValue}>{kpis.totalTests}</span>
                  </div>
                  <p className={styles.kpiDescription}>
                    Завершено: {kpis.completedTests} из {kpis.totalTests}
                  </p>
                </div>

                <div className={styles.kpiCard}>
                  <div className={styles.kpiHeader}>
                    <span className={styles.kpiLabel}>Средний балл</span>
                  </div>
                  <div className={styles.kpiValueRow}>
                    <span className={styles.kpiValue}>{kpis.averageScore}</span>
                    <span className={styles.kpiSubValue}>
                      / {avgMaxScore}
                    </span>
                  </div>
                  <p className={styles.kpiDescription}>
                    {avgPct !== null
                      ? `Средний результат: ${avgPct}%`
                      : 'По реальной шкале попыток'}
                  </p>
                </div>

                <div className={styles.kpiCard}>
                  <div className={styles.kpiHeader}>
                    <span className={styles.kpiLabel}>Лучший результат</span>
                  </div>
                  <div className={styles.kpiValueRow}>
                    <span className={styles.kpiValue}>{kpis.topScore}</span>
                    <span className={styles.kpiSubValue}>
                      / {topMaxScore}
                    </span>
                  </div>
                  <p className={styles.kpiDescription}>
                    Максимальный зафиксированный балл
                  </p>
                </div>

                {latestScore !== null ? (
                  <div className={styles.kpiCard}>
                    <div className={styles.kpiHeader}>
                      <span className={styles.kpiLabel}>Последний пробник</span>
                    </div>
                    <div className={styles.kpiValueRow}>
                      <span className={styles.kpiValue}>{latestScore}</span>
                      <span className={styles.kpiSubValue}>
                        / {latestMaxScore}
                      </span>
                    </div>
                    <p className={styles.kpiDescription}>
                      {latestDelta !== null
                        ? `Изменение: ${latestDelta > 0 ? `+${latestDelta}` : latestDelta} б.`
                        : 'Первая завершённая попытка'}
                    </p>
                  </div>
                ) : null}

                {avgDurationSec !== null ? (
                  <div className={styles.kpiCard}>
                    <div className={styles.kpiHeader}>
                      <span className={styles.kpiLabel}>Среднее время</span>
                    </div>
                    <div className={styles.kpiValueRow}>
                      <span className={styles.kpiValueSmall}>
                        {formatDurationSec(avgDurationSec)}
                      </span>
                    </div>
                    <p className={styles.kpiDescription}>
                      Всего: {formatDurationSec(totalDurationSec)}
                    </p>
                  </div>
                ) : null}

                <div className={styles.kpiCard}>
                  <div className={styles.kpiHeader}>
                    <span className={styles.kpiLabel}>Завершаемость</span>
                  </div>
                  <div className={styles.kpiValueRow}>
                    <span className={styles.kpiValue}>
                      {kpis.completionRate}%
                    </span>
                  </div>
                  <p className={styles.kpiDescription}>
                    Доведенных до финиша тестов
                  </p>
                </div>

                <div
                  className={`${styles.kpiCard} ${styles.streakCard} ${
                    kpis.studyStreak > 0 ? styles.streakCardActive : ''
                  }`}
                >
                  <div className={styles.kpiHeader}>
                    <span className={styles.kpiLabel}>Ударный режим</span>
                    <StreakFlame streak={kpis.studyStreak} />
                  </div>
                  <div className={styles.kpiValueRow}>
                    <span className={styles.kpiValue}>{kpis.studyStreak}</span>
                    <span className={styles.kpiSubValue}>дн.</span>
                  </div>
                  <p className={styles.kpiDescription}>
                    Дней непрерывной подготовки
                  </p>
                </div>
              </div>
            </section>

            {/* Score Timeline Trend */}
            {rawTimeline.length > 0 ? (
              <section
                className={styles.section}
                aria-label="Динамика результатов"
              >
                <div className={styles.sectionHeader}>
                  <h2 className={styles.sectionTitle}>Динамика баллов</h2>
                  <div className={styles.filterBar} role="tablist" aria-label="Период графика">
                    {[
                      { id: '7d', label: '7 дней' },
                      { id: '30d', label: '30 дней' },
                      { id: '90d', label: '90 дней' },
                      { id: 'all', label: 'Всё время' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTimelineRange(opt.id)}
                        className={`${styles.filterButton} ${
                          timelineRange === opt.id ? styles.filterButtonActive : ''
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.timelineCard}>
                  {filteredTimeline.length > 0 ? (
                    <>
                      <div className={styles.timelineBars}>
                        {filteredTimeline.map((item) => {
                          const heightPercent = Math.max(
                            8,
                            Math.min(100, item.percentage)
                          );
                          const isSelected = activeTimelinePoint?.id === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setSelectedPointId(item.id)}
                              className={`${styles.timelineColumn} ${
                                isSelected ? styles.timelineColumnActive : ''
                              }`}
                              aria-label={`${item.formattedDate}: ${item.score} из ${item.maxScore}`}
                            >
                              <span className={styles.timelineBarScore}>
                                {item.score}
                              </span>
                              <div className={styles.timelineBarTrack}>
                                <div
                                  className={styles.timelineBarFill}
                                  style={{ height: `${heightPercent}%` }}
                                />
                              </div>
                              <span className={styles.timelineBarDate}>
                                {item.formattedDate}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {activeTimelinePoint ? (
                        <div className={styles.timelineDetailsBar}>
                          <span>
                            <strong>Дата:</strong>{' '}
                            {activeTimelinePoint.fullDateLabel ||
                              activeTimelinePoint.formattedDate}
                          </span>
                          <span>
                            <strong>Результат:</strong>{' '}
                            {activeTimelinePoint.score} /{' '}
                            {activeTimelinePoint.maxScore} (
                            {activeTimelinePoint.percentage}%)
                          </span>
                          <span>
                            <strong>Время:</strong>{' '}
                            {formatDurationSec(
                              activeTimelinePoint.activeDurationSec ??
                                activeTimelinePoint.durationSec
                            )}
                          </span>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <p className={styles.statusDescription}>
                      За выбранный период нет завершённых пробников.
                    </p>
                  )}
                </div>
              </section>
            ) : null}

            {/* Topic Mastery Section */}
            <section className={styles.section} aria-label="Освоение тем ЕНТ">
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Освоение профильных тем</h2>

                <div className={styles.filterBar} role="tablist">
                  <button
                    type="button"
                    onClick={() => setTopicFilter('all')}
                    className={`${styles.filterButton} ${
                      topicFilter === 'all' ? styles.filterButtonActive : ''
                    }`}
                  >
                    Все темы ({topicMastery.allTopics.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopicFilter('strong')}
                    className={`${styles.filterButton} ${
                      topicFilter === 'strong' ? styles.filterButtonActive : ''
                    }`}
                  >
                    Сильные темы ({topicMastery.strongTopics.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopicFilter('growth')}
                    className={`${styles.filterButton} ${
                      topicFilter === 'growth' ? styles.filterButtonActive : ''
                    }`}
                  >
                    Зоны роста ({topicMastery.growthTopics.length})
                  </button>
                  {insufficientTopics.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setTopicFilter('insufficient')}
                      className={`${styles.filterButton} ${
                        topicFilter === 'insufficient'
                          ? styles.filterButtonActive
                          : ''
                      }`}
                    >
                      Мало данных ({insufficientTopics.length})
                    </button>
                  ) : null}
                </div>
              </div>

              <div className={styles.topicsGrid}>
                {displayedTopics.map((topic) => {
                  const hasCounts = typeof topic.correctCount === 'number';
                  const hasEnough = topic.hasEnoughData !== false;
                  return (
                    <div key={topic.id} className={styles.topicCard}>
                      <div className={styles.topicCardHeader}>
                        <h3 className={styles.topicName}>{topic.label}</h3>
                        <span className={styles.topicScore}>
                          {topic.score} / {topic.maxScore} б.
                        </span>
                      </div>

                      <div className={styles.progressBarTrack}>
                        <div
                          className={`${styles.progressBarFill} ${
                            !hasEnough
                              ? styles.progressBarFillNeutral
                              : topic.isStrong
                                ? styles.progressBarFillStrong
                                : styles.progressBarFillGrowth
                          }`}
                          style={{ width: `${topic.percentage}%` }}
                        />
                      </div>

                      {hasCounts ? (
                        <div className={styles.topicBreakdownLine}>
                          <span>✓ {topic.correctCount}</span>
                          <span>◐ {topic.partialCount || 0}</span>
                          <span>✗ {(topic.incorrectCount || 0) + (topic.unansweredCount || 0)}</span>
                          {typeof topic.avgTimeSec === 'number' ? (
                            <span>⏱ {topic.avgTimeSec} с/вопр</span>
                          ) : null}
                          {typeof topic.trendDelta === 'number' ? (
                            <span>
                              {topic.trendDelta > 0
                                ? `↑ +${topic.trendDelta}%`
                                : topic.trendDelta < 0
                                  ? `↓ ${topic.trendDelta}%`
                                  : '→ 0%'}
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      <div className={styles.topicFooter}>
                        <span>Вопросов решено: {topic.questionsAttempted}</span>
                        <span
                          className={`${styles.topicTag} ${
                            !hasEnough
                              ? styles.tagNeutral
                              : topic.isStrong
                                ? styles.tagStrong
                                : styles.tagGrowth
                          }`}
                        >
                          {!hasEnough
                            ? `Недостаточно данных (${topic.questionsAttempted})`
                            : `${topic.isStrong ? 'Сильная тема' : 'Зона роста'} (${topic.percentage}%)`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Task Type Analytics */}
            {taskTypeAnalytics?.hasData ? (
              <section className={styles.section} aria-label="Аналитика по типам заданий">
                <div className={styles.sectionHeader}>
                  <h2 className={styles.sectionTitle}>Аналитика по типам заданий</h2>
                  {taskTypeAnalytics.highestLossType ? (
                    <span className={styles.kpiLabel}>
                      Больше всего потерь:{' '}
                      {taskTypeAnalytics.highestLossType.label} (−
                      {taskTypeAnalytics.highestLossType.lostPoints} б.)
                    </span>
                  ) : null}
                </div>

                <div className={styles.topicsGrid}>
                  {taskTypeAnalytics.byType
                    .filter((t) => t.totalQuestions > 0)
                    .map((typeItem) => (
                      <div key={typeItem.id} className={styles.topicCard}>
                        <div className={styles.topicCardHeader}>
                          <h3 className={styles.topicName}>{typeItem.label}</h3>
                          <span className={styles.topicScore}>
                            {typeItem.earnedPoints} / {typeItem.maxPoints} б.
                          </span>
                        </div>
                        <div className={styles.progressBarTrack}>
                          <div
                            className={`${styles.progressBarFill} ${
                              typeItem.percentage >= 75
                                ? styles.progressBarFillStrong
                                : styles.progressBarFillGrowth
                            }`}
                            style={{ width: `${typeItem.percentage}%` }}
                          />
                        </div>
                        <div className={styles.topicFooter}>
                          <span>
                            Заданий: {typeItem.totalQuestions} • Потеряно:{' '}
                            {typeItem.lostPoints} б.
                          </span>
                          <span>{typeItem.percentage}%</span>
                        </div>
                      </div>
                    ))}
                </div>
              </section>
            ) : null}

            {/* Time Analytics */}
            {timeAnalytics ? (
              <section className={styles.section} aria-label="Аналитика времени">
                <div className={styles.sectionHeader}>
                  <h2 className={styles.sectionTitle}>Аналитика времени</h2>
                  {timeAnalytics.avgTimePerQuestionSec !== null ? (
                    <span className={styles.kpiLabel}>
                      Среднее на вопрос: {timeAnalytics.avgTimePerQuestionSec}{' '}
                      сек
                    </span>
                  ) : null}
                </div>

                {timeAnalytics.hasQuestionTimings || timeAnalytics.hasDurationData ? (
                  <div className={styles.topicsGrid}>
                    {timeAnalytics.hasQuestionTimings ? (
                      <div className={styles.topicCard}>
                        <h3 className={styles.topicName}>
                          Трудозатратные темы
                        </h3>
                        <ul className={styles.timeList}>
                          {timeAnalytics.mostTimeConsumingTopics.map((item) => (
                            <li key={item.topic} className={styles.timeRow}>
                              <span>
                                {getTopicLabel(item.topic) || item.topic}
                              </span>
                              <strong>{item.avgSec} с/вопр</strong>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {timeAnalytics.attemptTimeComparison.length > 0 ? (
                      <div className={styles.topicCard}>
                        <h3 className={styles.topicName}>
                          Сравнение времени по попыткам
                        </h3>
                        <ul className={styles.timeList}>
                          {timeAnalytics.attemptTimeComparison
                            .slice(-5)
                            .reverse()
                            .map((att) => (
                              <li key={att.id} className={styles.timeRow}>
                                <span>{att.formattedDate}</span>
                                <strong>
                                  {att.activeDurationSec !== null
                                    ? `Активно: ${formatDurationSec(att.activeDurationSec)}`
                                    : formatDurationSec(att.wallDurationSec)}
                                </strong>
                              </li>
                            ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className={styles.topicCard}>
                    <p className={styles.statusDescription}>
                      Для исторических попыток подробные данные по времени на
                      вопросы отсутствуют.
                    </p>
                  </div>
                )}
              </section>
            ) : null}

            {/* Recent Attempts History */}
            <section className={styles.section} aria-label="История попыток">
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>История попыток</h2>
                <div className={styles.historyControls}>
                  <select
                    aria-label="Фильтр статуса попыток"
                    value={historyStatusFilter}
                    onChange={(e) => setHistoryStatusFilter(e.target.value)}
                    className={styles.historySelect}
                  >
                    <option value="all">Все ({recentAttempts.length})</option>
                    <option value="completed">Завершённые</option>
                    <option value="in_progress">В процессе</option>
                    <option value="abandoned">Отменённые</option>
                  </select>
                  <select
                    aria-label="Сортировка попыток"
                    value={historySort}
                    onChange={(e) => setHistorySort(e.target.value)}
                    className={styles.historySelect}
                  >
                    <option value="date-desc">Сначала новые</option>
                    <option value="date-asc">Сначала старые</option>
                    <option value="score-desc">Выше балл</option>
                    <option value="score-asc">Ниже балл</option>
                  </select>
                </div>
              </div>

              <div className={styles.attemptsList}>
                {filteredAttempts.map((attempt) => {
                  const isCompleted = attempt.status === 'completed';
                  const isInProgress = attempt.status === 'in_progress';
                  const statusClass = isCompleted
                    ? styles.statusCompleted
                    : isInProgress
                      ? styles.statusInProgress
                      : styles.statusAbandoned;

                  const statusLabel = isCompleted
                    ? 'Завершён'
                    : isInProgress
                      ? 'В процессе'
                      : 'Отменён';

                  const duration = formatDuration(
                    attempt.startedAt,
                    attempt.finishedAt,
                    attempt.activeDurationSec
                  );
                  const scoreTotal = attempt.score?.totalScore ?? null;
                  const scoreMax = attempt.score?.maxPossibleScore ?? 50;
                  const scorePct =
                    attempt.score?.percentage ??
                    (scoreTotal !== null && scoreMax > 0
                      ? Math.round((scoreTotal / scoreMax) * 100)
                      : null);

                  return (
                    <div key={attempt.id} className={styles.attemptItem}>
                      <div className={styles.attemptLeft}>
                        <span
                          className={`${styles.attemptStatusBadge} ${statusClass}`}
                        >
                          {statusLabel}
                        </span>

                        <div className={styles.attemptMeta}>
                          <span className={styles.attemptTitle}>
                            {attempt.variantTitle || 'Пробный вариант ЕНТ'}
                          </span>
                          <span className={styles.attemptDate}>
                            {formatDate(attempt.startedAt)}
                          </span>
                          {duration ? (
                            <span className={styles.attemptDetails}>
                              Время: {duration}
                            </span>
                          ) : null}
                          {attempt.counts ? (
                            <span className={styles.attemptDetails}>
                              ✓ {attempt.counts.correctCount} • ◐{' '}
                              {attempt.counts.partialCount} • ✗{' '}
                              {attempt.counts.incorrectCount} • —{' '}
                              {attempt.counts.unansweredCount}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className={styles.attemptRight}>
                        {scoreTotal !== null ? (
                          <div className={styles.attemptScore}>
                            <span className={styles.attemptScoreValue}>
                              {scoreTotal}
                            </span>
                            <span className={styles.attemptScoreMax}>
                              / {scoreMax} б.
                              {scorePct !== null ? ` (${scorePct}%)` : ''}
                            </span>
                          </div>
                        ) : null}

                        <Link
                          to={`/test/${attempt.id}`}
                          className={styles.attemptLink}
                        >
                          {isInProgress ? 'Продолжить →' : 'Открыть разбор →'}
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
