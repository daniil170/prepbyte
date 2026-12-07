import { lazy } from 'react';

export const LandingPage = lazy(() => import('./pages/LandingPage'));
export const HomePage = lazy(() => import('./pages/HomePage'));
export const PracticePage = lazy(() => import('./pages/PracticePage'));
export const TestsHubPage = lazy(() => import('./pages/TestsHubPage'));
export const ProfilePage = lazy(() => import('./pages/ProfilePage'));
export const PrivacyPolicyPage = lazy(
  () => import('./pages/PrivacyPolicyPage')
);
export const CookiePolicyPage = lazy(() => import('./pages/CookiePolicyPage'));
