import { useContext } from 'react';
import { PwaContext } from './pwaContext';

const DEFAULT_PWA_STATE = {
  isOnline: true,
  isInstalled: false,
  canInstall: false,
  isIosSafariBrowser: false,
  platformHint: 'chromium',
  isInstallDismissed: true,
  isIosGuideOpen: false,
  needRefresh: false,
  offlineReady: false,
  promptInstall: async () => false,
  dismissInstallBanner: () => {},
  openIosGuide: () => {},
  closeIosGuide: () => {},
  applyUpdate: async () => {},
  dismissUpdate: () => {},
};

export function usePwaStatus() {
  const ctx = useContext(PwaContext);
  return ctx || DEFAULT_PWA_STATE;
}
