import React, { useEffect, useState } from 'react';
import { MonitorSmartphone, X } from 'lucide-react';

export const MetadataRow: React.FC<{
  label: string;
  value: string;
  monospace?: boolean;
}> = ({ label, value, monospace = false }) => (
  <div className="flex items-center justify-between gap-3 text-xs">
    <span className="text-[#475569] shrink-0">{label}</span>
    <span
      className={`font-semibold text-[#0B162C] truncate text-right ${
        monospace ? 'font-mono tabular-nums' : ''
      }`}
    >
      {value}
    </span>
  </div>
);

export const LocationConsentAgreementCard: React.FC<{
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  id?: string;
}> = ({ checked, onCheckedChange, id = 'location-consent-checkbox' }) => (
  <label
    htmlFor={id}
    className="flex items-start gap-3 rounded-xl bg-[#F3F7FC] border border-[#D5E1F0] p-4 cursor-pointer"
  >
    <input
      id={id}
      type="checkbox"
      checked={checked}
      onChange={(e) => onCheckedChange(e.target.checked)}
      className="mt-0.5 h-5 w-5 rounded border-[#D5E1F0] accent-[#2979FF] shrink-0"
    />
    <div className="space-y-1">
      <p className="text-sm font-semibold text-[#0B162C]">
        Location-Sharing &amp; Safety Terms
      </p>
      <p className="text-xs text-[#475569] leading-relaxed">
        By joining or creating a GuardianX family group, you authenticate with your Google account and explicitly consent to share this device&apos;s registration status, permission readiness, battery, connectivity, and future recovery telemetry strictly with authorized members of your family group. You may revoke consent or pause monitoring anytime in Settings.
      </p>
    </div>
  </label>
);

export const DeviceRegistrationDialog: React.FC<{
  open: boolean;
  localDeviceId: string;
  defaultDeviceName: string;
  ownerName: string;
  familyId: string;
  familyName: string;
  isBusy: boolean;
  onDismiss: () => void;
  onConfirmRegister: (deviceName: string, monitoringConsent: boolean) => void;
}> = ({
  open,
  localDeviceId,
  defaultDeviceName,
  ownerName,
  familyId,
  familyName,
  isBusy,
  onDismiss,
  onConfirmRegister,
}) => {
  const [deviceName, setDeviceName] = useState(defaultDeviceName);
  const [monitoringConsent, setMonitoringConsent] = useState(true);

  useEffect(() => {
    setDeviceName(defaultDeviceName);
  }, [defaultDeviceName, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-device-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
              <MonitorSmartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 id="register-device-title" className="font-display text-lg font-bold text-[#0B162C]">
                Register This Device
              </h2>
              <p className="text-xs text-[#475569]">
                Bind this device to {familyName} in Cloud Firestore.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            disabled={isBusy}
            aria-label="Close registration dialog"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#F3F7FC]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <label htmlFor="register-device-name" className="block text-xs font-semibold text-[#475569] mb-1.5">
            Device Name
          </label>
          <input
            id="register-device-name"
            type="text"
            maxLength={60}
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[#D5E1F0] px-3.5 text-sm text-[#0B162C] focus:border-[#2979FF] focus:outline-none"
          />
        </div>

        <div className="rounded-xl bg-[#F3F7FC] border border-[#D5E1F0] p-3.5 space-y-2">
          <MetadataRow label="Device ID" value={localDeviceId} monospace />
          <MetadataRow label="Owner" value={ownerName} />
          <MetadataRow label="Family ID" value={familyId} monospace />
        </div>

        <label
          className={`flex items-center justify-between gap-3 rounded-xl p-3.5 cursor-pointer ${
            monitoringConsent ? 'bg-[#D1FAE5]' : 'bg-[#FEF3C7]'
          }`}
        >
          <div>
            <p className="text-sm font-semibold text-[#0B162C]">Monitoring Consent</p>
            <p className="text-xs text-[#475569]">
              {monitoringConsent
                ? 'CONSENTED — Active readiness'
                : 'PAUSED — Register without active monitoring'}
            </p>
          </div>
          <input
            type="checkbox"
            checked={monitoringConsent}
            onChange={(e) => setMonitoringConsent(e.target.checked)}
            className="h-5 w-5 accent-[#2979FF] shrink-0"
          />
        </label>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onDismiss}
            disabled={isBusy}
            className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-[#475569] hover:bg-[#F3F7FC]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isBusy || !deviceName.trim() || !localDeviceId}
            onClick={() => onConfirmRegister(deviceName.trim(), monitoringConsent)}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2979FF] text-white text-sm font-semibold hover:bg-[#1E63D6] disabled:opacity-60 transition-colors"
          >
            {isBusy ? 'Registering...' : 'Register Device'}
          </button>
        </div>
      </div>
    </div>
  );
};
