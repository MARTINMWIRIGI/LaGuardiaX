import { Timestamp } from 'firebase/firestore';

export type FamilyRoleLabel = 'OWNER' | 'MEMBER';
export type MonitoringConsentStatus = 'CONSENTED' | 'PAUSED' | 'REVOKED';
export type NetworkTransportType = 'WIFI' | 'CELLULAR' | 'ETHERNET' | 'NONE';
export type FcmArchitectureStatus = 'READY_FOR_PHASE_2' | 'PENDING_TOKEN';

export interface UserProfile {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  photoUrl?: string | null;
  familyId?: string | null;
  locationSharingConsent: boolean;
  consentAcceptedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FamilyGroup {
  id: string;
  ownerId: string;
  familyName: string;
  inviteCode: string;
  memberUids: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FamilyInvite {
  id: string;
  familyId: string;
  familyName: string;
  ownerId: string;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FamilyMember {
  id: string;
  userId: string;
  familyId: string;
  displayName: string;
  roleLabel: FamilyRoleLabel;
  locationSharingConsent: boolean;
  consentAcceptedAt?: Timestamp | null;
  inviteCode: string;
  memberUids: string[];
  joinedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FamilyDevice {
  id: string;
  deviceUniqueId: string;
  deviceName: string;
  ownerUid: string;
  ownerName: string;
  familyId: string;
  memberUids: string[];
  monitoringEnabled: boolean;
  monitoringConsentStatus: MonitoringConsentStatus;
  locationPermissionGranted: boolean;
  gpsEnabled: boolean;
  batteryPercent: number;
  charging: boolean;
  networkConnected: boolean;
  networkType: NetworkTransportType;
  fcmArchitectureStatus: FcmArchitectureStatus;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  locationCapturedAt?: Timestamp | null;
  registeredAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DeviceLocationRecord {
  id: string;
  deviceUniqueId: string;
  deviceName: string;
  ownerUid: string;
  ownerName: string;
  familyId: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  batteryPercent: number;
  charging: boolean;
  networkConnected: boolean;
  networkType: NetworkTransportType;
  monitoringEnabled: boolean;
  updatedAt?: Timestamp | null;
}

export interface SuperAdminRecord {
  id: string;
  userId: string;
  email?: string | null;
  label: string;
  grantedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DeviceTelemetrySnapshot {
  locationPermissionGranted: boolean;
  gpsEnabled: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  batteryPercent: number;
  charging: boolean;
  networkConnected: boolean;
  networkType: NetworkTransportType;
}

export interface GuardianDashboardData {
  userProfile: UserProfile | null;
  familyGroup: FamilyGroup | null;
  members: FamilyMember[];
  devices: FamilyDevice[];
  localDeviceId: string;
  defaultDeviceName: string;
  currentMember: FamilyMember | null;
  currentDevice: FamilyDevice | null;
}

export function formatFirestoreTimestamp(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Pending sync...';
  try {
    return ts.toDate().toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Pending sync...';
  }
}
