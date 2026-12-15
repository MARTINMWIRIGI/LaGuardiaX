import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Satellite,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  fetchAllFleetData,
  grantSuperAdmin,
  observeAllDeviceLocations,
  revokeSuperAdmin,
} from '../services/guardianService';
import {
  DeviceLocationRecord,
  FamilyDevice,
  FamilyGroup,
  formatFirestoreTimestamp,
  SuperAdminRecord,
} from '../types/guardian';
import { SatelliteLiveMap, SatelliteMapPoint } from './SatelliteLiveMap';

interface AdminFleetDashboardProps {
  firebaseUser: User;
  onShowToastMessage: (message: string) => void;
}

type FleetFilter = 'all' | 'gps' | 'active' | 'paused';

interface FleetDeviceWithCoords {
  device: FamilyDevice;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationUpdatedAt: DeviceLocationRecord['updatedAt'] | FamilyDevice['updatedAt'];
}

export const AdminFleetDashboard: React.FC<AdminFleetDashboardProps> = ({
  firebaseUser,
  onShowToastMessage,
}) => {
  const [families, setFamilies] = useState<FamilyGroup[]>([]);
  const [devices, setDevices] = useState<FamilyDevice[]>([]);
  const [liveLocations, setLiveLocations] = useState<DeviceLocationRecord[]>([]);
  const [admins, setAdmins] = useState<SuperAdminRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FleetFilter>('all');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);

  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminLabel, setNewAdminLabel] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [isSavingAdmin, setIsSavingAdmin] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);

  const loadFleet = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const result = await fetchAllFleetData();
      setFamilies(result.families);
      setDevices(result.devices);
      setLiveLocations(result.deviceLocations);
      setAdmins(result.admins);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load fleet devices and locations.';
      setLoadError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFleet();
    const unsub = observeAllDeviceLocations(
      (locs) => setLiveLocations(locs),
      (err) => setLoadError(err.message)
    );
    return () => unsub();
  }, [loadFleet]);

  const familyById = useMemo(() => {
    const dict: Record<string, FamilyGroup> = {};
    for (const fam of families) {
      dict[fam.id] = fam;
    }
    return dict;
  }, [families]);

  const locationByDeviceId = useMemo(() => {
    const dict: Record<string, DeviceLocationRecord> = {};
    for (const loc of liveLocations) {
      dict[loc.deviceUniqueId] = loc;
    }
    return dict;
  }, [liveLocations]);

  const mergedFleetDevices: FleetDeviceWithCoords[] = useMemo(() => {
    const seen: Record<string, boolean> = {};
    const list: FleetDeviceWithCoords[] = devices.map((device) => {
      seen[device.deviceUniqueId] = true;
      const loc = locationByDeviceId[device.deviceUniqueId];
      const lat =
        loc && Number.isFinite(loc.latitude)
          ? loc.latitude
          : typeof device.latitude === 'number' && Number.isFinite(device.latitude)
          ? device.latitude
          : null;
      const lng =
        loc && Number.isFinite(loc.longitude)
          ? loc.longitude
          : typeof device.longitude === 'number' && Number.isFinite(device.longitude)
          ? device.longitude
          : null;
      return {
        device,
        latitude: lat,
        longitude: lng,
        accuracyMeters: loc?.accuracyMeters ?? device.accuracyMeters ?? null,
        locationUpdatedAt: loc?.updatedAt ?? device.updatedAt,
      };
    });

    for (const loc of liveLocations) {
      if (!seen[loc.deviceUniqueId]) {
        list.push({
          device: {
            id: loc.deviceUniqueId,
            deviceUniqueId: loc.deviceUniqueId,
            deviceName: loc.deviceName,
            ownerUid: loc.ownerUid,
            ownerName: loc.ownerName,
            familyId: loc.familyId,
            memberUids: [loc.ownerUid],
            monitoringEnabled: loc.monitoringEnabled,
            monitoringConsentStatus: loc.monitoringEnabled ? 'CONSENTED' : 'PAUSED',
            locationPermissionGranted: true,
            gpsEnabled: true,
            batteryPercent: loc.batteryPercent,
            charging: loc.charging,
            networkConnected: loc.networkConnected,
            networkType: loc.networkType,
            fcmArchitectureStatus: 'READY_FOR_PHASE_2',
            updatedAt: loc.updatedAt,
          },
          latitude: loc.latitude,
          longitude: loc.longitude,
          accuracyMeters: loc.accuracyMeters ?? null,
          locationUpdatedAt: loc.updatedAt,
        });
      }
    }

    return list;
  }, [devices, liveLocations, locationByDeviceId]);

  const pinnedMapPoints: SatelliteMapPoint[] = useMemo(() => {
    return mergedFleetDevices
      .filter(
        (item): item is FleetDeviceWithCoords & { latitude: number; longitude: number } =>
          item.latitude !== null && item.longitude !== null
      )
      .map((item) => ({
        id: item.device.deviceUniqueId,
        deviceName: item.device.deviceName,
        ownerName: item.device.ownerName,
        familyName: familyById[item.device.familyId]?.familyName ?? item.device.familyId,
        latitude: item.latitude,
        longitude: item.longitude,
        accuracyMeters: item.accuracyMeters,
        batteryPercent: item.device.batteryPercent,
        charging: item.device.charging,
        networkConnected: item.device.networkConnected,
        networkType: item.device.networkType,
        monitoringEnabled: item.device.monitoringEnabled,
        updatedAt: item.locationUpdatedAt,
        isSelf: item.device.ownerUid === firebaseUser.uid,
      }));
  }, [mergedFleetDevices, familyById, firebaseUser.uid]);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mergedFleetDevices.filter((item) => {
      const { device, latitude, longitude } = item;
      const hasCoords = latitude !== null && longitude !== null;
      if (filter === 'gps' && !hasCoords) return false;
      if (filter === 'active' && !device.monitoringEnabled) return false;
      if (filter === 'paused' && device.monitoringEnabled && device.networkConnected) {
        return false;
      }

      if (!q) return true;
      const famName = familyById[device.familyId]?.familyName ?? '';
      const coordStr = hasCoords ? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}` : '';
      return (
        device.deviceName.toLowerCase().includes(q) ||
        device.deviceUniqueId.toLowerCase().includes(q) ||
        device.ownerName.toLowerCase().includes(q) ||
        famName.toLowerCase().includes(q) ||
        coordStr.includes(q)
      );
    });
  }, [mergedFleetDevices, filter, searchQuery, familyById]);

  const selectedEntry = useMemo(() => {
    if (selectedDeviceId) {
      const found = mergedFleetDevices.find(
        (item) => item.device.deviceUniqueId === selectedDeviceId
      );
      if (found) return found;
    }
    return (
      mergedFleetDevices.find((item) => item.latitude !== null && item.longitude !== null) ??
      mergedFleetDevices[0] ??
      null
    );
  }, [mergedFleetDevices, selectedDeviceId]);

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(firebaseUser.uid);
      setCopiedUid(true);
      onShowToastMessage('Firebase UID copied to clipboard');
      window.setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      onShowToastMessage('Unable to copy UID automatically');
    }
  };

  const handleGrantAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingAdmin(true);
    try {
      await grantSuperAdmin(newAdminUid, newAdminLabel, newAdminEmail);
      setNewAdminUid('');
      setNewAdminLabel('');
      setNewAdminEmail('');
      onShowToastMessage('Super Admin privileges granted');
      await loadFleet();
    } catch (err) {
      onShowToastMessage(
        err instanceof Error ? err.message : 'Unable to grant Super Admin privileges'
      );
    } finally {
      setIsSavingAdmin(false);
    }
  };

  const handleRevokeAdmin = async (uid: string) => {
    setIsSavingAdmin(true);
    try {
      await revokeSuperAdmin(uid);
      onShowToastMessage('Super Admin access revoked');
      await loadFleet();
    } catch (err) {
      onShowToastMessage(
        err instanceof Error ? err.message : 'Unable to revoke Super Admin access'
      );
    } finally {
      setIsSavingAdmin(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Device Name',
      'Device ID',
      'Family Name',
      'Owner Name',
      'Status',
      'Latitude',
      'Longitude',
      'Accuracy (m)',
      'Battery (%)',
      'Network',
      'Last Sync',
    ];
    const rows = filteredDevices.map(({ device, latitude, longitude, accuracyMeters, locationUpdatedAt }) => [
      `"${device.deviceName.replace(/"/g, '""')}"`,
      device.deviceUniqueId,
      `"${(familyById[device.familyId]?.familyName ?? device.familyId).replace(/"/g, '""')}"`,
      `"${device.ownerName.replace(/"/g, '""')}"`,
      device.monitoringEnabled ? 'Active' : device.monitoringConsentStatus,
      latitude !== null ? latitude.toFixed(6) : '',
      longitude !== null ? longitude.toFixed(6) : '',
      typeof accuracyMeters === 'number' ? String(accuracyMeters) : '',
      String(device.batteryPercent),
      device.networkConnected ? device.networkType : 'Offline',
      `"${formatFirestoreTimestamp(locationUpdatedAt).replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `guardianx-fleet-locations-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const activeMonitoringCount = mergedFleetDevices.filter(
    (item) => item.device.monitoringEnabled
  ).length;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <section className="rounded-3xl bg-[#10223D] border border-[#1E3A5F] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#2979FF] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-white">
              Global Fleet &amp; Device Locations
            </h1>
            <p className="text-xs text-white/75 mt-1">
              Super Admin console across all registered families, live device GPS coordinates, and telemetry.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredDevices.length === 0}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[#1E3A5F] bg-[#0A1628] text-white text-xs font-semibold hover:bg-[#162C4D] disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void loadFleet()}
            disabled={isLoading}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2979FF] text-white text-xs font-semibold hover:bg-[#1E63D6] disabled:opacity-60 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh Fleet
          </button>
        </div>
      </section>

      {loadError && (
        <div className="rounded-2xl bg-[#7F1D1D]/40 border border-[#EF4444]/50 p-4 text-xs text-white">
          {loadError}
        </div>
      )}

      {/* 4-Column KPI Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-4 space-y-1">
          <p className="text-xs font-semibold text-[#475569]">Registered Devices</p>
          <p className="font-mono text-2xl font-bold tabular-nums text-[#0B162C]">
            {mergedFleetDevices.length}
          </p>
        </div>
        <div className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-4 space-y-1">
          <p className="text-xs font-semibold text-[#475569]">Live GPS Coordinates</p>
          <p className="font-mono text-2xl font-bold tabular-nums text-[#2979FF]">
            {pinnedMapPoints.length}
          </p>
        </div>
        <div className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-4 space-y-1">
          <p className="text-xs font-semibold text-[#475569]">Active Monitoring</p>
          <p className="font-mono text-2xl font-bold tabular-nums text-[#059669]">
            {activeMonitoringCount}
          </p>
        </div>
        <div className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-4 space-y-1">
          <p className="text-xs font-semibold text-[#475569]">Family Circles</p>
          <p className="font-mono text-2xl font-bold tabular-nums text-[#0B162C]">
            {families.length}
          </p>
        </div>
      </section>

      {/* Real-Time Satellite Fleet Map + Selected Device Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="lg:col-span-2 rounded-2xl bg-[#10223D] border border-[#1E3A5F] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#2979FF]/20 text-[#5393FF] flex items-center justify-center shrink-0">
                <Satellite className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  Live Satellite Fleet Map
                </h2>
                <p className="text-xs text-white/70 mt-0.5">
                  Super Admin real-time satellite tracking across all consented family devices.
                </p>
              </div>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#5393FF] shrink-0">
              {pinnedMapPoints.length} Live
            </span>
          </div>

          <SatelliteLiveMap
            mode="fleet"
            points={pinnedMapPoints}
            selectedPointId={selectedEntry?.device.deviceUniqueId ?? null}
            onSelectPoint={(id) => {
              if (id) setSelectedDeviceId(id);
            }}
            heightClass="h-[400px] sm:h-[440px]"
            emptyTitle="No live GPS coordinates published yet"
            emptyDescription="Devices appear automatically on the Super Admin satellite map once family members enable monitoring and grant browser location access."
          />
        </div>

        {/* Selected Device Inspector */}
        <div className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#0B162C]">
                Selected Device
              </h2>
              {selectedEntry && (
                <span
                  className={`text-xs font-bold ${
                    selectedEntry.device.monitoringEnabled ? 'text-[#059669]' : 'text-[#D97706]'
                  }`}
                >
                  {selectedEntry.device.monitoringEnabled
                    ? 'Active'
                    : selectedEntry.device.monitoringConsentStatus}
                </span>
              )}
            </div>

            {selectedEntry ? (
              <div className="space-y-3 text-xs">
                <div>
                  <p className="text-sm font-bold text-[#0B162C]">
                    {selectedEntry.device.deviceName}
                  </p>
                  <p className="text-[#475569] mt-0.5">
                    {selectedEntry.device.ownerName} ·{' '}
                    {familyById[selectedEntry.device.familyId]?.familyName ??
                      selectedEntry.device.familyId}
                  </p>
                </div>

                <div className="border-t border-[#E2E8F0] pt-3 space-y-2 font-mono tabular-nums">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Device ID</span>
                    <span className="text-[#0B162C] truncate">
                      {selectedEntry.device.deviceUniqueId}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Coordinates</span>
                    <span className="text-[#0B162C]">
                      {selectedEntry.latitude !== null && selectedEntry.longitude !== null
                        ? `${selectedEntry.latitude.toFixed(5)}, ${selectedEntry.longitude.toFixed(5)}`
                        : 'Unavailable'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">GPS Accuracy</span>
                    <span className="text-[#0B162C]">
                      {typeof selectedEntry.accuracyMeters === 'number'
                        ? `±${selectedEntry.accuracyMeters} m`
                        : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Power / Net</span>
                    <span className="text-[#0B162C]">
                      {selectedEntry.device.batteryPercent}% ·{' '}
                      {selectedEntry.device.networkConnected
                        ? selectedEntry.device.networkType
                        : 'Offline'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Last Sync</span>
                    <span className="text-[#0B162C]">
                      {formatFirestoreTimestamp(selectedEntry.locationUpdatedAt)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#475569]">
                Register a device to inspect its live coordinates and telemetry here.
              </p>
            )}
          </div>

          {selectedEntry &&
            selectedEntry.latitude !== null &&
            selectedEntry.longitude !== null && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E2E8F0]">
                <a
                  href={`https://www.google.com/maps?q=${selectedEntry.latitude},${selectedEntry.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#2979FF] text-white text-xs font-semibold hover:bg-[#1E63D6] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  Open in Google Maps
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
        </div>
      </section>

      {/* All Devices & Locations Table */}
      <section className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] overflow-hidden">
        <div className="p-5 border-b border-[#E2E8F0] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#0B162C]">
              All Registered Devices ({filteredDevices.length})
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              Click any device row to center the satellite map and inspect live telemetry.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search device, owner, family..."
                className="min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-[#CBD5E1] text-xs text-[#0B162C] focus:outline-none focus:border-[#2979FF] w-full sm:w-56"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-xl">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'gps', label: 'GPS Fix' },
                  { id: 'active', label: 'Active' },
                  { id: 'paused', label: 'Paused' },
                ] as { id: FleetFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    filter === tab.id
                      ? 'bg-white text-[#0B162C] shadow-sm'
                      : 'text-[#475569] hover:text-[#0B162C]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="p-6 text-xs text-[#475569]">Loading fleet devices...</div>
        ) : filteredDevices.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#475569]">
            No devices match your current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                  <th className="py-3 px-4 font-semibold">Device</th>
                  <th className="py-3 px-4 font-semibold">Family / Owner</th>
                  <th className="py-3 px-4 font-semibold">Location Coordinates</th>
                  <th className="py-3 px-4 font-semibold text-right">Battery</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Last Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredDevices.map((item) => {
                  const { device, latitude, longitude, locationUpdatedAt } = item;
                  const famName =
                    familyById[device.familyId]?.familyName ?? device.familyId;
                  const selected =
                    selectedEntry?.device.deviceUniqueId === device.deviceUniqueId;
                  const hasCoords = latitude !== null && longitude !== null;
                  return (
                    <tr
                      key={`${device.familyId}-${device.deviceUniqueId}`}
                      onClick={() => setSelectedDeviceId(device.deviceUniqueId)}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0B162C]">{device.deviceName}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">
                          {device.deviceUniqueId}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#0B162C]">{famName}</p>
                        <p className="text-[#475569]">{device.ownerName}</p>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {hasCoords ? (
                          <div className="flex items-center gap-2">
                            <span className="text-[#0B162C]">
                              {latitude.toFixed(5)}, {longitude.toFixed(5)}
                            </span>
                            <a
                              href={`https://www.google.com/maps?q=${latitude},${longitude}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="text-[#2979FF] hover:underline font-sans font-semibold inline-flex items-center gap-0.5"
                            >
                              Map
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        ) : (
                          <span className="text-[#64748B] font-sans">
                            {device.gpsEnabled ? 'Awaiting fix' : 'GPS off'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {device.batteryPercent}%{device.charging ? ' ⚡' : ''}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            device.monitoringEnabled ? 'text-[#059669]' : 'text-[#D97706]'
                          }`}
                        >
                          {device.monitoringEnabled
                            ? 'Active'
                            : device.monitoringConsentStatus}
                        </span>
                        <span className="text-[#64748B]">
                          {' '}
                          · {device.networkConnected ? device.networkType : 'Offline'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#475569] whitespace-nowrap">
                        {formatFirestoreTimestamp(locationUpdatedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Super Admin Access & Login Credentials Management */}
      <section className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-[#DCE9FF] text-[#2979FF] flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-[#0B162C]">
              Super Admin Login Credentials &amp; Role Access
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              GuardianX authenticates operators exclusively through verified Google Sign-In (Firebase OAuth) with server-side Firestore rule enforcement — no static passwords are stored in code.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2">
            <p className="font-semibold text-[#0B162C]">Bootstrapped Super Admin Login</p>
            <p className="text-[#475569]">
              Auth Method: <span className="font-semibold text-[#0B162C]">Google Sign-In (OAuth 2.0)</span>
            </p>
            <p className="text-[#475569]">
              Super Admin Email:{' '}
              <span className="font-mono font-semibold text-[#2979FF]">
                {BOOTSTRAPPED_SUPER_ADMIN_EMAIL}
              </span>
            </p>
            <p className="text-[#475569]">
              Password Policy: Managed by Google Account &amp; Firebase Auth (no hardcoded password).
            </p>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2">
            <p className="font-semibold text-[#0B162C]">Current Operator Session</p>
            <p className="text-[#475569]">
              Signed in as:{' '}
              <span className="font-mono text-[#0B162C]">
                {firebaseUser.email || 'Unknown'}
              </span>{' '}
              ({firebaseUser.emailVerified ? 'Verified' : 'Unverified'})
            </p>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[#475569] truncate">
                UID: {firebaseUser.uid}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyUid()}
                className="px-2.5 py-1 rounded-lg border border-[#CBD5E1] bg-white text-[#0B162C] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedUid ? <Check className="w-3.5 h-3.5 text-[#059669]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUid ? 'Copied' : 'Copy UID'}
              </button>
            </div>
          </div>
        </div>

        {/* Delegate Additional Super Admin */}
        <div className="border-t border-[#E2E8F0] pt-4 space-y-4">
          <h3 className="text-sm font-bold text-[#0B162C]">
            Delegate Super Admin Access by Firebase UID ({admins.length})
          </h3>

          <form
            onSubmit={handleGrantAdmin}
            className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-semibold text-[#475569] mb-1">
                Firebase User UID
              </label>
              <input
                type="text"
                required
                value={newAdminUid}
                onChange={(e) => setNewAdminUid(e.target.value)}
                placeholder="Paste operator Firebase UID"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#CBD5E1] text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#475569] mb-1">
                Operator Label
              </label>
              <input
                type="text"
                required
                value={newAdminLabel}
                onChange={(e) => setNewAdminLabel(e.target.value)}
                placeholder="e.g. Dispatch Lead"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#CBD5E1] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#475569] mb-1">
                Reference Email (Optional)
              </label>
              <input
                type="email"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="operator@imperialenterprise.co.ke"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#CBD5E1] text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={isSavingAdmin}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2979FF] text-white text-xs font-semibold hover:bg-[#1E63D6] disabled:opacity-60 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Grant Admin
            </button>
          </form>

          {admins.length > 0 && (
            <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden text-xs">
              {admins.map((admin) => (
                <div
                  key={admin.userId}
                  className="px-4 py-3 flex items-center justify-between gap-3 bg-[#F8FAFC]"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0B162C]">
                      {admin.label}
                      {admin.email ? ` · ${admin.email}` : ''}
                    </p>
                    <p className="font-mono text-[11px] text-[#64748B] truncate">
                      UID: {admin.userId}
                    </p>
                  </div>
                  {admin.userId !== firebaseUser.uid && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeAdmin(admin.userId)}
                      disabled={isSavingAdmin}
                      className="px-3 py-1.5 rounded-lg border border-[#FECACA] bg-white text-[#DC2626] font-semibold hover:bg-[#FEE2E2] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
