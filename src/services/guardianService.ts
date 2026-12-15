import {
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { distanceMetersBetween } from '../lib/deviceTelemetry';
import {
  activeFirebaseInfo,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  DeviceLocationRecord,
  DeviceTelemetrySnapshot,
  FamilyDevice,
  FamilyGroup,
  FamilyInvite,
  FamilyMember,
  MonitoringConsentStatus,
  SuperAdminRecord,
  UserProfile,
} from '../types/guardian';

const lastLocationSyncMsByDevice: Record<string, number> = {};

export const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'imperialenterprisekenya@gmail.com';

function requireUserId(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('User must be signed in with Google before accessing Firestore.');
  }
  return uid;
}

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function canUseRedirectAuth(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self === window.top;
  } catch {
    return false;
  }
}

export function formatFirebaseAuthError(error: unknown): string {
  const errObj = error as { code?: string; message?: string } | null;
  const code = errObj?.code ?? '';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
  const project = activeFirebaseInfo.projectId;

  switch (code) {
    case 'auth/unauthorized-domain':
      return `Domain "${host}" is not authorized in Firebase project "${project}". Add "${host}" under Firebase Console -> Authentication -> Settings -> Authorized domains.`;
    case 'auth/operation-not-allowed':
      return `Google Sign-In is disabled in Firebase project "${project}". Enable Google under Authentication -> Sign-in method -> Google.`;
    case 'auth/popup-blocked':
      return 'Browser blocked the Google Sign-In popup. Allow popups or use Full-Page Redirect Sign-In below.';
    case 'auth/popup-closed-by-user':
      return 'Google Sign-In window was closed before finishing. If your browser closes popups automatically, try Full-Page Redirect Sign-In below.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in request was superseded. Please tap Sign in with Google once and wait.';
    case 'auth/invalid-api-key':
      return `Firebase Web API key is invalid or mismatched for project "${project}".`;
    case 'auth/network-request-failed':
      return 'Network error communicating with Google/Firebase Auth. Check your connection and try again.';
    default: {
      const base = errObj?.message || 'Google Sign-In failed. Please try again.';
      return code ? `${base} (${code} · ${project})` : base;
    }
  }
}

export async function signInWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment') &&
      canUseRedirectAuth()
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw error;
  }
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await signInWithRedirect(auth, googleProvider);
}

