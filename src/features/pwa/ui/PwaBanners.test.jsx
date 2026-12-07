import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PwaContext } from '../hooks/pwaContext';
import { PwaBanners } from './PwaBanners';

function renderWithPwa(value, pathname = '/') {
  return render(
    <PwaContext.Provider value={value}>
      <PwaBanners pathname={pathname} />
    </PwaContext.Provider>
  );
}

const basePwa = {
  isOnline: true,
  isInstalled: false,
  canInstall: false,
  isIosSafariBrowser: false,
  platformHint: 'chromium',
  isInstallDismissed: false,
  isIosGuideOpen: false,
  needRefresh: false,
  offlineReady: false,
  promptInstall: vi.fn(),
  dismissInstallBanner: vi.fn(),
  openIosGuide: vi.fn(),
  closeIosGuide: vi.fn(),
  applyUpdate: vi.fn(),
  dismissUpdate: vi.fn(),
};

describe('PwaBanners', () => {
  it('shows offline banner when connection is lost', () => {
    renderWithPwa({ ...basePwa, isOnline: false });
    expect(screen.getByTestId('pwa-offline-banner')).toBeInTheDocument();
  });

  it('shows update banner and applies update on click', () => {
    const applyUpdate = vi.fn();
    renderWithPwa({ ...basePwa, needRefresh: true, applyUpdate });
    expect(screen.getByTestId('pwa-update-banner')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Обновить' }));
    expect(applyUpdate).toHaveBeenCalledTimes(1);
  });

  it('defers SW update banner during active test and exam routes', () => {
    renderWithPwa({ ...basePwa, needRefresh: true }, '/test/sess-1');
    expect(screen.queryByTestId('pwa-update-banner')).not.toBeInTheDocument();

    renderWithPwa({ ...basePwa, needRefresh: true }, '/exam/exam-1/play');
    expect(screen.queryByTestId('pwa-update-banner')).not.toBeInTheDocument();
  });

  it('shows install prompt when native prompt is available on non-exam route', () => {
    const promptInstall = vi.fn();
    renderWithPwa({ ...basePwa, canInstall: true, promptInstall }, '/');
    expect(screen.getByTestId('pwa-install-banner')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Установить' }));
    expect(promptInstall).toHaveBeenCalledTimes(1);
  });

  it('renders iOS instructions modal when open', () => {
    renderWithPwa({
      ...basePwa,
      isIosSafariBrowser: true,
      isIosGuideOpen: true,
      platformHint: 'ios',
    });
    expect(screen.getByText('Установка PrepByte на iPhone')).toBeInTheDocument();
    expect(screen.getByText(/На экран «Домой»/)).toBeInTheDocument();
  });
});
