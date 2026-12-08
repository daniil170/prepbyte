export function shouldUseFirebaseEmulator() {
  return (
    typeof window !== 'undefined' &&
    import.meta.env?.VITE_USE_FIREBASE_EMULATOR === 'true' &&
    (Boolean(import.meta.env?.DEV) ||
      import.meta.env?.VITE_ALLOW_EMULATOR_IN_PREVIEW === 'true')
  );
}

export function getEmulatorHost() {
  if (typeof window === 'undefined') return '127.0.0.1';
  return window.location.hostname || '127.0.0.1';
}

export function isHttpsOrigin() {
  return (
    typeof window !== 'undefined' && window.location?.protocol === 'https:'
  );
}
