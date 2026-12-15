import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, User } from 'firebase/auth';
import { LayoutDashboard, Settings, Shield, ShieldCheck, Users, X } from 'lucide-react';
import { AdminFleetDashboard } from './components/AdminFleetDashboard';
import { DashboardScreen } from './components/DashboardScreen';
import { FamilyScreen } from './components/FamilyScreen';
import { InviteOnboardingModal } from './components/InviteOnboardingModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsScreen } from './components/SettingsScreen';
import { WelcomeAuthScreen } from './components/WelcomeAuthScreen';
import {
  getDefaultDeviceName,
  getOrCreateDeviceId,
  readDeviceTelemetrySnapshot,
  requestBrowserGeolocationPermission,
  watchBrowserCoordinates,
} from './lib/deviceTelemetry';
import {
  activeFirebaseInfo,
  auth,
  FirestoreConnectionStatus,
  getFirestoreStatus,
  subscribeFirestoreStatus,
} from './lib/firebase';
import {
  canUseRedirectAuth,
  checkIsSuperAdmin,
  consumeRedirectSignInResult,
  createFamilyGroup,
  ensureUserProfile,
  formatFirebaseAuthError,
  joinFamilyAndRegisterDevice,
  joinFamilyGroup,
  leaveFamilyGroup,
  lookupInvite,
  observeFamilyDevices,
  observeFamilyGroup,
  observeFamilyMembers,
  observeOwnDeviceLocation,
  observeUserProfile,
  regenerateInviteCode,
  registerDevice,
  signInWithGoogle,
  signInWithGoogleRedirect,
  signOutUser,
  syncOwnDeviceAndMembership,
  updateDeviceSettings,
  updateLocationSharingConsent,
} from './services/guardianService';
import {
  DeviceLocationRecord,
  DeviceTelemetrySnapshot,
  FamilyDevice,
  FamilyGroup,
  FamilyInvite,
  FamilyMember,
  GuardianDashboardData,
  UserProfile,
} from './types/guardian';

const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

type RouteDestination = 'dashboard' | 'family' | 'settings' | 'admin';

const PENDING_INVITE_STORAGE_KEY = 'guardianx_pending_invite_code';

function readInitialInviteCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const rawParam = params.get('invite') || params.get('join');
    if (rawParam) {
      const cleaned = rawParam.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (cleaned.length >= 6 && cleaned.length <= 10) {
        localStorage.setItem(PENDING_INVITE_STORAGE_KEY, cleaned);
        return cleaned;
      }
    }
    const stored = localStorage.getItem(PENDING_INVITE_STORAGE_KEY);
    if (stored && /^[A-Z0-9]{6,10}$/.test(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage/URL access errors
  }
  return null;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [familyGroup, setFamilyGroup] = useState<FamilyGroup | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [devices, setDevices] = useState<FamilyDevice[]>([]);
  const [ownLocation, setOwnLocation] = useState<DeviceLocationRecord | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [firestoreStatus, setFirestoreStatus] = useState<FirestoreConnectionStatus>(() =>
    getFirestoreStatus()
  );

  const [localDeviceId] = useState<string>(() => getOrCreateDeviceId());
  const [defaultDeviceName] = useState<string>(() => getDefaultDeviceName());
  const [telemetry, setTelemetry] = useState<DeviceTelemetrySnapshot>({
    locationPermissionGranted: false,
    gpsEnabled: false,
    latitude: null,
    longitude: null,
    accuracyMeters: null,
    batteryPercent: 100,
    charging: true,
    networkConnected: true,
    networkType: 'WIFI',
  });

  const [activeRoute, setActiveRoute] = useState<RouteDestination>('dashboard');
  const [isInitializing, setIsInitializing] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [previewInvite, setPreviewInvite] = useState<FamilyInvite | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() =>
    readInitialInviteCode()
  );

  const clearPendingInvite = useCallback(() => {
    setPendingInviteCode(null);
    try {
      localStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
      if (typeof window !== 'undefined' && window.location.search) {
        const url = new URL(window.location.href);
        url.searchParams.delete('invite');
        url.searchParams.delete('join');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // Ignore URL/storage cleanup failures
    }
  }, []);

  const refreshTelemetry = useCallback(async () => {
    const snap = await readDeviceTelemetrySnapshot();
    setTelemetry(snap);
    return snap;
  }, []);

  // Listen for Google Maps Demo Key quota/auth failure events
  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  // Subscribe to Firestore connectivity/database readiness status
  useEffect(() => {
    return subscribeFirestoreStatus(setFirestoreStatus);
  }, []);

  // Consume any pending redirect sign-in result on page load
  useEffect(() => {
    void consumeRedirectSignInResult().catch((err: unknown) => {
      setAuthError(formatFirebaseAuthError(err));
    });
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setIsSuperAdmin(false);
        setActiveRoute('dashboard');
        setUserProfile(null);
        setFamilyGroup(null);
        setMembers([]);
        setDevices([]);
        setOwnLocation(null);
      } else {
        void checkIsSuperAdmin(user).then((allowed) => {
          setIsSuperAdmin(allowed);
          if (!allowed) {
            setActiveRoute((prev) => (prev === 'admin' ? 'dashboard' : prev));
          }
        });
      }
    });
    return unsubscribe;
  }, []);

  // Initial & connectivity-driven telemetry sampling
  useEffect(() => {
    void refreshTelemetry();
    const handleOnline = () => void refreshTelemetry();
    const handleOffline = () => void refreshTelemetry();
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshTelemetry]);

  // Live continuous geolocation watch when location permission is granted
  useEffect(() => {
    if (!telemetry.locationPermissionGranted) return;
    const stopWatch = watchBrowserCoordinates((coords) => {
      setTelemetry((prev) => {
        if (
          prev.latitude === coords.latitude &&
          prev.longitude === coords.longitude &&
          prev.accuracyMeters === coords.accuracyMeters &&
          prev.gpsEnabled
        ) {
          return prev;
        }
        return {
          ...prev,
          gpsEnabled: true,
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyMeters: coords.accuracyMeters,
        };
      });
    });
    return stopWatch;
  }, [telemetry.locationPermissionGranted]);

  // Ensure user profile & observe user + family root + own device location
  const uid = firebaseUser?.uid;
  useEffect(() => {
    if (!authReady || !firebaseUser || !uid) return;
    let cancelled = false;
    setIsInitializing(true);

    ensureUserProfile(firebaseUser)
      .catch((err: unknown) => {
        if (!cancelled) {
          setFeedbackMessage(
            err instanceof Error ? err.message : 'Unable to sync user profile.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsInitializing(false);
      });

    const unsubUser = observeUserProfile(uid, (p) => {
      setUserProfile(p);
    });
    const unsubFamily = observeFamilyGroup(uid, (f) => {
      setFamilyGroup(f);
      if (!f) {
        setMembers([]);
        setDevices([]);
      }
    });
    const unsubOwnLocation = observeOwnDeviceLocation(uid, localDeviceId, setOwnLocation);

    return () => {
      cancelled = true;
      unsubUser();
      unsubFamily();
      unsubOwnLocation();
    };
  }, [authReady, firebaseUser, uid, localDeviceId]);

  // Observe members & devices when familyGroup exists
  const familyId = familyGroup?.id;
  useEffect(() => {
    if (!authReady || !uid || !familyId) return;
    const unsubMembers = observeFamilyMembers(familyId, uid, setMembers);
    const unsubDevices = observeFamilyDevices(familyId, uid, setDevices);
    return () => {
      unsubMembers();
      unsubDevices();
    };
  }, [authReady, uid, familyId]);

  const dashboardData: GuardianDashboardData = useMemo(() => {
    const currentMember =
      members.find((m) => m.userId === uid) ?? null;
    const currentDevice =
      devices.find((d) => d.deviceUniqueId === localDeviceId) ?? null;
    return {
      userProfile,
      familyGroup,
      members,
      devices,
      localDeviceId,
      defaultDeviceName,
      currentMember,
      currentDevice,
    };
  }, [userProfile, familyGroup, members, devices, localDeviceId, defaultDeviceName, uid]);

  // Keep own member & device memberUids + live /deviceLocations synced on change
  useEffect(() => {
    if (!familyGroup || !uid) return;
    void syncOwnDeviceAndMembership(
      familyGroup,
      dashboardData.currentDevice,
      dashboardData.currentMember,
      telemetry,
      ownLocation
    );
  }, [
    familyGroup,
    dashboardData.currentDevice,
    dashboardData.currentMember,
    telemetry,
    ownLocation,
    uid,
  ]);

  // Auto-dismiss feedback toast
  useEffect(() => {
    if (!feedbackMessage) return;
    const timer = window.setTimeout(() => setFeedbackMessage(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedbackMessage]);

  const handleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleRedirectSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      setIsSigningIn(false);
    }
  };

  const handleRefreshTelemetryAndSync = async () => {
    const snap = await refreshTelemetry();
    if (familyGroup) {
      await syncOwnDeviceAndMembership(
        familyGroup,
        dashboardData.currentDevice,
        dashboardData.currentMember,
        snap,
        ownLocation
      );
    }
    setFeedbackMessage('Device telemetry refreshed');
  };

  const handleCreateFamily = async (familyName: string, acceptedTerms: boolean) => {
    setIsBusy(true);
    try {
      const displayName = userProfile?.displayName || firebaseUser?.displayName || 'Family Owner';
      const code = await createFamilyGroup(familyName, displayName, acceptedTerms);
      setFeedbackMessage(`Family group created. Invite code: ${code}`);
    } catch (err) {
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Failed to create family group'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleVerifyInvite = async (rawCode: string) => {
    setIsBusy(true);
    try {
      const invite = await lookupInvite(rawCode);
      setPreviewInvite(invite);
    } catch (err) {
      setPreviewInvite(null);
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Invite code not found'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleJoinFamily = async (rawCode: string, acceptedTerms: boolean) => {
    setIsBusy(true);
    try {
      const displayName = userProfile?.displayName || firebaseUser?.displayName || 'Family Member';
      const famName = await joinFamilyGroup(rawCode, displayName, acceptedTerms);
      setPreviewInvite(null);
      setFeedbackMessage(`Joined ${famName} successfully`);
    } catch (err) {
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Could not join family group'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleRegenerateInvite = async () => {
    if (!familyGroup) return;
    setIsBusy(true);
    try {
      const code = await regenerateInviteCode(familyGroup);
      setFeedbackMessage(`Invitation code rotated to ${code}`);
    } catch (err) {
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Failed to rotate invite code'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleRegisterDevice = async (deviceName: string, monitoringConsent: boolean) => {
    if (!familyGroup) return;
    setIsBusy(true);
    try {
      const ownerName = userProfile?.displayName || firebaseUser?.displayName || 'Family Member';
      const snap = await refreshTelemetry();
      await registerDevice(
        familyGroup,
        localDeviceId,
        deviceName,
        ownerName,
        monitoringConsent,
        snap
      );
      setFeedbackMessage(`Device registered to ${familyGroup.familyName}`);
    } catch (err) {
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Device registration failed'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleMonitoring = async (enabled: boolean) => {
    if (!familyGroup || !dashboardData.currentDevice) return;
    const consentGranted = userProfile?.locationSharingConsent === true;
    if (enabled && !consentGranted) {
      setFeedbackMessage('Accept location-sharing terms in Settings before enabling monitoring.');
      return;
    }
    setIsBusy(true);
    try {
      await updateDeviceSettings(familyGroup.id, dashboardData.currentDevice.deviceUniqueId, {
        monitoringEnabled: enabled,
        status: enabled ? 'CONSENTED' : 'PAUSED',
      });
      setFeedbackMessage(enabled ? 'Device monitoring activated' : 'Device monitoring paused');
    } catch (err) {
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Failed to update monitoring status'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleRenameDevice = async (newName: string) => {
    if (!familyGroup || !dashboardData.currentDevice) return;
    setIsBusy(true);
    try {
      await updateDeviceSettings(familyGroup.id, dashboardData.currentDevice.deviceUniqueId, {
        deviceName: newName,
        monitoringEnabled: dashboardData.currentDevice.monitoringEnabled,
        status: dashboardData.currentDevice.monitoringConsentStatus,
      });
      setFeedbackMessage('Device name updated');
    } catch (err) {
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Failed to rename device'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleUpdateConsent = async (consented: boolean) => {
    setIsBusy(true);
    try {
      await updateLocationSharingConsent(
        familyGroup?.id,
        dashboardData.currentDevice?.deviceUniqueId,
        consented
      );
      setFeedbackMessage(
        consented
          ? 'Location-sharing consent accepted'
          : 'Location-sharing consent revoked; monitoring paused'
      );
    } catch (err) {
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Failed to update consent'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleLeaveFamily = async () => {
    if (!familyGroup) return;
    setIsBusy(true);
    try {
      await leaveFamilyGroup(familyGroup, dashboardData.currentDevice?.deviceUniqueId);
      setFeedbackMessage(`You have left ${familyGroup.familyName}`);
    } catch (err) {
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Unable to leave family group'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleShareInviteLink = async () => {
    if (!familyGroup) return;
    const url = `${window.location.origin}/?invite=${encodeURIComponent(familyGroup.inviteCode)}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Join ${familyGroup.familyName} on GuardianX Family`,
          text: `Tap this link to install GuardianX Family, accept permissions, and register your device in ${familyGroup.familyName}.`,
          url,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setFeedbackMessage('Family setup link copied to clipboard');
    } catch {
      setFeedbackMessage(`Share this link: ${url}`);
    }
  };

  const handleCompleteInviteOnboarding = async (code: string, deviceName: string) => {
    setIsBusy(true);
    try {
      if (!telemetry.locationPermissionGranted) {
        await requestBrowserGeolocationPermission();
      }
      const freshTelemetry = await refreshTelemetry();
      const displayName =
        userProfile?.displayName || firebaseUser?.displayName || 'Family Member';
      const joinedName = await joinFamilyAndRegisterDevice(
        code,
        displayName,
        localDeviceId,
        deviceName,
        freshTelemetry,
        familyGroup
      );
      clearPendingInvite();
      setActiveRoute('dashboard');
      setFeedbackMessage(`Joined ${joinedName} and registered ${deviceName}`);
    } catch (err) {
      setFeedbackMessage(
        err instanceof Error ? err.message : 'Unable to complete invite setup'
      );
    } finally {
      setIsBusy(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0A1628] text-white flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#2979FF] text-white flex items-center justify-center mx-auto">
            <Shield className="w-5 h-5" />
          </div>
          <p className="text-sm text-white/80">Initializing GuardianX...</p>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <>
        <WelcomeAuthScreen
          onSignIn={handleSignIn}
          onRedirectSignIn={canUseRedirectAuth() ? () => void handleRedirectSignIn() : undefined}
          isSigningIn={isSigningIn}
          authError={authError}
          pendingInviteCode={pendingInviteCode}
          firestoreStatus={firestoreStatus}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (isInitializing) {
    return (
      <div className="min-h-screen bg-[#0A1628] text-white flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#2979FF] text-white flex items-center justify-center mx-auto">
            <Shield className="w-5 h-5" />
          </div>
          <p className="text-sm text-white/80">Syncing GuardianX Security State...</p>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  const navItems: { id: RouteDestination; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'family', label: 'Family', icon: Users },
    { id: 'settings', label: 'Settings', icon: Settings },
    ...(isSuperAdmin ? [{ id: 'admin' as const, label: 'Super Admin', icon: ShieldCheck }] : []),
  ];

  const appShell = (
    <div className="min-h-screen bg-[#0A1628] text-white pb-24 md:pb-12">
      {firestoreStatus === 'missing_database' && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Cloud Firestore database <span className="font-mono font-semibold">{activeFirebaseInfo.databaseId}</span> does not exist yet in{' '}
            <span className="font-mono font-semibold">{activeFirebaseInfo.projectId}</span>.{' '}
            <a
              href={`https://console.firebase.google.com/project/${activeFirebaseInfo.projectId}/firestore`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              Create Firestore in Firebase Console
            </a>{' '}
            and publish <span className="font-mono">firestore.rules</span>.
          </span>
        </div>
      )}

      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#10223D]/95 backdrop-blur-md border-b border-[#1E3A5F]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="#dashboard"
            onClick={(e) => {
              e.preventDefault();
              setActiveRoute('dashboard');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <img
              src="/src/assets/images/img_launcher_emblem_1796834712289.jpg"
              alt="GuardianX shield emblem"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-[#1E3A5F]"
            />
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white">
              GuardianX Family
            </span>
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveRoute(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeRoute === item.id
                    ? 'text-[#5393FF] border-[#2979FF] font-semibold'
                    : 'text-white/70 border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton variant="header" />
          </div>
        </div>
      </header>

      {/* Feedback Banner */}
      {feedbackMessage && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-4">
          <div
            role="status"
            className="rounded-xl bg-[#162C4D] border border-[#2979FF] px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium text-white"
          >
            <span>{feedbackMessage}</span>
            <button
              type="button"
              onClick={() => setFeedbackMessage(null)}
              aria-label="Dismiss notification"
              className="text-white/70 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Active Screen */}
      <main>
        {pendingInviteCode &&
          !(
            familyGroup &&
            familyGroup.inviteCode === pendingInviteCode &&
            dashboardData.currentDevice !== null
          ) && (
            <InviteOnboardingModal
              inviteCode={pendingInviteCode}
              defaultDeviceName={defaultDeviceName}
              localDeviceId={localDeviceId}
              existingFamily={familyGroup}
              telemetry={telemetry}
              isBusy={isBusy}
              onRefreshTelemetry={refreshTelemetry}
              onCompleteOnboarding={handleCompleteInviteOnboarding}
              onDismiss={clearPendingInvite}
            />
          )}

        {activeRoute === 'dashboard' && (
          <DashboardScreen
            data={dashboardData}
            telemetry={telemetry}
            ownLocation={ownLocation}
            isBusy={isBusy}
            onRefreshTelemetry={handleRefreshTelemetryAndSync}
            onNavigateToFamily={() => setActiveRoute('family')}
            onShareInviteLink={() => void handleShareInviteLink()}
            onRegisterDevice={handleRegisterDevice}
            onToggleMonitoring={handleToggleMonitoring}
          />
        )}

        {activeRoute === 'family' && (
          <FamilyScreen
            data={dashboardData}
            previewInvite={previewInvite}
            isBusy={isBusy}
            onCreateFamily={handleCreateFamily}
            onVerifyInvite={handleVerifyInvite}
            onClearInvitePreview={() => setPreviewInvite(null)}
            onJoinFamily={handleJoinFamily}
            onRegenerateInviteCode={handleRegenerateInvite}
            onLeaveFamily={handleLeaveFamily}
            onShowToastMessage={setFeedbackMessage}
          />
        )}

        {activeRoute === 'settings' && (
          <SettingsScreen
            data={dashboardData}
            isBusy={isBusy}
            onUpdateConsent={handleUpdateConsent}
            onToggleMonitoring={handleToggleMonitoring}
            onRenameDevice={handleRenameDevice}
            onSignOut={signOutUser}
          />
        )}

        {activeRoute === 'admin' && isSuperAdmin && (
          <AdminFleetDashboard
            firebaseUser={firebaseUser}
            onShowToastMessage={setFeedbackMessage}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#10223D]/95 backdrop-blur-md border-t border-[#1E3A5F] pb-safe"
      >
        <div className={`grid ${isSuperAdmin ? 'grid-cols-4' : 'grid-cols-3'} h-16 items-center`}>
          {navItems.map((item) => {
            const IconComp = item.icon;
            const selected = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveRoute(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 ${
                  selected ? 'text-[#5393FF]' : 'text-white/65'
                }`}
              >
                <IconComp className="w-5 h-5" />
                <span className="text-[11px] font-semibold tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );

  if (!GOOGLE_MAPS_API_KEY) {
    return appShell;
  }

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY} libraries={['marker']} language="en">
      {appShell}
    </APIProvider>
  );
}
