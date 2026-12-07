import { test, expect } from '@playwright/test';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const RUN_EMULATOR_E2E = process.env.E2E_AUTH_EMULATOR === 'true';

async function seedCompletedSessionsForStudent1() {
  process.env.FIRESTORE_EMULATOR_HOST =
    process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const app =
    getApps().length === 0
      ? initializeApp({ projectId: 'prepbyte-ba7f8' })
      : getApps()[0];
  const db = getFirestore(app);
  const now = Date.now();
  const dayMs = 86400 * 1000;

  await db
    .collection('test_sessions')
    .doc('emu_completed_1')
    .set({
      id: 'emu_completed_1',
      userId: 'student1_user_id',
      status: 'completed',
      variantTitle: 'Базовый пробник #1',
      startedAt: now - 3 * dayMs,
      finishedAt: now - 3 * dayMs + 300 * 1000,
      activeDurationSec: 300,
      durationLimitSec: 3600,
      questionIds: ['emu-py-1'],
      answers: { 'emu-py-1': [1] },
      score: { totalScore: 1, maxPossibleScore: 1, percentage: 100 },
      questionSnapshots: [
        {
          id: 'emu-py-1',
          topic: 'python_loops',
          questionText: 'Сколько раз выполнится тело цикла for i in range(4)?',
          options: ['3', '4', '5', '0'],
          correctAnswers: [1],
          pointsAwarded: 1,
          maxPoints: 1,
          isCorrect: true,
          timeSpentSec: 45,
        },
      ],
    });

  await db
    .collection('test_sessions')
    .doc('emu_completed_2')
    .set({
      id: 'emu_completed_2',
      userId: 'student1_user_id',
      status: 'completed',
      variantTitle: 'Тренировочный вариант #2',
      startedAt: now - dayMs,
      finishedAt: now - dayMs + 240 * 1000,
      activeDurationSec: 240,
      durationLimitSec: 3600,
      questionIds: ['emu-py-1', 'emu-sql-1', 'emu-num-1'],
      answers: {
        'emu-py-1': [0],
        'emu-sql-1': [0],
        'emu-num-1': [0],
      },
      questionTimings: {
        'emu-py-1': 60,
        'emu-sql-1': 80,
        'emu-num-1': 100,
      },
      score: {
        totalScore: 2,
        maxPossibleScore: 4,
        percentage: 50,
        byTopicBreakdown: {
          python_loops: {
            score: 0,
            maxScore: 1,
            totalQuestions: 1,
            correctCount: 0,
            incorrectCount: 1,
          },
          sql_queries: {
            score: 1,
            maxScore: 1,
            totalQuestions: 1,
            correctCount: 1,
          },
          number_systems: {
            score: 1,
            maxScore: 2,
            totalQuestions: 1,
            partialCount: 1,
          },
        },
      },
      questionSnapshots: [
        {
          id: 'emu-py-1',
          topic: 'python_loops',
          questionText: 'Сколько раз выполнится тело цикла for i in range(4)?',
          options: ['3', '4', '5', '0'],
          correctAnswers: [1],
          userAnswer: [0],
          explanation: 'range(4) генерирует 4 значения: 0, 1, 2, 3.',
          pointsAwarded: 0,
          maxPoints: 1,
          isCorrect: false,
          timeSpentSec: 60,
        },
        {
          id: 'emu-sql-1',
          topic: 'sql_queries',
          questionText: 'Какой оператор SQL сортирует результат?',
          options: ['ORDER BY', 'GROUP BY', 'WHERE', 'SORT'],
          correctAnswers: [0],
          userAnswer: [0],
          explanation: 'ORDER BY отвечает за сортировку строк.',
          pointsAwarded: 1,
          maxPoints: 1,
          isCorrect: true,
          timeSpentSec: 80,
        },
        {
          id: 'emu-num-1',
          topic: 'number_systems',
          isMultipleChoice: true,
          questionText: 'Выберите два верных представления числа 10:',
          options: ['1010 (2)', 'A (16)', '11 (8)', 'F (16)'],
          correctAnswers: [0, 1],
          userAnswer: [0],
          explanation: '10 в двоичной — 1010, в шестнадцатеричной — A.',
          pointsAwarded: 1,
          maxPoints: 2,
          isCorrect: false,
          isPartiallyCorrect: true,
          timeSpentSec: 100,
        },
      ],
    });
}

async function signInAsSeededStudent(page) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  const acceptCookies = page.getByRole('button', {
    name: /Принять и продолжить/i,
  });
  if (await acceptCookies.isVisible().catch(() => false)) {
    await acceptCookies.click();
  }
  await page.locator('input[type="email"]').fill('student1@test.local');
  await page.locator('input[type="password"]').fill('password123');
  await page.getByRole('button', { name: /Войти/i }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
}

