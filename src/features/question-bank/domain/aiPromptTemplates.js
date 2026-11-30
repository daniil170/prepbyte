import { TOPICS } from './topics';

/**
 * Official UNT Computer Science 40-question variant structure specification.
 * - 1–25: Single choice (4 options, 1 correct, 1 pt each = 25 pts)
 * - 26–30: Context-based single choice (1 common stimulus + 5 questions, 1 pt each = 5 pts)
 * - 31–35: Matching (2 left items matched against numbered choices, 2 pts each = 10 pts)
 * - 36–40: Multiple choice (5–6 options, 1–3 correct, 2 pts each = 10 pts)
 * - Total max possible points: 50.
 */
export const VARIANT_SPECIFICATION = {
  totalQuestions: 40,
  maxPoints: 50,
  standaloneSingleCount: 25,
  contextCount: 5,
  singleChoiceCount: 30,
  matchingCount: 5,
  strictMultiChoiceCount: 5,
  multiChoiceCount: 10,
  singleChoiceOptionsCount: 4,
  multiChoiceMinOptions: 5,
  multiChoiceMaxOptions: 6,
  topicsCount: TOPICS.length,
};

/**
 * Expected JSON schema definition for AI variant generation output.
 */
export const AI_VARIANT_JSON_SCHEMA = {
  type: 'object',
  required: ['variantId', 'title', 'questions'],
  properties: {
    variantId: {
      type: 'string',
      description: 'Unique slug e.g. "unt-cs-2026-v1"',
    },
    title: { type: 'string', description: 'Variant display name in Russian' },
    questions: {
      type: 'array',
      minItems: 40,
      maxItems: 40,
      items: {
        type: 'object',
        required: [
          'id',
          'topic',
          'questionText',
          'correctAnswers',
          'explanation',
          'difficulty',
          'version',
        ],
        properties: {
          id: {
            type: 'string',
            description: 'Semantic ID e.g. "py-loop-v1-001"',
          },
          type: {
            type: 'string',
            enum: ['single', 'context', 'matching', 'multiple'],
          },
          topic: {
            type: 'string',
            enum: TOPICS.map((t) => t.id),
          },
          questionText: {
            type: 'string',
            description: 'Question text with markdown and fenced code blocks',
          },
          contextId: { type: 'string' },
          contextTitle: { type: 'string' },
          contextText: { type: 'string' },
          options: {
            type: 'array',
            items: { type: 'string' },
            minItems: 2,
            maxItems: 6,
          },
          matching: {
            type: 'object',
            properties: {
              left: { type: 'array', items: { type: 'string' } },
              right: { type: 'array', items: { type: 'string' } },
            },
          },
          correctMatches: { type: 'object' },
          correctAnswers: {
            type: 'array',
            items: { type: 'integer', minimum: 0 },
            minItems: 1,
          },
          explanation: {
            type: 'string',
            description: 'Step-by-step pedagogical Russian explanation',
          },
          difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
          version: { type: 'integer', minimum: 1 },
        },
      },
    },
  },
};

/**
 * Master system prompt for LLMs to generate high-fidelity UNT Computer Science exam variants.
 */
