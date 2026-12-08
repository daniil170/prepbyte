import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useStudentAnalytics } from '@features/analytics';
import { isUserAdmin, isUserTeacher, useAuth } from '@features/auth';
import { StartTestPanel } from '@features/testing';
import { Logo } from '@shared/ui/Logo/Logo';
import { HeroBackgroundAnimation } from '@shared/ui/BackgroundAnimation/HeroBackgroundAnimation';
import { ThemeToggle } from '@shared/theme';
import {
  UserIcon,
  SparkIcon,
  ClockIcon,
  AnalyticsIcon,
  TargetIcon,
} from '@shared/ui/Icons/LandingIcons';
import styles from './HomePage.module.css';

const PLATFORM_METRICS = [
  {
    value: '96+',
    label: 'Верифицированных задач',
    description:
      'Фактически исполненные алгоритмы, SQL и задачи по спецификации НЦТ РК.',
  },
  {
    value: '12',
    label: 'Профильных тем',
    description:
      'Полное покрытие: Python, SQL, сети, архитектура ЭВМ, формулы и безопасность.',
  },
  {
    value: '50',
    label: 'Шкала оценивания',
    description:
      'Официальный регламент: 30 задач с 1 ответом и 10 задач с частичным баллом.',
  },
  {
    value: '60 мин',
    label: 'Реалистичный регламент',
    description:
      'Симуляция боевого таймера ЕНТ с гарантированным автосохранением ответов.',
  },
];

const CORE_FEATURES = [
  {
    icon: SparkIcon,
    title: '12 тем спецификации ЕНТ',
    description:
      'Сбалансированное распределение по алгоритмам, базам данных, архитектуре и сетевым протоколам.',
  },
  {
    icon: ClockIcon,
    title: 'Реалистичный симулятор теста',
    description:
      '40 заданий в каждом варианте, дедлайн-таймер с защитой от перезагрузок и пошаговый навигатор.',
  },
  {
    icon: TargetIcon,
    title: 'Педагогические объяснения',
    description:
      'Каждое задание содержит исчерпывающее пошаговое обоснование верных ответов и разбор дистракторов.',
  },
  {
    icon: AnalyticsIcon,
    title: 'Адаптивная аналитика прогресса',
    description:
      'Глубокий трекинг динамики баллов, определение сильных навыков и персональных зон роста.',
  },
];

function readSummaryHint(uid) {
  if (!uid || typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(`prepbyte_has_summary:${uid}`);
  } catch {
    return null;
  }
}

