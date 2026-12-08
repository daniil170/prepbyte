import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { MobileBottomNav } from '@shared/ui/MobileBottomNav';

function RouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        minHeight: '50vh',
        display: 'grid',
        placeItems: 'center',
        fontFamily: 'var(--font-mono)',
        fontSize: '0.8125rem',
        letterSpacing: '0.08em',
        color: 'var(--color-text-muted)',
      }}
    >
      ЗАГРУЗКА...
    </div>
  );
}

export function AppShell() {
  const location = useLocation();
  return (
    <>
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
      <MobileBottomNav pathname={location.pathname} />
    </>
  );
}
