import { test, expect } from '@playwright/test';

const RUN_EMULATOR_E2E = process.env.E2E_AUTH_EMULATOR === 'true';

async function signInStudent(page, email = 'student2@test.local') {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  const acceptCookies = page.getByRole('button', {
    name: /Принять и продолжить/i,
  });
  if (await acceptCookies.isVisible().catch(() => false)) {
    await acceptCookies.click();
  }
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill('password123');
  await page.getByRole('button', { name: /Войти/i }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
}

async function selectAnswerOption(page, optionIndex = 0) {
  const matchingSelects = page.locator('fieldset select');
  if ((await matchingSelects.count()) > 0) {
    const count = await matchingSelects.count();
    for (let i = 0; i < count; i++) {
      await matchingSelects.nth(i).selectOption(String(optionIndex));
    }
    return;
  }

  const groupLabels = page.getByRole('group').locator('label');
  await expect(groupLabels.first()).toBeVisible({ timeout: 10_000 });
  await groupLabels.nth(optionIndex).click();
}

async function parseTimerSeconds(page) {
  const timer = page.getByRole('timer');
  await expect(timer).toBeVisible({ timeout: 15_000 });
  const text = (await timer.innerText()).replace(/[^0-9:]/g, '');
  const parts = text.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return 0;
}

async function getFirebaseIdToken(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('firebaseLocalStorageDb');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('firebaseLocalStorage')) {
            resolve(null);
            return;
          }
          const tx = db.transaction('firebaseLocalStorage', 'readonly');
          const store = tx.objectStore('firebaseLocalStorage');
          const allReq = store.getAll();
          allReq.onsuccess = () => {
            const entries = allReq.result || [];
            const found = entries.find(
              (entry) => entry?.value?.stsTokenManager?.accessToken
            );
            resolve(found?.value?.stsTokenManager?.accessToken || null);
          };
          allReq.onerror = () => reject(allReq.error);
        };
      })
  );
}

