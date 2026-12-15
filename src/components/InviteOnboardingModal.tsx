import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  MapPin,
  Share,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { requestBrowserGeolocationPermission } from '../lib/deviceTelemetry';
import { lookupInvite } from '../services/guardianService';
import {
  DeviceTelemetrySnapshot,
  FamilyGroup,
  FamilyInvite,
} from '../types/guardian';
import { LocationConsentAgreementCard } from './GuardianComponents';

interface InviteOnboardingModalProps {
  inviteCode: string;
  defaultDeviceName: string;
  localDeviceId: string;
  existingFamily: FamilyGroup | null;
  telemetry: DeviceTelemetrySnapshot;
  isBusy: boolean;
  onRefreshTelemetry: () => Promise<DeviceTelemetrySnapshot>;
  onCompleteOnboarding: (inviteCode: string, deviceName: string) => Promise<void>;
  onDismiss: () => void;
}

export const InviteOnboardingModal: React.FC<InviteOnboardingModalProps> = ({
  inviteCode,
  defaultDeviceName,
  localDeviceId,
  existingFamily,
  telemetry,
  isBusy,
  onRefreshTelemetry,
  onCompleteOnboarding,
  onDismiss,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [inviteInfo, setInviteInfo] = useState<FamilyInvite | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [isCheckingInvite, setIsCheckingInvite] = useState(true);

  const [deviceName, setDeviceName] = useState(defaultDeviceName);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isGrantingPermissions, setIsGrantingPermissions] = useState(false);
  const [notificationStatus, setNotificationStatus] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  useEffect(() => {
    let cancelled = false;
    setIsCheckingInvite(true);
    setInviteError(null);
    lookupInvite(inviteCode)
      .then((res) => {
        if (!cancelled) setInviteInfo(res);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setInviteError(
            err instanceof Error ? err.message : 'Unable to verify this family invite link.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingInvite(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inviteCode]);

  const handleGrantAllPermissions = async () => {
    setIsGrantingPermissions(true);
    try {
      await requestBrowserGeolocationPermission();
      await onRefreshTelemetry();
      if (typeof window !== 'undefined' && 'Notification' in window) {
        try {
          const perm = await Notification.requestPermission();
          setNotificationStatus(perm);
        } catch {
          // Notification prompt unsupported or blocked in frame
        }
      }
    } finally {
      setIsGrantingPermissions(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) return;
    await onCompleteOnboarding(inviteCode, deviceName.trim() || defaultDeviceName);
  };

  const differentFamilyConflict =
    existingFamily && inviteInfo && existingFamily.id !== inviteInfo.familyId;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/85 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-onboarding-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-6 my-auto shadow-xl space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#2979FF] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2
                id="invite-onboarding-title"
                className="font-display text-lg font-bold text-[#0B162C]"
              >
                {inviteInfo
                  ? `Join ${inviteInfo.familyName}`
                  : 'Complete GuardianX Family Setup'}
              </h2>
              <p className="text-xs text-[#475569] mt-0.5 font-mono">
                Invite Code: {inviteCode}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close setup wizard"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#F3F7FC]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isCheckingInvite ? (
          <div className="rounded-xl bg-[#F3F7FC] p-4 text-xs text-[#475569]">
            Verifying family invitation link...
          </div>
        ) : inviteError ? (
          <div className="rounded-xl bg-[#FEE2E2] p-4 text-xs text-[#DC2626] space-y-2">
            <p className="font-semibold">{inviteError}</p>
            <button
              type="button"
              onClick={onDismiss}
              className="px-3 py-1.5 rounded-lg bg-white text-[#0B162C] font-semibold"
            >
              Dismiss
            </button>
          </div>
        ) : differentFamilyConflict ? (
          <div className="rounded-xl bg-[#FEF3C7] p-4 text-xs text-[#92400E] space-y-2">
            <p className="font-semibold">
              You are already in &ldquo;{existingFamily.familyName}&rdquo;.
            </p>
            <p>
              Leave your current family circle in the Family tab first if you want to join &ldquo;{inviteInfo?.familyName}&rdquo;.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Step 1: Install PWA App */}
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0B162C]">
                  01. Install GuardianX App (PWA)
                </span>
                <span
                  className={`text-xs font-bold ${
                    isInstalled ? 'text-[#059669]' : 'text-[#2979FF]'
                  }`}
                >
                  {isInstalled ? 'Installed' : 'Recommended'}
                </span>
              </div>

              {isInstalled ? (
                <div className="flex items-center gap-2 text-xs text-[#059669] font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Running as an installed app on this device.</span>
                </div>
              ) : isInstallable ? (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#0B162C] text-white text-xs font-semibold hover:bg-[#1E293B] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Install GuardianX App to Home Screen</span>
                </button>
              ) : isIOS ? (
                <p className="text-xs text-[#475569] leading-relaxed">
                  On iPhone/iPad Safari, tap{' '}
                  <strong className="inline-flex items-center gap-1 text-[#0B162C]">
                    <Share className="w-3.5 h-3.5" /> Share
                  </strong>{' '}
                  and select <strong className="text-[#0B162C]">Add to Home Screen</strong>, then complete steps 02 and 03 below.
                </p>
              ) : (
                <p className="text-xs text-[#475569] leading-relaxed">
                  Use your browser&apos;s address-bar Install icon or menu to install GuardianX anytime, or continue straight below.
                </p>
              )}
            </div>

            {/* Step 2: Permissions & Terms */}
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0B162C]">
                  02. Grant Device Permissions
                </span>
                <span className="text-xs font-medium text-[#475569]">
                  {telemetry.locationPermissionGranted ? 'Location Ready' : 'Action Needed'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2 flex items-center gap-2">
                  <MapPin
                    className={`w-4 h-4 shrink-0 ${
                      telemetry.locationPermissionGranted
                        ? 'text-[#059669]'
                        : 'text-[#D97706]'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B162C]">Location</p>
                    <p className="text-[11px] text-[#64748B] truncate">
                      {telemetry.locationPermissionGranted ? 'Granted' : 'Tap to allow'}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-white border border-[#E2E8F0] px-3 py-2 flex items-center gap-2">
                  <Bell
                    className={`w-4 h-4 shrink-0 ${
                      notificationStatus === 'granted'
                        ? 'text-[#059669]'
                        : 'text-[#64748B]'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B162C]">Alerts</p>
                    <p className="text-[11px] text-[#64748B] truncate capitalize">
                      {notificationStatus === 'unsupported' ? 'Optional' : notificationStatus}
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleGrantAllPermissions()}
                disabled={isGrantingPermissions}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#2979FF] text-[#2979FF] text-xs font-semibold hover:bg-[#DCE9FF]/40 disabled:opacity-60 cursor-pointer"
              >
                {isGrantingPermissions
                  ? 'Requesting Browser Permissions...'
                  : telemetry.locationPermissionGranted
                  ? 'Refresh Location & Alert Permissions'
                  : 'Allow Location & Alert Permissions'}
              </button>

              <LocationConsentAgreementCard
                checked={acceptedTerms}
                onCheckedChange={setAcceptedTerms}
                id="invite-wizard-consent"
              />
            </div>

            {/* Step 3: Device Name & Registration */}
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B162C]">
                <Smartphone className="w-4 h-4 text-[#2979FF]" />
                <span>03. Register This Device</span>
              </div>

              <div>
                <label
                  htmlFor="invite-device-name"
                  className="block text-xs font-semibold text-[#475569] mb-1"
                >
                  Device Name (ID: {localDeviceId})
                </label>
                <input
                  id="invite-device-name"
                  type="text"
                  maxLength={60}
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#0B162C] focus:border-[#2979FF] focus:outline-none"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy || !acceptedTerms || !deviceName.trim()}
              className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#2979FF] text-white text-sm font-semibold hover:bg-[#1E63D6] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isBusy
                ? 'Joining Family & Registering Device...'
                : 'Accept Permissions, Join & Register Device'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
