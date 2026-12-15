import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

const defaultUserFirebaseConfig = {
  apiKey: 'AIzaSyCPdFxQ0IzIrVJiH59ipUu_qudeirDnQFI',
  authDomain: 'gen-lang-client-0249999979.firebaseapp.com',
  projectId: 'gen-lang-client-0249999979',
  storageBucket: 'gen-lang-client-0249999979.firebasestorage.app',
  messagingSenderId: '411851880711',
  appId: '1:411851880711:web:f93f66992a2aaa694d2da2',
};

const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();

const activeFirebaseConfig = envApiKey
  ? {
      apiKey: envApiKey,
      authDomain:
        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ||
        (envProjectId ? `${envProjectId}.firebaseapp.com` : defaultUserFirebaseConfig.authDomain),
      projectId: envProjectId || defaultUserFirebaseConfig.projectId,
      storageBucket:
        import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ||
        (envProjectId ? `${envProjectId}.firebasestorage.app` : defaultUserFirebaseConfig.storageBucket),
      messagingSenderId:
        import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() ||
        defaultUserFirebaseConfig.messagingSenderId,
      appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || defaultUserFirebaseConfig.appId,
      ...(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID?.trim()
        ? { measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID.trim() }
        : {}),
    }
  : defaultUserFirebaseConfig;

const activeDatabaseId =
  import.meta.env.VITE_FIREBASE_DATABASE_ID?.trim() ||
  (activeFirebaseConfig.projectId === 'gen-lang-client-0249999979' ? 'default' : undefined);

const app = initializeApp(activeFirebaseConfig);

export const activeFirebaseInfo = {
  projectId: activeFirebaseConfig.projectId,
  authDomain: activeFirebaseConfig.authDomain,
  databaseId: activeDatabaseId || '(default)',
};

export const db = activeDatabaseId
  ? getFirestore(app, activeDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export type FirestoreConnectionStatus = 'checking' | 'ready' | 'missing_database' | 'offline';

let currentFirestoreStatus: FirestoreConnectionStatus = 'checking';
const firestoreStatusListeners = new Set<(status: FirestoreConnectionStatus) => void>();

function setFirestoreStatus(status: FirestoreConnectionStatus): void {
  currentFirestoreStatus = status;
  firestoreStatusListeners.forEach((listener) => listener(status));
}

export function getFirestoreStatus(): FirestoreConnectionStatus {
  return currentFirestoreStatus;
}

export function subscribeFirestoreStatus(
  listener: (status: FirestoreConnectionStatus) => void
): () => void {
  firestoreStatusListeners.add(listener);
  listener(currentFirestoreStatus);
  return () => {
    firestoreStatusListeners.delete(listener);
  };
}

async function inspectFirestoreEndpointStatus(): Promise<FirestoreConnectionStatus> {
  if (typeof fetch !== 'function') return 'offline';
  try {
    const dbName = encodeURIComponent(activeDatabaseId || '(default)');
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      activeFirebaseConfig.projectId
    )}/databases/${dbName}/documents/test/connection?key=${encodeURIComponent(
      activeFirebaseConfig.apiKey
    )}`;
    const res = await fetch(url);
    if (res.status === 200 || res.status === 403) {
      return 'ready';
    }
    if (res.status === 404) {
      const payload = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      const msg = payload?.error?.message || '';
      if (msg.includes('does not exist')) {
        return 'missing_database';
      }
      return 'ready';
    }
    return 'offline';
  } catch {
    return 'offline';
  }
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    setFirestoreStatus('ready');
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const message = error instanceof Error ? error.message : String(error);
    if (code === 'permission-denied' || message.includes('Missing or insufficient permissions')) {
      setFirestoreStatus('ready');
      return;
    }
    if (code === 'unavailable' || message.includes('the client is offline')) {
      const detected = await inspectFirestoreEndpointStatus();
      setFirestoreStatus(detected);
      if (detected === 'missing_database') {
        console.warn(
          `Firestore database "${activeFirebaseInfo.databaseId}" does not exist yet in Firebase project "${activeFirebaseInfo.projectId}". Create Cloud Firestore in Firebase Console and publish firestore.rules.`
        );
      } else if (detected === 'offline') {
        console.warn(
          `Unable to reach Cloud Firestore for project "${activeFirebaseInfo.projectId}" (offline or blocked).`
        );
      }
      return;
    }
    setFirestoreStatus('ready');
  }
}

void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
