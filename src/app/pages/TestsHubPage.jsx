import { Link } from 'react-router-dom';
import { StartTestPanel } from '@features/testing';
import { ThemeToggle } from '@shared/theme';
import { Logo } from '@shared/ui/Logo/Logo';
import styles from './StudentSubPage.module.css';

export default function TestsHubPage() {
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
            <Link to="/analytics" className={styles.navLink}>
              Статистика
            </Link>
            <Link to="/profile" className={styles.navLink}>
              Профиль
            </Link>
          </nav>
        </div>

        <div className={styles.headerRight}>
          <ThemeToggle showLabel={false} />
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.titleBlock}>
          <h1 className={styles.pageTitle}>Пробные экзамены</h1>
          <p className={styles.pageSubtitle}>
            Запуск нового варианта (40 заданий / 50 баллов), восстановление
            активной попытки и вход на онлайн-экзамен по PIN.
          </p>
        </div>

        <div className={styles.grid}>
          <div>
            <StartTestPanel />
          </div>

          <section className={styles.card} aria-label="Онлайн-экзамен по PIN">
            <span className={styles.cardLabel}>Класс и контроль</span>
            <h2 className={styles.cardTitle}>Вход на экзамен по PIN</h2>
            <p className={styles.cardDesc}>
              Если преподаватель назначил групповой экзамен, введите 6-значный
              PIN-код для подключения.
            </p>
            <div className={styles.actionsRow}>
              <Link to="/exam/join" className={styles.primaryBtn}>
                Ввести PIN-код →
              </Link>
              <Link to="/analytics" className={styles.secondaryBtn}>
                История попыток
              </Link>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
