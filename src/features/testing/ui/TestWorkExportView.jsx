import { useMemo, useState } from 'react';
import { getTopicLabel } from '@features/question-bank';
import { InlineEducationalText } from '@shared/ui/EducationalContent/EducationalContent';
import {
  formatMatchingLetters,
  generateHtmlReport,
} from './htmlReportGenerator';
import { QuestionContent } from './QuestionContent';
import styles from './TestWorkExportView.module.css';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/**
 * Official UNT White Sheet Protocol & Detailed Work Export View.
 */
export function TestWorkExportView({ session, scoreData = {}, onClose }) {
  const [copied, setCopied] = useState(false);

  const {
    totalScore = 0,
    maxPossibleScore = 50,
    percentage = 0,
    passed = false,
    detailedResults = [],
  } = scoreData;

  const part1Results = useMemo(
    () => detailedResults.slice(0, 30),
    [detailedResults]
  );
  const part2Results = useMemo(
    () => detailedResults.slice(30, 40),
    [detailedResults]
  );

  const part1Score = useMemo(
    () => part1Results.reduce((sum, r) => sum + (r.pointsAwarded || 0), 0),
    [part1Results]
  );
  const part1MaxScore = useMemo(
    () => part1Results.reduce((sum, r) => sum + (r.maxPoints || 1), 0) || 30,
    [part1Results]
  );
  const part2Score = useMemo(
    () => part2Results.reduce((sum, r) => sum + (r.pointsAwarded || 0), 0),
    [part2Results]
  );
  const part2MaxScore = useMemo(
    () => part2Results.reduce((sum, r) => sum + (r.maxPoints || 2), 0) || 20,
    [part2Results]
  );

  const totalQuestions = detailedResults.length;
  const correctCount = detailedResults.filter((r) => r.isCorrect).length;
  const partialCount = detailedResults.filter(
    (r) => r.isPartiallyCorrect
  ).length;
  const mistakeCount = detailedResults.filter(
    (r) => !r.isCorrect && !r.isPartiallyCorrect
  ).length;

  const completedAt = session?.completedAt;
  const formattedDate = useMemo(() => {
    return completedAt
      ? new Date(completedAt).toLocaleString('ru-RU')
      : 'Сегодня';
  }, [completedAt]);
  const studentIdentifier = session?.userId || 'Учащийся PrepByte';

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadHtml = () => {
    const htmlString = generateHtmlReport({
      session,
      totalScore,
      maxPossibleScore,
      percentage,
      passed,
      part1Score,
      part2Score,
      part1MaxScore,
      part2MaxScore,
      detailedResults,
    });

    const blob = new Blob([htmlString], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ЕНТ_Информатика_Протокол_${session?.id || 'export'}_${totalScore}из${maxPossibleScore}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopySummary = async () => {
    const textSummary = `
ОФИЦИАЛЬНЫЙ ПРОТОКОЛ ЕНТ: ИНФОРМАТИКА
Учащийся: ${studentIdentifier}
Дата: ${formattedDate}
Сессия: ${session?.id || '—'}
Итоговый балл: ${totalScore} / ${maxPossibleScore} (${percentage}%)
Статус: ${passed ? 'СДАНО' : 'НЕ СДАНО'}
Часть 1 (№ 1–30): ${part1Score} / ${part1MaxScore} б.
Часть 2 (№ 31–40): ${part2Score} / ${part2MaxScore} б.
Правильно: ${correctCount}, Частично: ${partialCount}, Ошибок: ${mistakeCount}
Платформа: PrepByte (Подготовка к ЕНТ)
    `.trim();

    try {
      await navigator.clipboard.writeText(textSummary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label="Бланк работы ЕНТ"
    >
      <div className={styles.toolbar}>
        <div className={styles.toolbarTitle}>
          <span>📄</span>
          <span>Официальный бланк работы (ЕНТ Информатика)</span>
        </div>

        <div className={styles.toolbarActions}>
          <button
            type="button"
            className={`${styles.actionButton} ${styles.actionButtonPrimary}`}
            onClick={handlePrint}
            title="Распечатать или сохранить в формате PDF"
          >
            🖨️ Печать / В PDF
          </button>
          <button
            type="button"
            className={styles.actionButton}
            onClick={handleDownloadHtml}
            title="Скачать автономный HTML-файл с результатами"
          >
            💾 Скачать HTML-отчет
          </button>
          <button
            type="button"
            className={styles.actionButton}
            onClick={handleCopySummary}
            title="Скопировать текстовую сводку в буфер обмена"
          >
            {copied ? '✓ Скопировано' : '📋 Скопировать сводку'}
          </button>
          <button
            type="button"
            className={`${styles.actionButton} ${styles.actionButtonClose}`}
            onClick={onClose}
            aria-label="Закрыть бланк"
          >
            ✕ Закрыть
          </button>
        </div>
      </div>

      <article className={styles.paper} id="unt-export-paper">
        <header className={styles.protocolHeader}>
          <div className={styles.headerEmblemRow}>
            <span className={styles.countryTitle}>
              РЕСПУБЛИКА КАЗАХСТАН · НАЦИОНАЛЬНЫЙ ЦЕНТР ТЕСТИРОВАНИЯ (МОДЕЛЬ)
            </span>
            <span className={styles.platformTitle}>
              <span>⚡</span> PrepByte
            </span>
          </div>

          <h1 className={styles.protocolTitle}>
            ПРОТОКОЛ РЕЗУЛЬТАТОВ ПРОБНОГО ТЕСТИРОВАНИЯ
          </h1>
          <p className={styles.protocolSubtitle}>
            Единое Национальное Тестирование · Профильный предмет: Информатика
          </p>

          <div className={styles.metadataGrid}>
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Учащийся</span>
              <span className={styles.metaValue}>{studentIdentifier}</span>
            </div>
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Дата прохождения</span>
              <span className={styles.metaValue}>{formattedDate}</span>
            </div>
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>ID Сессии</span>
              <span className={styles.metaValue}>{session?.id || '—'}</span>
            </div>
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Формат теста</span>
              <span className={styles.metaValue}>
                {totalQuestions} заданий / {maxPossibleScore} баллов
              </span>
            </div>
          </div>
        </header>

        <section className={styles.scoreBanner} aria-label="Итоговая оценка">
          <div className={styles.scoreBannerMain}>
            <span className={styles.scoreBannerLabel}>
              Итоговый результат ЕНТ
            </span>
            <div className={styles.scoreBannerValue}>
              <span className={styles.scoreBannerBig}>{totalScore}</span>
              <span className={styles.scoreBannerTotal}>
                / {maxPossibleScore}
              </span>
              <span className={styles.scoreBannerPercent}>({percentage}%)</span>
            </div>
            <div
              className={`${styles.statusPill} ${
                passed ? styles.statusPillPassed : styles.statusPillFailed
              }`}
            >
              <span>{passed ? '✓' : '✗'}</span>
              <span>
                {passed
                  ? 'Пороговый балл сдан (≥ 50%)'
                  : 'Пороговый балл не набран (< 50%)'}
              </span>
            </div>
          </div>

          <div className={styles.scoreBannerDetails}>
            <div className={styles.scoreSubCard}>
              <span className={styles.scoreSubCardTitle}>Часть 1 (№ 1–30)</span>
              <span className={styles.scoreSubCardValue}>
                {part1Score} / {part1MaxScore} б.
              </span>
              <span className={styles.scoreSubCardDesc}>
                Одиночный выбор и контекст (1 б./задание)
              </span>
            </div>
            <div className={styles.scoreSubCard}>
              <span className={styles.scoreSubCardTitle}>
                Часть 2 (№ 31–40)
              </span>
              <span className={styles.scoreSubCardValue}>
                {part2Score} / {part2MaxScore} б.
              </span>
              <span className={styles.scoreSubCardDesc}>
                Соответствие и множественный выбор (2 б./задание)
              </span>
            </div>
            <div className={styles.scoreSubCard}>
              <span className={styles.scoreSubCardTitle}>Точность</span>
              <span className={styles.scoreSubCardValue}>
                {correctCount} из {totalQuestions}
              </span>
              <span className={styles.scoreSubCardDesc}>
                Заданий на полный балл
              </span>
            </div>
            <div className={styles.scoreSubCard}>
              <span className={styles.scoreSubCardTitle}>
                Ошибки / Частично
              </span>
              <span className={styles.scoreSubCardValue}>
                {mistakeCount} / {partialCount}
              </span>
              <span className={styles.scoreSubCardDesc}>
                Ошибок / Частичных баллов
              </span>
            </div>
          </div>
        </section>

        <section aria-label="Сводная таблица ответов">
          <h2 className={styles.sectionTitle}>
            <span>Сводная ведомость ответов (Бланк ответов № 1–{totalQuestions})</span>
            <span className={styles.sectionBadge}>Все {totalQuestions} вопросов</span>
          </h2>

          <div className={styles.matrixGrid}>
            {detailedResults.map((r, idx) => {
              const isMatching =
                r.isMatching &&
                Array.isArray(r.pairResults) &&
                r.pairResults.length > 0;
              const userLetters = isMatching
                ? formatMatchingLetters(r.pairResults, false)
                : (r.userAnswers || [])
                    .map((i) => OPTION_LETTERS[i] || i + 1)
                    .join(',') || '—';
              const correctLetters = isMatching
                ? formatMatchingLetters(r.pairResults, true)
                : (r.correctAnswers || [])
                    .map((i) => OPTION_LETTERS[i] || i + 1)
                    .join(',');
              const itemClass = r.isCorrect
                ? styles.matrixItemCorrect
                : r.isPartiallyCorrect
                  ? styles.matrixItemPartial
                  : styles.matrixItemIncorrect;

              const tagClass = r.isCorrect
                ? styles.tagCorrect
                : r.isPartiallyCorrect
                  ? styles.tagPartial
                  : styles.tagIncorrect;

              return (
                <div
                  key={r.id || idx}
                  className={`${styles.matrixItem} ${itemClass}`}
                >
                  <span className={styles.matrixNumber}>№{idx + 1}</span>
                  <div className={styles.matrixAnswerRow}>
                    <span className={styles.matrixUserAnswer}>
                      {userLetters}
                    </span>
                  </div>
                  <div className={styles.matrixCorrectAnswer}>
                    [{correctLetters}]
                  </div>
                  <span className={`${styles.matrixScoreTag} ${tagClass}`}>
                    +{r.pointsAwarded}/{r.maxPoints}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section aria-label="Развернутый реестр заданий">
          <div className={styles.partHeader}>
            <h3 className={styles.partTitle}>
              ЧАСТЬ 1. Задания с одним правильным ответом и контекст (№ 1–30)
            </h3>
            <span className={styles.partScore}>
              {part1Score} из {part1MaxScore} баллов
            </span>
          </div>

          {part1Results.map((result, idx) => (
            <QuestionReviewItem
              key={result.id || idx}
              number={idx + 1}
              result={result}
            />
          ))}

          {part2Results.length > 0 ? (
            <>
              <div className={styles.partHeader}>
                <h3 className={styles.partTitle}>
                  ЧАСТЬ 2. Задания на соответствие и с несколькими правильными ответами (№ 31–40)
                </h3>
                <span className={styles.partScore}>
                  {part2Score} из {part2MaxScore} баллов
                </span>
              </div>

              {part2Results.map((result, idx) => (
                <QuestionReviewItem
                  key={result.id || idx + 30}
                  number={idx + 31}
                  result={result}
                />
              ))}
            </>
          ) : null}
        </section>

        <footer className={styles.protocolFooter}>
          <span>
            PrepByte · Сервис комплексной подготовки к ЕНТ по Информатике
          </span>
          <span>Документ сформирован автоматически · {formattedDate}</span>
        </footer>
      </article>
    </div>
  );
}

function QuestionReviewItem({ number, result }) {
  const pointsClass = result.isCorrect
    ? styles.pointsCorrect
    : result.isPartiallyCorrect
      ? styles.pointsPartial
      : styles.pointsIncorrect;

  const itemClass = result.isCorrect
    ? styles.questionItemCorrect
    : result.isPartiallyCorrect
      ? styles.questionItemPartial
      : styles.questionItemIncorrect;

  const pointsText = result.isCorrect
    ? `+${result.pointsAwarded} / ${result.maxPoints} б.`
    : result.isPartiallyCorrect
      ? `+${result.pointsAwarded} / ${result.maxPoints} б.`
      : `0 / ${result.maxPoints} б.`;

  const isMatching =
    result.isMatching &&
    Array.isArray(result.pairResults) &&
    result.pairResults.length > 0 &&
    result.matching;

  const typeLabel = isMatching
    ? 'Установление соответствия'
    : result.isMultipleChoice
      ? 'Множественный выбор'
      : result.isContext
        ? 'Контекстное задание'
        : 'Одиночный выбор';

  return (
    <article className={`${styles.questionItem} ${itemClass}`}>
      <div className={styles.questionItemHeader}>
        <div className={styles.questionItemMeta}>
          <span className={styles.questionItemNum}>Задание №{number}</span>
          <span className={styles.questionItemTopic}>
            {getTopicLabel(result.topic) || result.topic}
          </span>
          <span className={styles.questionItemType}>{typeLabel}</span>
        </div>

        <span className={`${styles.questionItemPoints} ${pointsClass}`}>
          {pointsText}
        </span>
      </div>

      <div className={styles.questionBody}>
        <QuestionContent
          text={result.questionText}
          contextText={result.contextText}
          contextTitle={result.contextTitle}
        />
      </div>

      {isMatching ? (
        <div className={styles.optionsContainer}>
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

            const rowStyle = pair.isMatch
              ? `${styles.optionRow} ${styles.optionChosenCorrect}`
              : pair.userChoice === null
                ? `${styles.optionRow} ${styles.optionMissedCorrect}`
                : `${styles.optionRow} ${styles.optionChosenIncorrect}`;

            const statusTag = pair.isMatch ? (
              <span className={`${styles.optionTagStatus} ${styles.tagStudentCorrect}`}>
                ✓ Совпало
              </span>
            ) : pair.userChoice === null ? (
              <span className={`${styles.optionTagStatus} ${styles.tagShouldPick}`}>
                ★ Пропущено
              </span>
            ) : (
              <span className={`${styles.optionTagStatus} ${styles.tagStudentWrong}`}>
                ✗ Ошибка
              </span>
            );

            return (
              <div key={pair.index} className={rowStyle}>
                <div className={styles.pairReviewBody}>
                  <div className={styles.optionTextGroup}>
                    <span className={styles.optionLetter}>{pair.label}.</span>
                    <span>
                      <InlineEducationalText text={pair.leftText} />
                    </span>
                  </div>
                  <div className={styles.pairReviewMeta}>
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
                {statusTag}
              </div>
            );
          })}
        </div>
      ) : (
        <div className={styles.optionsContainer}>
          {(result.options || []).map((option, optIdx) => {
            const letter = OPTION_LETTERS[optIdx] || optIdx + 1;
            const isUserSelected =
              Array.isArray(result.userAnswers) &&
              result.userAnswers.includes(optIdx);
            const isCorrectOption =
              Array.isArray(result.correctAnswers) &&
              result.correctAnswers.includes(optIdx);

            let rowStyle = styles.optionRow;
            let statusTag = null;

            if (isUserSelected && isCorrectOption) {
              rowStyle = `${styles.optionRow} ${styles.optionChosenCorrect}`;
              statusTag = (
                <span
                  className={`${styles.optionTagStatus} ${styles.tagStudentCorrect}`}
                >
                  ✓ Ваш верный ответ
                </span>
              );
            } else if (isUserSelected && !isCorrectOption) {
              rowStyle = `${styles.optionRow} ${styles.optionChosenIncorrect}`;
              statusTag = (
                <span
                  className={`${styles.optionTagStatus} ${styles.tagStudentWrong}`}
                >
                  ✗ Ваш ошибочный выбор
                </span>
              );
            } else if (!isUserSelected && isCorrectOption) {
              rowStyle = `${styles.optionRow} ${styles.optionMissedCorrect}`;
              statusTag = (
                <span
                  className={`${styles.optionTagStatus} ${styles.tagShouldPick}`}
                >
                  ★ Правильный ответ
                </span>
              );
            }

            return (
              <div key={optIdx} className={rowStyle}>
                <div className={styles.optionTextGroup}>
                  <span className={styles.optionLetter}>{letter}.</span>
                  <span>
                    <InlineEducationalText text={option} />
                  </span>
                </div>
                {statusTag}
              </div>
            );
          })}
        </div>
      )}

      {result.explanation ? (
        <div className={styles.explanationBox}>
          <h4 className={styles.explanationHeading}>Пояснение к решению:</h4>
          <div className={styles.explanationText}>
            <QuestionContent text={result.explanation} />
          </div>
        </div>
      ) : null}
    </article>
  );
}
