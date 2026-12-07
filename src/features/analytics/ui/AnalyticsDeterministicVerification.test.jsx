import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@shared/theme';
import {
  extractMistakeItems,
  evaluateMistakeAttempt,
} from '@features/mistake-review';
import { AnalyticsDashboard } from './AnalyticsDashboard';

const { mockGetUserSessions, mockAuthState } = vi.hoisted(() => ({
  mockGetUserSessions: vi.fn(),
  mockAuthState: { user: { uid: 'det-user' }, isLoading: false },
}));

vi.mock('@features/auth', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../data/analyticsRepository', () => ({
  analyticsRepository: {
    getUserSessions: mockGetUserSessions,
  },
}));

describe('Integrated Deterministic AnalyticsDashboard & MistakeReview Isolation', () => {
  const NOW = Date.now();
  const DAY_MS = 86400 * 1000;

  const SESSIONS = [
    {
      id: 'leg-1',
      status: 'completed',
      startedAt: NOW - 40 * DAY_MS,
      finishedAt: NOW - 40 * DAY_MS + 900 * 1000,
      score: { totalScore: 20, maxPossibleScore: 50, percentage: 40 },
    },
    {
      id: 'rec-2',
      status: 'completed',
      startedAt: NOW - 2 * DAY_MS,
      finishedAt: NOW - 2 * DAY_MS + 500 * 1000,
      activeDurationSec: 400,
      variantTitle: 'Контрольный тест #2',
      score: { totalScore: 3, maxPossibleScore: 4, percentage: 75 },
      questionSnapshots: [
        {
          id: 'dq1',
          topic: 'python_loops',
          questionText: 'Q1',
          options: ['A', 'B'],
          correctAnswers: [1],
          pointsAwarded: 1,
          maxPoints: 1,
          isCorrect: true,
          timeSpentSec: 30,
        },
        {
          id: 'dq2',
          topic: 'python_loops',
          questionText: 'Q2',
          options: ['A', 'B', 'C', 'D'],
          isMultipleChoice: true,
          correctAnswers: [0, 1],
          pointsAwarded: 1,
          maxPoints: 2,
          isCorrect: false,
          isPartiallyCorrect: true,
          timeSpentSec: 70,
        },
        {
          id: 'dq3',
          topic: 'sql_queries',
          questionText: 'Q3',
          options: ['A', 'B'],
          correctAnswers: [0],
          pointsAwarded: 0,
          maxPoints: 1,
          isCorrect: false,
          isUnanswered: true,
          timeSpentSec: 50,
        },
      ],
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUserSessions.mockResolvedValue(JSON.parse(JSON.stringify(SESSIONS)));
  });

  it('renders exact calculated KPIs, filters by 7 days, and keeps original scores intact after MistakeReview retry', async () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <AnalyticsDashboard />
        </MemoryRouter>
      </ThemeProvider>
    );

    // Average score: (20 + 3) / 2 = 11.5; avg pct: (40 + 75) / 2 = 57.5%
    expect(await screen.findByText('11.5')).toBeInTheDocument();
    expect(
      screen.getByText(/Средний результат: 57\.5%/)
    ).toBeInTheDocument();
    expect(screen.getByText('Завершено: 2 из 2')).toBeInTheDocument();
    expect(screen.getByText('Контрольный тест #2')).toBeInTheDocument();

    // Filter to 7 days -> only rec-2 remains in timeline (20 pt bar excluded)
    fireEvent.click(screen.getByRole('button', { name: '7 дней' }));
    expect(screen.getByLabelText(/3 из 4/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/20 из 50/)).not.toBeInTheDocument();

    // Solving mistake in MistakeReview does not mutate SESSIONS or dashboard average
    const snapshotCopy = JSON.parse(JSON.stringify(SESSIONS));
    const mistakes = extractMistakeItems(snapshotCopy);
    const dq2 = mistakes.find((m) => m.questionId === 'dq2');
    const retry = evaluateMistakeAttempt(dq2.question, [0, 1]);
    expect(retry.isCorrect).toBe(true);
    expect(snapshotCopy[1].score.totalScore).toBe(3);
  });
});
