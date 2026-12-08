export const PWA_INSTALL_DISMISSED_KEY = 'prepbyte_pwa_install_dismissed';

/**
 * Checks if the app is currently running in standalone / installed PWA mode.
 *
 * @param {Window} [win]
 * @returns {boolean}
 */
export function isStandaloneMode(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false;
  try {
    const matchStandalone =
      typeof win.matchMedia === 'function' &&
      win.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone = Boolean(win.navigator?.standalone);
    return Boolean(matchStandalone || iosStandalone);
  } catch {
    return false;
  }
}

/**
 * Detects iOS / iPadOS devices (including iPadOS desktop-mode UA with touch points).
 *
 * @param {Navigator} [nav]
 * @returns {boolean}
 */
export function isIosDevice(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return false;
  const ua = String(nav.userAgent || '');
  const isClassicIos = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOs =
    /Macintosh/i.test(ua) &&
    typeof nav.maxTouchPoints === 'number' &&
    nav.maxTouchPoints > 1;
  return isClassicIos || isIpadOs;
}

/**
 * Detects Safari on iOS/iPadOS where `beforeinstallprompt` is unsupported.
 *
 * @param {Navigator} [nav]
 * @returns {boolean}
 */
export function isIosSafari(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!isIosDevice(nav)) return false;
  const ua = String(nav?.userAgent || '');
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser/i.test(ua);
  return !isOtherIosBrowser && /Safari/i.test(ua);
}

/**
 * Detects macOS Safari where "Add to Dock" is used instead of beforeinstallprompt.
 *
 * @param {Navigator} [nav]
 * @returns {boolean}
 */
export function isMacSafari(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav || isIosDevice(nav)) return false;
  const ua = String(nav.userAgent || '');
  return (
    /Macintosh/i.test(ua) &&
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS/i.test(ua)
  );
}

/**
 * Returns user-facing install platform hint.
 *
 * @param {Navigator} [nav]
 * @returns {'ios'|'mac-safari'|'chromium'}
 */
export function getInstallPlatformHint(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (isIosDevice(nav)) return 'ios';
  if (isMacSafari(nav)) return 'mac-safari';
  return 'chromium';
}

export function isExamOrTestRoute(pathname = '/') {
  return (
    typeof pathname === 'string' &&
    (pathname.startsWith('/test/') || pathname.startsWith('/exam/'))
  );
}

/**
 * Determines whether the install banner should be displayed on the current route.
 * Never interrupts an active test/exam session.
 *
 * @param {object} params
 * @param {boolean} params.isInstalled
 * @param {boolean} params.isDismissed
 * @param {boolean} params.hasNativePrompt
 * @param {boolean} params.isIosSafariBrowser
 * @param {string} [params.pathname='/']
 * @returns {boolean}
 */
export function canShowInstallBanner({
  isInstalled,
  isDismissed,
  hasNativePrompt,
  isIosSafariBrowser,
  pathname = '/',
}) {
  if (isInstalled || isDismissed) return false;
  if (isExamOrTestRoute(pathname)) {
    return false;
  }
  return Boolean(hasNativePrompt || isIosSafariBrowser);
}

/**
 * Defers Service Worker update prompts while a student is on an active test or exam route.
 *
 * @param {object} params
 * @param {boolean} params.needRefresh
 * @param {string} [params.pathname='/']
 * @returns {boolean}
 */
export function canShowUpdateBanner({
  needRefresh,
  pathname = '/',
  hasActiveExamGuard = false,
  hasPendingDraft = false,
}) {
  if (!needRefresh) return false;
  if (hasActiveExamGuard || hasPendingDraft) return false;
  return !isExamOrTestRoute(pathname);
}
