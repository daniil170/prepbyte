import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TestWorkExportView } from './TestWorkExportView';
import { generateHtmlReport } from './htmlReportGenerator';

describe('TestWorkExportView', () => {
  const mockSession = {
    id: 'session-unt-101',
    userId: 'student@example.com',
    completedAt: '2026-09-30T12:00:00Z',
    status: 'completed',
  };

  const mockScoreData = {
    totalScore: 42,
    maxPossibleScore: 50,
    percentage: 84,
    passed: true,
    detailedResults: [
      {
        id: 'q-1',
        topic: 'html_css',
        questionText: 'Какой тег используется для верхнего индекса в HTML?',
        options: ['<sup>', '<sub>', '<small>', '<pre>'],
        userAnswers: [0],
        correctAnswers: [0],
        isMultipleChoice: false,
        pointsAwarded: 1,
        maxPoints: 1,
        isCorrect: true,
        isPartiallyCorrect: false,
        explanation:
          'Тег <sup> (superscript) используется для верхнего индекса.',
      },
      {
        id: 'q-31',
        topic: 'python_loops',
        questionText: 'Выберите все встроенные функции Python:',
        options: ['len', 'print', 'scan', 'write'],
        userAnswers: [0, 1],
        correctAnswers: [0, 1],
        isMultipleChoice: true,
        pointsAwarded: 2,
        maxPoints: 2,
        isCorrect: true,
        isPartiallyCorrect: false,
        explanation: 'len и print являются встроенными.',
      },
    ],
  };

  it('renders official UNT protocol title and student credentials', () => {
    render(
      <TestWorkExportView
        session={mockSession}
        scoreData={mockScoreData}
        onClose={vi.fn()}
      />
    );

    expect(
      screen.getByText('ПРОТОКОЛ РЕЗУЛЬТАТОВ ПРОБНОГО ТЕСТИРОВАНИЯ')
    ).toBeInTheDocument();
    expect(screen.getByText('student@example.com')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText(/Пороговый балл сдан/i)).toBeInTheDocument();
  });

  it('renders question items with answer tags and points awarded', () => {
    render(
      <TestWorkExportView
        session={mockSession}
        scoreData={mockScoreData}
        onClose={vi.fn()}
      />
    );

    expect(
      screen.getByText('Какой тег используется для верхнего индекса в HTML?')
    ).toBeInTheDocument();
    expect(screen.getAllByText(/✓ Ваш верный ответ/i).length).toBeGreaterThan(
      0
    );
    expect(
      screen.getByText(
        'Тег <sup> (superscript) используется для верхнего индекса.'
      )
    ).toBeInTheDocument();
  });

  it('handles closing the export sheet modal', () => {
    const handleClose = vi.fn();
    render(
      <TestWorkExportView
        session={mockSession}
        scoreData={mockScoreData}
        onClose={handleClose}
      />
    );

    const closeBtn = screen.getByRole('button', { name: /Закрыть бланк/i });
    fireEvent.click(closeBtn);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('triggers window.print when Print button is clicked', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <TestWorkExportView
        session={mockSession}
        scoreData={mockScoreData}
        onClose={vi.fn()}
      />
    );

    const printBtn = screen.getByRole('button', { name: /Печать \/ В PDF/i });
    fireEvent.click(printBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();
  });

  it('renders all 4 explicit option states, matching pairs, and XSS-escaped tags in generateHtmlReport', () => {
    const html = generateHtmlReport({
      session: { id: 'sess-xss', userId: 'u1', completedAt: 1700000000000 },
      totalScore: 3,
      maxPossibleScore: 4,
      percentage: 75,
      passed: true,
      part1Score: 1,
      part2Score: 2,
      part1MaxScore: 2,
      part2MaxScore: 2,
      detailedResults: [
        {
          id: 'q1',
          questionText: 'Укажите тег заголовка и <h1>XSS</h1>',
          options: ['<h1>', '<p>', '<div>', '<span>'],
          userAnswers: [0, 1], // 0 correct chosen, 1 wrong chosen, let's also test missed correct via q2
          correctAnswers: [0, 2],
          isMultipleChoice: true,
          pointsAwarded: 1,
          maxPoints: 2,
          isCorrect: false,
          isPartiallyCorrect: true,
          explanation: 'Правильные теги — <h1> и <div>.',
        },
        {
          id: 'q2',
          questionText: 'Сопоставьте команды',
          isMatching: true,
          matching: {
            left: ['INSERT', 'DELETE'],
            right: ['Добавление', 'Удаление', 'Выборка', 'Изменение'],
          },
          pairResults: [
            {
              index: 0,
              label: 'A',
              leftText: 'INSERT',
              userChoice: 0,
              correctChoice: 0,
              isMatch: true,
            },
            {
              index: 1,
              label: 'B',
              leftText: 'DELETE',
              userChoice: 2,
              correctChoice: 1,
              isMatch: false,
            },
          ],
          pointsAwarded: 1,
          maxPoints: 2,
          isCorrect: false,
          isPartiallyCorrect: true,
          explanation: 'DELETE удаляет строки.',
        },
      ],
    });

    // XSS prevention: raw option <h1> must be escaped, never live DOM <h1> element!
    expect(html).not.toMatch(/<h1>XSS<\/h1>/i);
    expect(html).toContain('&lt;h1&gt;');
    // Explicit states: selected correct, selected wrong, missed correct
    expect(html).toContain('✓ Ваш верный ответ');
    expect(html).toContain('✗ Ваш ошибочный выбор');
    expect(html).toContain('★ Правильный ответ');
    // Matching pair verification
    expect(html).toContain('Соответствие (2 б.)');
    expect(html).toContain('<strong>A.</strong> INSERT');
    expect(html).toContain('1 / 2 б.');
  });
});
