import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const { mockGetUserSessions, mockGetReviewState, mockSaveReviewItem } =
  vi.hoisted(() => ({
    mockGetUserSessions: vi.fn(),
    mockGetReviewState: vi.fn(),
    mockSaveReviewItem: vi.fn(),
  }));

vi.mock('@features/auth', () => ({
  useAuth: () => ({
    user: { uid: 'student-1' },
    isLoading: false,
  }),
}));

vi.mock('@features/analytics', () => ({
  analyticsRepository: {
    getUserSessions: mockGetUserSessions,
  },
}));

vi.mock('../data/mistakeReviewRepository', () => ({
  mistakeReviewRepository: {
    getMistakeReviewState: mockGetReviewState,
    saveMistakeReviewItem: mockSaveReviewItem,
  },
}));

import { MistakeReviewView } from './MistakeReviewView';

const COMPLETED_SESSIONS = [
  {
    id: 'session-1',
    status: 'completed',
    startedAt: 1000,
    finishedAt: 2000,
    variantTitle: 'Вариант ЕНТ #1',
    questionSnapshots: [
      {
        id: 'q-wrong',
        topic: 'python_loops',
        questionText: 'Чему равна сложность бинарного поиска?',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'],
        correctAnswers: [1],
        pointsAwarded: 0,
        maxPoints: 1,
        isCorrect: false,
        explanation: 'На каждом шаге область поиска делится пополам.',
      },
      {
        id: 'q-right',
        topic: 'python',
        questionText: 'Какой тип неизменяем в Python?',
        options: ['list', 'tuple', 'dict'],
        correctAnswers: [1],
        pointsAwarded: 1,
        maxPoints: 1,
        isCorrect: true,
      },
    ],
  },
];

describe('MistakeReviewView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetReviewState.mockResolvedValue({ userId: 'student-1', items: {} });
    mockSaveReviewItem.mockResolvedValue({
      questionId: 'q-wrong',
      entry: {
        resolved: true,
        attemptsCount: 1,
        lastReviewedAt: 9000,
        lastPointsAwarded: 1,
        maxPoints: 1,
      },
    });
  });

  it('shows empty state when no completed tests exist', async () => {
    mockGetUserSessions.mockResolvedValue([]);
    render(
      <MemoryRouter>
        <MistakeReviewView />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/Пока нет завершённых пробников/i)
    ).toBeInTheDocument();
  });

  it('renders active mistakes, checks retry answer, and persists resolved progress', async () => {
    mockGetUserSessions.mockResolvedValue(COMPLETED_SESSIONS);
    render(
      <MemoryRouter>
        <MistakeReviewView />
      </MemoryRouter>
    );

    const matches = await screen.findAllByText(
      /Чему равна сложность бинарного поиска/i
    );
    expect(matches.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByText('O(log n)'));
    fireEvent.click(screen.getByRole('button', { name: 'Проверить ответ' }));

    await waitFor(() => {
      expect(mockSaveReviewItem).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'student-1',
          questionId: 'q-wrong',
          resolved: true,
          lastPointsAwarded: 1,
          maxPoints: 1,
        })
      );
    });

    expect(
      await screen.findByText(/Ошибка отмечена как исправленная/i)
    ).toBeInTheDocument();
    expect(screen.getByText('Исправленные (1)')).toBeInTheDocument();
  });
});
