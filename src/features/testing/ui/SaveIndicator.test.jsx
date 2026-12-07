import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SaveIndicator } from './SaveIndicator';

describe('SaveIndicator', () => {
  it('renders saved state', () => {
    render(<SaveIndicator saveState="saved" />);
    expect(screen.getByText('Сохранено')).toBeInTheDocument();
  });

  it('renders saving state', () => {
    render(<SaveIndicator saveState="saving" />);
    expect(screen.getByText('Сохранение...')).toBeInTheDocument();
  });

  it('renders offline state', () => {
    render(<SaveIndicator saveState="offline" />);
    expect(screen.getByText('Нет подключения')).toBeInTheDocument();
  });

  it('renders pending sync state', () => {
    render(<SaveIndicator saveState="pending" />);
    expect(screen.getByText('Ожидание синхронизации')).toBeInTheDocument();
  });

  it('renders error state with retry callback', () => {
    const onRetry = vi.fn();
    render(<SaveIndicator saveState="error" onRetry={onRetry} />);
    expect(screen.getByText('Ошибка синхронизации')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Повторить синхронизацию' })
    );
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