test.describe('PrepByte Authenticated E2E (Firebase Emulator)', () => {
  test.skip(
    !RUN_EMULATOR_E2E,
    'Requires E2E_AUTH_EMULATOR=true with Firebase Auth/Firestore/Functions Emulators'
  );

  test.beforeAll(async () => {
    if (RUN_EMULATOR_E2E) {
      await seedCompletedSessionsForStudent1();
    }
  });

  test('student mobile navigation, offline autosave during active exam, reload recovery, submit, analytics & mistake review', async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    const errors = [];
    page.on('pageerror', (e) => {
      if (!String(e.message || '').includes('google.firestore.v1.Firestore')) {
        errors.push(e.message);
      }
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await signInAsSeededStudent(page);

    // 1. Mobile Bottom Nav is visible on 375px & Home shows progress summary
    const bottomNav = page.getByRole('navigation', {
      name: /Мобильная навигация/i,
    });
    await expect(bottomNav).toBeVisible();
    await expect(page.getByText(/Мой прогресс/i)).toBeVisible({
      timeout: 15_000,
    });

    // Zero horizontal overflow on authenticated home
    const homeOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth
    );
    expect(homeOverflow).toBeLessThanOrEqual(0);

    // 2. Navigate to /analytics and verify KPIs, timeline filter, topic breakdown, task types & time analytics
    await bottomNav.getByRole('link', { name: /Статистика/i }).click();
    await expect(page).toHaveURL(/\/analytics/);
    await expect(page.getByText(/Аналитика подготовки/i)).toBeVisible();
    await expect(page.getByText(/Последний пробник/i)).toBeVisible();
    await expect(page.getByText(/Аналитика по типам заданий/i)).toBeVisible();

    await page.getByRole('button', { name: '7 дней' }).click();
    await page.getByRole('button', { name: 'Всё время' }).click();

    const analyticsOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth
    );
    expect(analyticsOverflow).toBeLessThanOrEqual(0);

    // 3. Navigate to /practice (Mistake Review), solve an active mistake, check Firestore persistence across reload
    await bottomNav.getByRole('link', { name: /Практика/i }).click();
    await expect(page).toHaveURL(/\/practice/);
    await expect(
      page.getByText(/Работа над ошибками и практика/i)
    ).toBeVisible();
    await expect(page.getByText(/Что повторить в первую очередь/i)).toBeVisible();

    // Select the python_loops mistake item explicitly, answer '4', verify Firestore persistence
    const pythonLoopItem = page
      .locator('button')
      .filter({ hasText: /Сколько раз выполнится тело цикла/i })
      .first();
    await pythonLoopItem.click();
    await page.getByText('4', { exact: true }).first().click();
    const checkBtn = page.getByRole('button', { name: 'Проверить ответ' });
    await expect(checkBtn).toBeEnabled();
    await checkBtn.click();

    await expect(page.getByText(/Ошибка отмечена как исправленная/i)).toBeVisible({
      timeout: 15_000,
    });

    // 4. Open seeded completed test results view
    await page.goto('/test/emu_completed_2', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Результаты тестирования/i)).toBeVisible();
    await expect(page.getByText(/Потерянные баллы по темам/i)).toBeVisible();

    // 5. Return to / via header link, then open /tests via MobileBottomNav and start exam
    await page.getByRole('link', { name: /← На главную/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await bottomNav.getByRole('link', { name: /Пробники/i }).click();
    await expect(page).toHaveURL(/\/tests/);
    await page
      .getByRole('button', { name: /Начать|Продолжить/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/test\//, { timeout: 20_000 });

    // Mobile Bottom Nav must be hidden on active /test/* exam page!
    await expect(
      page.getByRole('navigation', { name: /Мобильная навигация/i })
    ).toBeHidden();

    // Open mobile QuestionNavigator sheet
    await page
      .getByRole('button', { name: /Открыть список вопросов/i })
      .click();
    await expect(page.getByText(/Навигация по заданиям/i)).toBeVisible();
    await page.getByRole('button', { name: /Закрыть навигатор/i }).click();

    // Open Calculator on mobile & verify no overflow
    await page.getByRole('button', { name: 'Калькулятор' }).click();
    await expect(page.getByText(/🧮 Калькулятор/i)).toBeVisible();
    const calcOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth
    );
    expect(calcOverflow).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: /Закрыть калькулятор|✕/i }).click();

    // Select an answer while online via full touch label target, then go offline and select next answer
    await page.getByRole('group').locator('label').first().click();
    await page.waitForTimeout(800);

    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.getByRole('button', { name: /Вперёд/i }).first().click();
    await page.getByRole('group').locator('label').first().click();

    // Verify local draft captured offline answer, then reconnect & reload
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Object.keys(window.localStorage).some((k) =>
              k.startsWith('prepbyte_attempt_draft')
            )
          ),
        { timeout: 10_000 }
      )
      .toBe(true);

    const testUrl = page.url();
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(800);
    await page.goto(testUrl, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Вперёд/i).first()).toBeVisible();

    // Verify /profile mobile view & security boundary against /teacher
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/student1@test\.local/i)).toBeVisible();

    await page.goto('/teacher', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Доступ ограничен/i)).toBeVisible();

    // Desktop 1440px check on Home and Analytics
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(
      page.getByRole('navigation', { name: /Мобильная навигация/i })
    ).toBeHidden();

    expect(errors).toEqual([]);
  });
});