export const AI_VARIANT_SYSTEM_PROMPT = `
Ты — ведущий эксперт-методист по информатике и составитель официальных тестовых заданий для ЕНТ (Единого национального тестирования) Республики Казахстан (НЦТ РК).

ТВОЯ ЗАДАЧА:
Сгенерировать полноценный, стандартизированный экзаменационный вариант ЕНТ по Информатике, состоящий ровно из 40 заданий с суммарным весом 50 баллов.

РЕГЛАМЕНТ СТРУКТУРЫ ВАРИАНТА (40 заданий / 50 баллов):
1. Задания 1–25 (Одиночный выбор, type: "single", 1 балл каждое = 25 б.):
   - Ровно 4 варианта ответа (A, B, C, D), 1 правильный индекс в \`correctAnswers\`.
   - Минимум 60% практических расчётных задач (системы счисления, объём информации, трассировка циклов/рекурсии Python, алгебра логики и таблицы истинности, маски подсетей IPv4, формулы Excel с $A$1, SQL-запросы).
2. Задания 26–30 (Контекстный блок, type: "context", 1 балл каждое = 5 б.):
   - ОДИН общий контекст (Markdown-таблица базы данных/электронной таблицы или фрагмент кода) в полях \`contextId\`, \`contextTitle\`, \`contextText\` — и 5 связанных с ним вопросов с 4 вариантами ответа.
   - ЗАПРЕЩЕНО писать в \`questionText\` захардкоженные номера вроде «Контекст для заданий 26–30».
3. Задания 31–35 (Установление соответствия, type: "matching", 2 балла каждое = 10 б.):
   - Формат \`matching: { left: ["Элемент A", "Элемент B"], right: ["Вариант 1", "Вариант 2", "Вариант 3", "Вариант 4"] }\` + \`correctMatches: { "0": idxA, "1": idxB }\` + \`correctAnswers: [idxA, idxB]\`.
4. Задания 36–40 (Множественный выбор, type: "multiple", 2 балла каждое = 10 б.):
   - 5 или 6 вариантов ответа, от 1 до 3 правильных индексов в \`correctAnswers\`.
   - Одинаково правдоподобные дистракторы без очевидно абсурдных вариантов.

ФОРМАТИРОВАНИЕ КОНТЕНТА:
- Любой многострочный код Python, SQL, HTML оформляй в тройных backticks: \`\`\`python ... \`\`\`.
- Таблицы оформляй стандартными Markdown-таблицами \`| col1 | col2 |\n| :--- | :--- |\n...\`.
- Запрещено ссылаться на отсутствующие рисунки («см. рисунок», «на схеме»).

ОФИЦИАЛЬНЫЕ ТЕМЫ ЕНТ ПО ИНФОРМАТИКЕ:
${TOPICS.map((t, i) => `${i + 1}. ${t.id} — ${t.label}`).join('\n')}

ПРАВИЛО ВЕРИФИКАЦИИ (EXECUTE, DO NOT GUESS):
- Каждый расчёт, цикл Python, SQL-запрос, IP-маска и таблица истинности должны быть строго проверены.
- В поле \`explanation\` приводи пошаговое решение с конечным выводом.
- Верни ТОЛЬКО валидный JSON-объект по схеме без markdown-обёрток вокруг JSON.
`.trim();

/**
 * Builds user prompt for variant generation with optional custom parameters.
 */
export function buildAiVariantPrompt({
  variantSlug = 'unt-2026-gen',
  difficultyDistribution = '25% easy, 50% medium, 25% hard',
} = {}) {
  return `
Сгенерируй экзаменационный вариант ЕНТ по Информатике (40 заданий / 50 баллов).
Параметры:
- variantId: "${variantSlug}"
- Распределение сложности: ${difficultyDistribution}
- Блоки: 1–25 одиночный выбор (практика + теория), 26–30 единый контекстный блок (contextId + contextText + 5 вопросов), 31–35 соответствие (type: "matching"), 36–40 множественный выбор (1–3 правильных из 5–6 вариантов).
- Сбалансированное покрытие всех разделов информатики (системы счисления, измерение информации, логика, Python, массивы/алгоритмы, SQL, Excel, сети, ИБ, веб, архитектура, графика).
- Формат: Строго чистый JSON по указанной схеме.
`.trim();
}

/**
 * Builds user prompt for a focused topic deep-dive set.
 */
export function buildTopicDeepDivePrompt({
  topicId,
  count = 10,
  difficulty = 'medium',
} = {}) {
  return `
Сгенерируй тематический интенсив заданий ЕНТ по Информатике.
Параметры:
- Тема: "${topicId}"
- Количество заданий: ${count} (задания 1-${Math.max(1, count - 3)}: одиночный выбор по 1 баллу, задания ${Math.max(2, count - 2)}-${count}: соответствие или множественный выбор по 2 балла)
- Уровень сложности: ${difficulty}
- Обязательны практические расчётные задачи с кодом/таблицами в Markdown и подробными объяснениями.
- Формат: Строго валидный JSON по указанной схеме.
`.trim();
}
