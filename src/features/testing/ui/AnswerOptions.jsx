import { useMemo } from 'react';
import { InlineEducationalText } from '@shared/ui/EducationalContent/EducationalContent';
import {
  normalizeMatchingMatches,
  parseMatchingFromQuestion,
} from '#scoring-core';
import styles from './AnswerOptions.module.css';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/**
 * Renders single-choice, multiple-choice, and interactive matching answer controls.
 *
 * @param {object} props
 * @param {object} [props.question] - Full question entity (optional).
 * @param {string[]} [props.options=[]] - List of text choices.
 * @param {object} [props.matching] - Optional matching definition ({ left, right }).
 * @param {number[]|Record<string, number>} [props.selectedAnswers=[]] - Current answer state.
 * @param {boolean} [props.multiple=false] - Whether multiple selections are allowed.
 * @param {boolean} [props.isMatching=false] - Whether to render pair-matching UI.
 * @param {(index: number, meta?: { leftIndex?: number }) => void} props.onSelect - Selection callback.
 * @param {boolean} [props.disabled=false] - Whether inputs are disabled.
 */
export function AnswerOptions({
  question = null,
  options = [],
  matching = null,
  selectedAnswers = [],
  multiple = false,
  isMatching = false,
  onSelect,
  disabled = false,
}) {
  const resolvedMatching = useMemo(() => {
    if (!isMatching && question?.type !== 'matching' && !matching) {
      return null;
    }
    if (
      matching &&
      Array.isArray(matching.left) &&
      matching.left.length >= 2 &&
      Array.isArray(matching.right) &&
      matching.right.length >= 2
    ) {
      return matching;
    }
    if (question) {
      return parseMatchingFromQuestion(question);
    }
    return null;
  }, [isMatching, question, matching]);

  if (
    resolvedMatching &&
    Array.isArray(resolvedMatching.left) &&
    resolvedMatching.left.length >= 2 &&
    Array.isArray(resolvedMatching.right) &&
    resolvedMatching.right.length >= 2
  ) {
    const selectedMap = normalizeMatchingMatches(
      selectedAnswers,
      resolvedMatching.left.length,
      resolvedMatching.right.length
    );

    return (
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>
          <span className={styles.hint}>
            Установите соответствие для каждого элемента (2 балла)
          </span>
        </legend>

        <div className={styles.matchingContainer}>
          <div className={styles.matchingRightReference}>
            <div className={styles.matchingSectionLabel}>Варианты справа:</div>
            <ol className={styles.matchingRightList}>
              {resolvedMatching.right.map((rightText, rIdx) => (
                <li key={rIdx} className={styles.matchingRightItem}>
                  <span className={styles.matchingNumBadge}>{rIdx + 1}</span>
                  <span>
                    <InlineEducationalText text={rightText} />
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <div className={styles.matchingLeftRows}>
            {resolvedMatching.left.map((leftText, lIdx) => {
              const letter = OPTION_LETTERS[lIdx] || String(lIdx + 1);
              const chosenRight = selectedMap[lIdx];

              return (
                <div key={lIdx} className={styles.matchingRow}>
                  <div className={styles.matchingLeftLabel}>
                    <span className={styles.optionLetter}>{letter})</span>
                    <span className={styles.matchingLeftText}>
                      <InlineEducationalText text={leftText} />
                    </span>
                  </div>

                  <div
                    className={styles.matchingButtons}
                    role="group"
                    aria-label={`Выбор соответствия для ${letter}`}
                  >
                    {resolvedMatching.right.map((_, rIdx) => {
                      const isChosen = chosenRight === rIdx;
                      return (
                        <button
                          key={rIdx}
                          type="button"
                          disabled={disabled}
                          aria-pressed={isChosen}
                          aria-label={`${letter} — ${rIdx + 1}`}
                          className={`${styles.matchingChoiceBtn} ${
                            isChosen ? styles.matchingChoiceBtnActive : ''
                          }`}
                          onClick={() => {
                            if (!disabled && typeof onSelect === 'function') {
                              onSelect(rIdx, { leftIndex: lIdx });
                            }
                          }}
                        >
                          {rIdx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </fieldset>
    );
  }

  const safeSelected = Array.isArray(selectedAnswers) ? selectedAnswers : [];
  const hint = multiple ? 'Выберите все верные ответы' : 'Выберите один ответ';

  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.legend}>
        <span className={styles.hint}>{hint}</span>
      </legend>

      <div className={styles.optionsList}>
        {options.map((optionText, index) => {
          const isSelected = safeSelected.includes(index);
          const letter = OPTION_LETTERS[index] || `${index + 1}`;

          const handleOptionSelect = () => {
            if (!disabled && typeof onSelect === 'function') {
              onSelect(index);
            }
          };

          return (
            <label
              key={index}
              className={`${styles.optionLabel} ${isSelected ? styles.selected : ''}`}
              onClick={(e) => {
                if (e.target.tagName !== 'INPUT') {
                  e.preventDefault();
                  handleOptionSelect();
                }
              }}
            >
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name="answer-option"
                checked={isSelected}
                onChange={handleOptionSelect}
                disabled={disabled}
                className={styles.input}
              />
              <span className={styles.optionLetter}>{letter})</span>
              <span className={styles.optionText}>
                <InlineEducationalText text={optionText} />
              </span>
              {isSelected ? (
                <span className={styles.selectedIndicator} aria-hidden="true">
                  [✓]
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
