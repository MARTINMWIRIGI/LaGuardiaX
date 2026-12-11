import React, { useEffect, useState } from 'react';
import {
  BellRing,
  LogOut,
  MapPin,
  Smartphone,
  User,
} from 'lucide-react';
import { formatFirestoreTimestamp, GuardianDashboardData } from '../types/guardian';
import { MetadataRow } from './GuardianComponents';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsScreenProps {
  data: GuardianDashboardData;
  isBusy: boolean;
  onUpdateConsent: (consented: boolean) => Promise<void>;
  onToggleMonitoring: (enabled: boolean) => Promise<void>;
  onRenameDevice: (newName: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  data,
  isBusy,
  onUpdateConsent,
  onToggleMonitoring,
  onRenameDevice,
  onSignOut,
}) => {
  const profile = data.userProfile;
  const currentDevice = data.currentDevice;

  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [editableDeviceName, setEditableDeviceName] = useState(
    currentDevice?.deviceName ?? data.defaultDeviceName
  );

  useEffect(() => {
    setEditableDeviceName(currentDevice?.deviceName ?? data.defaultDeviceName);
  }, [currentDevice?.deviceName, data.defaultDeviceName]);

  const consented = profile?.locationSharingConsent === true;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {showLogoutConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white text-[#0B162C] p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Sign Out of GuardianX?</h2>
            <p className="text-sm text-[#475569]">
              Your active session will close securely and credential state will be cleared. Your family registration and device records remain safe in Cloud Firestore.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-[#475569] hover:bg-[#F3F7FC]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowLogoutConfirm(false);
                  await onSignOut();
                }}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#DC2626] text-white text-sm font-semibold hover:bg-[#B91C1C]"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. Account Settings Card */}
      <section className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {profile?.photoUrl ? (
              <img
                src={profile.photoUrl}
                alt="Signed in user profile avatar"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-cover shrink-0 border border-[#D5E1F0]"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-[#2979FF] text-white flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#0B162C] truncate">
                {profile?.displayName || 'Guardian Member'}
              </h2>
              <p className="text-xs text-[#475569] truncate">{profile?.email}</p>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-lg bg-[#D1FAE5] text-[#059669] text-xs font-bold shrink-0">
            Google Auth
          </span>
        </div>

        <div className="pt-2 border-t border-[#D5E1F0] space-y-2">
          <MetadataRow label="User UID" value={profile?.userId ?? '—'} monospace />
          <MetadataRow
            label="Active Family"
            value={data.familyGroup?.familyName ?? 'Not assigned'}
          />
        </div>
      </section>

      {/* 2. Location-Sharing Consent Card */}
      <section className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#0B162C]">
                Location-Sharing Consent
              </h2>
              <p
                className={`text-xs font-semibold ${
                  consented ? 'text-[#059669]' : 'text-[#DC2626]'
                }`}
              >
                {consented ? 'Explicitly accepted' : 'Consent revoked'}
              </p>
            </div>
          </div>

          <input
            type="checkbox"
            aria-label="Toggle location-sharing consent"
            checked={consented}
            onChange={(e) => onUpdateConsent(e.target.checked)}
            disabled={isBusy}
            className="h-5 w-5 accent-[#2979FF] cursor-pointer shrink-0"
          />
        </div>

        <p className="text-xs text-[#475569] leading-relaxed">
          GuardianX requires explicit member consent before any safety readiness or future location recovery feature can operate. Revoking consent immediately pauses device monitoring.
        </p>

        {profile?.consentAcceptedAt && (
          <div className="pt-2 border-t border-[#D5E1F0]">
            <MetadataRow
              label="Last Accepted"
              value={formatFirestoreTimestamp(profile.consentAcceptedAt)}
            />
          </div>
        )}
      </section>

      {/* 3. Monitoring Controls Card */}
      <section className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <h2 className="font-display text-base font-bold text-[#0B162C]">
            Monitoring Controls
          </h2>
        </div>

        {!currentDevice ? (
          <div className="rounded-xl bg-[#F3F7FC] p-4 text-xs text-[#475569]">
            Register this device from the Dashboard after joining a family group to configure device monitoring controls.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#0B162C]">Device Safety Monitoring</p>
                <p className="text-xs text-[#475569]">
                  Status: {currentDevice.monitoringConsentStatus}
                </p>
              </div>
              <input
                type="checkbox"
                aria-label="Toggle device safety monitoring"
                checked={currentDevice.monitoringEnabled}
                onChange={(e) => onToggleMonitoring(e.target.checked)}
                disabled={isBusy}
                className="h-5 w-5 accent-[#2979FF] cursor-pointer shrink-0"
              />
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onRenameDevice(editableDeviceName);
              }}
              className="flex items-end gap-2.5"
            >
              <div className="flex-1">
                <label htmlFor="settings-device-name" className="block text-xs font-semibold text-[#475569] mb-1.5">
                  Device Name
                </label>
                <input
                  id="settings-device-name"
                  type="text"
                  maxLength={60}
                  value={editableDeviceName}
                  onChange={(e) => setEditableDeviceName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#D5E1F0] px-3.5 text-sm text-[#0B162C] focus:border-[#2979FF] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={
                  isBusy ||
                  !editableDeviceName.trim() ||
                  editableDeviceName.trim() === currentDevice.deviceName
                }
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2979FF] text-white text-sm font-semibold hover:bg-[#1E63D6] disabled:opacity-50 transition-colors cursor-pointer"
              >
                Save
              </button>
            </form>

            <div className="rounded-xl bg-[#F3F7FC] border border-[#D5E1F0] p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0B162C]">
                <BellRing className="w-4 h-4 text-[#2979FF]" />
                <span>Remote Alert Architecture</span>
              </div>
              <MetadataRow label="Device ID" value={currentDevice.deviceUniqueId} monospace />
              <MetadataRow
                label="FCM Pipeline"
                value={currentDevice.fcmArchitectureStatus}
                monospace
              />
            </div>
          </div>
        )}
      </section>

      {/* 4. Progressive Web App & Session Controls */}
      <section className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 sm:p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-[#0B162C]">
          App Installation &amp; Session
        </h2>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <PWAInstallButton variant="card" />
          </div>
          <button
            type="button"
            onClick={() => setShowLogoutConfirm(true)}
            className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#DC2626] text-[#DC2626] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#FEE2E2] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </section>
    </div>
  );
};
