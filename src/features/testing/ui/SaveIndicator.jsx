import styles from './SaveIndicator.module.css';

/**
 * Visual indicator displaying autosave and sync status in Russian.
 *
 * @param {object} props
 * @param {'saved'|'saving'|'offline'|'pending'|'error'} [props.saveState='saved']
 * @param {() => void} [props.onRetry]
 */
export function SaveIndicator({ saveState = 'saved', onRetry }) {
  let text = 'Сохранено';
  let icon = '✓';
  let stateClass = styles.saved;

  if (saveState === 'saving') {
    text = 'Сохранение...';
    icon = '●';
    stateClass = styles.saving;
  } else if (saveState === 'offline') {
    text = 'Нет подключения';
    icon = '○';
    stateClass = styles.offline;
  } else if (saveState === 'pending') {
    text = 'Ожидание синхронизации';
    icon = '↻';
    stateClass = styles.pending;
  } else if (saveState === 'error') {
    text = 'Ошибка синхронизации';
    icon = '[!]';
    stateClass = styles.error;
  }

  return (
    <div className={`${styles.indicator} ${stateClass}`} aria-live="polite">
      <span className={styles.icon} aria-hidden="true">
        {icon}
      </span>
      <span>{text}</span>
      {saveState === 'error' && typeof onRetry === 'function' ? (
        <button
          type="button"
          onClick={onRetry}
          className={styles.retryBtn}
          aria-label="Повторить синхронизацию"
        >
          Повторить
        </button>
      ) : null}
    </div>
  );
}
