import { EducationalContent } from '@shared/ui/EducationalContent/EducationalContent';
import styles from './QuestionContent.module.css';

/**
 * Renders question text (and optional shared context block) via the unified safe educational renderer.
 *
 * @param {object} props
 * @param {string} props.text - Question markdown/text content.
 * @param {string} [props.contextText] - Optional shared stimulus/context block.
 * @param {string} [props.contextTitle] - Optional context heading title.
 * @param {string} [props.contextLabel] - Optional dynamic context header (e.g. "Контекст к заданиям №26–30").
 */
export function QuestionContent({
  text,
  contextText,
  contextTitle,
  contextLabel,
}) {
  if (!text && !contextText) {
    return null;
  }

  let bodyText = typeof text === 'string' ? text : '';
  const trimmedContext = typeof contextText === 'string' ? contextText.trim() : '';

  if (trimmedContext && bodyText.startsWith(trimmedContext)) {
    bodyText = bodyText.slice(trimmedContext.length).trim();
  }

  return (
    <div className={styles.wrapper}>
      {trimmedContext ? (
        <div className={styles.contextPanel}>
          <div className={styles.contextHeader}>
            {contextLabel || 'Общий контекст'}
            {contextTitle ? `: ${contextTitle}` : ''}
          </div>
          <EducationalContent text={trimmedContext} />
        </div>
      ) : null}

      {bodyText ? <EducationalContent text={bodyText} /> : null}
    </div>
  );
}
