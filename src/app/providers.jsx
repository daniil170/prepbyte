import { AuthProvider } from '@features/auth';
import { PwaProvider } from '@features/pwa';
import { TestingProvider } from '@features/testing';
import { ThemeProvider } from '@shared/theme';

export function AppProviders({ children }) {
  return (
    <ThemeProvider>
      <PwaProvider>
        <AuthProvider>
          <TestingProvider>{children}</TestingProvider>
        </AuthProvider>
      </PwaProvider>
    </ThemeProvider>
  );
}
