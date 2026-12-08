import { describe, expect, it } from 'vitest';
import {
  canShowInstallBanner,
  canShowUpdateBanner,
  getInstallPlatformHint,
  isIosDevice,
  isIosSafari,
  isMacSafari,
  isStandaloneMode,
} from './pwaPlatform';

describe('pwaPlatform', () => {
  it('detects iPhone Safari and rejects Chrome on iOS', () => {
    const iosSafariNav = {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
    };
    const iosChromeNav = {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
    };

    expect(isIosDevice(iosSafariNav)).toBe(true);
    expect(isIosSafari(iosSafariNav)).toBe(true);
    expect(isIosSafari(iosChromeNav)).toBe(false);
    expect(getInstallPlatformHint(iosSafariNav)).toBe('ios');
  });

  it('detects macOS Safari separately from macOS Chrome', () => {
    const macSafari = {
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
      maxTouchPoints: 0,
    };
    const macChrome = {
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      maxTouchPoints: 0,
    };

    expect(isMacSafari(macSafari)).toBe(true);
    expect(getInstallPlatformHint(macSafari)).toBe('mac-safari');
    expect(isMacSafari(macChrome)).toBe(false);
    expect(getInstallPlatformHint(macChrome)).toBe('chromium');
  });

  it('detects standalone display mode', () => {
    expect(
      isStandaloneMode({
        matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
        navigator: {},
      })
    ).toBe(true);
    expect(
      isStandaloneMode({
        matchMedia: () => ({ matches: false }),
        navigator: { standalone: true },
      })
    ).toBe(true);
    expect(
      isStandaloneMode({
        matchMedia: () => ({ matches: false }),
        navigator: { standalone: false },
      })
    ).toBe(false);
  });

  it('hides install banner during active tests and exams', () => {
    expect(
      canShowInstallBanner({
        isInstalled: false,
        isDismissed: false,
        hasNativePrompt: true,
        isIosSafariBrowser: false,
        pathname: '/test/abc',
      })
    ).toBe(false);

    expect(
      canShowInstallBanner({
        isInstalled: false,
        isDismissed: false,
        hasNativePrompt: true,
        isIosSafariBrowser: false,
        pathname: '/exam/xyz',
      })
    ).toBe(false);

    expect(
      canShowInstallBanner({
        isInstalled: false,
        isDismissed: false,
        hasNativePrompt: true,
        isIosSafariBrowser: false,
        pathname: '/',
      })
    ).toBe(true);
  });

  it('defers SW update banner during active test and exam routes', () => {
    expect(
      canShowUpdateBanner({ needRefresh: true, pathname: '/test/session-1' })
    ).toBe(false);
    expect(
      canShowUpdateBanner({ needRefresh: true, pathname: '/exam/exam-9' })
    ).toBe(false);
    expect(
      canShowUpdateBanner({ needRefresh: true, pathname: '/analytics' })
    ).toBe(true);
    expect(
      canShowUpdateBanner({ needRefresh: false, pathname: '/analytics' })
    ).toBe(false);
  });
});
