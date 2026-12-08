import { Link } from 'react-router-dom';
import { isUserAdmin, isUserTeacher, useAuth } from '@features/auth';
import { usePwaStatus } from '@features/pwa';
import { ThemeToggle, useTheme } from '@shared/theme';
import { Logo } from '@shared/ui/Logo/Logo';
import styles from './StudentSubPage.module.css';

export default function ProfilePage() {
  const { user, signOut } = useAuth();
  const { theme } = useTheme();
  const {
    isOnline,
    isInstalled,
    canInstall,
    isIosSafariBrowser,
    platformHint,
    promptInstall,
    openIosGuide,
  } = usePwaStatus();

  const isAdmin =
    (import.meta.env?.DEV && import.meta.env?.VITE_ADMIN_ALL === 'true') ||
    isUserAdmin(user, import.meta.env?.VITE_ADMIN_EMAILS || '');
  const isTeacher =
    isAdmin || isUserTeacher(user, import.meta.env?.VITE_TEACHER_EMAILS || '');

  const roleLabel = isAdmin
    ? 'Администратор'
    : isTeacher
      ? 'Преподаватель'
      : 'Ученик';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <Link to="/" className={styles.brandLink}>
            <Logo variant="full" size={24} />
          </Link>
          <nav className={styles.navLinks} aria-label="Навигация">
            <Link to="/" className={styles.navLink}>
              Главная
            </Link>
            <Link to="/practice" className={styles.navLink}>
              Практика
            </Link>
            <Link to="/tests" className={styles.navLink}>
              Пробники
            </Link>
            <Link to="/analytics" className={styles.navLink}>
              Статистика
            </Link>
          </nav>
        </div>

        <div className={styles.headerRight}>
          <ThemeToggle showLabel={false} />
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.titleBlock}>
          <h1 className={styles.pageTitle}>Профиль</h1>
          <p className={styles.pageSubtitle}>
            Учётная запись, параметры приложения и статус подключения.
          </p>
        </div>

        <div className={styles.grid}>
          <section className={styles.card} aria-label="Данные аккаунта">
            <span className={styles.cardLabel}>Учётная запись</span>
            <div>
              <div className={styles.metaRow}>
                <span className={styles.metaKey}>Email</span>
                <span className={styles.metaVal}>{user?.email || '—'}</span>
              </div>
              <div className={styles.metaRow}>
                <span className={styles.metaKey}>Роль</span>
                <span className={styles.metaVal}>{roleLabel}</span>
              </div>
              <div className={styles.metaRow}>
                <span className={styles.metaKey}>Тема</span>
                <span className={styles.metaVal}>
                  {theme === 'light' ? 'Светлая' : 'Тёмная'}
                </span>
              </div>
            </div>

            <div className={styles.actionsRow}>
              <ThemeToggle />
              {isTeacher ? (
                <Link to="/teacher" className={styles.secondaryBtn}>
                  Кабинет учителя
                </Link>
              ) : null}
              {isAdmin ? (
                <Link to="/admin/variants" className={styles.secondaryBtn}>
                  Админ-панель
                </Link>
              ) : null}
            </div>
          </section>

          <section className={styles.card} aria-label="Приложение и сеть">
            <span className={styles.cardLabel}>PWA и синхронизация</span>
            <div>
              <div className={styles.metaRow}>
                <span className={styles.metaKey}>Соединение</span>
                <span className={styles.metaVal}>
                  {isOnline ? 'Онлайн' : 'Нет подключения'}
                </span>
              </div>
              <div className={styles.metaRow}>
                <span className={styles.metaKey}>Режим запуска</span>
                <span className={styles.metaVal}>
                  {isInstalled ? 'Установленное приложение' : 'Браузер'}
                </span>
              </div>
            </div>

            <div className={styles.actionsRow}>
              {!isInstalled && canInstall ? (
                <button
                  type="button"
                  onClick={promptInstall}
                  className={styles.primaryBtn}
                >
                  Установить приложение
                </button>
              ) : null}

              {!isInstalled &&
              (isIosSafariBrowser || platformHint === 'mac-safari') ? (
                <button
                  type="button"
                  onClick={openIosGuide}
                  className={styles.secondaryBtn}
                >
                  Инструкция установки
                </button>
              ) : null}

              <button
                type="button"
                onClick={signOut}
                className={styles.dangerBtn}
              >
                Выйти из аккаунта
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
