import { Link } from 'react-router-dom';
import { getTopicLabel } from '@features/question-bank';
import { AnswerOptions, QuestionContent } from '@features/testing';
import { useMistakeReview } from '../hooks/useMistakeReview';
import styles from './MistakeReviewView.module.css';

function getPreviewSnippet(text) {
  if (!text || typeof text !== 'string') return 'Задание без текста';
  const clean = text.replace(/\s+/g, ' ').replace(/[`*_#]/g, '').trim();
  if (clean.length <= 92) return clean;
  return `${clean.slice(0, 89)}...`;
}

export function MistakeReviewView({ initialTopic = 'all' }) {
  const {
    isLoading,
    error,
    completedSessionsCount,
    filteredItems,
    summary,
    recommendations,
    topicFilter,
    statusFilter,
    activeItem,
    draftAnswer,
    canCheck,
    lastEvaluation,
    isSaving,
    saveError,
    refetch,
    selectQuestion,
    setTopicFilter,
    setStatusFilter,
    selectOption,
    checkAnswer,
    resetCurrentAttempt,
    goToNextMistake,
  } = useMistakeReview({ initialTopic });

  if (isLoading) {
    return (
      <div className={styles.stateCard} role="status">
        <span className={styles.monoLabel}>ЗАГРУЗКА ОШИБОК...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.stateCard} role="alert">
        <h2 className={styles.stateTitle}>Не удалось загрузить ошибки</h2>
        <p className={styles.stateDesc}>{error}</p>
        <button type="button" onClick={refetch} className={styles.primaryBtn}>
          Повторить попытку
        </button>
      </div>
    );
  }

  if (completedSessionsCount === 0) {
    return (
      <div className={styles.stateCard}>
        <span className={styles.monoLabel}>РАБОТА НАД ОШИБКАМИ</span>
        <h2 className={styles.stateTitle}>Пока нет завершённых пробников</h2>
        <p className={styles.stateDesc}>
          Завершите хотя бы один пробный экзамен, чтобы система собрала
          задания с ошибками для повторной отработки.
        </p>
        <div className={styles.stateActions}>
          <Link to="/tests" className={styles.primaryBtn}>
            Перейти к пробникам →
          </Link>
        </div>
      </div>
    );
  }

  if (summary.totalCount === 0) {
    return (
      <div className={styles.stateCard}>
        <span className={styles.monoLabel}>ОТЛИЧНЫЙ РЕЗУЛЬТАТ</span>
        <h2 className={styles.stateTitle}>Ошибок пока не обнаружено</h2>
        <p className={styles.stateDesc}>
          Во всех завершённых пробниках вы набрали максимальный балл по каждому
          вопросу. Продолжайте решать новые варианты ЕНТ.
        </p>
        <div className={styles.stateActions}>
          <Link to="/tests" className={styles.primaryBtn}>
            К пробникам →
          </Link>
          <Link to="/analytics" className={styles.secondaryBtn}>
            К статистике
          </Link>
        </div>
      </div>
    );
  }

  const activeTopicLabel = activeItem
    ? getTopicLabel(activeItem.topic) || activeItem.topic
    : '';

  return (
    <div className={styles.workspace}>
      {/* Summary Strip */}
      <section className={styles.kpiRow} aria-label="Сводка работы над ошибками">
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>К исправлению</span>
          <span className={styles.kpiValue}>{summary.activeCount}</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Исправлено</span>
          <span className={styles.kpiValue}>{summary.resolvedCount}</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Всего в истории</span>
          <span className={styles.kpiValue}>{summary.totalCount}</span>
        </div>
      </section>

      {/* Recommendations */}
      {recommendations.length > 0 ? (
        <section
          className={styles.recommendationsBox}
          aria-label="Приоритетные темы для повторения"
        >
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Что повторить в первую очередь</h2>
            <span className={styles.noteTag}>
              Повторение не меняет баллы прошлых экзаменов
            </span>
          </div>
          <div className={styles.recommendationsGrid}>
            {recommendations.map((rec) => (
              <div key={rec.id} className={styles.recCard}>
                <div className={styles.recText}>
                  <strong className={styles.recTitle}>{rec.title}</strong>
                  <p className={styles.recDesc}>{rec.description}</p>
                </div>
                <button
                  type="button"
                  className={styles.recFilterBtn}
                  onClick={() => {
                    setStatusFilter('active');
                    setTopicFilter(rec.topic);
                  }}
                >
                  Отработать ({rec.activeCount}) →
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Filters */}
      <section className={styles.filterToolbar} aria-label="Фильтры ошибок">
        <div className={styles.statusTabs} role="tablist" aria-label="Статус ошибок">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'active'}
            className={`${styles.tabBtn} ${
              statusFilter === 'active' ? styles.tabBtnActive : ''
            }`}
            onClick={() => setStatusFilter('active')}
          >
            К исправлению ({summary.activeCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'resolved'}
            className={`${styles.tabBtn} ${
              statusFilter === 'resolved' ? styles.tabBtnActive : ''
            }`}
            onClick={() => setStatusFilter('resolved')}
          >
            Исправленные ({summary.resolvedCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'all'}
            className={`${styles.tabBtn} ${
              statusFilter === 'all' ? styles.tabBtnActive : ''
            }`}
            onClick={() => setStatusFilter('all')}
          >
            Все ({summary.totalCount})
          </button>
        </div>

        <label className={styles.topicSelectWrap}>
          <span className={styles.srOnly}>Фильтр по теме</span>
          <select
            aria-label="Фильтр по теме"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className={styles.topicSelect}
          >
            <option value="all">Все темы ({summary.totalCount})</option>
            {summary.topicSummary.map((t) => (
              <option key={t.topic} value={t.topic}>
                {getTopicLabel(t.topic) || t.topic} ({t.activeCount} акт. /{' '}
                {t.totalCount})
              </option>
            ))}
          </select>
        </label>
      </section>

      {/* Main Split Workspace */}
      {!activeItem ? (
        <div className={styles.stateCard}>
          <h2 className={styles.stateTitle}>
            {statusFilter === 'active'
              ? 'Все ошибки по выбранному фильтру исправлены'
              : 'Задания не найдены'}
          </h2>
          <p className={styles.stateDesc}>
            {statusFilter === 'active'
              ? 'Переключитесь на вкладку «Исправленные» или выберите другую тему.'
              : 'Попробуйте выбрать другую тему или вкладку «К исправлению».'}
          </p>
          <div className={styles.stateActions}>
            {statusFilter !== 'all' ? (
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setStatusFilter('all')}
              >
                Показать все задания
              </button>
            ) : null}
            {topicFilter !== 'all' ? (
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setTopicFilter('all')}
              >
                Сбросить тему
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className={styles.splitGrid}>
          {/* Question Queue */}
          <aside className={styles.queuePanel} aria-label="Список заданий">
            <div className={styles.queueHeader}>
              <span className={styles.monoLabel}>
                Заданий: {filteredItems.length}
              </span>
            </div>
            <div className={styles.queueList}>
              {filteredItems.map((item, idx) => {
                const isSelected = item.questionId === activeItem.questionId;
                const label = getTopicLabel(item.topic) || item.topic;
                return (
                  <button
                    key={item.questionId}
                    type="button"
                    onClick={() => selectQuestion(item.questionId)}
                    className={`${styles.queueItem} ${
                      isSelected ? styles.queueItemActive : ''
                    }`}
                  >
                    <div className={styles.queueItemTop}>
                      <span className={styles.queueTopic}>{label}</span>
                      <span
                        className={`${styles.queueStatus} ${
                          item.isResolved
                            ? styles.queueStatusResolved
                            : styles.queueStatusActive
                        }`}
                      >
                        {item.isResolved
                          ? '✓ Исправлено'
                          : `Ошибок: ${item.mistakeCount}`}
                      </span>
                    </div>
                    <span className={styles.queueSnippet}>
                      #{idx + 1}. {getPreviewSnippet(item.question.questionText)}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Interactive Practice Card */}
          <section className={styles.practiceCard} aria-label="Повторное решение задания">
            <div className={styles.practiceHeader}>
              <div className={styles.practiceBadges}>
                <span className={styles.topicPill}>{activeTopicLabel}</span>
                <span className={styles.prevScorePill}>
                  Было: {activeItem.lastPointsAwarded} / {activeItem.maxPoints} б.
                </span>
                {activeItem.isResolved ? (
                  <span className={styles.resolvedPill}>✓ Исправлено</span>
                ) : null}
              </div>

              {activeItem.lastSessionId ? (
                <Link
                  to={`/test/${activeItem.lastSessionId}`}
                  className={styles.sourceLink}
                >
                  Исходный разбор →
                </Link>
              ) : null}
            </div>

            <div className={styles.questionBody}>
              <QuestionContent
                text={activeItem.question.questionText}
                contextText={activeItem.question.contextText}
                contextTitle={activeItem.question.contextTitle}
              />
            </div>

            <div className={styles.optionsBlock}>
              <AnswerOptions
                question={activeItem.question}
                options={activeItem.question.options}
                matching={activeItem.question.matching}
                selectedAnswers={draftAnswer}
                multiple={activeItem.question.isMultipleChoice}
                isMatching={activeItem.question.isMatching}
                onSelect={selectOption}
                disabled={Boolean(lastEvaluation)}
              />
            </div>

            {lastEvaluation ? (
              <div
                className={`${styles.feedbackBox} ${
                  lastEvaluation.isCorrect
                    ? styles.feedbackSuccess
                    : styles.feedbackRetry
                }`}
                role="status"
              >
                <div className={styles.feedbackHeader}>
                  <strong>
                    {lastEvaluation.isCorrect
                      ? `✓ Верно! (+${lastEvaluation.pointsAwarded} / ${lastEvaluation.maxPoints} б.) Ошибка отмечена как исправленная.`
                      : `Результат проверки: ${lastEvaluation.pointsAwarded} / ${lastEvaluation.maxPoints} б. Попробуйте ещё раз.`}
                  </strong>
                  {isSaving ? (
                    <span className={styles.savingTag}>Сохранение...</span>
                  ) : null}
                </div>

                {activeItem.question.explanation ? (
                  <div className={styles.explanationBlock}>
                    <span className={styles.explanationTitle}>Пояснение:</span>
                    <QuestionContent text={activeItem.question.explanation} />
                  </div>
                ) : null}
              </div>
            ) : null}

            {saveError ? (
              <p className={styles.saveError} role="alert">
                {saveError}
              </p>
            ) : null}

            <div className={styles.practiceActions}>
              {!lastEvaluation ? (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={!canCheck || isSaving}
                  onClick={checkAnswer}
                >
                  Проверить ответ
                </button>
              ) : (
                <>
                  {!lastEvaluation.isCorrect ? (
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      onClick={resetCurrentAttempt}
                    >
                      Попробовать ещё раз
                    </button>
                  ) : null}
                  {(filteredItems.length > 1 ||
                    (filteredItems.length === 1 &&
                      filteredItems[0].questionId !== activeItem.questionId)) ? (
                    <button
                      type="button"
                      className={
                        lastEvaluation.isCorrect
                          ? styles.primaryBtn
                          : styles.secondaryBtn
                      }
                      onClick={goToNextMistake}
                    >
                      Следующая ошибка →
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
