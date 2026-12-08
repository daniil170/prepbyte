import { auditQuestionQuality, validateQuestion } from './questionValidation.js';
import { TOPICS } from './topics.js';
import { getQuestionType } from '#scoring-core';

/**
 * Validates a complete variant payload (either an array of questions or an object with a questions array).
 * Enforces official UNT Informatics structure, duplicate checks, score calculation,
 * context group consistency, and question quality checks.
 *
 * @param {object|Array} payload - Parsed JSON variant data.
 * @returns {object} Validation summary with errors, warnings, stats, questions, meta.
 */
export function validateVariantPayload(payload) {
  const errors = [];
  const warnings = [];

  if (!payload || typeof payload !== 'object') {
    return {
      isValid: false,
      errors: [
        'Данные варианта должны быть валидным JSON-объектом или массивом.',
      ],
      warnings: [],
      stats: null,
      questions: [],
      meta: {},
    };
  }

  let questions = [];
  let meta = {};

  if (Array.isArray(payload)) {
    questions = payload;
  } else if (Array.isArray(payload.questions)) {
    questions = payload.questions;
    meta = {
      variantId: payload.variantId || '',
      title: payload.title || '',
    };
  } else {
    return {
      isValid: false,
      errors: [
        'Файл должен содержать массив заданий или объект со свойством "questions" (массив заданий).',
      ],
      warnings: [],
      stats: null,
      questions: [],
      meta: {},
    };
  }

  if (questions.length === 0) {
    return {
      isValid: false,
      errors: ['Вариант не содержит заданий (массив пуст).'],
      warnings: [],
      stats: null,
      questions: [],
      meta,
    };
  }

  const idSet = new Set();
  const duplicateIds = new Set();

  let totalPoints = 0;
  let singleChoiceCount = 0;
  let contextChoiceCount = 0;
  let matchingChoiceCount = 0;
  let multiChoiceCount = 0;
  const topicCounts = {};
  const difficultyCounts = { easy: 0, medium: 0, hard: 0 };

  TOPICS.forEach((t) => {
    topicCounts[t.id] = 0;
  });

  const contextIdsInBlock2 = new Set();
  const questionTypes = [];

  questions.forEach((q, index) => {
    if (!q || typeof q !== 'object') {
      errors.push(`Задание #${index + 1}: элемент не является объектом.`);
      questionTypes.push(null);
      return;
    }

    if (q.id) {
      if (idSet.has(q.id)) {
        duplicateIds.add(q.id);
      } else {
        idSet.add(q.id);
      }
    }

    const qErrors = validateQuestion(q);
    if (qErrors.length > 0) {
      qErrors.forEach((err) => {
        errors.push(`Задание #${index + 1} [${q.id || 'без ID'}]: ${err}`);
      });
    }

    const qualityAudit = auditQuestionQuality(q);
    if (qualityAudit.qualityWarnings.length > 0) {
      qualityAudit.qualityWarnings.forEach((w) => {
        warnings.push(`Задание #${index + 1} [${q.id || 'без ID'}]: ${w}`);
      });
    }

    const qType = getQuestionType(q);
    questionTypes.push(qType);
    const points = qType === 'matching' || qType === 'multiple' ? 2 : 1;
    totalPoints += points;

    if (qType === 'matching') {
      matchingChoiceCount += 1;
    } else if (qType === 'multiple') {
      multiChoiceCount += 1;
    } else if (qType === 'context') {
      contextChoiceCount += 1;
      if (index >= 25 && index < 30 && q.contextId) {
        contextIdsInBlock2.add(q.contextId);
      }
    } else {
      singleChoiceCount += 1;
    }

    if (q.topic && topicCounts[q.topic] !== undefined) {
      topicCounts[q.topic] += 1;
    }

    if (q.difficulty && difficultyCounts[q.difficulty] !== undefined) {
      difficultyCounts[q.difficulty] += 1;
    }

    // For full 40-question variants, enforce UNT Part 1 (1–30 = 1 pt) vs Part 2 (31–40 = 2 pts)
    if (questions.length === 40) {
      if (index < 30 && points > 1) {
        errors.push(
          `Задание #${index + 1} (Часть 1, 1–30): должно оцениваться в 1 балл (текущий тип: ${qType}).`
        );
      } else if (index >= 30 && (qType === 'single' || qType === 'context')) {
        errors.push(
          `Задание #${index + 1} (Часть 2, 31–40): должно быть на соответствие (matching) или с множественным выбором (multiple).`
        );
      }
    }
  });

  if (duplicateIds.size > 0) {
    errors.push(
      `Обнаружены дублирующиеся ID заданий: ${Array.from(duplicateIds).join(', ')}`
    );
  }

  // Enforce 25/5/5/5 block placement whenever context or matching questions are used in a 40-question variant
  if (questions.length === 40 && (contextChoiceCount > 0 || matchingChoiceCount > 0)) {
    questionTypes.forEach((qType, index) => {
      const q = questions[index];
      if (!q || !qType) return;

      if (contextChoiceCount > 0) {
        if (index < 25 && qType !== 'single') {
          errors.push(
            `Задание #${index + 1} (Блок 1, 1–25): должно иметь тип single (получено: ${qType}).`
          );
        }
        if (index >= 25 && index < 30) {
          if (qType !== 'context') {
            errors.push(
              `Задание #${index + 1} (Контекстный блок, 26–30): должно иметь тип context (получено: ${qType}).`
            );
          } else if (!q.contextId || !String(q.contextId).trim()) {
            errors.push(
              `Задание #${index + 1} (Контекстный блок, 26–30): отсутствует обязательное поле contextId.`
            );
          }
        }
      }

      if (matchingChoiceCount > 0) {
        if (index >= 30 && index < 35 && qType !== 'matching') {
          errors.push(
            `Задание #${index + 1} (Блок соответствия, 31–35): должно иметь тип matching (получено: ${qType}).`
          );
        }
        if (index >= 35 && index < 40 && qType !== 'multiple') {
          errors.push(
            `Задание #${index + 1} (Блок множественного выбора, 36–40): должно иметь тип multiple (получено: ${qType}).`
          );
        }
      }
    });
  }

  if (contextIdsInBlock2.size > 1) {
    errors.push(
      `Задания контекстного блока №26–30 должны принадлежать одному общему контексту (обнаружено: ${Array.from(contextIdsInBlock2).join(', ')}).`
    );
  }

  const coveredTopicsCount = Object.values(topicCounts).filter(
    (count) => count > 0
  ).length;

  const isOfficial25555UNT =
    questions.length === 40 &&
    singleChoiceCount === 25 &&
    contextChoiceCount === 5 &&
    contextIdsInBlock2.size === 1 &&
    matchingChoiceCount === 5 &&
    multiChoiceCount === 5 &&
    totalPoints === 50;

  const isStandard40UNT =
    questions.length === 40 &&
    singleChoiceCount + contextChoiceCount === 30 &&
    matchingChoiceCount + multiChoiceCount === 10 &&
    totalPoints === 50;

  if (questions.length !== 40) {
    warnings.push(
      `Стандартный вариант ЕНТ содержит 40 заданий (в текущем файле: ${questions.length}).`
    );
  }

  if (questions.length === 40 && totalPoints !== 50) {
    warnings.push(
      `Сумма баллов составляет ${totalPoints} из 50 стандартных для ЕНТ (30×1 + 10×2).`
    );
  }

  if (coveredTopicsCount < 10) {
    warnings.push(
      `Охвачено ${coveredTopicsCount} тем из спецификации ЕНТ по информатике.`
    );
  }

  const isValid = errors.length === 0;

  return {
    isValid,
    errors,
    warnings,
    stats: {
      totalQuestions: questions.length,
      totalPoints,
      singleChoiceCount: singleChoiceCount + contextChoiceCount,
      standaloneSingleCount: singleChoiceCount,
      contextCount: contextChoiceCount,
      matchingCount: matchingChoiceCount,
      multiChoiceCount: matchingChoiceCount + multiChoiceCount,
      strictMultipleCount: multiChoiceCount,
      topicCounts,
      difficultyCounts,
      coveredTopicsCount,
      isStandard40UNT,
      isOfficial25555UNT,
    },
    questions,
    meta,
  };
}