export default function HomePage() {
  const { user, signOut } = useAuth();
  const { analytics, isLoading: isAnalyticsLoading } = useStudentAnalytics();
  const uid = user ? user.id || user.uid : null;
  const cachedSummaryHint = readSummaryHint(uid);
  const hasCompletedAttempts = Boolean(analytics?.hasCompletedAttempts);
  const showSummarySkeleton =
    Boolean(uid) &&
    isAnalyticsLoading &&
    cachedSummaryHint !== '0' &&
    !hasCompletedAttempts;

  useEffect(() => {
    if (!uid || isAnalyticsLoading || typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(
        `prepbyte_has_summary:${uid}`,
        hasCompletedAttempts ? '1' : '0'
      );
    } catch {
      // Ignore storage errors
    }
  }, [uid, isAnalyticsLoading, hasCompletedAttempts]);
  const isAdmin =
    (import.meta.env?.DEV && import.meta.env?.VITE_ADMIN_ALL === 'true') ||
    isUserAdmin(user, import.meta.env?.VITE_ADMIN_EMAILS || '');
  const isTeacher =
    isAdmin || isUserTeacher(user, import.meta.env?.VITE_TEACHER_EMAILS || '');

  const completedAttempts = (analytics?.recentAttempts || []).filter(
    (attempt) => attempt.status === 'completed'
  );
  const latestAttempt = completedAttempts[0] || null;
  const latestScore = latestAttempt?.score?.totalScore ?? null;
  const latestMaxScore = latestAttempt?.score?.maxPossibleScore ?? 50;
  const topScore = analytics?.kpis?.topScore ?? 0;
  const topScoreMax =
    completedAttempts.reduce(
      (best, att) =>
        (att.score?.totalScore ?? 0) >= (best?.score?.totalScore ?? 0)
          ? att
          : best,
      null
    )?.score?.maxPossibleScore ?? 50;
  const miniTimeline = (analytics?.scoreTimeline || []).slice(-6);
  const weakTopics = (analytics?.topicMastery?.growthTopics || [])
    .filter((topic) => topic.questionsAttempted >= 3)
    .slice(0, 3);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <Link to="/" className={styles.brandLink}>
            <Logo variant="full" size={24} />
          </Link>
          <nav className={styles.navLinks} aria-label="Основная навигация">
            <Link to="/landing" className={styles.navLink}>
              О платформе
            </Link>
            <Link to="/practice" className={styles.navLink}>
              Практика
            </Link>
            <Link to="/analytics" className={styles.navLink}>
              Дашборд
            </Link>
            {isTeacher && (
              <Link to="/teacher" className={styles.navLink}>
                Кабинет учителя
              </Link>
            )}
            {isAdmin && (
              <Link to="/admin/variants" className={styles.navLink}>
                Админ-панель
              </Link>
            )}
          </nav>
        </div>

        <div className={styles.userNav}>
          <ThemeToggle showLabel={false} />
          {user && (
            <div className={styles.userBadge}>
              <UserIcon size={14} className={styles.userIcon} />
              <span className={styles.email}>{user.email}</span>
            </div>
          )}
          {user ? (
            <button
              type="button"
              onClick={signOut}
              className={styles.signOutButton}
            >
              Выйти
            </button>
          ) : (
            <Link to="/login" className={styles.signInButton}>
              Войти
            </Link>
          )}
        </div>
      </header>

      <main className={styles.main}>
        {/* Hero Section */}
        <section className={styles.heroSection} aria-labelledby="hero-heading">
          <HeroBackgroundAnimation />

          <div className={styles.hero}>
            <div className={styles.heroContent}>
              <div className={styles.heroBadge}>
                <span className={styles.pulseDot} aria-hidden="true" />
                <span>ЕНТ 2026 • Информатика</span>
              </div>

              <h1 id="hero-heading" className={styles.heroTitle}>
                PrepByte
              </h1>

              <p className={styles.heroSubtitle}>
                Адаптивная среда подготовки к Единому национальному тестированию
                (ЕНТ) по информатике. 40 сбалансированных заданий, официальный
                регламент оценивания до 50 баллов и глубокий разбор ошибок.
              </p>

              <div className={styles.ctaGroup}>
                <Link to="/analytics" className={styles.dashboardCta}>
                  <span>Перейти в дашборд</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link
                  to="/exam/join"
                  className={styles.pinCta}
                >
                  <span>Вход на экзамен по PIN</span>
                </Link>
              </div>
            </div>

            <div className={styles.heroAction}>
              <StartTestPanel />
            </div>
          </div>
        </section>

        {/* Student Quick Progress Summary */}
        {showSummarySkeleton ? (
          <section
            className={styles.studentSummarySection}
            aria-label="Загрузка вашего прогресса по пробникам"
          >
            <div className={styles.sectionHeading}>
              <h2 className={styles.sectionTitle}>Мой прогресс</h2>
              <p className={styles.sectionSubtitle}>
                Быстрый обзор последних результатов, слабых тем и работы над
                ошибками.
              </p>
            </div>
            <div className={styles.studentSummaryGrid}>
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={styles.summarySkeletonCard}
                  aria-hidden="true"
                >
                  <div className={styles.summarySkeletonBar} />
                  <div className={styles.summarySkeletonValue} />
                  <div className={styles.summarySkeletonBar} />
                </div>
              ))}
            </div>
          </section>
        ) : analytics?.hasCompletedAttempts ? (
          <section
            className={styles.studentSummarySection}
            aria-label="Ваш прогресс по пробникам"
          >
            <div className={styles.sectionHeading}>
              <h2 className={styles.sectionTitle}>Мой прогресс</h2>
              <p className={styles.sectionSubtitle}>
                Быстрый обзор последних результатов, слабых тем и работы над
                ошибками.
              </p>
            </div>

            <div className={styles.studentSummaryGrid}>
              <div className={styles.metricCard}>
                <span className={styles.metricLabel}>Последний результат</span>
                <div className={styles.summaryScoreRow}>
                  <span className={styles.metricValue}>
                    {latestScore !== null ? latestScore : '—'}
                  </span>
                  {latestScore !== null ? (
                    <span className={styles.summaryScoreMax}>
                      / {latestMaxScore}
                    </span>
                  ) : null}
                </div>
                <p className={styles.metricDescription}>
                  {latestAttempt
                    ? `Процент выполнения: ${latestAttempt.score?.percentage ?? 0}%`
                    : 'Пройдите первый пробник'}
                </p>
              </div>

              <div className={styles.metricCard}>
                <span className={styles.metricLabel}>Лучший результат</span>
                <div className={styles.summaryScoreRow}>
                  <span className={styles.metricValue}>{topScore}</span>
                  <span className={styles.summaryScoreMax}>/ {topScoreMax}</span>
                </div>
                <p className={styles.metricDescription}>
                  Завершено пробников: {analytics.kpis.completedTests}
                </p>
              </div>

              <div className={styles.metricCard}>
                <span className={styles.metricLabel}>Динамика</span>
                {miniTimeline.length > 0 ? (
                  <div className={styles.miniChart} aria-hidden="true">
                    {miniTimeline.map((point) => (
                      <div key={point.id} className={styles.miniBarCol}>
                        <div className={styles.miniBarTrack}>
                          <div
                            className={styles.miniBarFill}
                            style={{
                              height: `${Math.max(10, Math.min(100, point.percentage))}%`,
                            }}
                          />
                        </div>
                        <span className={styles.miniBarLabel}>
                          {point.score}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={styles.metricDescription}>
                    Недостаточно завершённых попыток
                  </p>
                )}
              </div>

              <div className={styles.metricCard}>
                <span className={styles.metricLabel}>Слабые темы</span>
                {weakTopics.length > 0 ? (
                  <ul className={styles.weakTopicsList}>
                    {weakTopics.map((topic) => (
                      <li key={topic.id} className={styles.weakTopicRow}>
                        <span className={styles.weakTopicName}>
                          {topic.label}
                        </span>
                        <span className={styles.weakTopicPct}>
                          {topic.percentage}%
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.metricDescription}>
                    Решите от 3 заданий по теме, чтобы выявить зоны роста.
                  </p>
                )}
                <div className={styles.summaryActions}>
                  <Link to="/practice" className={styles.summaryActionLink}>
                    Работа над ошибками →
                  </Link>
                  <Link to="/analytics" className={styles.summaryActionLink}>
                    Статистика →
                  </Link>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* Platform Metrics */}
        <section aria-label="Метрики платформы">
          <div className={styles.metricsGrid}>
            {PLATFORM_METRICS.map((metric, idx) => (
              <div key={idx} className={styles.metricCard}>
                <span className={styles.metricValue}>{metric.value}</span>
                <span className={styles.metricLabel}>{metric.label}</span>
                <p className={styles.metricDescription}>{metric.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Core Features Grid */}
        <section
          className={styles.featuresSection}
          aria-labelledby="features-heading"
        >
          <div className={styles.sectionHeading}>
            <h2 id="features-heading" className={styles.sectionTitle}>
              Возможности платформы
            </h2>
            <p className={styles.sectionSubtitle}>
              Инструменты, спроектированные для достижения максимального балла
              на ЕНТ по информатике.
            </p>
          </div>

          <div className={styles.featuresGrid}>
            {CORE_FEATURES.map((feature, idx) => {
              const IconComp = feature.icon;
              return (
                <div key={idx} className={styles.featureCard}>
                  <span className={styles.featureIcon} aria-hidden="true">
                    <IconComp size={18} />
                  </span>
                  <h3 className={styles.featureTitle}>{feature.title}</h3>
                  <p className={styles.featureDescription}>
                    {feature.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Developer Signature / Author Card */}
        <section
          className={styles.authorSection}
          aria-label="Об авторе платформы"
        >
          <div className={styles.authorInfo}>
            <div className={styles.authorHeader}>
              <span className={styles.authorBadge}>Разработчик</span>
              <span className={styles.authorStatus}>
                <span className={styles.pulseDot} aria-hidden="true" />
                <span>Готов к использованию</span>
              </span>
            </div>
            <h2 className={styles.authorName}>Ivakin Daniil</h2>
            <p className={styles.authorBio}>
              Архитектура платформы построена на принципах Feature-Driven Clean
              Architecture, детерминированной верификации фактов (execute, do
              not guess) и надежного сохранения состояния тестирования.
            </p>
            <span className={styles.authorTechStack}>
              Стек: React 19 • JavaScript (ES6+) • Vite • Firebase • Vitest
            </span>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerLeft}>
          <Logo variant="mark" size={18} />
          <span>
            PrepByte © 2026. Платформа подготовки к ЕНТ по Информатике.
          </span>
        </div>
        <div className={styles.footerLinks}>
          <Link to="/landing" className={styles.footerLink}>
            О платформе
          </Link>
          <span className={styles.footerDivider}>&bull;</span>
          <Link to="/privacy-policy" className={styles.footerLink}>
            Конфиденциальность
          </Link>
          <span className={styles.footerDivider}>&bull;</span>
          <Link to="/cookie-policy" className={styles.footerLink}>
            Файлы cookie
          </Link>
          <span className={styles.footerDivider}>&bull;</span>
          <span>Разработчик: Ivakin Daniil</span>
        </div>
      </footer>
    </div>
  );
}
