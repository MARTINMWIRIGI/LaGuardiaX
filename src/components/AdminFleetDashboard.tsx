import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  fetchAllFleetData,
  grantSuperAdmin,
  revokeSuperAdmin,
} from '../services/guardianService';
import {
  FamilyDevice,
  FamilyGroup,
  formatFirestoreTimestamp,
  SuperAdminRecord,
} from '../types/guardian';

interface AdminFleetDashboardProps {
  firebaseUser: User;
  onShowToastMessage: (message: string) => void;
}

type FleetFilter = 'all' | 'gps' | 'active' | 'paused';

function hasValidCoords(
  device: FamilyDevice
): device is FamilyDevice & { latitude: number; longitude: number } {
  return (
    typeof device.latitude === 'number' &&
    typeof device.longitude === 'number' &&
    Number.isFinite(device.latitude) &&
    Number.isFinite(device.longitude)
  );
}

export const AdminFleetDashboard: React.FC<AdminFleetDashboardProps> = ({
  firebaseUser,
  onShowToastMessage,
}) => {
  const [families, setFamilies] = useState<FamilyGroup[]>([]);
  const [devices, setDevices] = useState<FamilyDevice[]>([]);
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
  }, [loadFleet]);

  const familyNameById = useMemo(() => {
    const map = new Map<string, FamilyGroup>();
    for (const fam of families) {
      map.set(fam.id, fam);
    }
    return map;
  }, [families]);

  const pinnedDevices = useMemo(() => devices.filter(hasValidCoords), [devices]);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((device) => {
      if (filter === 'gps' && !hasValidCoords(device)) return false;
      if (filter === 'active' && !device.monitoringEnabled) return false;
      if (filter === 'paused' && device.monitoringEnabled && device.networkConnected) {
        return false;
      }

      if (!q) return true;
      const famName = familyNameById.get(device.familyId)?.familyName ?? '';
      const coordStr = hasValidCoords(device)
        ? `${device.latitude.toFixed(5)}, ${device.longitude.toFixed(5)}`
        : '';
      return (
        device.deviceName.toLowerCase().includes(q) ||
        device.deviceUniqueId.toLowerCase().includes(q) ||
        device.ownerName.toLowerCase().includes(q) ||
        famName.toLowerCase().includes(q) ||
        coordStr.includes(q)
      );
    });
  }, [devices, filter, searchQuery, familyNameById]);

  const selectedDevice = useMemo(() => {
    if (selectedDeviceId) {
      const found = devices.find((d) => d.deviceUniqueId === selectedDeviceId);
      if (found) return found;
    }
    return pinnedDevices[0] ?? devices[0] ?? null;
  }, [devices, pinnedDevices, selectedDeviceId]);

  const plotProjection = useMemo(() => {
    if (pinnedDevices.length === 0) return null;
    const lats = pinnedDevices.map((d) => d.latitude);
    const lngs = pinnedDevices.map((d) => d.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const latSpan = Math.max(0.02, maxLat - minLat);
    const lngSpan = Math.max(0.02, maxLng - minLng);
    const padLat = latSpan * 0.25;
    const padLng = lngSpan * 0.25;

    const boundMinLat = minLat - padLat;
    const boundMaxLat = maxLat + padLat;
    const boundMinLng = minLng - padLng;
    const boundMaxLng = maxLng + padLng;

    const points = pinnedDevices.map((device) => {
      const x =
        ((device.longitude - boundMinLng) / (boundMaxLng - boundMinLng)) * 520 + 40;
      const y =
        280 - ((device.latitude - boundMinLat) / (boundMaxLat - boundMinLat)) * 220;
      return { device, x, y };
    });

    return {
      points,
      boundMinLat,
      boundMaxLat,
      boundMinLng,
      boundMaxLng,
    };
  }, [pinnedDevices]);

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
    const rows = filteredDevices.map((d) => [
      `"${d.deviceName.replace(/"/g, '""')}"`,
      d.deviceUniqueId,
      `"${(familyNameById.get(d.familyId)?.familyName ?? d.familyId).replace(/"/g, '""')}"`,
      `"${d.ownerName.replace(/"/g, '""')}"`,
      d.monitoringEnabled ? 'Active' : d.monitoringConsentStatus,
      hasValidCoords(d) ? d.latitude.toFixed(6) : '',
      hasValidCoords(d) ? d.longitude.toFixed(6) : '',
      typeof d.accuracyMeters === 'number' ? String(d.accuracyMeters) : '',
      String(d.batteryPercent),
      d.networkConnected ? d.networkType : 'Offline',
      `"${formatFirestoreTimestamp(d.updatedAt).replace(/"/g, '""')}"`,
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

  const activeMonitoringCount = devices.filter((d) => d.monitoringEnabled).length;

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
            {devices.length}
          </p>
        </div>
        <div className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-4 space-y-1">
          <p className="text-xs font-semibold text-[#475569]">Live GPS Coordinates</p>
          <p className="font-mono text-2xl font-bold tabular-nums text-[#2979FF]">
            {pinnedDevices.length}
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

      {/* Coordinate Radar Plot + Selected Device Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="lg:col-span-2 rounded-2xl bg-[#10223D] border border-[#1E3A5F] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Device Coordinate Plot
              </h2>
              <p className="text-xs text-white/70 mt-0.5">
                Relative geographic plot of consented devices with active GPS coordinates.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#5393FF]">
              {pinnedDevices.length} Pinned
            </span>
          </div>

          {plotProjection ? (
            <div className="w-full rounded-xl bg-[#0A1628] border border-[#1E3A5F] overflow-hidden">
              <svg
                viewBox="0 0 600 320"
                className="w-full h-64 sm:h-72 block"
                role="img"
                aria-label="Geographic scatter plot of tracked GuardianX devices"
              >
                {/* Gridlines */}
                {[60, 120, 180, 240].map((y) => (
                  <line
                    key={`h-${y}`}
                    x1="40"
                    y1={y}
                    x2="560"
                    y2={y}
                    stroke="#1E3A5F"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                  />
                ))}
                {[120, 220, 320, 420, 520].map((x) => (
                  <line
                    key={`v-${x}`}
                    x1={x}
                    y1="30"
                    x2={x}
                    y2="290"
                    stroke="#1E3A5F"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                  />
                ))}

                {/* Coordinate Bounds Labels */}
                <text x="44" y="22" fill="#94A3B8" fontSize="10" fontFamily="monospace">
                  Lat {plotProjection.boundMaxLat.toFixed(4)}
                </text>
                <text x="44" y="308" fill="#94A3B8" fontSize="10" fontFamily="monospace">
                  Lat {plotProjection.boundMinLat.toFixed(4)} · Lng {plotProjection.boundMinLng.toFixed(4)} → {plotProjection.boundMaxLng.toFixed(4)}
                </text>

                {plotProjection.points.map(({ device, x, y }) => {
                  const isSelected = selectedDevice?.deviceUniqueId === device.deviceUniqueId;
                  const pinColor = device.monitoringEnabled ? '#10B981' : '#F59E0B';
                  return (
                    <g
                      key={device.deviceUniqueId}
                      className="cursor-pointer"
                      onClick={() => setSelectedDeviceId(device.deviceUniqueId)}
                    >
                      {isSelected && (
                        <circle
                          cx={x}
                          cy={y}
                          r="16"
                          fill="none"
                          stroke="#5393FF"
                          strokeWidth="2"
                        />
                      )}
                      <circle
                        cx={x}
                        cy={y}
                        r={isSelected ? 8 : 6}
                        fill={pinColor}
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                      <text
                        x={x + 11}
                        y={y + 4}
                        fill="#FFFFFF"
                        fontSize="11"
                        fontWeight={isSelected ? '700' : '500'}
                      >
                        {device.deviceName.slice(0, 20)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          ) : (
            <div className="rounded-xl bg-[#0A1628] border border-[#1E3A5F] p-8 text-center space-y-2">
              <MapPin className="w-7 h-7 text-[#5393FF] mx-auto" />
              <p className="text-sm font-semibold text-white">
                No GPS coordinates published yet
              </p>
              <p className="text-xs text-white/70 max-w-md mx-auto">
                Devices appear on the coordinate plot once a signed-in user grants browser geolocation permission and enables monitoring on their registered device.
              </p>
            </div>
          )}
        </div>

        {/* Selected Device Inspector */}
        <div className="rounded-2xl bg-white text-[#0B162C] border border-[#D5E1F0] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#0B162C]">
                Selected Device
              </h2>
              {selectedDevice && (
                <span
                  className={`text-xs font-bold ${
                    selectedDevice.monitoringEnabled ? 'text-[#059669]' : 'text-[#D97706]'
                  }`}
                >
                  {selectedDevice.monitoringEnabled ? 'Active' : selectedDevice.monitoringConsentStatus}
                </span>
              )}
            </div>

            {selectedDevice ? (
              <div className="space-y-3 text-xs">
                <div>
                  <p className="text-sm font-bold text-[#0B162C]">
                    {selectedDevice.deviceName}
                  </p>
                  <p className="text-[#475569] mt-0.5">
                    {selectedDevice.ownerName} ·{' '}
                    {familyNameById.get(selectedDevice.familyId)?.familyName ??
                      selectedDevice.familyId}
                  </p>
                </div>

                <div className="border-t border-[#E2E8F0] pt-3 space-y-2 font-mono tabular-nums">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Device ID</span>
                    <span className="text-[#0B162C] truncate">{selectedDevice.deviceUniqueId}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Coordinates</span>
                    <span className="text-[#0B162C]">
                      {hasValidCoords(selectedDevice)
                        ? `${selectedDevice.latitude.toFixed(5)}, ${selectedDevice.longitude.toFixed(5)}`
                        : 'Unavailable'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">GPS Accuracy</span>
                    <span className="text-[#0B162C]">
                      {typeof selectedDevice.accuracyMeters === 'number'
                        ? `±${selectedDevice.accuracyMeters} m`
                        : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Power / Net</span>
                    <span className="text-[#0B162C]">
                      {selectedDevice.batteryPercent}% ·{' '}
                      {selectedDevice.networkConnected ? selectedDevice.networkType : 'Offline'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#64748B]">Last Sync</span>
                    <span className="text-[#0B162C]">
                      {formatFirestoreTimestamp(selectedDevice.updatedAt)}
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

          {selectedDevice && hasValidCoords(selectedDevice) && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E2E8F0]">
              <a
                href={`https://www.google.com/maps?q=${selectedDevice.latitude},${selectedDevice.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#2979FF] text-white text-xs font-semibold hover:bg-[#1E63D6] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                Google Maps
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={`https://www.openstreetmap.org/?mlat=${selectedDevice.latitude}&mlon=${selectedDevice.longitude}#map=16/${selectedDevice.latitude}/${selectedDevice.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-[#D5E1F0] text-[#0B162C] text-xs font-semibold hover:bg-[#F3F7FC] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                OpenStreetMap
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
              Click any device row to highlight its position and open external map coordinates.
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
                {filteredDevices.map((device) => {
                  const famName =
                    familyNameById.get(device.familyId)?.familyName ?? device.familyId;
                  const selected =
                    selectedDevice?.deviceUniqueId === device.deviceUniqueId;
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
                        {hasValidCoords(device) ? (
                          <div className="flex items-center gap-2">
                            <span className="text-[#0B162C]">
                              {device.latitude.toFixed(5)}, {device.longitude.toFixed(5)}
                            </span>
                            <a
                              href={`https://www.google.com/maps?q=${device.latitude},${device.longitude}`}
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
                        {formatFirestoreTimestamp(device.updatedAt)}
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
