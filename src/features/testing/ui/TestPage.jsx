import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  getTopicLabel,
  isMatchingAnswer,
  isMultipleAnswer,
} from '@features/question-bank';
import { ConfirmDialog } from '@shared/ui/ConfirmDialog/ConfirmDialog';
import { Logo } from '@shared/ui/Logo/Logo';
import { countAnswered } from '../domain/testSession';
import { useRemainingSeconds } from '../hooks/useRemainingSeconds';
import { useTestSession } from '../hooks/useTestSession';
import { AnswerOptions } from './AnswerOptions';
import { QuestionContent } from './QuestionContent';
import { QuestionNavigator } from './QuestionNavigator';
import { SaveIndicator } from './SaveIndicator';
import { TestTimer } from './TestTimer';
import { TestResultsView } from './TestResultsView';
import { CalculatorModal } from '@shared/ui/Calculator';
import { ThemeToggle } from '@shared/theme';
import styles from './TestPage.module.css';

export function TestPage() {
  const { sessionId } = useParams();
  const {
    status,
    session,
    questions,
    currentQuestion,
    actions,
    saveState,
    syncConflict,
    errorMessage,
  } = useTestSession(sessionId);

  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isCalcOpen, setIsCalcOpen] = useState(false);
  const [isNavigatorOpen, setIsNavigatorOpen] = useState(false);

  const remainingSeconds = useRemainingSeconds(session, {
    onExpire: actions.finish,
  });

  if (status === 'loading') {
    return (
      <div className={styles.container}>
        <div className={styles.statusCard}>
          <Logo variant="mark" size={36} />
          <h1 className={styles.statusTitle}>Загрузка варианта...</h1>
          <p className={styles.statusDescription}>
            Пожалуйста, подождите, идёт подготовка заданий.
          </p>
        </div>
      </div>
    );
  }

  if (status === 'not-found') {
    return (
      <div className={styles.container}>
        <div className={styles.statusCard}>
          <h1 className={styles.statusTitle}>Тест не найден</h1>
          <p className={styles.statusDescription}>
            Данная сессия тестирования не существует или принадлежит другому
            пользователю.
          </p>
          <Link to="/" className={styles.primaryLink}>
            На главную
          </Link>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className={styles.container}>
        <div className={styles.statusCard}>
          <h1 className={styles.statusTitle}>Ошибка загрузки</h1>
          <p className={styles.statusDescription}>
            {errorMessage || 'Не удалось загрузить данные варианта.'}
          </p>
          <Link to="/" className={styles.primaryLink}>
            На главную
          </Link>
        </div>
      </div>
    );
  }

  const isCompleted = session?.status === 'completed';

  if (isCompleted) {
    return <TestResultsView session={session} questions={questions} />;
  }

  const currentIndex = session?.currentIndex ?? 0;
  const isCurrentFlagged =
    currentQuestion && session?.flagged?.includes(currentQuestion.id);
  const answeredCount = countAnswered(session);
  const unansweredCount = questions.length - answeredCount;
  const flaggedCount = Array.isArray(session?.flagged)
    ? session.flagged.length
    : 0;
  const progressPercent =
    questions.length > 0
      ? Math.round((answeredCount / questions.length) * 100)
      : 0;

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <Link to="/" className={styles.homeLink} title="PrepByte Главная">
            <Logo variant="mark" size={24} />
          </Link>
          <span className={styles.progressText}>
            Вопрос {currentIndex + 1} из {questions.length}
          </span>
        </div>

        <div className={styles.headerRight}>
          <TestTimer remainingSeconds={remainingSeconds} />
          <SaveIndicator saveState={saveState} onRetry={actions.retrySync} />
          <ThemeToggle showLabel={false} />
          <button
            type="button"
            onClick={() => setIsCalcOpen(true)}
            className={styles.calcButton}
            aria-label="Калькулятор"
            title="Открыть калькулятор"
          >
            <span aria-hidden="true">🧮</span>
            <span className={styles.calcLabel}>Калькулятор</span>
          </button>
          <button
            type="button"
            onClick={() => setIsConfirmOpen(true)}
            className={styles.finishButton}
          >
            Завершить
          </button>
        </div>
      </header>

      <div
        className={styles.progressBarTrack}
        role="progressbar"
        aria-label="Общий прогресс экзамена"
        aria-valuemin={0}
        aria-valuemax={questions.length}
        aria-valuenow={answeredCount}
      >
        <div
          className={styles.progressBarFill}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {syncConflict ? (
        <div
          className={styles.conflictBanner}
          role="alert"
          data-testid="sync-conflict-banner"
        >
          <span className={styles.conflictText}>
            Обнаружены изменения этой попытки с другого устройства.
          </span>
          <div className={styles.conflictActions}>
            <button
              type="button"
              onClick={() => actions.resolveConflict('remote')}
              className={styles.conflictBtn}
            >
              Принять с сервера
            </button>
            <button
              type="button"
              onClick={() => actions.resolveConflict('local')}
              className={styles.conflictBtnPrimary}
            >
              Оставить текущие
            </button>
          </div>
        </div>
      ) : null}

      <main className={styles.mainContent}>
        <section className={styles.questionArea}>
          {currentQuestion ? (
            <div className={styles.questionCard}>
              <div className={styles.questionHeader}>
                <span className={styles.topicTag}>
                  {getTopicLabel(currentQuestion.topic) ||
                    currentQuestion.topic}
                </span>
                <button
                  type="button"
                  onClick={actions.toggleFlag}
                  className={`${styles.flagButton} ${
                    isCurrentFlagged ? styles.flagActive : ''
                  }`}
                  aria-pressed={Boolean(isCurrentFlagged)}
                  title="Отметить вопрос, чтобы вернуться позже"
                >
                  <span aria-hidden="true">⚑</span>
                  <span>
                    {isCurrentFlagged ? 'Отмечено • позже' : 'Отметить'}
                  </span>
                </button>
              </div>

              <QuestionContent
                text={currentQuestion.questionText}
                contextText={currentQuestion.contextText}
                contextTitle={currentQuestion.contextTitle}
              />

              <AnswerOptions
                question={currentQuestion}
                options={currentQuestion.options}
                matching={currentQuestion.matching}
                selectedAnswers={session.answers[currentQuestion.id] || []}
                multiple={isMultipleAnswer(currentQuestion)}
                isMatching={isMatchingAnswer(currentQuestion)}
                onSelect={actions.select}
              />
            </div>
          ) : null}

          <div className={styles.navigationBar}>
            <button
              type="button"
              onClick={() => actions.goTo(currentIndex - 1)}
              disabled={currentIndex === 0}
              className={styles.navButton}
            >
              ← Назад
            </button>
            <button
              type="button"
              onClick={() => setIsNavigatorOpen(true)}
              className={styles.mobileSheetTrigger}
              aria-label={`Открыть список вопросов (${answeredCount} из ${questions.length})`}
            >
              Вопросы ({answeredCount}/{questions.length})
            </button>
            <button
              type="button"
              onClick={() => actions.goTo(currentIndex + 1)}
              disabled={currentIndex === questions.length - 1}
              className={styles.navButton}
            >
              Вперёд →
            </button>
          </div>
        </section>

        <aside className={styles.sidebar}>
          <QuestionNavigator
            questionCount={questions.length}
            session={session}
            onNavigate={actions.goTo}
          />
        </aside>
      </main>

      {isNavigatorOpen ? (
        <div
          className={styles.sheetBackdrop}
          onClick={() => setIsNavigatorOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Навигатор по вопросам"
        >
          <div
            className={styles.sheetPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.sheetHeader}>
              <span className={styles.sheetTitle}>
                Навигация по заданиям
              </span>
              <button
                type="button"
                className={styles.sheetCloseBtn}
                onClick={() => setIsNavigatorOpen(false)}
                aria-label="Закрыть навигатор"
              >
                ✕
              </button>
            </div>
            <div className={styles.sheetBody}>
              <QuestionNavigator
                questionCount={questions.length}
                session={session}
                onNavigate={(idx) => {
                  actions.goTo(idx);
                  setIsNavigatorOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={isConfirmOpen}
        title="Завершить тестирование?"
        description={
          unansweredCount > 0
            ? `У вас осталось ${unansweredCount} неотвеченных вопросов из ${questions.length}${flaggedCount > 0 ? ` и отмечено для проверки: ${flaggedCount}` : ''}. Завершить вариант?`
            : flaggedCount > 0
              ? `Все вопросы отвечены, но отмечено для проверки: ${flaggedCount}. Завершить вариант?`
              : 'Все вопросы отвечены. Завершить вариант?'
        }
        confirmLabel="Да, завершить"
        cancelLabel="Продолжить тест"
        onConfirm={async () => {
          setIsConfirmOpen(false);
          await actions.finish();
        }}
        onCancel={() => setIsConfirmOpen(false)}
      />

      <CalculatorModal
        isOpen={isCalcOpen}
        onClose={() => setIsCalcOpen(false)}
      />
    </div>
  );
}
