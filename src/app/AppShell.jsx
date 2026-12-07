import { Outlet, useLocation } from 'react-router-dom';
import { MobileBottomNav } from '@shared/ui/MobileBottomNav';

export function AppShell() {
  const location = useLocation();
  return (
    <>
      <Outlet />
      <MobileBottomNav pathname={location.pathname} />
    </>
  );
}
