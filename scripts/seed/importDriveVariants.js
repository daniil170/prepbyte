import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { validateQuestion } from '../../src/features/question-bank/domain/questionValidation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FIXTURES_DIR = path.join(__dirname, 'fixtures', 'drive-variants');
const BATCH_CHUNK_SIZE = 200;

/**
 * Loads and validates all Drive variant JSON fixtures.
 *
 * @param {string} [fixturesDir=FIXTURES_DIR]
 * @returns {Array<object>}
 */
export function loadAndValidateDriveVariants(fixturesDir = FIXTURES_DIR) {
  if (!fs.existsSync(fixturesDir)) {
    throw new Error(`Директория фикстур не найдена: ${fixturesDir}`);
  }

  const files = fs
    .readdirSync(fixturesDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  if (files.length === 0) {
    throw new Error(`В директории ${fixturesDir} не найдено JSON файлов.`);
  }

  const variants = [];
  for (const file of files) {
    const fullPath = path.join(fixturesDir, file);
    const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));

    if (
      !parsed ||
      !Array.isArray(parsed.questions) ||
      parsed.questions.length === 0
    ) {
      throw new Error(
        `Некорректный формат файла ${file}: отсутствует массив questions.`
      );
    }

    for (const q of parsed.questions) {
      const errs = validateQuestion(q);
      if (errs.length > 0) {
        throw new Error(
          `Ошибка валидации в ${file} (${q.id}): ${errs.join('; ')}`
        );
      }
    }

    variants.push(parsed);
  }

  return variants;
}

function initAdminFirestore({ useEmulator = false } = {}) {
  if (useEmulator) {
    process.env.FIRESTORE_EMULATOR_HOST =
      process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
    const app =
      getApps().length === 0
        ? initializeApp({ projectId: 'prepbyte-ba7f8' })
        : getApps()[0];
    return getFirestore(app);
  }

  const saPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (saPath) {
    if (!fs.existsSync(saPath)) {
      throw new Error(`Файл сервисного аккаунта не найден: ${saPath}`);
    }
    const sa = JSON.parse(fs.readFileSync(saPath, 'utf8'));
    const app =
      getApps().length === 0
        ? initializeApp({
            credential: cert(sa),
            projectId: sa.project_id || 'prepbyte-ba7f8',
          })
        : getApps()[0];
    return getFirestore(app);
  }

  // Fallback to Application Default Credentials if configured via gcloud
  const app =
    getApps().length === 0
      ? initializeApp({ projectId: 'prepbyte-ba7f8' })
      : getApps()[0];
  return getFirestore(app);
}

/**
 * Uploads validated Drive variants to Cloud Firestore (`questions`, `question_answers`, `variants`).
 *
 * @param {object} [options]
 * @param {boolean} [options.dryRun=true]
 * @param {boolean} [options.useEmulator=false]
 */
export async function importDriveVariants({
  dryRun = true,
  useEmulator = false,
} = {}) {
  const variants = loadAndValidateDriveVariants();
  const totalQuestions = variants.reduce(
    (sum, v) => sum + v.questions.length,
    0
  );

  console.log(
    `📦 Найдено проверенных вариантов: ${variants.length} (${totalQuestions} заданий)`
  );
  for (const v of variants) {
    console.log(
      `   - ${v.variantId}: "${v.title}" (${v.questions.length} заданий, ${v.maxPoints} баллов)`
    );
  }

  if (dryRun) {
    console.log(
      '\n✅ Проверка (dry-run) прошла успешно! Запись в базу не выполнялась.'
    );
    console.log(
      '   Для загрузки в боевую базу Firestore запустите с флагом --upload:'
    );
    console.log(
      '   GOOGLE_APPLICATION_CREDENTIALS="/path/to/serviceAccount.json" node scripts/seed/importDriveVariants.js --upload'
    );
    return {
      dryRun: true,
      variantsCount: variants.length,
      questionsCount: totalQuestions,
    };
  }

  const db = initAdminFirestore({ useEmulator });
  const now = Date.now();
  let writtenQuestions = 0;

  for (const v of variants) {
    await db
      .collection('variants')
      .doc(v.variantId)
      .set(
        {
          variantId: v.variantId,
          title: v.title,
          source: v.source || '',
          createdAt: v.createdAt || new Date().toISOString(),
          questionCount: v.questions.length,
          maxPoints: v.maxPoints || 50,
          singleChoiceCount: v.questions.filter((q) => q.number <= 30).length,
          multiChoiceCount: v.questions.filter((q) => q.number > 30).length,
          isCanonical: true,
          updatedAt: now,
        },
        { merge: true }
      );

    for (let i = 0; i < v.questions.length; i += BATCH_CHUNK_SIZE) {
      const slice = v.questions.slice(i, i + BATCH_CHUNK_SIZE);
      const batch = db.batch();

      for (const q of slice) {
        const publicRef = db.collection('questions').doc(q.id);
        const answerRef = db.collection('question_answers').doc(q.id);

        batch.set(
          publicRef,
          {
            topic: q.topic,
            questionText: q.questionText,
            options: Array.isArray(q.options) ? [...q.options] : [],
            type: q.type || (q.multiple ? 'multiple' : 'single'),
            multiple: Boolean(q.multiple && q.type !== 'matching'),
            ...(q.matching ? { matching: q.matching } : {}),
            ...(q.contextId ? { contextId: q.contextId } : {}),
            ...(q.contextTitle ? { contextTitle: q.contextTitle } : {}),
            ...(q.contextText ? { contextText: q.contextText } : {}),
            ...(typeof q.contextOrder === 'number'
              ? { contextOrder: q.contextOrder }
              : {}),
            points: q.points || (q.type === 'matching' || q.multiple ? 2 : 1),
            maxPoints:
              q.maxPoints || (q.type === 'matching' || q.multiple ? 2 : 1),
            difficulty: q.difficulty || 'medium',
            number: q.number,
            variantId: v.variantId,
            variantSlug: v.variantId,
            status: 'active',
            version: q.version || 1,
            createdBy: 'admin_import',
            createdAt: now,
            updatedAt: now,
          },
          { merge: true }
        );

        batch.set(
          answerRef,
          {
            questionId: q.id,
            correctAnswers: [...(q.correctAnswers || [])],
            ...(q.correctMatches ? { correctMatches: q.correctMatches } : {}),
            explanation: q.explanation || '',
            version: q.version || 1,
            createdBy: 'admin_import',
            updatedAt: now,
          },
          { merge: true }
        );
      }

      await batch.commit();
      writtenQuestions += slice.length;
    }

    console.log(
      `✅ Загружен вариант ${v.variantId} (${v.questions.length} заданий)`
    );
  }

  console.log(
    `\n🎉 Успешно загружено ${writtenQuestions} заданий из ${variants.length} вариантов!`
  );
  return {
    dryRun: false,
    variantsCount: variants.length,
    questionsCount: writtenQuestions,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = new Set(process.argv.slice(2));
  const shouldUpload = args.has('--upload');
  const useEmulator = args.has('--emulator');

  importDriveVariants({ dryRun: !shouldUpload, useEmulator })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Ошибка импорта вариантов:', err.message);
      process.exit(1);
    });
}
