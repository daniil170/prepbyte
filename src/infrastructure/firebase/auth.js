import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { firebaseApp } from './firebaseApp';
import {
  getEmulatorHost,
  isHttpsOrigin,
  shouldUseFirebaseEmulator,
} from './emulatorEnv';

export const auth = getAuth(firebaseApp);

if (shouldUseFirebaseEmulator()) {
  try {
    const authEmulatorUrl = isHttpsOrigin()
      ? window.location.origin
      : `http://${getEmulatorHost()}:9099`;
    connectAuthEmulator(auth, authEmulatorUrl, {
      disableWarnings: true,
    });
  } catch {
    // safe fallback if already connected
  }
}
