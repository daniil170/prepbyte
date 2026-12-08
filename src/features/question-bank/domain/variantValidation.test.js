import { describe, expect, it } from 'vitest';
import { validateVariantPayload } from './variantValidation';

describe('variantValidation domain module', () => {
  const createValidQuestion = (id, topic, isMulti = false) => ({
    id,
    topic,
    questionText: `Question text for ${id}`,
    options: isMulti
      ? ['Opt 1', 'Opt 2', 'Opt 3', 'Opt 4', 'Opt 5']
      : ['Opt 1', 'Opt 2', 'Opt 3', 'Opt 4'],
    correctAnswers: isMulti ? [0, 1] : [0],
    explanation: 'Explanation text here.',
    difficulty: 'easy',
    version: 1,
  });

  it('validates a standard 40-question UNT variant (30 single, 10 multi, 50 points)', () => {
    const questions = [];
    // 30 single-choice questions
    for (let i = 1; i <= 30; i++) {
      questions.push(createValidQuestion(`q-${i}`, 'python_loops', false));
    }
    // 10 multiple-choice questions
    for (let i = 31; i <= 40; i++) {
      questions.push(createValidQuestion(`q-${i}`, 'sql_queries', true));
    }

    const payload = {
      variantId: 'unt-test-v1',
      title: 'Тестовый вариант',
      questions,
    };

    const result = validateVariantPayload(payload);
    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.stats.totalQuestions).toBe(40);
    expect(result.stats.singleChoiceCount).toBe(30);
    expect(result.stats.multiChoiceCount).toBe(10);
    expect(result.stats.totalPoints).toBe(50);
    expect(result.stats.isStandard40UNT).toBe(true);
    expect(result.meta.variantId).toBe('unt-test-v1');
  });

  it('returns invalid if input is not an object or empty', () => {
    expect(validateVariantPayload(null).isValid).toBe(false);
    expect(validateVariantPayload('invalid string').isValid).toBe(false);
    expect(validateVariantPayload({}).isValid).toBe(false);
    expect(validateVariantPayload({ questions: [] }).isValid).toBe(false);
  });

  it('detects duplicate question IDs within the variant', () => {
    const payload = [
      createValidQuestion('dup-01', 'python_loops', false),
      createValidQuestion('dup-01', 'python_loops', false),
    ];

    const result = validateVariantPayload(payload);
    expect(result.isValid).toBe(false);
    expect(result.errors.some((err) => err.includes('дублирующиеся ID'))).toBe(
      true
    );
  });

  it('reports question-level domain validation errors', () => {
    const payload = [
      {
        id: 'bad-01',
        topic: 'non_existent_topic',
        questionText: '',
        options: ['A'], // Less than 2 options
        correctAnswers: [5], // Out of bounds
        explanation: '',
        difficulty: 'invalid_diff',
        version: -1,
      },
    ];

    const result = validateVariantPayload(payload);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(5);
  });

  it('generates warnings for non-standard question count and point sum', () => {
    const payload = [
      createValidQuestion('q-1', 'python_loops', false),
      createValidQuestion('q-2', 'python_loops', false),
    ];

    const result = validateVariantPayload(payload);
    expect(result.isValid).toBe(true);
    expect(result.stats.totalQuestions).toBe(2);
    expect(result.stats.totalPoints).toBe(2);
    expect(result.stats.isStandard40UNT).toBe(false);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('rejects 40-question variant if Part 1 (1-30) has multiple answers or Part 2 (31-40) has single answer', () => {
    const questions = [];
    for (let i = 1; i <= 30; i++) {
      questions.push(createValidQuestion(`q-${i}`, 'python_loops', false));
    }
    for (let i = 31; i <= 40; i++) {
      // Question 31 erroneously marked as single choice (1 correct answer)
      questions.push(
        createValidQuestion(`q-${i}`, 'sql_queries', i === 31 ? false : true)
      );
    }

    const result = validateVariantPayload({ questions });
    expect(result.isValid).toBe(false);
    expect(
      result.errors.some(
        (e) => e.includes('Часть 2, 31–40') && e.includes('Задание #31')
      )
    ).toBe(true);
  });

  it('validates an official 25/5/5/5 UNT variant (25 single, 5 context, 5 matching, 5 multiple, 50 points)', () => {
    const questions = [];
    for (let i = 1; i <= 25; i++) {
      questions.push({
        ...createValidQuestion(`q-${i}`, 'python_loops', false),
        type: 'single',
        status: 'needs-review',
        source: 'original-draft',
      });
    }
    for (let i = 26; i <= 30; i++) {
      questions.push({
        ...createValidQuestion(`q-${i}`, 'sql_queries', false),
        type: 'context',
        contextId: 'ctx-2026-01',
        contextTitle: 'Тестовый контекст',
        contextText: 'Описание таблицы и данных для блока 26–30.',
        contextOrder: i - 25,
        status: 'needs-review',
        source: 'original-draft',
      });
    }
    for (let i = 31; i <= 35; i++) {
      questions.push({
        id: `q-${i}`,
        type: 'matching',
        topic: 'network_protocols',
        difficulty: 'medium',
        questionText: `Соотнесите элементы #${i}:`,
        matching: {
          left: ['Элемент A', 'Элемент B'],
          right: ['Вариант 1', 'Вариант 2', 'Вариант 3', 'Вариант 4'],
        },
        correctMatches: { 0: 1, 1: 2 },
        explanation: 'Подробное объяснение.',
        version: 1,
        status: 'needs-review',
        source: 'original-draft',
      });
    }
    for (let i = 36; i <= 40; i++) {
      questions.push({
        ...createValidQuestion(`q-${i}`, 'security_basics', true),
        type: 'multiple',
        status: 'needs-review',
        source: 'original-draft',
      });
    }

    const result = validateVariantPayload({
      variantId: 'unt-var-2026-12-09-01',
      title: 'Официальный вариант 25/5/5/5',
      questions,
    });

    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.stats.totalQuestions).toBe(40);
    expect(result.stats.totalPoints).toBe(50);
    expect(result.stats.standaloneSingleCount).toBe(25);
    expect(result.stats.contextCount).toBe(5);
    expect(result.stats.matchingCount).toBe(5);
    expect(result.stats.strictMultipleCount).toBe(5);
    expect(result.stats.isStandard40UNT).toBe(true);
    expect(result.stats.isOfficial25555UNT).toBe(true);
  });

  it('rejects 25/5/5/5 variant when context questions have mismatched contextId or matching is in 36-40', () => {
    const questions = [];
    for (let i = 1; i <= 25; i++) {
      questions.push({ ...createValidQuestion(`q-${i}`, 'python_loops', false), type: 'single' });
    }
    for (let i = 26; i <= 30; i++) {
      questions.push({
        ...createValidQuestion(`q-${i}`, 'sql_queries', false),
        type: 'context',
        contextId: i === 30 ? 'ctx-other' : 'ctx-1',
      });
    }
    for (let i = 31; i <= 35; i++) {
      questions.push({ ...createValidQuestion(`q-${i}`, 'security_basics', true), type: 'multiple' });
    }
    for (let i = 36; i <= 40; i++) {
      questions.push({
        id: `q-${i}`,
        type: 'matching',
        topic: 'network_protocols',
        difficulty: 'medium',
        questionText: `Соотнесите элементы #${i}:`,
        matching: {
          left: ['Элемент A', 'Элемент B'],
          right: ['Вариант 1', 'Вариант 2', 'Вариант 3', 'Вариант 4'],
        },
        correctMatches: { 0: 0, 1: 1 },
        explanation: 'Пояснение.',
        version: 1,
      });
    }

    const result = validateVariantPayload({ questions });
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.includes('одному общему контексту'))).toBe(true);
    expect(result.errors.some((e) => e.includes('Блок соответствия, 31–35'))).toBe(true);
    expect(result.errors.some((e) => e.includes('Блок множественного выбора, 36–40'))).toBe(true);
  });
});
