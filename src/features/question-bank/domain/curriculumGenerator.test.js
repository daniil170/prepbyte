import { describe, expect, it } from 'vitest';
import { validateQuestion } from './questionValidation';
import { generateCurriculumQuestions } from './curriculumGenerator';

describe('curriculumGenerator domain module', () => {
  it('generates a full 40-question UNT exam with valid structure and topics', () => {
    const questions = generateCurriculumQuestions({ mode: 'full_exam' });

    expect(questions).toHaveLength(40);

    const singleChoice = questions.filter((q) => q.type === 'single');
    const contextQuestions = questions.filter((q) => q.type === 'context');
    const matchingQuestions = questions.filter((q) => q.type === 'matching');
    const multiChoice = questions.filter((q) => q.type === 'multiple');

    expect(singleChoice).toHaveLength(25);
    expect(contextQuestions).toHaveLength(5);
    expect(matchingQuestions).toHaveLength(5);
    expect(multiChoice).toHaveLength(5);
    expect(new Set(contextQuestions.map((q) => q.contextId)).size).toBe(1);

    // Every generated question must validate against domain rules
    questions.forEach((q) => {
      const errors = validateQuestion(q);
      expect(errors).toEqual([]);
    });

    // Check topic coverage
    const topicsSet = new Set(questions.map((q) => q.topic));
    expect(topicsSet.size).toBeGreaterThanOrEqual(14);
  });

  it('generates a topic deep-dive set for a specific topic', () => {
    const questions = generateCurriculumQuestions({
      mode: 'topic_deep_dive',
      topicId: 'network_addressing',
      count: 10,
    });

    expect(questions).toHaveLength(10);
    questions.forEach((q) => {
      expect(q.topic).toBe('network_addressing');
      const errors = validateQuestion(q);
      expect(errors).toEqual([]);
    });
  });
});
