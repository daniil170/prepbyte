import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { MobileBottomNav } from './MobileBottomNav';
import { shouldShowMobileBottomNav } from './navVisibility';

describe('MobileBottomNav', () => {
  it('renders 5 primary navigation links on student routes', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <MobileBottomNav pathname="/" />
      </MemoryRouter>
    );

    expect(screen.getByTestId('mobile-bottom-nav')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Главная' })).toHaveAttribute(
      'href',
      '/'
    );
    expect(screen.getByRole('link', { name: 'Главная' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('link', { name: 'Практика' })).toHaveAttribute(
      'href',
      '/practice'
    );
    expect(screen.getByRole('link', { name: 'Пробники' })).toHaveAttribute(
      'href',
      '/tests'
    );
    expect(screen.getByRole('link', { name: 'Статистика' })).toHaveAttribute(
      'href',
      '/analytics'
    );
    expect(screen.getByRole('link', { name: 'Профиль' })).toHaveAttribute(
      'href',
      '/profile'
    );
  });

  it('hides bottom navigation during active tests, exams, and public auth routes', () => {
    expect(shouldShowMobileBottomNav('/test/sess-1')).toBe(false);
    expect(shouldShowMobileBottomNav('/exam/ex-1')).toBe(false);
    expect(shouldShowMobileBottomNav('/login')).toBe(false);
    expect(shouldShowMobileBottomNav('/landing')).toBe(false);
    expect(shouldShowMobileBottomNav('/analytics')).toBe(true);
  });
});
