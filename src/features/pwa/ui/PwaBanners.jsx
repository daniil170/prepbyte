import {
  hasActiveExamGuard,
  hasPendingAttemptDraft,
} from '@shared/lib/attemptDraftStorage';
import {
  canShowInstallBanner,
  canShowUpdateBanner,
} from '../domain/pwaPlatform';
import { usePwaStatus } from '../hooks/usePwaStatus';
import styles from './PwaBanners.module.css';

export function IosInstallModal({ isOpen, onClose, platformHint = 'ios' }) {
  if (!isOpen) return null;

  const isMac = platformHint === 'mac-safari';

  return (
    <div
      className={styles.modalOverlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      onClick={onClose}
    >
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2 id="pwa-install-guide-title" className={styles.modalTitle}>
            {isMac
              ? 'Установка PrepByte на Mac'
              : 'Установка PrepByte на iPhone'}
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Закрыть инструкцию"
          >
            ✕
          </button>
        </div>

        <p className={styles.modalSubtitle}>
          Добавьте платформу на экран «Домой», чтобы запускать её в отдельном
          окне без адресной строки.
        </p>

        {isMac ? (
          <ol className={styles.stepsList}>
            <li>Откройте PrepByte в браузере Safari на Mac.</li>
            <li>
              В верхнем меню нажмите <strong>Файл</strong> →{' '}
              <strong>Добавить в Dock…</strong> (или кнопку «Поделиться»).
            </li>
            <li>
              Подтвердите название <strong>PrepByte</strong> и нажмите{' '}
              <strong>Добавить</strong>.
            </li>
          </ol>
        ) : (
          <ol className={styles.stepsList}>
            <li>Откройте PrepByte в браузере Safari на iPhone или iPad.</li>
            <li>
              Нажмите кнопку <strong>Поделиться</strong> (квадрат со стрелкой
              вверх) на панели браузера.
            </li>
            <li>
              Прокрутите список и выберите{' '}
              <strong>На экран «Домой»</strong>.
            </li>
            <li>
              Нажмите <strong>Добавить</strong> в правом верхнем углу.
            </li>
          </ol>
        )}

        <button
          type="button"
          className={styles.primaryAction}
          onClick={onClose}
        >
          Понятно
        </button>
      </div>
    </div>
  );
}

export function PwaBanners({ pathname = '/' }) {
  const {
    isOnline,
    isInstalled,
    canInstall,
    isIosSafariBrowser,
    platformHint,
    isInstallDismissed,
    isIosGuideOpen,
    needRefresh,
    promptInstall,
    dismissInstallBanner,
    closeIosGuide,
    applyUpdate,
    dismissUpdate,
  } = usePwaStatus();

  const activeExamGuard = hasActiveExamGuard();
  const pendingDraft = hasPendingAttemptDraft();

  const showInstall = canShowInstallBanner({
    isInstalled,
    isDismissed: isInstallDismissed,
    hasNativePrompt: canInstall,
    isIosSafariBrowser,
    pathname,
  });

  const showUpdate = canShowUpdateBanner({
    needRefresh,
    pathname,
    hasActiveExamGuard: activeExamGuard,
    hasPendingDraft: pendingDraft,
  });

  return (
    <>
      {!isOnline ? (
        <div
          className={styles.offlineBar}
          role="status"
          aria-live="polite"
          data-testid="pwa-offline-banner"
        >
          <span className={styles.statusDotOffline} aria-hidden="true" />
          <span>
            Нет подключения к интернету. Локальный прогресс сохраняется.
          </span>
        </div>
      ) : null}

      {showUpdate ? (
        <div
          className={styles.floatingBanner}
          role="status"
          aria-live="polite"
          data-testid="pwa-update-banner"
        >
          <div className={styles.bannerBody}>
            <span className={styles.bannerTitle}>Доступно обновление</span>
            <span className={styles.bannerText}>
              Вышла новая версия PrepByte. Обновите страницу для применения.
            </span>
          </div>
          <div className={styles.bannerActions}>
            <button
              type="button"
              className={styles.primaryAction}
              onClick={applyUpdate}
            >
              Обновить
            </button>
            <button
              type="button"
              className={styles.secondaryAction}
              onClick={dismissUpdate}
            >
              Позже
            </button>
          </div>
        </div>
      ) : null}

      {showInstall ? (
        <div
          className={styles.floatingBanner}
          role="region"
          aria-label="Установка приложения PrepByte"
          data-testid="pwa-install-banner"
        >
          <div className={styles.bannerBody}>
            <span className={styles.bannerTitle}>Установить PrepByte</span>
            <span className={styles.bannerText}>
              {isIosSafariBrowser
                ? 'Добавьте приложение на экран «Домой» для быстрого запуска.'
                : 'Запускайте подготовку к ЕНТ как отдельное приложение.'}
            </span>
          </div>
          <div className={styles.bannerActions}>
            <button
              type="button"
              className={styles.primaryAction}
              onClick={promptInstall}
            >
              {isIosSafariBrowser ? 'Инструкция' : 'Установить'}
            </button>
            <button
              type="button"
              className={styles.secondaryAction}
              onClick={dismissInstallBanner}
              aria-label="Скрыть предложение установки"
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}

      <IosInstallModal
        isOpen={isIosGuideOpen}
        onClose={closeIosGuide}
        platformHint={platformHint}
      />
    </>
  );
}
