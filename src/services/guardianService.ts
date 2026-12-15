import { signInWithPopup, signOut, User } from 'firebase/auth';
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
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DeviceTelemetrySnapshot,
  FamilyDevice,
  FamilyGroup,
  FamilyInvite,
  FamilyMember,
  MonitoringConsentStatus,
  SuperAdminRecord,
  UserProfile,
} from '../types/guardian';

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

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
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

  const hasCoords =
    monitoringConsent &&
    telemetry.latitude !== null &&
    telemetry.longitude !== null &&
    Number.isFinite(telemetry.latitude) &&
    Number.isFinite(telemetry.longitude);

  try {
    await setDoc(doc(db, 'families', family.id, 'devices', deviceUniqueId), {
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
      batteryPercent: Math.max(0, Math.min(100, Math.round(telemetry.batteryPercent))),
      charging: telemetry.charging,
      networkConnected: telemetry.networkConnected,
      networkType: telemetry.networkType,
      fcmArchitectureStatus: 'READY_FOR_PHASE_2',
      ...(hasCoords
        ? {
            latitude: telemetry.latitude,
            longitude: telemetry.longitude,
            ...(telemetry.accuracyMeters !== null
              ? { accuracyMeters: telemetry.accuracyMeters }
              : {}),
            locationCapturedAt: serverTimestamp(),
          }
        : {}),
      registeredAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncOwnDeviceAndMembership(
  family: FamilyGroup,
  device: FamilyDevice | null,
  myMember: FamilyMember | null,
  telemetry: DeviceTelemetrySnapshot
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const targetMembers = Array.from(new Set([...family.memberUids, uid]));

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
    const canShareCoords =
      device.monitoringEnabled &&
      device.monitoringConsentStatus === 'CONSENTED' &&
      telemetry.latitude !== null &&
      telemetry.longitude !== null &&
      Number.isFinite(telemetry.latitude) &&
      Number.isFinite(telemetry.longitude);

    const coordsChanged =
      canShareCoords &&
      (device.latitude !== telemetry.latitude ||
        device.longitude !== telemetry.longitude ||
        (device.accuracyMeters ?? null) !== telemetry.accuracyMeters);

    const telemetryChanged =
      device.locationPermissionGranted !== telemetry.locationPermissionGranted ||
      device.gpsEnabled !== telemetry.gpsEnabled ||
      device.batteryPercent !== telemetry.batteryPercent ||
      device.charging !== telemetry.charging ||
      device.networkConnected !== telemetry.networkConnected ||
      device.networkType !== telemetry.networkType ||
      coordsChanged ||
      JSON.stringify(device.memberUids) !== JSON.stringify(targetMembers);

    if (telemetryChanged) {
      batch.update(doc(db, 'families', family.id, 'devices', device.deviceUniqueId), {
        memberUids: targetMembers,
        locationPermissionGranted: telemetry.locationPermissionGranted,
        gpsEnabled: telemetry.gpsEnabled,
        batteryPercent: Math.max(0, Math.min(100, Math.round(telemetry.batteryPercent))),
        charging: telemetry.charging,
        networkConnected: telemetry.networkConnected,
        networkType: telemetry.networkType,
        ...(coordsChanged
          ? {
              latitude: telemetry.latitude,
              longitude: telemetry.longitude,
              ...(telemetry.accuracyMeters !== null
                ? { accuracyMeters: telemetry.accuracyMeters }
                : { accuracyMeters: deleteField() }),
              locationCapturedAt: serverTimestamp(),
            }
          : {}),
        updatedAt: serverTimestamp(),
      });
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
  requireUserId();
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
  admins: SuperAdminRecord[];
}> {
  requireUserId();
  let familiesSnap;
  let devicesSnap;
  let adminsSnap;

  try {
    [familiesSnap, devicesSnap, adminsSnap] = await Promise.all([
      getDocs(query(collection(db, 'families'), limit(100))),
      getDocs(query(collectionGroup(db, 'devices'), limit(200))),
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

  const admins: SuperAdminRecord[] = adminsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<SuperAdminRecord, 'id'>),
  }));

  return { families, devices, admins };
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
