import { useEffect, useState } from 'react';
import { RouterProvider } from 'react-router-dom';
import { PwaBanners } from '@features/pwa';
import { CookieConsentModal } from '@shared/ui/CookieConsent';
import { BrandIntro } from './BrandIntro/BrandIntro';
import { AppProviders } from './providers';
import { router } from './router';

export function App() {
  const [pathname, setPathname] = useState(
    () => router.state?.location?.pathname || '/'
  );

  useEffect(() => {
    const unsubscribe = router.subscribe((state) => {
      if (state?.location?.pathname) {
        setPathname(state.location.pathname);
      }
    });
    return unsubscribe;
  }, []);

  return (
    <AppProviders>
      <BrandIntro />
      <CookieConsentModal />
      <RouterProvider router={router} />
      <PwaBanners pathname={pathname} />
    </AppProviders>
  );
}

export default App;
