import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@features/auth';
import { createSession } from '../domain/testSession';
import { TestingProvider } from '../hooks/TestingProvider';
import { TestPage } from './TestPage';

describe('TestPage Integration', () => {
  const mockUser = { uid: 'u1', email: 'student@prepbyte.kz' };
  const mockAuthRepo = {
    subscribeToAuthState: (cb) => {
      cb(mockUser);
      return () => {};
    },
  };

  const mockQuestions = [
    {
      id: 'q-1',
      topic: 'python_loops',
      questionText: 'Что такое цикл for?',
      options: ['Инструкция повторения', 'Функция', 'Модуль'],
      multiple: false,
      explanation: 'Объяснение 1',
      difficulty: 'easy',
      version: 1,
    },
    {
      id: 'q-2',
      topic: 'sql_queries',
      questionText: 'Какой оператор выбирает строки в SQL?',
      options: ['SELECT', 'CHOOSE', 'GET'],
      multiple: false,
      explanation: 'Объяснение 2',
      difficulty: 'easy',
      version: 1,
    },
  ];

  it('allows answering, navigating, flagging, and finishing the test', async () => {
    let currentSession = createSession({
      id: 'sess-123',
      userId: 'u1',
      questionIds: ['q-1', 'q-2'],
      durationLimitSec: 3600,
      now: 1700000000000,
    });

    const sessionRepo = {
      getSessionById: vi.fn().mockImplementation(async () => currentSession),
      saveProgress: vi.fn().mockImplementation(async (s) => {
        currentSession = s;
      }),
      finishSession: vi.fn().mockImplementation(async (s) => {
        currentSession = s;
      }),
    };

    const questionRepo = {
      getQuestionsByIds: vi.fn().mockResolvedValue(mockQuestions),
    };

    const mockSubmitExamSession = vi
      .fn()
      .mockImplementation(async ({ sessionId }) => ({
        sessionId,
        totalScore: 2,
        part1Score: 1,
        part2Score: 1,
        maxPossibleScore: 3,
        percentage: 67,
        passed: true,
        byTopicBreakdown: {},
        questionResults: [
          {
            id: 'q-1',
            topic: 'sql_queries',
            questionText: 'Какой оператор выбирает строки в SQL?',
            options: ['SELECT', 'CHOOSE', 'GET'],
            userAnswers: [0],
            isMultipleChoice: false,
            pointsAwarded: 1,
            maxPoints: 1,
            isCorrect: true,
            isPartiallyCorrect: false,
          },
          {
            id: 'q-2',
            topic: 'sql_queries',
            questionText: 'Какой оператор выбирает строки в SQL?',
            options: ['SELECT', 'CHOOSE', 'GET'],
            userAnswers: [],
            isMultipleChoice: false,
            pointsAwarded: 0,
            maxPoints: 1,
            isCorrect: false,
            isPartiallyCorrect: false,
          },
        ],
      }));

    render(
      <MemoryRouter initialEntries={['/test/sess-123']}>
        <AuthProvider repository={mockAuthRepo}>
          <TestingProvider
            sessionRepository={sessionRepo}
            questionRepository={questionRepo}
            submitExamSession={mockSubmitExamSession}
            now={() => 1700000000000}
          >
            <Routes>
              <Route path="/test/:sessionId" element={<TestPage />} />
            </Routes>
          </TestingProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    // Wait for initial load
    expect(await screen.findByText('Что такое цикл for?')).toBeInTheDocument();
    expect(screen.getByText('Вопрос 1 из 2')).toBeInTheDocument();

    // 1. Choose answer for Question 1
    const optionRadio = screen.getByRole('radio', {
      name: /Инструкция повторения/,
    });
    fireEvent.click(optionRadio);
    expect(optionRadio).toBeChecked();

    // 2. Flag Question 1
    const flagButton = screen.getByRole('button', { name: /Отметить/ });
    fireEvent.click(flagButton);
    expect(
      screen.getByRole('button', { name: /Отмечено/ })
    ).toBeInTheDocument();

    // 3. Navigate to Question 2 via "Вперёд" button
    const nextButton = screen.getByRole('button', { name: 'Вперёд →' });
    fireEvent.click(nextButton);

    expect(
      await screen.findByText('Какой оператор выбирает строки в SQL?')
    ).toBeInTheDocument();
    expect(screen.getByText('Вопрос 2 из 2')).toBeInTheDocument();

    // 4. Click "Завершить" to open ConfirmDialog
    const finishButton = screen.getByRole('button', { name: 'Завершить' });
    fireEvent.click(finishButton);

    expect(screen.getByText('Завершить тестирование?')).toBeInTheDocument();
    expect(
      screen.getByText(/У вас осталось 1 неотвеченных вопросов из 2/)
    ).toBeInTheDocument();

    // 5. Confirm finish in dialog
    const confirmButton = screen.getByRole('button', { name: 'Да, завершить' });
    fireEvent.click(confirmButton);

    // 6. Verify completed results screen is rendered
    expect(
      await screen.findByText('Результаты тестирования')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Итоговый балл (ЕНТ Информатика)')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /На главную/i })).toHaveAttribute(
      'href',
      '/'
    );
  });

  it('toggles the white sheet scratchpad drawer during testing', async () => {
    const currentSession = createSession({
      id: 'sess-123',
      userId: 'u1',
      questionIds: ['q-1', 'q-2'],
      durationLimitSec: 3600,
      now: 1700000000000,
    });

    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(currentSession),
      saveProgress: vi.fn(),
      finishSession: vi.fn(),
    };

    const questionRepo = {
      getQuestionsByIds: vi.fn().mockResolvedValue(mockQuestions),
    };

    render(
      <MemoryRouter initialEntries={['/test/sess-123']}>
        <AuthProvider repository={mockAuthRepo}>
          <TestingProvider
            sessionRepository={sessionRepo}
            questionRepository={questionRepo}
            now={() => 1700000000000}
          >
            <Routes>
              <Route path="/test/:sessionId" element={<TestPage />} />
            </Routes>
          </TestingProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Что такое цикл for?')).toBeInTheDocument();

    const calcBtn = screen.getByRole('button', {
      name: 'Калькулятор',
    });
    expect(calcBtn).toBeInTheDocument();

    // Open calculator modal
    fireEvent.click(calcBtn);
    expect(screen.getByText('🧮 Калькулятор')).toBeInTheDocument();

    // Close calculator modal
    const closeBtn = screen.getByRole('button', {
      name: /Закрыть калькулятор|✕/i,
    });
    fireEvent.click(closeBtn);
    expect(screen.queryByText('🧮 Калькулятор')).not.toBeInTheDocument();
  });

  it('renders overall exam progressbar and mobile navigator bottom sheet', async () => {
    const currentSession = createSession({
      id: 'sess-sheet',
      userId: 'u1',
      questionIds: ['q-1', 'q-2'],
      durationLimitSec: 3600,
      now: 1700000000000,
    });

    const sessionRepo = {
      getSessionById: vi.fn().mockResolvedValue(currentSession),
      saveProgress: vi.fn().mockResolvedValue(),
      finishSession: vi.fn(),
    };

    const questionRepo = {
      getQuestionsByIds: vi.fn().mockResolvedValue(mockQuestions),
    };

    render(
      <MemoryRouter initialEntries={['/test/sess-sheet']}>
        <AuthProvider repository={mockAuthRepo}>
          <TestingProvider
            sessionRepository={sessionRepo}
            questionRepository={questionRepo}
            now={() => 1700000000000}
          >
            <Routes>
              <Route path="/test/:sessionId" element={<TestPage />} />
            </Routes>
          </TestingProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Что такое цикл for?')).toBeInTheDocument();

    const progress = screen.getByRole('progressbar', {
      name: 'Общий прогресс экзамена',
    });
    expect(progress).toHaveAttribute('aria-valuenow', '0');
    expect(progress).toHaveAttribute('aria-valuemax', '2');

    const sheetTrigger = screen.getByRole('button', {
      name: /Открыть список вопросов/i,
    });
    fireEvent.click(sheetTrigger);

    expect(
      screen.getByRole('dialog', { name: 'Навигатор по вопросам' })
    ).toBeInTheDocument();

    const q2Buttons = screen.getAllByRole('button', { name: /Вопрос 2/i });
    fireEvent.click(q2Buttons[q2Buttons.length - 1]);

    expect(
      screen.queryByRole('dialog', { name: 'Навигатор по вопросам' })
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText('Какой оператор выбирает строки в SQL?')
    ).toBeInTheDocument();
  });
});
