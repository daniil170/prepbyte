import { Link, useSearchParams } from 'react-router-dom';
import { MistakeReviewView } from '@features/mistake-review';
import { ThemeToggle } from '@shared/theme';
import { Logo } from '@shared/ui/Logo/Logo';
import styles from './StudentSubPage.module.css';

export default function PracticePage() {
  const [searchParams] = useSearchParams();
  const initialTopic = searchParams.get('topic') || 'all';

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
            <Link to="/tests" className={styles.navLink}>
              Пробники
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
          <h1 className={styles.pageTitle}>Работа над ошибками и практика</h1>
          <p className={styles.pageSubtitle}>
            Повторение заданий с ошибками и проработка слабых тем информатики.
          </p>
        </div>

        <MistakeReviewView initialTopic={initialTopic} />
      </main>
    </div>
  );
}
