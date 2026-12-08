import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { TestResultsView } from './TestResultsView';

describe('TestResultsView', () => {
  const mockQuestions = [
    {
      id: 'q-1',
      topic: 'python_loops',
      questionText: 'Python loop question text',
      options: ['Option 1', 'Option 2', 'Option 3', 'Option 4'],
      correctAnswers: [0],
      explanation: 'First option is correct because of iteration rules.',
    },
    {
      id: 'q-2',
      topic: 'network_protocols',
      questionText: 'Network protocol multi-choice',
      options: ['TCP', 'UDP', 'HTTP', 'FTP'],
      correctAnswers: [0, 1],
      explanation: 'TCP and UDP are transport layer protocols.',
    },
  ];

  const mockSession = {
    id: 'test-sess-1',
    status: 'completed',
    answers: {
      'q-1': [0], // 1 pt (correct)
      'q-2': [0], // 1 pt out of 2 (partial credit)
    },
    score: {
      totalScore: 2,
      maxPossibleScore: 3,
      percentage: 67,
      passed: true,
      byTopicBreakdown: {
        python_loops: {
          topic: 'python_loops',
          score: 1,
          maxScore: 1,
          percentage: 100,
          totalQuestions: 1,
          correctCount: 1,
          partialCount: 0,
          incorrectCount: 0,
        },
        network_protocols: {
          topic: 'network_protocols',
          score: 1,
          maxScore: 2,
          percentage: 50,
          totalQuestions: 1,
          correctCount: 0,
          partialCount: 1,
          incorrectCount: 0,
        },
      },
    },
    questionSnapshots: [
      {
        id: 'q-1',
        topic: 'python_loops',
        questionText: 'Python loop question text',
        options: ['Option 1', 'Option 2', 'Option 3', 'Option 4'],
        userAnswers: [0],
        correctAnswers: [0],
        explanation: 'First option is correct because of iteration rules.',
        isMultipleChoice: false,
        pointsAwarded: 1,
        maxPoints: 1,
        isCorrect: true,
        isPartiallyCorrect: false,
      },
      {
        id: 'q-2',
        topic: 'network_protocols',
        questionText: 'Network protocol multi-choice',
        options: ['TCP', 'UDP', 'HTTP', 'FTP'],
        userAnswers: [0],
        correctAnswers: [0, 1],
        explanation: 'TCP and UDP are transport layer protocols.',
        isMultipleChoice: true,
        pointsAwarded: 1,
        maxPoints: 2,
        isCorrect: false,
        isPartiallyCorrect: true,
      },
    ],
  };

  it('renders score summary card, percentages, and pass status', () => {
    render(
      <MemoryRouter>
        <TestResultsView session={mockSession} questions={mockQuestions} />
      </MemoryRouter>
    );

    expect(screen.getAllByText('2').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('/ 3')).toBeInTheDocument();
    expect(screen.getByText('(67%)')).toBeInTheDocument();
    expect(screen.getByText('Тест сдан')).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Итоги тестирования' })
    ).toBeInTheDocument();
  });

  it('renders topic breakdown accurately', () => {
    render(
      <MemoryRouter>
        <TestResultsView session={mockSession} questions={mockQuestions} />
      </MemoryRouter>
    );

    expect(screen.getByText('Результаты по темам')).toBeInTheDocument();
    expect(screen.getByText('1 / 1 б.')).toBeInTheDocument();
    expect(screen.getByText('1 / 2 б.')).toBeInTheDocument();
  });

  it('allows filtering by filter tabs and expanding review cards', () => {
    render(
      <MemoryRouter>
        <TestResultsView session={mockSession} questions={mockQuestions} />
      </MemoryRouter>
    );

    expect(screen.getByText('Все (2)')).toBeInTheDocument();
    expect(screen.getByText('Частично (1)')).toBeInTheDocument();
    expect(screen.getByText('Верно (1)')).toBeInTheDocument();

    // Click filter for 'Частично'
    fireEvent.click(screen.getByText('Частично (1)'));

    // Question button is present
    const questionCardBtn = screen.getByRole('button', {
      name: /Сетевые протоколы/,
    });
    expect(questionCardBtn).toBeInTheDocument();

    // Expand the card
    fireEvent.click(questionCardBtn);

    expect(
      screen.getByText('Network protocol multi-choice')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Python loop question text')
    ).not.toBeInTheDocument();

    // Check explanation presence in expanded card
    expect(
      screen.getByText('TCP and UDP are transport layer protocols.')
    ).toBeInTheDocument();
  });

  it('dynamically computes score if session score is not pre-attached', () => {
    const sessionWithoutPreScore = {
      id: 'legacy-sess',
      status: 'completed',
      answers: {
        'q-1': [0],
        'q-2': [0, 1], // full points
      },
    };

    render(
      <MemoryRouter>
        <TestResultsView
          session={sessionWithoutPreScore}
          questions={mockQuestions}
        />
      </MemoryRouter>
    );

    // q1 = 1pt, q2 = 2pt -> 3/3 (100%)
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('/ 3')).toBeInTheDocument();
    expect(screen.getByText('(100%)')).toBeInTheDocument();
  });

  it('renders tutor action button and opens TutorDrawer on click', () => {
    render(
      <MemoryRouter>
        <TestResultsView session={mockSession} questions={mockQuestions} />
      </MemoryRouter>
    );

    // Tutor header button should be visible
    const tutorHeaderBtn = screen.getByRole('button', {
      name: 'Открыть ИИ-тьютор',
    });
    expect(tutorHeaderBtn).toBeInTheDocument();

    // Expand the first question card
    const firstCardBtn = screen.getByRole('button', {
      name: /#1/i,
    });
    fireEvent.click(firstCardBtn);

    // The tutor help button should appear inside expanded question card
    const tutorHelpBtn = screen.getByRole('button', {
      name: /Разобрать задание #1 с ИИ-тьютором/i,
    });
    expect(tutorHelpBtn).toBeInTheDocument();

    // Click it to open TutorDrawer
    fireEvent.click(tutorHelpBtn);

    // Drawer should open and show dialog
    expect(
      screen.getByRole('dialog', { name: 'ИИ-Тьютор PrepByte' })
    ).toBeInTheDocument();
  });

  it('renders export buttons and opens TestWorkExportView on click', async () => {
    render(
      <MemoryRouter>
        <TestResultsView session={mockSession} questions={mockQuestions} />
      </MemoryRouter>
    );

    const exportBtn = screen.getByRole('button', {
      name: 'Открыть официальный бланк и экспорт работы',
    });
    expect(exportBtn).toBeInTheDocument();

    fireEvent.click(exportBtn);

    expect(
      await screen.findByRole('dialog', { name: 'Бланк работы ЕНТ' })
    ).toBeInTheDocument();
    expect(
      screen.getByText('ПРОТОКОЛ РЕЗУЛЬТАТОВ ПРОБНОГО ТЕСТИРОВАНИЯ')
    ).toBeInTheDocument();
  });

  it('renders score from Cloud Function evaluated session when questions do NOT contain correctAnswers', () => {
    // Public questions without correctAnswers
    const publicQuestions = [
      {
        id: 'q-1',
        topic: 'python_loops',
        questionText: 'Loop question',
        options: ['A', 'B', 'C', 'D'],
      },
      {
        id: 'q-2',
        topic: 'sql_queries',
        questionText: 'SQL question',
        options: ['SELECT', 'UPDATE', 'INSERT', 'DROP'],
      },
    ];

    // Session evaluated by Cloud Function (without correctAnswers)
    const evaluatedSession = {
      id: 'sess-server-evaluated',
      status: 'completed',
      answers: { 'q-1': [0], 'q-2': [0, 1] },
      score: {
        totalScore: 42,
        part1Score: 26,
        part2Score: 16,
        maxPossibleScore: 50,
        percentage: 84,
        passed: true,
        byTopicBreakdown: {
          python_loops: {
            topic: 'python_loops',
            score: 26,
            maxScore: 30,
            percentage: 87,
            totalQuestions: 25,
            correctCount: 23,
            partialCount: 2,
            incorrectCount: 0,
          },
        },
      },
      questionResults: [
        {
          id: 'q-1',
          topic: 'python_loops',
          questionText: 'Loop question',
          options: ['A', 'B', 'C', 'D'],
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
          questionText: 'SQL question',
          options: ['SELECT', 'UPDATE', 'INSERT', 'DROP'],
          userAnswers: [0, 1],
          isMultipleChoice: true,
          pointsAwarded: 2,
          maxPoints: 2,
          isCorrect: true,
          isPartiallyCorrect: false,
        },
      ],
    };

    render(
      <MemoryRouter>
        <TestResultsView
          session={evaluatedSession}
          questions={publicQuestions}
        />
      </MemoryRouter>
    );

    // Score 42 out of 50 must be rendered directly from the server response
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('/ 50')).toBeInTheDocument();
    expect(screen.getByText('(84%)')).toBeInTheDocument();
    expect(screen.getByText('Тест сдан')).toBeInTheDocument();
  });

  it('displays 4 explicit option states, unanswered filter, matching pairs, and mistake-practice trigger', () => {
    const onPracticeMistakes = vi.fn();
    const richSession = {
      id: 'sess-rich',
      status: 'completed',
      answers: {
        'q-mc': [0, 3], // 0 right, 3 wrong, 1 missed right, 2 neutral wrong
        'q-skip': [], // unanswered
      },
    };
    const richQuestions = [
      {
        id: 'q-mc',
        topic: 'python_loops',
        type: 'multiple',
        questionText: 'Multi review question',
        options: ['OptA', 'OptB', 'OptC', 'OptD', 'OptE'],
        correctAnswers: [0, 1],
        explanation: 'OptA and OptB are right.',
      },
      {
        id: 'q-skip',
        topic: 'sql_queries',
        type: 'single',
        questionText: 'Unanswered question',
        options: ['X', 'Y', 'Z', 'W'],
        correctAnswers: [2],
        explanation: 'Z is right.',
      },
    ];

    render(
      <MemoryRouter>
        <TestResultsView
          session={richSession}
          questions={richQuestions}
          onRetakeMistakes={onPracticeMistakes}
        />
      </MemoryRouter>
    );

    const practiceBtn = screen.getByRole('button', {
      name: /Пройти ошибки заново/i,
    });
    fireEvent.click(practiceBtn);
    expect(onPracticeMistakes).toHaveBeenCalledWith(['q-mc', 'q-skip']);

    // Check unanswered filter tab and expand q-mc
    expect(screen.getByText('Пропущено (1)')).toBeInTheDocument();
    const mcBtn = screen.getByRole('button', { name: /Циклы и условия в Python/i });
    fireEvent.click(mcBtn);

    expect(screen.getByText(/✓ Ваш верный ответ/i)).toBeInTheDocument();
    expect(screen.getByText(/✗ Ваш ошибочный выбор/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/★ Правильный ответ/i).length
    ).toBeGreaterThanOrEqual(1);
  });

  it('shows previous score delta, lost points, recommendations, and error reporting', async () => {
    const onReportQuestion = vi.fn().mockResolvedValue(true);
    const previousSession = {
      id: 'prev-1',
      status: 'completed',
      score: { totalScore: 1, maxPossibleScore: 3 },
    };

    render(
      <MemoryRouter>
        <TestResultsView
          session={{
            ...mockSession,
            startedAt: 1700000000000,
            finishedAt: 1700000600000,
            activeDurationSec: 420,
          }}
          questions={mockQuestions}
          previousSession={previousSession}
          onReportQuestion={onReportQuestion}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('+1 б. к прошлой')).toBeInTheDocument();
    expect(screen.getByText('Анализ времени')).toBeInTheDocument();
    expect(screen.getByText('Потерянные баллы по темам')).toBeInTheDocument();
    expect(screen.getByText('Рекомендации')).toBeInTheDocument();

    // Expand card and submit report
    fireEvent.click(
      screen.getByRole('button', { name: /Сетевые протоколы/i })
    );
    const reportToggle = screen.getByRole('button', {
      name: /Сообщить об ошибке в задании/i,
    });
    fireEvent.click(reportToggle);

    const textarea = screen.getByPlaceholderText(/Например: опечатка/i);
    fireEvent.change(textarea, { target: { value: 'Опечатка в условии' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(onReportQuestion).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'test-sess-1',
        questionId: 'q-2',
        reason: 'Опечатка в условии',
      })
    );
  });
});
