import React, { useMemo, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  CheckCircle2,
  LocateFixed,
  LocateOff,
  Lock,
  MapPin,
  RefreshCw,
  Satellite,
  Share2,
  Shield,
  Smartphone,
  UserPlus,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { requestBrowserGeolocationPermission } from '../lib/deviceTelemetry';
import {
  DeviceLocationRecord,
  DeviceTelemetrySnapshot,
  GuardianDashboardData,
} from '../types/guardian';
import { DeviceRegistrationDialog } from './GuardianComponents';
import { SatelliteLiveMap, SatelliteMapPoint } from './SatelliteLiveMap';
import { EmergencySosPanicCard, SosWorkflowSimulationDialog } from './SosSimulationComponents';

interface DashboardScreenProps {
  data: GuardianDashboardData;
  telemetry: DeviceTelemetrySnapshot;
  ownLocation: DeviceLocationRecord | null;
  isBusy: boolean;
  onRefreshTelemetry: () => void;
  onNavigateToFamily: () => void;
  onShareInviteLink: () => void;
  onRegisterDevice: (deviceName: string, monitoringConsent: boolean) => Promise<void>;
  onToggleMonitoring: (enabled: boolean) => Promise<void>;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  data,
  telemetry,
  ownLocation,
  isBusy,
  onRefreshTelemetry,
  onNavigateToFamily,
  onShareInviteLink,
  onRegisterDevice,
  onToggleMonitoring,
}) => {
  const [showRegisterDialog, setShowRegisterDialog] = useState(false);
  const [activeSosId, setActiveSosId] = useState<string | null>(null);
  const [showSosDialog, setShowSosDialog] = useState(false);
  const [sosAcknowledged, setSosAcknowledged] = useState(false);

  const isRegistered = data.currentDevice !== null;
  const isMonitoringActive = data.currentDevice?.monitoringEnabled === true;

  const selfMapPoints: SatelliteMapPoint[] = useMemo(() => {
    const lat = telemetry.latitude ?? ownLocation?.latitude ?? null;
    const lng = telemetry.longitude ?? ownLocation?.longitude ?? null;
    if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return [];
    }
    return [
      {
        id: data.localDeviceId,
        deviceName: data.currentDevice?.deviceName ?? data.defaultDeviceName,
        ownerName: data.userProfile?.displayName ?? 'You',
        familyName: data.familyGroup?.familyName,
        latitude: lat,
        longitude: lng,
        accuracyMeters: telemetry.accuracyMeters ?? ownLocation?.accuracyMeters ?? null,
        batteryPercent: telemetry.batteryPercent,
        charging: telemetry.charging,
        networkConnected: telemetry.networkConnected,
        networkType: telemetry.networkType,
        monitoringEnabled: data.currentDevice ? data.currentDevice.monitoringEnabled : true,
        updatedAt: ownLocation?.updatedAt ?? null,
        isSelf: true,
      },
    ];
  }, [
    telemetry,
    ownLocation,
    data.localDeviceId,
    data.currentDevice,
    data.defaultDeviceName,
    data.userProfile?.displayName,
    data.familyGroup?.familyName,
  ]);

  const handleGrantLocationPermission = async () => {
    await requestBrowserGeolocationPermission();
    onRefreshTelemetry();
  };

  const statusCards = [
    {
      id: 'reg',
      title: 'Device Registration',
      icon: Smartphone,
      badge: isRegistered ? 'Registered' : 'Not Registered',
      badgeColor: isRegistered ? 'text-[#059669] bg-[#D1FAE5]' : 'text-[#D97706] bg-[#FEF3C7]',
      primary: isRegistered ? data.currentDevice!.deviceName : 'Unregistered Device',
      detail: isRegistered
        ? `ID: ${data.currentDevice!.deviceUniqueId}`
        : data.familyGroup
        ? 'Register this device to sync readiness'
        : 'Create or join a family group first',
      actionLabel: !isRegistered && data.familyGroup ? 'Register' : undefined,
      onAction: !isRegistered && data.familyGroup ? () => setShowRegisterDialog(true) : undefined,
    },
    {
      id: 'perm',
      title: 'Location Permission',
      icon: MapPin,
      badge: telemetry.locationPermissionGranted ? 'Granted' : 'Missing',
      badgeColor: telemetry.locationPermissionGranted
        ? 'text-[#059669] bg-[#D1FAE5]'
        : 'text-[#DC2626] bg-[#FEE2E2]',
      primary: telemetry.locationPermissionGranted ? 'Location Authorized' : 'Permission Needed',
      detail: telemetry.locationPermissionGranted
        ? 'Browser geolocation access granted'
        : 'Required for live safety coordinates',
      actionLabel: !telemetry.locationPermissionGranted ? 'Grant' : undefined,
      onAction: !telemetry.locationPermissionGranted ? handleGrantLocationPermission : undefined,
    },
    {
      id: 'gps',
      title: 'GPS Provider',
      icon: telemetry.gpsEnabled ? LocateFixed : LocateOff,
      badge: telemetry.gpsEnabled ? 'GPS On' : 'Off',
      badgeColor: telemetry.gpsEnabled
        ? 'text-[#059669] bg-[#D1FAE5]'
        : 'text-[#D97706] bg-[#FEF3C7]',
      primary:
        telemetry.latitude !== null && telemetry.longitude !== null
          ? `${telemetry.latitude.toFixed(4)}, ${telemetry.longitude.toFixed(4)}`
          : telemetry.gpsEnabled
          ? 'Location Services Active'
          : 'GPS Inactive',
      detail:
        telemetry.latitude !== null && telemetry.longitude !== null
          ? `Geolocation fix ±${telemetry.accuracyMeters ?? 0}m`
          : telemetry.gpsEnabled
          ? 'Geolocation sensor ready'
          : 'Grant browser location access to enable GPS check',
      actionLabel: !telemetry.gpsEnabled ? 'Enable' : undefined,
      onAction: !telemetry.gpsEnabled ? handleGrantLocationPermission : undefined,
    },
    {
      id: 'battery',
      title: 'Device Battery',
      icon: telemetry.charging ? BatteryCharging : Battery,
      badge: telemetry.charging ? 'Charging' : `${telemetry.batteryPercent}%`,
      badgeColor:
        telemetry.batteryPercent >= 25
          ? 'text-[#059669] bg-[#D1FAE5]'
          : 'text-[#DC2626] bg-[#FEE2E2]',
      primary: `${telemetry.batteryPercent}% ${telemetry.charging ? '(Charging)' : '(Battery)'}`,
      detail: telemetry.charging
        ? 'External power connected'
        : telemetry.batteryPercent < 20
        ? 'Low battery warning'
        : 'Battery level nominal',
    },
    {
      id: 'net',
      title: 'Internet Connectivity',
      icon: telemetry.networkConnected ? Wifi : WifiOff,
      badge: telemetry.networkConnected ? telemetry.networkType : 'Offline',
      badgeColor: telemetry.networkConnected
        ? 'text-[#059669] bg-[#D1FAE5]'
        : 'text-[#DC2626] bg-[#FEE2E2]',
      primary: telemetry.networkConnected ? 'Connected' : 'Disconnected',
      detail: telemetry.networkConnected
        ? `Active transport: ${telemetry.networkType}`
        : 'No active internet connection',
    },
  ];

  const consentStatus = data.currentDevice?.monitoringConsentStatus ?? 'PAUSED';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {data.familyGroup && (
        <DeviceRegistrationDialog
          open={showRegisterDialog}
          localDeviceId={data.localDeviceId}
          defaultDeviceName={data.defaultDeviceName}
          ownerName={data.userProfile?.displayName || 'Family Member'}
          familyId={data.familyGroup.id}
          familyName={data.familyGroup.familyName}
          isBusy={isBusy}
          onDismiss={() => setShowRegisterDialog(false)}
          onConfirmRegister={async (name, consent) => {
            await onRegisterDevice(name, consent);
            setShowRegisterDialog(false);
          }}
        />
      )}

      {activeSosId && (
        <SosWorkflowSimulationDialog
          open={showSosDialog}
          simulationId={activeSosId}
          deviceName={data.currentDevice?.deviceName ?? data.defaultDeviceName}
          senderName={data.userProfile?.displayName ?? 'Family Member'}
          familyName={data.familyGroup?.familyName ?? null}
          members={data.members}
          telemetry={telemetry}
          acknowledged={sosAcknowledged}
          onSimulateAcknowledge={() => setSosAcknowledged(true)}
          onMinimize={() => setShowSosDialog(false)}
          onEndSimulation={() => {
            setShowSosDialog(false);
            setActiveSosId(null);
            setSosAcknowledged(false);
          }}
        />
      )}

      {/* 1. Security Posture Hero Header */}
      <section className="rounded-3xl bg-[#10223D] border border-[#1E3A5F] p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#2979FF] text-white flex items-center justify-center shrink-0">
              <Shield className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-xl font-bold text-white truncate">
                {data.familyGroup?.familyName ?? 'Setup Your Family Shield'}
              </h1>
              <p className="text-xs text-white/80 mt-0.5">
                {!data.familyGroup
                  ? 'Create or join a family group to register this device'
                  : !isRegistered
                  ? 'Family active · Device registration required'
                  : isMonitoringActive
                  ? `Monitoring active · ${data.devices.length} device(s) protected`
                  : 'Device registered · Monitoring paused'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefreshTelemetry}
            aria-label="Refresh device status"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5393FF] hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-semibold">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`px-3 py-1 rounded-lg ${
                isRegistered && isMonitoringActive
                  ? 'bg-[#D1FAE5] text-[#059669]'
                  : isRegistered
                  ? 'bg-[#FEF3C7] text-[#D97706]'
                  : 'bg-[#DCE9FF] text-[#003287]'
              }`}
            >
              {isRegistered && isMonitoringActive
                ? 'Shield Active'
                : isRegistered
                ? 'Monitoring Paused'
                : 'Setup Pending'}
            </span>
            {data.familyGroup && (
              <span className="px-3 py-1 rounded-lg bg-[#0A1628] text-white font-mono tabular-nums">
                {data.familyGroup.memberUids.length} Member(s)
              </span>
            )}
          </div>

          {data.familyGroup && (
            <button
              type="button"
              onClick={onShareInviteLink}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#2979FF] text-white text-xs font-semibold hover:bg-[#1E63D6] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share Invite Link</span>
            </button>
          )}
        </div>
      </section>

      {/* 2. Prominent Emergency SOS Panic Module */}
      <EmergencySosPanicCard
        familyName={data.familyGroup?.familyName ?? null}
        memberCount={data.members.length}
        isSimulationActive={activeSosId !== null}
        simulationAcknowledged={sosAcknowledged}
        onTriggerSosSimulation={() => {
          const randomDigits = Math.floor(1000 + Math.random() * 9000);
          setActiveSosId(`SOS-SIM-${randomDigits}`);
          setSosAcknowledged(false);
          setShowSosDialog(true);
        }}
        onOpenActiveSimulation={() => setShowSosDialog(true)}
        onEndSimulation={() => {
          setShowSosDialog(false);
          setActiveSosId(null);
          setSosAcknowledged(false);
        }}
      />

      {/* 3. Onboarding Action Banner */}
      {!data.familyGroup ? (
        <section className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#0B162C]">
                Step 1: Join or Create a Family Group
              </h2>
              <p className="text-xs text-[#475569] mt-0.5">
                Family groups isolate your devices and require explicit location-sharing consent.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateToFamily}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2979FF] text-white text-sm font-semibold hover:bg-[#1E63D6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Go to Family Setup
          </button>
        </section>
      ) : !isRegistered ? (
        <section className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#0B162C]">
                Step 2: Register This Device
              </h2>
              <p className="text-xs text-[#475569] mt-0.5">
                Register this device in {data.familyGroup.familyName} to sync readiness telemetry.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowRegisterDialog(true)}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2979FF] text-white text-sm font-semibold hover:bg-[#1E63D6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Register Device
          </button>
        </section>
      ) : null}

      {/* 3B. Member Private Live Satellite Location Map */}
      <section className="w-full rounded-2xl bg-[#10223D] border border-[#1E3A5F] overflow-hidden pt-5 space-y-4">
        <div className="px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2979FF]/20 text-[#5393FF] flex items-center justify-center shrink-0">
              <Satellite className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">
                My Live Location (Satellite)
              </h2>
              <p className="text-xs text-white/75 mt-0.5">
                {selfMapPoints.length > 0
                  ? `${selfMapPoints[0].latitude.toFixed(5)}, ${selfMapPoints[0].longitude.toFixed(5)}${
                      typeof selfMapPoints[0].accuracyMeters === 'number'
                        ? ` · ±${selfMapPoints[0].accuracyMeters}m accuracy`
                        : ''
                    }`
                  : 'Enable browser GPS permission to view your live position on satellite imagery.'}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A1628] border border-[#1E3A5F] text-[11px] font-semibold text-[#93C5FD] shrink-0 self-start sm:self-center">
            <Lock className="w-3.5 h-3.5" />
            Private to You &amp; Super Admin
          </span>
        </div>

        <SatelliteLiveMap
          mode="self"
          points={selfMapPoints}
          selectedPointId={data.localDeviceId}
          heightClass="h-[340px] sm:h-[400px]"
          emptyTitle="Your GPS fix is not active yet"
          emptyDescription="Grant browser location permission to view your live position on satellite imagery."
          emptyActionLabel="Enable GPS for Satellite View"
          onEmptyAction={() => void handleGrantLocationPermission()}
          flush
        />
      </section>

      {/* 4. 6 Telemetry Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {statusCards.map((card) => {
          const IconComp = card.icon;
          return (
            <div
              key={card.id}
              className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
                    <IconComp className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-semibold text-[#475569] truncate">
                    {card.title}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${card.badgeColor}`}
                >
                  {card.badge}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-base font-bold text-[#0B162C] truncate font-mono tabular-nums">
                    {card.primary}
                  </p>
                  <p className="text-xs text-[#475569] mt-0.5 truncate">{card.detail}</p>
                </div>
                {card.actionLabel && card.onAction && (
                  <button
                    type="button"
                    onClick={card.onAction}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-[#2979FF] text-[#2979FF] text-xs font-semibold hover:bg-[#DCE9FF]/40 transition-colors shrink-0 cursor-pointer"
                  >
                    {card.actionLabel}
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Card 6: Monitoring Consent & Status */}
        <div className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-[#475569]">
                Monitoring Consent &amp; Status
              </span>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                isMonitoringActive
                  ? 'bg-[#D1FAE5] text-[#059669]'
                  : consentStatus === 'REVOKED'
                  ? 'bg-[#FEE2E2] text-[#DC2626]'
                  : 'bg-[#FEF3C7] text-[#D97706]'
              }`}
            >
              {isRegistered ? consentStatus : 'Inactive'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-display text-base font-bold text-[#0B162C]">
                {!isRegistered
                  ? 'Not Monitoring'
                  : isMonitoringActive
                  ? 'Monitoring Active'
                  : 'Monitoring Paused'}
              </p>
              <p className="text-xs text-[#475569] mt-0.5">
                {!isRegistered
                  ? 'Register device to enable safety monitoring'
                  : isMonitoringActive
                  ? 'Telemetry & readiness synced to family'
                  : 'Monitoring paused by device owner'}
              </p>
            </div>
            {isRegistered && (
              <input
                type="checkbox"
                aria-label="Toggle device monitoring"
                checked={isMonitoringActive}
                onChange={(e) => onToggleMonitoring(e.target.checked)}
                disabled={isBusy}
                className="h-5 w-5 accent-[#2979FF] cursor-pointer shrink-0"
              />
            )}
          </div>
        </div>
      </div>

      {/* 5. Registered Family Devices List */}
      {data.familyGroup && (
        <section className="space-y-3 pt-2">
          <h2 className="font-display text-base font-bold text-white">
            Registered Family Devices ({data.devices.length})
          </h2>

          {data.devices.length === 0 ? (
            <div className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 text-sm text-[#475569]">
              No devices registered in this family circle yet. Register this device above to appear here.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.devices.map((device) => {
                const isCurrent = device.deviceUniqueId === data.localDeviceId;
                return (
                  <div
                    key={device.deviceUniqueId}
                    className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
                          <Smartphone className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-[#0B162C] truncate">
                              {device.deviceName}
                            </h3>
                            {isCurrent && (
                              <span className="text-[11px] font-bold text-[#003287] bg-[#DCE9FF] px-2 py-0.5 rounded-md shrink-0">
                                This Device
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#475569] truncate font-mono tabular-nums">
                            Owner: {device.ownerName} · {device.deviceUniqueId}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                          device.monitoringEnabled
                            ? 'bg-[#D1FAE5] text-[#059669]'
                            : 'bg-[#FEF3C7] text-[#D97706]'
                        }`}
                      >
                        {device.monitoringEnabled ? 'Active' : device.monitoringConsentStatus}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                      <span className="px-2.5 py-1 rounded-lg bg-[#F3F7FC] text-[#0B162C]">
                        Battery {device.batteryPercent}%{device.charging ? ' ⚡' : ''}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-lg ${
                          device.gpsEnabled
                            ? 'bg-[#D1FAE5] text-[#059669]'
                            : 'bg-[#FEE2E2] text-[#DC2626]'
                        }`}
                      >
                        {device.gpsEnabled ? 'GPS On' : 'GPS Off'}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-[#F3F7FC] text-[#0B162C]">
                        {device.networkConnected ? device.networkType : 'Offline'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
