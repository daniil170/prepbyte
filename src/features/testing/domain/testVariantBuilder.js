import {
  MULTI_CHOICE_QUESTION_COUNT,
  SINGLE_CHOICE_QUESTION_COUNT,
  getSubjectSpecification,
} from './testConfig';
import { getQuestionType } from '#scoring-core';

function shuffle(array, rng = Math.random) {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

/**
 * Extracts a stable context key for a question if it belongs to a shared-context group.
 * Prevents context questions from leaking into standalone single-choice blocks or mixing contexts.
 *
 * @param {object} q
 * @returns {string|null}
 */
export function resolveQuestionContextKey(q) {
  if (!q || typeof q !== 'object') return null;
  if (q.contextId && typeof q.contextId === 'string' && q.contextId.trim()) {
    return q.contextId.trim();
  }
  if (q.contextText && typeof q.contextText === 'string' && q.contextText.trim()) {
    return `ctx:${q.contextText.trim().slice(0, 120)}`;
  }
  if (typeof q.questionText === 'string') {
    const text = q.questionText.trim();
    if (/^контекст(?=$|[\s:.\-–—])/i.test(text)) {
      const firstLine = text.split('\n')[0].trim();
      const titleMatch = firstLine.match(/[«"]([^»"]+)[»"]/);
      if (titleMatch) return `ctx:${titleMatch[1].trim()}`;
      return `ctx:${text.slice(0, 140)}`;
    }
  }
  if (q.type === 'context') {
    return `ctx_misc_${q.id}`;
  }
  return null;
}

/**
 * Selects questions from a single pool using the four-phase novelty and topic balancing algorithm.
 *
 * @param {Array<object>} pool
 * @param {number} quota
 * @param {Record<string, { timesSeen: number, lastSeenAt: number }>} exposure
 * @param {() => number} random
 * @returns {Array<object>}
 */
function selectFromPool(pool, quota, exposure, random) {
  if (quota <= 0 || !Array.isArray(pool) || pool.length === 0) {
    return [];
  }

  if (pool.length <= quota) {
    return shuffle(pool, random);
  }

  const distinctTopics = Array.from(
    new Set(pool.map((q) => q.topic || 'unknown'))
  );
  const topicsInPool = Math.max(1, distinctTopics.length);
  const topicCap = Math.ceil(quota / topicsInPool) + 1;

  const unseenQuestions = [];
  const seenQuestions = [];

  for (const q of pool) {
    const timesSeen = exposure?.[q.id]?.timesSeen || 0;
    if (timesSeen === 0) {
      unseenQuestions.push(q);
    } else {
      seenQuestions.push(q);
    }
  }

  const selected = [];
  const selectedIds = new Set();
  const topicCounts = {};

  const unseenByTopic = new Map();
  for (const topic of distinctTopics) {
    unseenByTopic.set(topic, []);
  }
  for (const q of unseenQuestions) {
    const topic = q.topic || 'unknown';
    if (!unseenByTopic.has(topic)) {
      unseenByTopic.set(topic, []);
    }
    unseenByTopic.get(topic).push(q);
  }

  for (const [topic, items] of unseenByTopic.entries()) {
    unseenByTopic.set(topic, shuffle(items, random));
  }

  const shuffledTopics = shuffle([...distinctTopics], random);

  // Phase (a): never-seen questions with per-topic cap
  while (selected.length < quota) {
    let addedInRound = false;
    for (const topic of shuffledTopics) {
      if (selected.length >= quota) break;
      const currentTopicCount = topicCounts[topic] || 0;
      if (currentTopicCount >= topicCap) continue;
      const list = unseenByTopic.get(topic);
      if (list && list.length > 0) {
        const item = list.pop();
        selected.push(item);
        selectedIds.add(item.id);
        topicCounts[topic] = currentTopicCount + 1;
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
  }

  // Phase (b): never-seen questions with cap relaxed
  if (selected.length < quota) {
    const remainingUnseen = [];
    for (const topic of shuffledTopics) {
      const list = unseenByTopic.get(topic);
      if (list && list.length > 0) remainingUnseen.push(...list);
    }
    for (const item of shuffle(remainingUnseen, random)) {
      if (selected.length >= quota) break;
      selected.push(item);
      selectedIds.add(item.id);
      topicCounts[item.topic] = (topicCounts[item.topic] || 0) + 1;
    }
  }

  if (selected.length >= quota) {
    return shuffle(selected, random);
  }

  const seenCandidates = seenQuestions
    .filter((q) => !selectedIds.has(q.id))
    .map((q) => ({
      item: q,
      timesSeen: exposure?.[q.id]?.timesSeen || 0,
      lastSeenAt: exposure?.[q.id]?.lastSeenAt || 0,
      rand: random(),
    }));

  seenCandidates.sort((a, b) => {
    if (a.timesSeen !== b.timesSeen) return a.timesSeen - b.timesSeen;
    if (a.lastSeenAt !== b.lastSeenAt) return a.lastSeenAt - b.lastSeenAt;
    return a.rand - b.rand;
  });

  const remainingSeenAfterCap = [];
  for (const candidate of seenCandidates) {
    if (selected.length >= quota) break;
    const item = candidate.item;
    const currentTopicCount = topicCounts[item.topic] || 0;
    if (currentTopicCount < topicCap) {
      selected.push(item);
      selectedIds.add(item.id);
      topicCounts[item.topic] = currentTopicCount + 1;
    } else {
      remainingSeenAfterCap.push(item);
    }
  }

  if (selected.length < quota) {
    for (const item of remainingSeenAfterCap) {
      if (selected.length >= quota) break;
      if (!selectedIds.has(item.id)) {
        selected.push(item);
        selectedIds.add(item.id);
        topicCounts[item.topic] = (topicCounts[item.topic] || 0) + 1;
      }
    }
  }

  return shuffle(selected, random);
}

/**
 * Selects a single contiguous complete context group (e.g. 5 questions sharing the same stimulus).
 *
 * @param {Map<string, Array<object>>} contextGroups
 * @param {number} requiredCount
 * @param {Record<string, { timesSeen: number, lastSeenAt: number }>} exposure
 * @param {() => number} random
 * @returns {{ groupId: string|null, questions: Array<object> }}
 */
function selectBestContextGroup(contextGroups, requiredCount, exposure, random) {
  const candidates = [];

  for (const [groupId, items] of contextGroups.entries()) {
    if (items.length < requiredCount) continue;
    const sortedItems = [...items].sort((a, b) => {
      const oa = a.contextOrder ?? a.number ?? 0;
      const ob = b.contextOrder ?? b.number ?? 0;
      return oa - ob;
    });
    const slice = sortedItems.slice(0, requiredCount);
    const totalSeen = slice.reduce(
      (sum, q) => sum + (exposure?.[q.id]?.timesSeen || 0),
      0
    );
    const latestSeen = slice.reduce(
      (max, q) => Math.max(max, exposure?.[q.id]?.lastSeenAt || 0),
      0
    );
    candidates.push({
      groupId,
      questions: slice,
      avgSeen: totalSeen / slice.length,
      latestSeen,
      rand: random(),
    });
  }

  if (candidates.length === 0) {
    return { groupId: null, questions: [] };
  }

  candidates.sort((a, b) => {
    if (a.avgSeen !== b.avgSeen) return a.avgSeen - b.avgSeen;
    if (a.latestSeen !== b.latestSeen) return a.latestSeen - b.latestSeen;
    return a.rand - b.rand;
  });

  return {
    groupId: candidates[0].groupId,
    questions: candidates[0].questions,
  };
}

/**
 * Builds a novelty-aware, topic-balanced, structure-compliant UNT test variant.
 *
 * Official Kazakhstan UNT Informatics structure (40 questions, 50 max points):
 * - 1..25: 25 single-choice (1 pt each)
 * - 26..30: 5 contiguous questions belonging to ONE shared context (1 pt each)
 * - 31..35: 5 matching questions (2 pts each)
 * - 36..40: 5 multiple-choice questions (2 pts each)
 *
 * When a custom subject or legacy explicit structure/count is specified, respects those parameters
 * without blindly applying Informatics rules to other subjects.
 *
 * @param {Array<object>} questions - Available questions in bank.
 * @param {object} [options]
 * @returns {{
 *   questionIds: string[],
 *   newQuestionCount: number,
 *   structureSummary: {
 *     subject: string,
 *     singleCount: number,
 *     contextCount: number,
 *     matchingCount: number,
 *     multipleCount: number,
 *     maxScore: number,
 *     contextGroupId: string|null,
 *   }
 * }}
 */
export function buildTestVariant(
  questions,
  {
    subject = 'informatics',
    count,
    structure,
    singleChoiceCount,
    multiChoiceCount,
    exposure = {},
    random = Math.random,
  } = {}
) {
  if (!Array.isArray(questions)) {
    throw new Error('Вопросы должны быть переданы массивом.');
  }

  // Deduplicate input bank by question ID first and isolate by subject
  const seenBankIds = new Set();
  const uniqueBank = [];
  for (const q of questions) {
    if (!q || !q.id || seenBankIds.has(q.id)) continue;
    if (q.status === 'archived') continue;
    const qSubject = q.subject || 'informatics';
    if (qSubject !== subject) continue;
    seenBankIds.add(q.id);
    uniqueBank.push(q);
  }

  const hasLegacyOverrides = Boolean(
    structure ||
      singleChoiceCount !== undefined ||
      multiChoiceCount !== undefined ||
      (count !== undefined && count !== 40) ||
      subject !== 'informatics'
  );

  // Partition questions into mutually exclusive blocks
  const singlePool = [];
  const matchingPool = [];
  const multiplePool = [];
  const contextGroups = new Map();

  for (const q of uniqueBank) {
    const contextKey = resolveQuestionContextKey(q);
    if (contextKey) {
      if (!contextGroups.has(contextKey)) {
        contextGroups.set(contextKey, []);
      }
      contextGroups.get(contextKey).push(q);
      continue; // CRITICAL: never allow context questions to leak into standalone singlePool
    }

    const qType = getQuestionType(q);
    if (qType === 'matching') {
      matchingPool.push(q);
    } else if (qType === 'multiple') {
      multiplePool.push(q);
    } else {
      singlePool.push(q);
    }
  }

  const spec = getSubjectSpecification(subject);

  if (hasLegacyOverrides) {
    const targetSingle =
      structure?.single ??
      singleChoiceCount ??
      spec.blocks?.single?.count ??
      SINGLE_CHOICE_QUESTION_COUNT;
    const specPart2Count =
      spec.blocks?.matching || spec.blocks?.multiple
        ? (spec.blocks?.matching?.count || 0) +
          (spec.blocks?.multiple?.count || 0)
        : undefined;
    const targetMultiple =
      structure?.multiple ??
      multiChoiceCount ??
      specPart2Count ??
      MULTI_CHOICE_QUESTION_COUNT;
    const totalCount = count ?? targetSingle + targetMultiple;

    const nonContextPool = [...singlePool, ...matchingPool, ...multiplePool];
    if (uniqueBank.length < totalCount) {
      throw new Error(
        `Недостаточно вопросов в банке: доступно ${uniqueBank.length}, требуется ${totalCount}.`
      );
    }

    const part2Pool = [...matchingPool, ...multiplePool];
    let quotaSingle = targetSingle;
    let quotaPart2 = targetMultiple;

    if (singlePool.length < quotaSingle) {
      quotaSingle = singlePool.length;
      quotaPart2 = Math.min(part2Pool.length, totalCount - quotaSingle);
    } else if (part2Pool.length < quotaPart2) {
      quotaPart2 = part2Pool.length;
      quotaSingle = Math.min(singlePool.length, totalCount - quotaPart2);
    }

    let ordered = [];
    if (quotaSingle <= 0 && quotaPart2 <= 0) {
      ordered = selectFromPool(nonContextPool, totalCount, exposure, random);
    } else {
      const chosenSingle = selectFromPool(singlePool, quotaSingle, exposure, random);
      const chosenPart2 = selectFromPool(part2Pool, quotaPart2, exposure, random);
      ordered = [...chosenSingle, ...chosenPart2];
    }

    if (ordered.length < totalCount) {
      const pickedIds = new Set(ordered.map((q) => q.id));
      const leftover = uniqueBank.filter((q) => !pickedIds.has(q.id));
      ordered.push(...selectFromPool(leftover, totalCount - ordered.length, exposure, random));
    }

    const newQuestionCount = ordered.filter(
      (q) => (exposure?.[q.id]?.timesSeen || 0) === 0
    ).length;

    return {
      questionIds: ordered.map((q) => q.id),
      newQuestionCount,
      structureSummary: {
        subject,
        singleCount: ordered.filter((q) => getQuestionType(q) === 'single').length,
        contextCount: 0,
        matchingCount: ordered.filter((q) => getQuestionType(q) === 'matching').length,
        multipleCount: ordered.filter((q) => getQuestionType(q) === 'multiple').length,
        maxScore: ordered.reduce(
          (sum, q) =>
            sum +
            (getQuestionType(q) === 'matching' || getQuestionType(q) === 'multiple'
              ? 2
              : 1),
          0
        ),
        contextGroupId: null,
      },
    };
  }

  // Official 40-question UNT Informatics layout (25 single + 5 context + 5 matching + 5 multiple = 50 pts)
  const targetTotal = spec.totalQuestions || 40;
  if (uniqueBank.length < targetTotal) {
    throw new Error(
      `Недостаточно вопросов в банке: доступно ${uniqueBank.length}, требуется ${targetTotal}.`
    );
  }

  const targetSingleQuota = spec.blocks?.single?.count ?? 25;
  const targetContextQuota = spec.blocks?.context?.count ?? 5;
  const targetMatchingQuota = spec.blocks?.matching?.count ?? 5;
  const targetMultipleQuota = spec.blocks?.multiple?.count ?? 5;

  // 1. Select ONE complete contiguous context group of 5 questions (never mix two contexts)
  const selectedContext = selectBestContextGroup(
    contextGroups,
    targetContextQuota,
    exposure,
    random
  );
  const block2Context = selectedContext.questions;
  const effectiveSingleTarget =
    block2Context.length === targetContextQuota
      ? targetSingleQuota
      : targetSingleQuota + (targetContextQuota - block2Context.length);

  // 2. Select Part 2 quotas (matching 31-35, multiple 36-40)
  let quotaMatching = Math.min(targetMatchingQuota, matchingPool.length);
  let quotaMultiple = Math.min(targetMultipleQuota, multiplePool.length);

  const part2Desired = targetMatchingQuota + targetMultipleQuota; // 10
  if (quotaMatching + quotaMultiple < part2Desired) {
    const deficit = part2Desired - (quotaMatching + quotaMultiple);
    if (matchingPool.length - quotaMatching >= deficit) {
      quotaMatching += deficit;
    } else if (multiplePool.length - quotaMultiple >= deficit) {
      quotaMultiple += deficit;
    }
  }

  const actualPart2Count = quotaMatching + quotaMultiple;
  const actualSingleNeeded = Math.max(
    0,
    targetTotal - block2Context.length - actualPart2Count
  );

  // 3. Select Block 1 standalone single-choice
  const block1Single = selectFromPool(
    singlePool,
    Math.max(effectiveSingleTarget, actualSingleNeeded),
    exposure,
    random
  ).slice(0, actualSingleNeeded);

  const block3Matching = selectFromPool(
    matchingPool,
    quotaMatching,
    exposure,
    random
  );
  const block4Multiple = selectFromPool(
    multiplePool,
    quotaMultiple,
    exposure,
    random
  );

  let finalOrdered = [
    ...block1Single,
    ...block2Context,
    ...block3Matching,
    ...block4Multiple,
  ];

  // Top-up fallback if bank is an incomplete fixture (<40 non-context questions)
  if (finalOrdered.length < targetTotal) {
    const usedIds = new Set(finalOrdered.map((q) => q.id));
    const fallbackPool = [
      ...singlePool,
      ...matchingPool,
      ...multiplePool,
    ].filter((q) => !usedIds.has(q.id));
    const extraNeeded = targetTotal - finalOrdered.length;
    finalOrdered = [
      ...selectFromPool(fallbackPool, extraNeeded, exposure, random),
      ...finalOrdered,
    ];
  }

  // Final uniqueness invariant
  const dedupIds = new Set();
  finalOrdered = finalOrdered.filter((q) => {
    if (!q || !q.id || dedupIds.has(q.id)) return false;
    dedupIds.add(q.id);
    return true;
  });

  const newQuestionCount = finalOrdered.filter(
    (q) => (exposure?.[q.id]?.timesSeen || 0) === 0
  ).length;

  const maxScore = finalOrdered.reduce((sum, q) => {
    const t = getQuestionType(q);
    return sum + (t === 'matching' || t === 'multiple' ? 2 : 1);
  }, 0);

  return {
    questionIds: finalOrdered.map((q) => q.id),
    newQuestionCount,
    structureSummary: {
      subject,
      singleCount: block1Single.length,
      contextCount: block2Context.length,
      matchingCount: block3Matching.length,
      multipleCount: block4Multiple.length,
      maxScore,
      contextGroupId: selectedContext.groupId,
    },
  };
}