test.describe('PrepByte Multi-Device Sync & Conflict Resolution E2E', () => {
  test.skip(
    !RUN_EMULATOR_E2E,
    'Requires E2E_AUTH_EMULATOR=true with Firebase Auth/Firestore/Functions Emulators'
  );

  test('syncs answers & timer across 2 contexts, resolves conflict, survives offline reload, finishes and blocks resubmission', async ({
    browser,
  }) => {
    test.setTimeout(120_000);

    const contextA = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const contextB = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });

    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    const errors = [];
    for (const p of [pageA, pageB]) {
      p.on('pageerror', (err) => {
        const msg = String(err.message || '');
        if (
          !msg.includes('google.firestore.v1.Firestore') &&
          !msg.includes('127.0.0.1:8080')
        ) {
          errors.push(err.message);
        }
      });
    }

    try {
      // 1. Authenticate both devices as same student and start a fresh test on Device A
      await signInStudent(pageA, 'student2@test.local');
      await signInStudent(pageB, 'student2@test.local');

      await pageA.goto('/tests', { waitUntil: 'domcontentloaded' });
      const startNewBtn = pageA.getByRole('button', {
        name: /Начать новый вариант/i,
      });
      if (await startNewBtn.isVisible().catch(() => false)) {
        await startNewBtn.click();
        await pageA
          .getByRole('button', { name: /Да, начать новый/i })
          .click();
      } else {
        await pageA
          .getByRole('button', { name: /Начать пробный вариант/i })
          .click();
      }

      await expect(pageA).toHaveURL(/\/test\/.+/, { timeout: 20_000 });
      const testUrl = pageA.url();
      const sessionId = testUrl.split('/test/')[1];

      // 2. Device A answers Question 1 (index 0) and Question 2 (index 1)
      await selectAnswerOption(pageA, 0);
      await pageA.getByRole('button', { name: /Вперёд/i }).click();
      await selectAnswerOption(pageA, 0);
      await expect(pageA.getByText('Сохранено')).toBeVisible({
        timeout: 10_000,
      });
      await expect(
        pageA.getByRole('button', { name: /Открыть список вопросов \(2 из/i })
      ).toBeVisible();

      const timerSecA = await parseTimerSeconds(pageA);
      expect(timerSecA).toBeGreaterThan(3400);

      // 3. Open the exact same session on Device B and verify answers + timer recovery
      await pageB.goto(testUrl, { waitUntil: 'domcontentloaded' });
      const summaryB = pageB.getByLabel('Сводка по вопросам');
      await expect(summaryB).toContainText(/Отвечено:\s*2/, {
        timeout: 15_000,
      });
      const timerSecB = await parseTimerSeconds(pageB);
      expect(Math.abs(timerSecA - timerSecB)).toBeLessThanOrEqual(15);
      await expect(
        pageB.getByRole('group').locator('input').first()
      ).toBeChecked();

      // 4. Device A goes offline and edits Question 2 locally -> pending unsynced edit
      await contextA.setOffline(true);
      await pageA.evaluate(() => window.dispatchEvent(new Event('offline')));
      await expect(
        pageA.getByText('Нет подключения', { exact: true })
      ).toBeVisible();
      await selectAnswerOption(pageA, 1);

      // 5. Device B stays online, changes Question 1 answer (index 0) and answers Question 3 (index 2)
      await pageB.getByRole('button', { name: /^Вопрос 1\b/i }).click();
      await selectAnswerOption(pageB, 1);
      await pageB.getByRole('button', { name: /^Вопрос 3\b/i }).click();
      await selectAnswerOption(pageB, 0);
      await expect(summaryB).toContainText(/Отвечено:\s*3/, {
        timeout: 10_000,
      });
      await expect(pageB.getByText('Сохранено')).toBeVisible({
        timeout: 10_000,
      });

      // 6. Device A reconnects -> receives newer remote revision while holding unsynced local changes -> conflict banner appears
      await contextA.setOffline(false);
      await pageA.waitForTimeout(150);
      await pageA.evaluate(() => window.dispatchEvent(new Event('online')));
      const conflictBanner = pageA.getByTestId('sync-conflict-banner');
      await expect(conflictBanner).toBeVisible({ timeout: 15_000 });

      // Resolve conflict #1 on Device A by accepting server version from Device B
      await pageA.getByRole('button', { name: /Принять с сервера/i }).click();
      await expect(conflictBanner).toBeHidden();
      await expect(
        pageA.getByRole('button', { name: /Открыть список вопросов \(3 из/i })
      ).toBeVisible({ timeout: 10_000 });

      // 6b. Conflict #2: Device A edits Q4 offline while Device B edits Q5 online -> Device A resolves by keeping LOCAL ("Оставить текущие")
      await contextA.setOffline(true);
      await pageA.evaluate(() => window.dispatchEvent(new Event('offline')));
      await expect(
        pageA.getByText('Нет подключения', { exact: true })
      ).toBeVisible();
      await pageA
        .getByRole('button', { name: /Открыть список вопросов/i })
        .click();
      await pageA.getByRole('button', { name: /^Вопрос 4\b/i }).click();
      await selectAnswerOption(pageA, 1);

      await pageB.getByRole('button', { name: /^Вопрос 5\b/i }).click();
      await selectAnswerOption(pageB, 0);
      await expect(pageB.getByText('Сохранено')).toBeVisible({
        timeout: 10_000,
      });

      await contextA.setOffline(false);
      await pageA.waitForTimeout(150);
      await pageA.evaluate(() => window.dispatchEvent(new Event('online')));
      await expect(conflictBanner).toBeVisible({ timeout: 15_000 });
      await pageA.getByRole('button', { name: /Оставить текущие/i }).click();
      await expect(conflictBanner).toBeHidden();
      await expect(pageA.getByText('Сохранено')).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        pageB.getByRole('button', { name: /Вопрос 4, отвечен/i })
      ).toBeVisible({ timeout: 15_000 });

      // 7. Temporary navigate away from exam -> active exam guard stays active, returning preserves answers
      await pageA.getByRole('link', { name: /PrepByte/i }).click();
      await expect(pageA).toHaveURL(/\/$/, { timeout: 15_000 });
      const activeGuard = await pageA.evaluate(() =>
        sessionStorage.getItem('prepbyte_active_exam_guard')
      );
      expect(activeGuard).toBe(sessionId);

      await pageA.goto(testUrl, { waitUntil: 'domcontentloaded' });
      await expect(
        pageA.getByRole('button', { name: /Открыть список вопросов \(4 из/i })
      ).toBeVisible({ timeout: 15_000 });

      // 8. Disconnect internet on Device A, answer Question 5 offline, verify zero answer loss after reconnect & reload
      await contextA.setOffline(true);
      await pageA.evaluate(() => window.dispatchEvent(new Event('offline')));
      await expect(
        pageA.getByText('Нет подключения', { exact: true })
      ).toBeVisible();

      await pageA
        .getByRole('button', { name: /Открыть список вопросов/i })
        .click();
      await pageA.getByRole('button', { name: /^Вопрос 5\b/i }).click();
      await selectAnswerOption(pageA, 0);
      await expect(
        pageA.getByRole('button', { name: /Открыть список вопросов \(5 из/i })
      ).toBeVisible();

      // Reconnect Device A -> autosave flushes offline answer to Firestore
      await contextA.setOffline(false);
      await pageA.waitForTimeout(150);
      await pageA.evaluate(() => window.dispatchEvent(new Event('online')));
      await expect(pageA.getByText('Сохранено')).toBeVisible({
        timeout: 15_000,
      });

      // 9. Reload Device A and verify all 5 answers persisted (zero loss)
      await pageA.reload({ waitUntil: 'domcontentloaded' });
      await expect(
        pageA.getByRole('button', { name: /Открыть список вопросов \(5 из/i })
      ).toBeVisible({ timeout: 15_000 });
      await expect(summaryB).toContainText(/Отвечено:\s*5/, {
        timeout: 15_000,
      });

      // 10. Finish exam on Device A and verify both devices transition to Results view
      await pageA.getByRole('button', { name: 'Завершить' }).click();
      await pageA.getByRole('button', { name: 'Да, завершить' }).click();
      await expect(pageA.getByText(/Результаты тестирования/i)).toBeVisible({
        timeout: 20_000,
      });
      await expect(pageB.getByText(/Результаты тестирования/i)).toBeVisible({
        timeout: 20_000,
      });

      // 11. Verify impossibility of re-completing session on reload & server callable idempotency
      await pageA.reload({ waitUntil: 'domcontentloaded' });
      await expect(pageA.getByText(/Результаты тестирования/i)).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        pageA.getByRole('button', { name: 'Завершить' })
      ).toBeHidden();

      const idToken = await getFirebaseIdToken(pageA);
      expect(idToken).toBeTruthy();

      const secondSubmitRes = await pageA.evaluate(
        async ({ sid, token }) => {
          const resp = await fetch(
            'http://127.0.0.1:5001/prepbyte-ba7f8/us-central1/submitExamSession',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                data: { sessionId: sid, answers: {} },
              }),
            }
          );
          return {
            ok: resp.ok,
            status: resp.status,
            json: await resp.json(),
          };
        },
        { sid: sessionId, token: idToken }
      );

      expect(secondSubmitRes.ok).toBe(true);
      expect(secondSubmitRes.json?.result?.alreadySubmitted).toBe(true);
      expect(errors).toEqual([]);
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});