export async function consumeRedirectSignInResult(): Promise<User | null> {
  const result = await getRedirectResult(auth);
  return result?.user ?? null;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const uid = requireUserId();
  if (uid !== user.uid) {
    throw new Error('Authenticated UID mismatch.');
  }

  const docRef = doc(db, 'users', uid);
  let snapshot;
  try {
    snapshot = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const safeName = (user.displayName?.trim() || 'Guardian Member').slice(0, 80);
  const safeEmail = (user.email?.trim() || '').slice(0, 120);
  const safePhoto = user.photoURL?.trim().slice(0, 500) || null;

  try {
    if (!snapshot.exists()) {
      await setDoc(docRef, {
        userId: uid,
        displayName: safeName,
        email: safeEmail,
        ...(safePhoto ? { photoUrl: safePhoto } : {}),
        locationSharingConsent: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        displayName: safeName,
        email: safeEmail,
        ...(safePhoto ? { photoUrl: safePhoto } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function observeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({ id: snap.id, ...(snap.data() as Omit<UserProfile, 'id'>) });
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export function observeFamilyGroup(
  uid: string,
  onData: (family: FamilyGroup | null) => void
): Unsubscribe {
  const path = 'families';
  const q = query(
    collection(db, 'families'),
    where('memberUids', 'array-contains', uid),
    limit(5)
  );
  return onSnapshot(
    q,
    (querySnap) => {
      const first = querySnap.docs[0];
      if (!first) {
        onData(null);
        return;
      }
      onData({ id: first.id, ...(first.data() as Omit<FamilyGroup, 'id'>) });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function observeFamilyMembers(
  familyId: string,
  uid: string,
  onData: (members: FamilyMember[]) => void
): Unsubscribe {
  const path = `families/${familyId}/members`;
  const q = query(
    collection(db, 'families', familyId, 'members'),
    where('memberUids', 'array-contains', uid),
    limit(20)
  );
  return onSnapshot(
    q,
    (querySnap) => {
      const list = querySnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FamilyMember, 'id'>),
      }));
      list.sort((a, b) => (a.roleLabel === 'OWNER' ? -1 : b.roleLabel === 'OWNER' ? 1 : 0));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function observeFamilyDevices(
  familyId: string,
  uid: string,
  onData: (devices: FamilyDevice[]) => void
): Unsubscribe {
  const path = `families/${familyId}/devices`;
  const q = query(
    collection(db, 'families', familyId, 'devices'),
    where('memberUids', 'array-contains', uid),
    limit(25)
  );
  return onSnapshot(
    q,
    (querySnap) => {
      const list = querySnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FamilyDevice, 'id'>),
      }));
      list.sort((a, b) => (a.ownerUid === uid ? -1 : b.ownerUid === uid ? 1 : 0));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function observeOwnDeviceLocation(
  uid: string,
  deviceUniqueId: string,
  onData: (location: DeviceLocationRecord | null) => void
): Unsubscribe {
  const path = 'deviceLocations';
  const q = query(
    collection(db, 'deviceLocations'),
    where('ownerUid', '==', uid),
    limit(10)
  );
  return onSnapshot(
    q,
    (querySnap) => {
      const match =
        querySnap.docs.find((d) => d.id === deviceUniqueId) ?? querySnap.docs[0] ?? null;
      if (!match) {
        onData(null);
        return;
      }
      onData({
        id: match.id,
        ...(match.data() as Omit<DeviceLocationRecord, 'id'>),
      });
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function observeAllDeviceLocations(
  onData: (locations: DeviceLocationRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'deviceLocations';
  const q = query(collection(db, 'deviceLocations'), limit(200));
  return onSnapshot(
    q,
    (querySnap) => {
      const list = querySnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<DeviceLocationRecord, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

async function deleteOwnLiveLocations(uid: string): Promise<void> {
  try {
    const snap = await getDocs(
      query(collection(db, 'deviceLocations'), where('ownerUid', '==', uid), limit(10))
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'deviceLocations');
  }
}

export async function createFamilyGroup(
  familyName: string,
  displayName: string,
  acceptedLocationTerms: boolean
): Promise<string> {
  const cleanName = familyName.trim();
  const cleanDisplayName = (displayName.trim() || 'Family Owner').slice(0, 80);
  if (!acceptedLocationTerms) {
    throw new Error('You must accept location-sharing terms to create a family group.');
  }
  if (cleanName.length < 2 || cleanName.length > 50) {
    throw new Error('Family name must be between 2 and 50 characters.');
  }

  const uid = requireUserId();
  const familyRef = doc(collection(db, 'families'));
  const familyId = familyRef.id;
  const inviteCode = generateInviteCode();
  const inviteRef = doc(db, 'familyInvites', inviteCode);
  const memberRef = doc(db, 'families', familyId, 'members', uid);
  const userRef = doc(db, 'users', uid);

  const batch = writeBatch(db);
  batch.set(familyRef, {
    ownerId: uid,
    familyName: cleanName,
    inviteCode,
    memberUids: [uid],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(inviteRef, {
    familyId,
    familyName: cleanName,
    ownerId: uid,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(memberRef, {
    userId: uid,
    familyId,
    displayName: cleanDisplayName,
    roleLabel: 'OWNER',
    locationSharingConsent: true,
    consentAcceptedAt: serverTimestamp(),
    inviteCode,
    memberUids: [uid],
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(userRef, {
    familyId,
    locationSharingConsent: true,
    consentAcceptedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'families');
  }
  return inviteCode;
}

export async function lookupInvite(rawCode: string): Promise<FamilyInvite> {
  const code = rawCode.trim().toUpperCase();
  const path = `familyInvites/${code}`;
  requireUserId();
  if (code.length < 6 || code.length > 10 || !/^[A-Z0-9]+$/.test(code)) {
    throw new Error('Invitation code must be 6-10 letters or numbers.');
  }

  let snap;
  try {
    snap = await getDoc(doc(db, 'familyInvites', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    throw new Error(`No active family invitation matches code ${code}.`);
  }
  const invite = { id: snap.id, ...(snap.data() as Omit<FamilyInvite, 'id'>) };
  if (!invite.active) {
    throw new Error('This invitation code is no longer active.');
  }
  return invite;
}

export async function joinFamilyGroup(
  rawCode: string,
  displayName: string,
  acceptedLocationTerms: boolean
): Promise<string> {
  const code = rawCode.trim().toUpperCase();
  const cleanDisplayName = (displayName.trim() || 'Family Member').slice(0, 80);
  if (!acceptedLocationTerms) {
    throw new Error('Explicit acceptance of location-sharing terms is required to join a family group.');
  }
  const uid = requireUserId();
  const invite = await lookupInvite(code);

  const familyRef = doc(db, 'families', invite.familyId);
  const memberRef = doc(db, 'families', invite.familyId, 'members', uid);
  const userRef = doc(db, 'users', uid);
  const initialMemberUids = Array.from(new Set([invite.ownerId, uid]));

  const batch = writeBatch(db);
  batch.update(familyRef, {
    memberUids: arrayUnion(uid),
    updatedAt: serverTimestamp(),
  });
  batch.set(memberRef, {
    userId: uid,
    familyId: invite.familyId,
    displayName: cleanDisplayName,
    roleLabel: 'MEMBER',
    locationSharingConsent: true,
    consentAcceptedAt: serverTimestamp(),
    inviteCode: code,
    memberUids: initialMemberUids,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(userRef, {
    familyId: invite.familyId,
    locationSharingConsent: true,
    consentAcceptedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `familyInvites/${code}`);
  }

  return invite.familyName;
}

export async function joinFamilyAndRegisterDevice(
  rawCode: string,
  displayName: string,
  deviceUniqueId: string,
  deviceName: string,
  telemetry: DeviceTelemetrySnapshot,
  existingFamily: FamilyGroup | null
): Promise<string> {
  const uid = requireUserId();
  const cleanDisplayName = (displayName.trim() || 'Family Member').slice(0, 80);
  const invite = await lookupInvite(rawCode);

  if (existingFamily && existingFamily.id !== invite.familyId) {
    throw new Error(
      `You are already a member of "${existingFamily.familyName}". Leave that group first before joining "${invite.familyName}".`
    );
  }

  let targetFamily = existingFamily;
  if (!targetFamily) {
    await joinFamilyGroup(rawCode, cleanDisplayName, true);
    const familySnap = await getDoc(doc(db, 'families', invite.familyId));
    if (!familySnap.exists()) {
      throw new Error('Family group not found after joining.');
    }
    targetFamily = {
      id: familySnap.id,
      ...(familySnap.data() as Omit<FamilyGroup, 'id'>),
    };
  } else if (!targetFamily.memberUids.includes(uid)) {
    throw new Error('Unable to verify membership in target family group.');
  }

  await registerDevice(
    targetFamily,
    deviceUniqueId,
    deviceName,
    cleanDisplayName,
    true,
    telemetry
  );

  return targetFamily.familyName;
}

export async function regenerateInviteCode(family: FamilyGroup): Promise<string> {
  const uid = requireUserId();
  if (family.ownerId !== uid) {
    throw new Error('Only the family owner can rotate the invitation code.');
  }
  const newCode = generateInviteCode();
  const familyRef = doc(db, 'families', family.id);
  const newInviteRef = doc(db, 'familyInvites', newCode);
  const oldInviteRef = doc(db, 'familyInvites', family.inviteCode);

  const batch = writeBatch(db);
  batch.update(familyRef, {
    inviteCode: newCode,
    updatedAt: serverTimestamp(),
  });
  batch.set(newInviteRef, {
    familyId: family.id,
    familyName: family.familyName,
    ownerId: uid,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  if (family.inviteCode && family.inviteCode !== newCode) {
    batch.delete(oldInviteRef);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `families/${family.id}`);
  }
  return newCode;
}

export async function registerDevice(
  family: FamilyGroup,
  deviceUniqueId: string,
  deviceName: string,
  ownerName: string,
  monitoringConsent: boolean,
  telemetry: DeviceTelemetrySnapshot
): Promise<void> {
  const uid = requireUserId();
  const cleanName = deviceName.trim().slice(0, 60);
  const cleanOwnerName = (ownerName.trim() || 'Family Member').slice(0, 80);
  if (!cleanName) {
    throw new Error('Device name must be between 1 and 60 characters.');
  }

  const memberUids = Array.from(new Set([...family.memberUids, uid]));
  const consentStatus: MonitoringConsentStatus = monitoringConsent ? 'CONSENTED' : 'PAUSED';
  const path = `families/${family.id}/devices/${deviceUniqueId}`;
  const batteryPercent = Math.max(0, Math.min(100, Math.round(telemetry.batteryPercent)));

  const hasCoords =
    monitoringConsent &&
    telemetry.latitude !== null &&
    telemetry.longitude !== null &&
    Number.isFinite(telemetry.latitude) &&
    Number.isFinite(telemetry.longitude);

  const batch = writeBatch(db);
  batch.set(doc(db, 'families', family.id, 'devices', deviceUniqueId), {
    deviceUniqueId,
    deviceName: cleanName,
    ownerUid: uid,
    ownerName: cleanOwnerName,
    familyId: family.id,
    memberUids,
    monitoringEnabled: monitoringConsent,
    monitoringConsentStatus: consentStatus,
    locationPermissionGranted: telemetry.locationPermissionGranted,
    gpsEnabled: telemetry.gpsEnabled,
    batteryPercent,
    charging: telemetry.charging,
    networkConnected: telemetry.networkConnected,
    networkType: telemetry.networkType,
    fcmArchitectureStatus: 'READY_FOR_PHASE_2',
    registeredAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (hasCoords) {
    batch.set(doc(db, 'deviceLocations', deviceUniqueId), {
      deviceUniqueId,
      deviceName: cleanName,
      ownerUid: uid,
      ownerName: cleanOwnerName,
      familyId: family.id,
      latitude: telemetry.latitude,
      longitude: telemetry.longitude,
      ...(telemetry.accuracyMeters !== null
        ? { accuracyMeters: telemetry.accuracyMeters }
        : {}),
      batteryPercent,
      charging: telemetry.charging,
      networkConnected: telemetry.networkConnected,
      networkType: telemetry.networkType,
      monitoringEnabled: true,
      updatedAt: serverTimestamp(),
    });
    lastLocationSyncMsByDevice[deviceUniqueId] = Date.now();
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncOwnDeviceAndMembership(
  family: FamilyGroup,
  device: FamilyDevice | null,
  myMember: FamilyMember | null,
  telemetry: DeviceTelemetrySnapshot,
  ownLocation: DeviceLocationRecord | null
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const targetMembers = Array.from(new Set([...family.memberUids, uid]));
  const batteryPercent = Math.max(0, Math.min(100, Math.round(telemetry.batteryPercent)));

  const batch = writeBatch(db);
  let hasWrites = false;

  if (
    myMember &&
    JSON.stringify(myMember.memberUids) !== JSON.stringify(targetMembers)
  ) {
    batch.update(doc(db, 'families', family.id, 'members', uid), {
      memberUids: targetMembers,
      updatedAt: serverTimestamp(),
    });
    hasWrites = true;
  }

  if (device && device.ownerUid === uid) {
    const hasLegacyCoordsOnDeviceDoc =
      typeof device.latitude === 'number' || typeof device.longitude === 'number';

    const deviceMetaChanged =
      device.locationPermissionGranted !== telemetry.locationPermissionGranted ||
      device.gpsEnabled !== telemetry.gpsEnabled ||
      device.batteryPercent !== batteryPercent ||
      device.charging !== telemetry.charging ||
      device.networkConnected !== telemetry.networkConnected ||
      device.networkType !== telemetry.networkType ||
      hasLegacyCoordsOnDeviceDoc ||
      JSON.stringify(device.memberUids) !== JSON.stringify(targetMembers);

    if (deviceMetaChanged) {
      batch.update(doc(db, 'families', family.id, 'devices', device.deviceUniqueId), {
        memberUids: targetMembers,
        locationPermissionGranted: telemetry.locationPermissionGranted,
        gpsEnabled: telemetry.gpsEnabled,
        batteryPercent,
        charging: telemetry.charging,
        networkConnected: telemetry.networkConnected,
        networkType: telemetry.networkType,
        ...(hasLegacyCoordsOnDeviceDoc
          ? {
              latitude: deleteField(),
              longitude: deleteField(),
              accuracyMeters: deleteField(),
              locationCapturedAt: deleteField(),
            }
          : {}),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    const canShareCoords =
      device.monitoringEnabled &&
      device.monitoringConsentStatus === 'CONSENTED' &&
      telemetry.latitude !== null &&
      telemetry.longitude !== null &&
      Number.isFinite(telemetry.latitude) &&
      Number.isFinite(telemetry.longitude);

    const locRef = doc(db, 'deviceLocations', device.deviceUniqueId);

    if (canShareCoords && telemetry.latitude !== null && telemetry.longitude !== null) {
      const now = Date.now();
      const lastSync = lastLocationSyncMsByDevice[device.deviceUniqueId] ?? 0;
      const movedMeters = ownLocation
        ? distanceMetersBetween(
            ownLocation.latitude,
            ownLocation.longitude,
            telemetry.latitude,
            telemetry.longitude
          )
        : Infinity;
      const metaChanged =
        !ownLocation ||
        ownLocation.deviceName !== device.deviceName ||
        ownLocation.ownerName !== device.ownerName ||
        ownLocation.networkType !== telemetry.networkType ||
        ownLocation.networkConnected !== telemetry.networkConnected ||
        ownLocation.monitoringEnabled !== device.monitoringEnabled;

      const shouldSyncLocation =
        !ownLocation ||
        movedMeters >= 12 ||
        metaChanged ||
        now - lastSync >= 15000;

      if (shouldSyncLocation) {
        if (!ownLocation) {
          batch.set(locRef, {
            deviceUniqueId: device.deviceUniqueId,
            deviceName: device.deviceName,
            ownerUid: uid,
            ownerName: device.ownerName,
            familyId: family.id,
            latitude: telemetry.latitude,
            longitude: telemetry.longitude,
            ...(telemetry.accuracyMeters !== null
              ? { accuracyMeters: telemetry.accuracyMeters }
              : {}),
            batteryPercent,
            charging: telemetry.charging,
            networkConnected: telemetry.networkConnected,
            networkType: telemetry.networkType,
            monitoringEnabled: true,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(locRef, {
            deviceName: device.deviceName,
            ownerName: device.ownerName,
            latitude: telemetry.latitude,
            longitude: telemetry.longitude,
            ...(telemetry.accuracyMeters !== null
              ? { accuracyMeters: telemetry.accuracyMeters }
              : ownLocation.accuracyMeters != null
              ? { accuracyMeters: deleteField() }
              : {}),
            batteryPercent,
            charging: telemetry.charging,
            networkConnected: telemetry.networkConnected,
            networkType: telemetry.networkType,
            monitoringEnabled: true,
            updatedAt: serverTimestamp(),
          });
        }
        lastLocationSyncMsByDevice[device.deviceUniqueId] = now;
        hasWrites = true;
      }
    } else if (!device.monitoringEnabled && ownLocation) {
      batch.delete(locRef);
      hasWrites = true;
    }
  }

  if (hasWrites) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `families/${family.id}`);
    }
  }
}

export async function updateDeviceSettings(
  familyId: string,
  deviceUniqueId: string,
  options: {
    deviceName?: string;
    monitoringEnabled: boolean;
    status: MonitoringConsentStatus;
  }
): Promise<void> {
  const uid = requireUserId();
  const path = `families/${familyId}/devices/${deviceUniqueId}`;
  const updates: Record<string, unknown> = {
    monitoringEnabled: options.monitoringEnabled,
    monitoringConsentStatus: options.status,
    updatedAt: serverTimestamp(),
  };

  if (options.deviceName !== undefined) {
    const clean = options.deviceName.trim().slice(0, 60);
    if (!clean) throw new Error('Device name cannot be empty.');
    updates.deviceName = clean;
  }

  if (!options.monitoringEnabled) {
    await deleteOwnLiveLocations(uid);
  }

  try {
    await updateDoc(doc(db, 'families', familyId, 'devices', deviceUniqueId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLocationSharingConsent(
  familyId: string | null | undefined,
  myDeviceId: string | null | undefined,
  consented: boolean
): Promise<void> {
  const uid = requireUserId();
  if (!consented) {
    await deleteOwnLiveLocations(uid);
  }

  const batch = writeBatch(db);

  batch.update(doc(db, 'users', uid), {
    locationSharingConsent: consented,
    ...(consented ? { consentAcceptedAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });

  if (familyId) {
    batch.update(doc(db, 'families', familyId, 'members', uid), {
      locationSharingConsent: consented,
      ...(consented ? { consentAcceptedAt: serverTimestamp() } : {}),
      updatedAt: serverTimestamp(),
    });

    if (myDeviceId && !consented) {
      batch.update(doc(db, 'families', familyId, 'devices', myDeviceId), {
        monitoringEnabled: false,
        monitoringConsentStatus: 'REVOKED',
        latitude: deleteField(),
        longitude: deleteField(),
        accuracyMeters: deleteField(),
        locationCapturedAt: deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function leaveFamilyGroup(
  family: FamilyGroup,
  myDeviceId: string | null | undefined
): Promise<void> {
  const uid = requireUserId();
  if (family.ownerId === uid) {
    throw new Error('Family owner cannot leave without deleting the group.');
  }

  await deleteOwnLiveLocations(uid);

  const batch = writeBatch(db);
  const familyRef = doc(db, 'families', family.id);
  batch.update(familyRef, {
    memberUids: arrayRemove(uid),
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, 'families', family.id, 'members', uid));
  if (myDeviceId) {
    batch.delete(doc(db, 'families', family.id, 'devices', myDeviceId));
  }
  batch.update(doc(db, 'users', uid), {
    familyId: deleteField(),
    locationSharingConsent: false,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `families/${family.id}`);
  }
}

export function isBootstrappedSuperAdmin(user: User | null): boolean {
  if (!user) return false;
  return (
    user.email?.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase() &&
    user.emailVerified === true
  );
}

export async function checkIsSuperAdmin(user: User | null): Promise<boolean> {
  if (!user) return false;
  if (isBootstrappedSuperAdmin(user)) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchAllFleetData(): Promise<{
  families: FamilyGroup[];
  devices: FamilyDevice[];
  deviceLocations: DeviceLocationRecord[];
  admins: SuperAdminRecord[];
}> {
  requireUserId();
  let familiesSnap;
  let devicesSnap;
  let locationsSnap;
  let adminsSnap;

  try {
    [familiesSnap, devicesSnap, locationsSnap, adminsSnap] = await Promise.all([
      getDocs(query(collection(db, 'families'), limit(100))),
      getDocs(query(collectionGroup(db, 'devices'), limit(200))),
      getDocs(query(collection(db, 'deviceLocations'), limit(200))),
      getDocs(query(collection(db, 'admins'), limit(50))),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'collectionGroup/devices');
  }

  const families: FamilyGroup[] = familiesSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<FamilyGroup, 'id'>),
  }));

  const devices: FamilyDevice[] = devicesSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<FamilyDevice, 'id'>),
  }));

  const deviceLocations: DeviceLocationRecord[] = locationsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<DeviceLocationRecord, 'id'>),
  }));

  const admins: SuperAdminRecord[] = adminsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<SuperAdminRecord, 'id'>),
  }));

  return { families, devices, deviceLocations, admins };
}

export async function grantSuperAdmin(
  targetUid: string,
  label: string,
  email?: string
): Promise<void> {
  const granterUid = requireUserId();
  const cleanUid = targetUid.trim();
  const cleanLabel = label.trim().slice(0, 80);
  const cleanEmail = email?.trim().slice(0, 120);

  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanUid)) {
    throw new Error('Firebase UID must be 1-128 alphanumeric, dash, or underscore characters.');
  }
  if (!cleanLabel) {
    throw new Error('Operator label is required.');
  }

  const path = `admins/${cleanUid}`;
  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      userId: cleanUid,
      ...(cleanEmail ? { email: cleanEmail } : {}),
      label: cleanLabel,
      grantedBy: granterUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeSuperAdmin(targetUid: string): Promise<void> {
  const granterUid = requireUserId();
  const cleanUid = targetUid.trim();
  if (cleanUid === granterUid) {
    throw new Error('You cannot revoke your own Super Admin record.');
  }
  const path = `admins/${cleanUid}`;
  try {
    await deleteDoc(doc(db, 'admins', cleanUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
