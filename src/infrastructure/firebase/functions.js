import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { firebaseApp } from './firebaseApp';
import {
  getEmulatorHost,
  isHttpsOrigin,
  shouldUseFirebaseEmulator,
} from './emulatorEnv';

const useEmulator = shouldUseFirebaseEmulator();

export const functions =
  useEmulator && isHttpsOrigin()
    ? getFunctions(firebaseApp, `${window.location.origin}/__emu_fn`)
    : getFunctions(firebaseApp, 'us-central1');

if (useEmulator && !isHttpsOrigin()) {
  try {
    connectFunctionsEmulator(functions, getEmulatorHost(), 5001);
  } catch {
    // safe fallback if already connected
  }
}
