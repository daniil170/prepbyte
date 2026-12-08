import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import { firebaseApp } from './firebaseApp';
import {
  getEmulatorHost,
  isHttpsOrigin,
  shouldUseFirebaseEmulator,
} from './emulatorEnv';

const useEmulator = shouldUseFirebaseEmulator();

function initDb() {
  if (useEmulator && isHttpsOrigin()) {
    try {
      return initializeFirestore(firebaseApp, {
        host: window.location.host,
        ssl: true,
      });
    } catch {
      return getFirestore(firebaseApp);
    }
  }
  return getFirestore(firebaseApp);
}

export const db = initDb();

if (useEmulator && !isHttpsOrigin()) {
  try {
    connectFirestoreEmulator(db, getEmulatorHost(), 8080);
  } catch {
    // safe fallback if already connected
  }
}
