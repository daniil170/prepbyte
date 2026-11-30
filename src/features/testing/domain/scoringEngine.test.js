import { describe, expect, it } from 'vitest';
import { calculateExamScore, evaluateQuestion } from './scoringEngine';

describe('scoringEngine', () => {
  describe('evaluateQuestion - Single Choice', () => {
    const singleChoiceQuestion = {
      id: 'sc-1',
      topic: 'python_loops',
      questionText: 'What is the output?',
      options: ['10', '20', '30', '40'],
      correctAnswers: [1],
      explanation: 'Step by step explanation.',
      difficulty: 'easy',
    };

    it('awards 1 point when the exact correct answer is selected', () => {
      const result = evaluateQuestion({
        question: singleChoiceQuestion,
        userAnswers: [1],
      });

      expect(result.pointsAwarded).toBe(1);
      expect(result.maxPoints).toBe(1);
      expect(result.isCorrect).toBe(true);
      expect(result.isPartiallyCorrect).toBe(false);
      expect(result.userAnswers).toEqual([1]);
      expect(result.correctAnswers).toEqual([1]);
    });

    it('awards 0 points when an incorrect option is selected', () => {
      const result = evaluateQuestion({
        question: singleChoiceQuestion,
        userAnswers: [0],
      });

      expect(result.pointsAwarded).toBe(0);
      expect(result.maxPoints).toBe(1);
      expect(result.isCorrect).toBe(false);
      expect(result.isPartiallyCorrect).toBe(false);
    });

    it('awards 0 points when no option is selected', () => {
      const result = evaluateQuestion({
        question: singleChoiceQuestion,
        userAnswers: [],
      });

      expect(result.pointsAwarded).toBe(0);
      expect(result.isCorrect).toBe(false);
    });

    it('awards 0 points when multiple options are selected for a single-choice question', () => {
      const result = evaluateQuestion({
        question: singleChoiceQuestion,
        userAnswers: [1, 2],
      });

      expect(result.pointsAwarded).toBe(0);
      expect(result.isCorrect).toBe(false);
    });

    it('handles duplicate indices in user answers gracefully', () => {
      const result = evaluateQuestion({
        question: singleChoiceQuestion,
        userAnswers: [1, 1, 1],
      });

      expect(result.pointsAwarded).toBe(1);
      expect(result.userAnswers).toEqual([1]);
      expect(result.isCorrect).toBe(true);
    });
  });

  describe('evaluateQuestion - Multiple Choice Partial Credit (UNT rules)', () => {
    const multiChoiceQuestion = {
      id: 'mc-1',
      topic: 'network_protocols',
      questionText: 'Select transport layer protocols.',
      options: ['TCP', 'IP', 'UDP', 'HTTP', 'FTP'],
      correctAnswers: [0, 2], // TCP and UDP
      explanation: 'TCP and UDP are transport layer protocols.',
      difficulty: 'medium',
    };

    it('awards 2 points for all correct options with 0 errors', () => {
      const result = evaluateQuestion({
        question: multiChoiceQuestion,
        userAnswers: [0, 2],
      });

      expect(result.pointsAwarded).toBe(2);
      expect(result.maxPoints).toBe(2);
      expect(result.isCorrect).toBe(true);
      expect(result.isPartiallyCorrect).toBe(false);
    });

    it('awards 1 point for exactly 1 omission (selected [0] instead of [0, 2])', () => {
      const result = evaluateQuestion({
        question: multiChoiceQuestion,
        userAnswers: [0],
      });

      expect(result.pointsAwarded).toBe(1);
      expect(result.maxPoints).toBe(2);
      expect(result.isCorrect).toBe(false);
      expect(result.isPartiallyCorrect).toBe(true);
    });

    it('awards 1 point for exactly 1 omission (selected [2] instead of [0, 2])', () => {
      const result = evaluateQuestion({
        question: multiChoiceQuestion,
        userAnswers: [2],
      });

      expect(result.pointsAwarded).toBe(1);
      expect(result.isCorrect).toBe(false);
      expect(result.isPartiallyCorrect).toBe(true);
    });

    it('awards 1 point for exactly 1 false positive (selected [0, 2, 3])', () => {
      const result = evaluateQuestion({
        question: multiChoiceQuestion,
        userAnswers: [0, 2, 3],
      });

      expect(result.pointsAwarded).toBe(1);
      expect(result.maxPoints).toBe(2);
      expect(result.isCorrect).toBe(false);
      expect(result.isPartiallyCorrect).toBe(true);
    });

    it('awards 1 point per NCT RK rules when 1 correct selected with 1 omission and 1 false positive ([0, 1] instead of [0, 2])', () => {
      // Official UNT (Приказ МОН РК №204 п.18): C=2, k=1 correct, 1 omission, 1 wrong -> 1 point
      const result = evaluateQuestion({
        question: multiChoiceQuestion,
        userAnswers: [0, 1],
      });

      expect(result.pointsAwarded).toBe(1);
      expect(result.isCorrect).toBe(false);
      expect(result.isPartiallyCorrect).toBe(true);
    });

    it('awards 0 points when no answers are provided (2 omissions)', () => {
      const result = evaluateQuestion({
        question: multiChoiceQuestion,
        userAnswers: [],
      });

      expect(result.pointsAwarded).toBe(0);
      expect(result.isCorrect).toBe(false);
      expect(result.isPartiallyCorrect).toBe(false);
    });

    it('awards 0 points if question has empty correctAnswers even if user answers nothing', () => {
      const brokenQuestion = {
        id: 'broken-1',
        topic: 'systems',
        type: 'multiple',
        options: ['A', 'B', 'C', 'D'],
        correctAnswers: [],
      };
      const result = evaluateQuestion({
        question: brokenQuestion,
        userAnswers: [],
      });
      expect(result.pointsAwarded).toBe(0);
      expect(result.isCorrect).toBe(false);
      expect(result.isPartiallyCorrect).toBe(false);
    });

    it('awards 0 points when all selected answers are false positives (selected [1, 3])', () => {
      const result = evaluateQuestion({
        question: multiChoiceQuestion,
        userAnswers: [1, 3],
      });

      expect(result.pointsAwarded).toBe(0);
      expect(result.isCorrect).toBe(false);
      expect(result.isPartiallyCorrect).toBe(false);
    });

    describe('Multiple Choice with 3 correct answers', () => {
      const threeAnswersQuestion = {
        id: 'mc-3',
        topic: 'cpu_memory',
        questionText: 'Select CPU registers.',
        options: ['AX', 'BX', 'CX', 'RAM', 'SSD'],
        correctAnswers: [0, 1, 2],
        explanation: 'AX, BX, CX are general purpose registers.',
      };

      it('awards 2 points when all 3 correct options are chosen', () => {
        const result = evaluateQuestion({
          question: threeAnswersQuestion,
          userAnswers: [0, 1, 2],
        });
        expect(result.pointsAwarded).toBe(2);
        expect(result.isCorrect).toBe(true);
      });

      it('awards 1 point for 1 omission out of 3 (selected [0, 1])', () => {
        const result = evaluateQuestion({
          question: threeAnswersQuestion,
          userAnswers: [0, 1],
        });
        expect(result.pointsAwarded).toBe(1);
        expect(result.isPartiallyCorrect).toBe(true);
      });

      it('awards 1 point for all 3 correct plus 1 false positive (selected [0, 1, 2, 3])', () => {
        const result = evaluateQuestion({
          question: threeAnswersQuestion,
          userAnswers: [0, 1, 2, 3],
        });
        expect(result.pointsAwarded).toBe(1);
        expect(result.isPartiallyCorrect).toBe(true);
      });

      it('awards 0 points for 2 omissions (selected only [0])', () => {
        const result = evaluateQuestion({
          question: threeAnswersQuestion,
          userAnswers: [0],
        });
        expect(result.pointsAwarded).toBe(0);
      });

      it('awards 1 point per NCT RK rules for 2 correct with 1 omission and 1 false positive (selected [0, 1, 4])', () => {
        const result = evaluateQuestion({
          question: threeAnswersQuestion,
          userAnswers: [0, 1, 4],
        });
        expect(result.pointsAwarded).toBe(1);
        expect(result.isPartiallyCorrect).toBe(true);
      });
    });
  });

  describe('calculateExamScore', () => {
    const mockQuestions = [
      {
        id: 'q-sc-1',
        topic: 'python_loops',
        questionText: 'Q1',
        options: ['A', 'B', 'C', 'D'],
        correctAnswers: [0],
        explanation: 'Exp 1',
      },
      {
        id: 'q-sc-2',
        topic: 'python_loops',
        questionText: 'Q2',
        options: ['A', 'B', 'C', 'D'],
        correctAnswers: [2],
        explanation: 'Exp 2',
      },
      {
        id: 'q-mc-1',
        topic: 'sql_queries',
        questionText: 'Q3',
        options: ['A', 'B', 'C', 'D', 'E'],
        correctAnswers: [1, 3],
        explanation: 'Exp 3',
      },
      {
        id: 'q-mc-2',
        topic: 'sql_queries',
        questionText: 'Q4',
        options: ['A', 'B', 'C', 'D', 'E'],
        correctAnswers: [0, 2],
        explanation: 'Exp 4',
      },
    ];

    it('calculates full scores across multiple questions and topics', () => {
      const session = {
        answers: {
          'q-sc-1': [0], // 1 pt (correct)
          'q-sc-2': [2], // 1 pt (correct)
          'q-mc-1': [1, 3], // 2 pts (correct)
          'q-mc-2': [0], // 1 pt (partial credit)
        },
      };

      const result = calculateExamScore(session, mockQuestions);

      expect(result.totalScore).toBe(5); // 1 + 1 + 2 + 1 = 5
      expect(result.maxPossibleScore).toBe(6); // 1 + 1 + 2 + 2 = 6
      expect(result.percentage).toBe(83); // 5/6 = 83.33% -> 83%
      expect(result.passed).toBe(true);

      // Topic breakdown
      expect(result.byTopicBreakdown.python_loops).toEqual({
        topic: 'python_loops',
        score: 2,
        maxScore: 2,
        percentage: 100,
        totalQuestions: 2,
        correctCount: 2,
        partialCount: 0,
        incorrectCount: 0,
        unansweredCount: 0,
      });

      expect(result.byTopicBreakdown.sql_queries).toEqual({
        topic: 'sql_queries',
        score: 3,
        maxScore: 4,
        percentage: 75,
        totalQuestions: 2,
        correctCount: 1,
        partialCount: 1,
        incorrectCount: 0,
        unansweredCount: 0,
      });

      expect(result.detailedResults).toHaveLength(4);
      expect(result.detailedResults[0].pointsAwarded).toBe(1);
      expect(result.detailedResults[3].pointsAwarded).toBe(1);
      expect(result.detailedResults[3].isPartiallyCorrect).toBe(true);
    });

    it('handles completely unattempted exam', () => {
      const session = { answers: {} };
      const result = calculateExamScore(session, mockQuestions);

      expect(result.totalScore).toBe(0);
      expect(result.maxPossibleScore).toBe(6);
      expect(result.percentage).toBe(0);
      expect(result.passed).toBe(false);
      expect(result.detailedResults).toHaveLength(4);
      expect(result.detailedResults.every((r) => r.pointsAwarded === 0)).toBe(
        true
      );
    });

    it('respects question.type, question.multiple, and points even if correctAnswers is incomplete or single', () => {
      const questions = [
        {
          id: 'q-typed-multi',
          topic: 'networks',
          type: 'multiple',
          options: ['A', 'B', 'C', 'D'],
          correctAnswers: [0, 1, 2],
        },
        {
          id: 'q-typed-single',
          topic: 'networks',
          type: 'single',
          options: ['A', 'B', 'C', 'D'],
          correctAnswers: [1],
        },
      ];

      // User selects 2 out of 3 for multi -> 1 error (omission) -> 1/2 points
      const resultMulti = evaluateQuestion({
        question: questions[0],
        userAnswers: [0, 1],
      });
      expect(resultMulti.isMultipleChoice).toBe(true);
      expect(resultMulti.maxPoints).toBe(2);
      expect(resultMulti.pointsAwarded).toBe(1);
      expect(resultMulti.isPartiallyCorrect).toBe(true);

      // User selects correct for single -> 1/1 points
      const resultSingle = evaluateQuestion({
        question: questions[1],
        userAnswers: [1],
      });
      expect(resultSingle.isMultipleChoice).toBe(false);
      expect(resultSingle.maxPoints).toBe(1);
      expect(resultSingle.pointsAwarded).toBe(1);
      expect(resultSingle.isCorrect).toBe(true);
    });

    it('throws error when questions parameter is not an array', () => {
      expect(() => calculateExamScore({}, null)).toThrow(
        'Список вопросов должен быть массивом.'
      );
    });
  });

  describe('Matching & canonical edge-case parity (UNT 2026 rules)', () => {
    it('awards 2/2, 1/2 (one pair match), and 0/2 for native matching questions', () => {
      const nativeMatch = {
        id: 'match-native-1',
        type: 'matching',
        topic: 'network_protocols',
        questionText: 'Установите соответствие протокола и порта:',
        matching: {
          left: ['HTTP', 'SSH'],
          right: ['21', '22', '80', '443'],
        },
        correctMatches: { 0: 2, 1: 1 }, // A->80 (idx 2), B->22 (idx 1)
      };

      expect(
        evaluateQuestion({ question: nativeMatch, userAnswers: { 0: 2, 1: 1 } }).pointsAwarded
      ).toBe(2);
      const partial = evaluateQuestion({
        question: nativeMatch,
        userAnswers: { 0: 0, 1: 1 }, // A wrong (21), B right (22)
      });
      expect(partial.pointsAwarded).toBe(1);
      expect(partial.isPartiallyCorrect).toBe(true);
      expect(partial.isCorrect).toBe(false);
      expect(partial.pairResults).toEqual([
        expect.objectContaining({
          index: 0,
          label: 'A',
          userChoice: 0,
          correctChoice: 2,
          isMatch: false,
        }),
        expect.objectContaining({
          index: 1,
          label: 'B',
          userChoice: 1,
          correctChoice: 1,
          isMatch: true,
        }),
      ]);

      expect(
        evaluateQuestion({ question: nativeMatch, userAnswers: { 0: 0, 1: 3 } }).pointsAwarded
      ).toBe(0);
      const unanswered = evaluateQuestion({ question: nativeMatch, userAnswers: {} });
      expect(unanswered.pointsAwarded).toBe(0);
      expect(unanswered.isUnanswered).toBe(true);
    });

    it('awards 1/2 partial credit on legacy combo-option matching (A-3, B-2 vs A-1, B-2 -> 35/50 becomes 36/50)', () => {
      const legacyMatch = {
        id: 'match-legacy-31',
        topic: 'number_systems',
        questionText:
          'Установите соответствие.\nA) 1010_2\nB) 1111_2\n1) 8\n2) 15\n3) 10\n4) 12',
        options: ['А-3, В-2', 'А-1, В-2', 'А-2, В-1', 'А-4, В-3'],
        correctAnswers: [0],
      };

      // User selected option 1 ('А-1, В-2'), where B-2 matches correct pair B-2 -> 1/2!
      const res = evaluateQuestion({ question: legacyMatch, userAnswers: [1] });
      expect(res.isMatching).toBe(true);
      expect(res.pointsAwarded).toBe(1);
      expect(res.maxPoints).toBe(2);
      expect(res.isPartiallyCorrect).toBe(true);
    });

    it('ignores duplicate indices and selection order for multiple choice', () => {
      const multiQ = {
        id: 'mc-dedupe',
        type: 'multiple',
        topic: 'sql_queries',
        options: ['A', 'B', 'C', 'D', 'E'],
        correctAnswers: [0, 3],
      };

      const res = evaluateQuestion({
        question: multiQ,
        userAnswers: [3, 0, 3, 0],
      });
      expect(res.pointsAwarded).toBe(2);
      expect(res.isCorrect).toBe(true);
      expect(res.userAnswers).toEqual([0, 3]);
    });
  });
});
