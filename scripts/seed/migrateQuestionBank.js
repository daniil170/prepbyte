import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  isMatchingQuestion,
  parseMatchingFromQuestion,
} from '../../functions/scoringCore.js';
import { preprocessEducationalText } from '../../src/shared/lib/educationalContent.js';
import { detectQuestionTopic } from '../../src/features/question-bank/domain/topics.js';
import {
  auditQuestionQuality,
  validateQuestion,
} from '../../src/features/question-bank/domain/questionValidation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DRIVE_FIXTURES_DIR = path.join(__dirname, 'fixtures', 'drive-variants');

const CONTEXT_HEADER_LINE_REGEX =
  /^контекст(?:\s+для\s+(?:заданий|вопросов))?\s*(?:\d+\s*[-–—]\s*\d+)?\s*[:.-]?\s*/i;

/**
 * Safely normalizes an individual question item (matching, context, inline Python code, topic misclassifications)
 * without altering valid answer keys.
 *
 * @param {object} q
 * @param {object} [context={ variantId: '' }]
 * @returns {{ updated: object, changed: boolean, changes: string[] }}
 */
export function normalizeBankQuestion(q, { variantId = '' } = {}) {
  if (!q || typeof q !== 'object') {
    return { updated: q, changed: false, changes: [] };
  }

  let updated = { ...q };
  const changes = [];

  // 1. Convert legacy combo-option matching questions into first-class native matching format
  if (isMatchingQuestion(updated)) {
    const parsed = parseMatchingFromQuestion(updated);
    if (
      parsed &&
      parsed.left.length >= 2 &&
      parsed.right.length >= 2 &&
      Object.keys(parsed.correctMatches).length === parsed.left.length
    ) {
      const cleanMatching = {
        prompt: parsed.prompt || String(updated.questionText || '').split('\n')[0].trim(),
        left: [...parsed.left],
        right: [...parsed.right],
      };
      const cleanCorrectMatches = { ...parsed.correctMatches };
      const cleanCorrectAnswers = Object.keys(cleanCorrectMatches)
        .map((k) => Number(k))
        .sort((a, b) => a - b)
        .map((k) => cleanCorrectMatches[k]);

      const leftDirty =
        Array.isArray(updated.matching?.left) &&
        updated.matching.left.some(
          (item, i) => String(item).trim() !== cleanMatching.left[i]
        );

      if (
        updated.type !== 'matching' ||
        !updated.matching ||
        leftDirty ||
        (Array.isArray(updated.options) && updated.options.length > 0)
      ) {
        updated = {
          ...updated,
          type: 'matching',
          multiple: false,
          points: 2,
          maxPoints: 2,
          questionText: cleanMatching.prompt,
          options: [],
          matching: cleanMatching,
          correctMatches: cleanCorrectMatches,
          correctAnswers: cleanCorrectAnswers,
        };
        changes.push('converted-to-native-matching');
      }
    }
  }

  // 2. Decouple embedded "Контекст для заданий 26–30:" into contextId / contextTitle / contextText
  if (
    typeof updated.questionText === 'string' &&
    /^контекст(?=$|[\s:.\-–—])/i.test(updated.questionText.trim())
  ) {
    const rawText = updated.questionText.trim();
    const doubleNlIdx = rawText.indexOf('\n\n');
    if (doubleNlIdx !== -1) {
      const rawCtxBlock = rawText.slice(0, doubleNlIdx).trim();
      const subQuestionPrompt = rawText.slice(doubleNlIdx + 2).trim();
      const ctxLines = rawCtxBlock.split('\n');
      const cleanedHeader = ctxLines[0]
        .replace(CONTEXT_HEADER_LINE_REGEX, '')
        .trim();
      const titleMatch = cleanedHeader.match(/^[«"]([^»"]+)[»"]$/);
      const contextTitle = titleMatch
        ? titleMatch[1].trim()
        : cleanedHeader || 'Общий контекст';
      const contextBodyLines = [
        ...(cleanedHeader ? [cleanedHeader] : []),
        ...ctxLines.slice(1),
      ];
      const contextText = contextBodyLines.join('\n').trim();
      const slugBase = (variantId || updated.variantId || contextTitle)
        .toLowerCase()
        .replace(/[^a-z0-9а-яё]+/gi, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 48);

      updated = {
        ...updated,
        type: 'context',
        multiple: false,
        contextId: `ctx_${slugBase || 'shared'}`,
        contextTitle,
        contextText,
        contextOrder:
          typeof updated.contextOrder === 'number'
            ? updated.contextOrder
            : typeof updated.number === 'number' && updated.number >= 26
              ? updated.number - 25
              : 1,
        questionText: subQuestionPrompt,
      };
      changes.push('decoupled-context-metadata');
    }
  }

  // 3. Reconstruct readable fenced Python blocks where PDF extraction stripped newlines
  if (typeof updated.questionText === 'string' && !updated.questionText.includes('```')) {
    const formatted = preprocessEducationalText(updated.questionText);
    if (formatted !== updated.questionText) {
      updated.questionText = formatted;
      changes.push('formatted-inline-code');
    }
  }

  // 4. Fix unambiguous topic misclassifications (e.g. Business Model Canvas in spreadsheet_charts)
  const inferred = detectQuestionTopic(updated.questionText, updated.options);
  if (
    updated.topic === 'spreadsheet_charts' &&
    (inferred === 'it_startups' || inferred === 'computer_graphics')
  ) {
    updated.topic = inferred;
    changes.push(`fixed-topic:${inferred}`);
  } else if (
    updated.topic === 'web_technologies' &&
    inferred === 'computer_graphics' &&
    /векторн|растров|blender|3d/i.test(updated.questionText || '')
  ) {
    updated.topic = 'computer_graphics';
    changes.push('fixed-topic:computer_graphics');
  }

  // 5. Run quality audit and tag needsModeration only when genuine defects remain
  const audit = auditQuestionQuality(updated);
  if (audit.needsModeration && audit.qualityWarnings.length > 0) {
    // Only surface actionable moderation warnings
    updated.moderationWarnings = audit.qualityWarnings;
  } else {
    delete updated.moderationWarnings;
  }

  return {
    updated,
    changed: changes.length > 0,
    changes,
  };
}

/**
 * Normalizes all Drive variant JSON fixtures in place safely.
 */
export function migrateDriveFixtures(fixturesDir = DRIVE_FIXTURES_DIR) {
  const files = fs
    .readdirSync(fixturesDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  let totalUpdated = 0;
  for (const file of files) {
    const fullPath = path.join(fixturesDir, file);
    const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    let fileChanged = false;

    const nextQuestions = (parsed.questions || []).map((q) => {
      const { updated, changed } = normalizeBankQuestion(q, {
        variantId: parsed.variantId,
      });
      if (changed) {
        fileChanged = true;
        totalUpdated++;
      }
      const cleanForSave = { ...updated };
      delete cleanForSave.moderationWarnings;

      const errs = validateQuestion(cleanForSave);
      if (errs.length > 0) {
        throw new Error(`Ошибка миграции ${file} (${cleanForSave.id}): ${errs.join('; ')}`);
      }
      return cleanForSave;
    });

    if (fileChanged) {
      parsed.questions = nextQuestions;
      fs.writeFileSync(fullPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
      console.log(`✅ Обновлена фикстура ${file}`);
    }
  }

  return { filesProcessed: files.length, questionsUpdated: totalUpdated };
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
  if (saPath && fs.existsSync(saPath)) {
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

  const app =
    getApps().length === 0
      ? initializeApp({ projectId: 'prepbyte-ba7f8' })
      : getApps()[0];
  return getFirestore(app);
}

/**
 * Safely migrates existing Firestore /questions and /question_answers in place
 * WITHOUT deleting any user accounts, test_sessions, or exam_sessions.
 */
export async function migrateFirestoreBank({
  dryRun = true,
  useEmulator = false,
} = {}) {
  const db = initAdminFirestore({ useEmulator });
  const [qSnap, aSnap] = await Promise.all([
    db.collection('questions').get(),
    db.collection('question_answers').get(),
  ]);

  const ansMap = new Map(aSnap.docs.map((d) => [d.id, d.data()]));
  let updatedCount = 0;

  const updates = [];
  for (const docSnap of qSnap.docs) {
    const qData = docSnap.data();
    const ansData = ansMap.get(docSnap.id) || {};
    const merged = {
      id: docSnap.id,
      ...qData,
      correctAnswers: ansData.correctAnswers ?? qData.correctAnswers ?? [],
      ...(ansData.correctMatches !== undefined
        ? { correctMatches: ansData.correctMatches }
        : {}),
      explanation: ansData.explanation || qData.explanation || '',
    };

    const { updated, changed, changes } = normalizeBankQuestion(merged, {
      variantId: qData.variantId || '',
    });

    if (changed) {
      updates.push({ id: docSnap.id, updated, changes });
    }
  }

  console.log(
    `🔍 Проверено документов /questions: ${qSnap.size}, требуют обновления: ${updates.length}`
  );

  if (dryRun) {
    for (const u of updates.slice(0, 20)) {
      console.log(`   - [dry-run] ${u.id}: ${u.changes.join(', ')}`);
    }
    return { total: qSnap.size, updatedCount: 0, plannedCount: updates.length };
  }

  const BATCH_SIZE = 150;
  for (let i = 0; i < updates.length; i += BATCH_SIZE) {
    const slice = updates.slice(i, i + BATCH_SIZE);
    const batch = db.batch();
    const now = Date.now();

    for (const item of slice) {
      const q = item.updated;
      const pubRef = db.collection('questions').doc(item.id);
      const ansRef = db.collection('question_answers').doc(item.id);

      batch.set(
        pubRef,
        {
          topic: q.topic,
          type: q.type || (q.multiple ? 'multiple' : 'single'),
          multiple: Boolean(q.multiple && q.type !== 'matching'),
          questionText: q.questionText,
          options: Array.isArray(q.options) ? q.options : [],
          ...(q.matching ? { matching: q.matching } : {}),
          ...(q.contextId ? { contextId: q.contextId } : {}),
          ...(q.contextTitle ? { contextTitle: q.contextTitle } : {}),
          ...(q.contextText ? { contextText: q.contextText } : {}),
          ...(typeof q.contextOrder === 'number'
            ? { contextOrder: q.contextOrder }
            : {}),
          updatedAt: now,
        },
        { merge: true }
      );

      if (q.correctMatches) {
        batch.set(
          ansRef,
          {
            correctAnswers: q.correctAnswers || [],
            correctMatches: q.correctMatches,
            updatedAt: now,
          },
          { merge: true }
        );
      }
      updatedCount++;
    }

    await batch.commit();
  }

  console.log(`✅ Безопасно обновлено заданий в Firestore: ${updatedCount}`);
  return { total: qSnap.size, updatedCount, plannedCount: updates.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = new Set(process.argv.slice(2));
  const shouldFixtures = args.has('--fixtures');
  const shouldFirestore = args.has('--firestore');
  const shouldApply = args.has('--apply');
  const useEmulator = args.has('--emulator');

  (async () => {
    if (shouldFixtures) {
      const res = migrateDriveFixtures();
      console.log('Fixtures migrated:', res);
    }
    if (shouldFirestore) {
      const res = await migrateFirestoreBank({
        dryRun: !shouldApply,
        useEmulator,
      });
      console.log('Firestore migration result:', res);
    }
    if (!shouldFixtures && !shouldFirestore) {
      console.log(
        'Usage: node scripts/seed/migrateQuestionBank.js [--fixtures] [--firestore --emulator [--apply]]'
      );
    }
  })()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Migration failed:', err);
      process.exit(1);
    });
}
