import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  hasActiveExamGuard,
  hasPendingAttemptDraft,
} from '@shared/lib/attemptDraftStorage';
import {
  PWA_INSTALL_DISMISSED_KEY,
  getInstallPlatformHint,
  isExamOrTestRoute,
  isIosSafari,
  isStandaloneMode,
} from '../domain/pwaPlatform';
import { PwaContext } from './pwaContext';

function readDismissedFlag() {
  try {
    return localStorage.getItem(PWA_INSTALL_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function PwaProvider({ children }) {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true
  );
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneMode());
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstallDismissed, setIsInstallDismissed] =
    useState(readDismissedFlag);
  const [isIosGuideOpen, setIsIosGuideOpen] = useState(false);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);

  const updateSwRef = useRef(null);

  const isIosSafariBrowser = useMemo(() => isIosSafari(), []);
  const platformHint = useMemo(() => getInstallPlatformHint(), []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    let mql = null;
    const handleDisplayChange = () => setIsInstalled(isStandaloneMode());
    if (typeof window.matchMedia === 'function') {
      mql = window.matchMedia('(display-mode: standalone)');
      mql.addEventListener?.('change', handleDisplayChange);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      mql?.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  useEffect(() => {
    const isTestEnv =
      typeof import.meta !== 'undefined' &&
      (import.meta.env?.MODE === 'test' || import.meta.env?.VITEST);

    if (
      isTestEnv ||
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !('serviceWorker' in navigator)
    ) {
      return undefined;
    }

    let isMounted = true;
    let intervalId = null;

    import('virtual:pwa-register')
      .then(({ registerSW }) => {
        if (!isMounted || typeof registerSW !== 'function') return;
        const updateSW = registerSW({
          immediate: true,
          onNeedRefresh() {
            if (isMounted) setNeedRefresh(true);
          },
          onOfflineReady() {
            if (isMounted) setOfflineReady(true);
          },
          onRegisteredSW(_swUrl, registration) {
            if (!registration) return;
            intervalId = window.setInterval(
              () => {
                registration.update().catch(() => {});
              },
              60 * 60 * 1000
            );
          },
        });
        updateSwRef.current = updateSW;
      })
      .catch(() => {
        // Ignore registration issues in dev/non-SW contexts
      });

    return () => {
      isMounted = false;
      if (intervalId) {
        clearInterval(intervalId);
      }
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setDeferredPrompt(null);
          setIsInstalled(true);
          return true;
        }
      } catch {
        // Ignore prompt errors
      }
      return false;
    }

    if (isIosSafariBrowser || platformHint === 'mac-safari') {
      setIsIosGuideOpen(true);
      return true;
    }

    return false;
  }, [deferredPrompt, isIosSafariBrowser, platformHint]);

  const dismissInstallBanner = useCallback(() => {
    setIsInstallDismissed(true);
    try {
      localStorage.setItem(PWA_INSTALL_DISMISSED_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const openIosGuide = useCallback(() => setIsIosGuideOpen(true), []);
  const closeIosGuide = useCallback(() => setIsIosGuideOpen(false), []);

  const applyUpdate = useCallback(async () => {
    const pathname =
      typeof window !== 'undefined' ? window.location.pathname : '/';
    if (
      isExamOrTestRoute(pathname) ||
      hasActiveExamGuard() ||
      hasPendingAttemptDraft()
    ) {
      return false;
    }

    if (typeof updateSwRef.current === 'function') {
      await updateSwRef.current(true);
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
    setNeedRefresh(false);
    return true;
  }, []);

  const dismissUpdate = useCallback(() => {
    setNeedRefresh(false);
  }, []);

  const value = useMemo(
    () => ({
      isOnline,
      isInstalled,
      canInstall: Boolean(deferredPrompt),
      isIosSafariBrowser,
      platformHint,
      isInstallDismissed,
      isIosGuideOpen,
      needRefresh,
      offlineReady,
      promptInstall,
      dismissInstallBanner,
      openIosGuide,
      closeIosGuide,
      applyUpdate,
      dismissUpdate,
    }),
    [
      isOnline,
      isInstalled,
      deferredPrompt,
      isIosSafariBrowser,
      platformHint,
      isInstallDismissed,
      isIosGuideOpen,
      needRefresh,
      offlineReady,
      promptInstall,
      dismissInstallBanner,
      openIosGuide,
      closeIosGuide,
      applyUpdate,
      dismissUpdate,
    ]
  );

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}
