const VISIBLE_PATHS = new Set([
  '/',
  '/practice',
  '/mistakes',
  '/tests',
  '/analytics',
  '/profile',
  '/exam/join',
]);

export function shouldShowMobileBottomNav(pathname = '/') {
  return VISIBLE_PATHS.has(pathname);
}
