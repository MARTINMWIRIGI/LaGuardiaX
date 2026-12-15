import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Layers, MapPin, LocateFixed, Satellite } from 'lucide-react';
import { formatFirestoreTimestamp } from '../types/guardian';
import type { SatelliteMapPoint } from './SatelliteLiveMap';

type SatelliteStyleMode = 'satellite' | 'hybrid';

interface FreeSatelliteMapProps {
  mode: 'self' | 'fleet';
  points: SatelliteMapPoint[];
  selectedPointId?: string | null;
  onSelectPoint?: (id: string | null) => void;
  heightClass?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  flush?: boolean;
}

const DEFAULT_FALLBACK_CENTER: [number, number] = [-1.2921, 36.8219];

function createSafePinIcon(point: SatelliteMapPoint, isSelected: boolean): L.DivIcon {
  const fill = point.isSelf
    ? '#2979FF'
    : point.monitoringEnabled === false
    ? '#F59E0B'
    : '#10B981';
  const stroke = isSelected ? '#FFFFFF' : point.isSelf ? '#93C5FD' : '#065F46';
  const width = isSelected ? 34 : 28;
  const height = isSelected ? 44 : 36;

  return L.divIcon({
    className: 'guardianx-leaflet-pin',
    iconSize: [width, height],
    iconAnchor: [width / 2, height],
    popupAnchor: [0, -height + 4],
    html: `<svg width="${width}" height="${height}" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 3px 6px rgba(0,0,0,0.45));"><path d="M14 1C6.82 1 1 6.82 1 14C1 23.25 14 35 14 35C14 35 27 23.25 27 14C27 6.82 21.18 1 14 1Z" fill="${fill}" stroke="${stroke}" stroke-width="2"/><circle cx="14" cy="14" r="5" fill="#FFFFFF"/></svg>`,
  });
}

function buildSafePopupElement(point: SatelliteMapPoint): HTMLElement {
  const root = document.createElement('div');
  root.style.color = '#0B162C';
  root.style.minWidth = '195px';
  root.style.fontFamily = 'Plus Jakarta Sans, system-ui, sans-serif';
  root.style.fontSize = '12px';
  root.style.lineHeight = '1.45';

  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.alignItems = 'center';
  header.style.justifyContent = 'space-between';
  header.style.gap = '8px';
  header.style.marginBottom = '4px';

  const title = document.createElement('strong');
  title.style.fontSize = '13px';
  title.style.color = '#0B162C';
  title.textContent = point.deviceName;

  const badge = document.createElement('span');
  badge.style.padding = '1px 6px';
  badge.style.borderRadius = '4px';
  badge.style.fontSize = '10px';
  badge.style.fontWeight = '700';
  if (point.monitoringEnabled === false) {
    badge.style.background = '#FEF3C7';
    badge.style.color = '#D97706';
    badge.textContent = 'Paused';
  } else {
    badge.style.background = '#D1FAE5';
    badge.style.color = '#059669';
    badge.textContent = 'Live';
  }

  header.append(title, badge);
  root.appendChild(header);

  const ownerRow = document.createElement('div');
  ownerRow.style.color = '#475569';
  ownerRow.textContent = `Owner: ${point.ownerName}`;
  root.appendChild(ownerRow);

  if (point.familyName) {
    const familyRow = document.createElement('div');
    familyRow.style.color = '#475569';
    familyRow.textContent = `Family: ${point.familyName}`;
    root.appendChild(familyRow);
  }

  const coordsRow = document.createElement('div');
  coordsRow.style.fontFamily = 'ui-monospace, SFMono-Regular, monospace';
  coordsRow.style.fontSize = '11px';
  coordsRow.style.color = '#334155';
  coordsRow.style.marginTop = '3px';
  coordsRow.textContent =
    `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}` +
    (typeof point.accuracyMeters === 'number' ? ` (±${point.accuracyMeters}m)` : '');
  root.appendChild(coordsRow);

  if (typeof point.batteryPercent === 'number' || point.networkType) {
    const hwRow = document.createElement('div');
    hwRow.style.fontFamily = 'ui-monospace, SFMono-Regular, monospace';
    hwRow.style.fontSize = '11px';
    hwRow.style.color = '#475569';
    const batteryPart =
      typeof point.batteryPercent === 'number'
        ? `Battery ${point.batteryPercent}%${point.charging ? ' ⚡' : ''}`
        : '';
    const netPart = point.networkType
      ? `${batteryPart ? ' · ' : ''}${point.networkConnected === false ? 'Offline' : point.networkType}`
      : '';
    hwRow.textContent = `${batteryPart}${netPart}`;
    root.appendChild(hwRow);
  }

  if (point.updatedAt) {
    const updatedRow = document.createElement('div');
    updatedRow.style.fontSize = '11px';
    updatedRow.style.color = '#64748B';
    updatedRow.style.marginTop = '2px';
    updatedRow.textContent = `Updated: ${formatFirestoreTimestamp(point.updatedAt)}`;
    root.appendChild(updatedRow);
  }

  return root;
}

export const FreeSatelliteMap: React.FC<FreeSatelliteMapProps> = ({
  mode,
  points,
  selectedPointId = null,
  onSelectPoint,
  heightClass = 'h-[360px]',
  emptyTitle = 'No live GPS fix available yet',
  emptyDescription = 'Grant browser location permission to view live satellite coordinates.',
  emptyActionLabel,
  onEmptyAction,
  flush = false,
}) => {
  const [mapStyle, setMapStyle] = useState<SatelliteStyleMode>('satellite');
  const [openInfoId, setOpenInfoId] = useState<string | null>(() => points[0]?.id ?? null);
  const [fitSequence, setFitSequence] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const labelLayersRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markerByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const lastAutoKeyRef = useRef<string>('');
  const lastSelectedIdRef = useRef<string | null>(null);
  const onSelectPointRef = useRef(onSelectPoint);
  onSelectPointRef.current = onSelectPoint;

  const pointsKey = useMemo(
    () =>
      points
        .map((p) => `${p.id}:${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`)
        .sort()
        .join('|'),
    [points]
  );

  const activeSelectedId = selectedPointId ?? openInfoId;

  // Initialize Leaflet map instance when points become available
  useEffect(() => {
    const container = containerRef.current;
    if (!container || points.length === 0) return;

    const first = points[0];
    const map = L.map(container, {
      center: first ? [first.latitude, first.longitude] : DEFAULT_FALLBACK_CENTER,
      zoom: mode === 'self' ? 17 : 12,
      zoomControl: true,
      attributionControl: true,
    });

    // Free Esri World Imagery satellite base tiles (zero API key required)
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      }
    ).addTo(map);

    const labelGroup = L.layerGroup();
    const markersGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    labelLayersRef.current = labelGroup;
    markersLayerRef.current = markersGroup;
    lastAutoKeyRef.current = '';

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    resizeObserver?.observe(container);

    return () => {
      resizeObserver?.disconnect();
      markerByIdRef.current.clear();
      map.remove();
      mapRef.current = null;
      labelLayersRef.current = null;
      markersLayerRef.current = null;
    };
    // Intentionally initialize once while points.length > 0
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points.length > 0, mode]);

  // Toggle optional free road & place labels overlay for "Satellite + Labels"
  useEffect(() => {
    const map = mapRef.current;
    const labelGroup = labelLayersRef.current;
    if (!map || !labelGroup) return;

    labelGroup.clearLayers();
    if (mapStyle === 'hybrid') {
      L.tileLayer(
        'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.85 }
      ).addTo(labelGroup);
      L.tileLayer(
        'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, opacity: 0.95 }
      ).addTo(labelGroup);
      if (!map.hasLayer(labelGroup)) {
        labelGroup.addTo(map);
      }
    } else if (map.hasLayer(labelGroup)) {
      map.removeLayer(labelGroup);
    }
  }, [mapStyle, points.length]);

  // Render/update device markers
  useEffect(() => {
    const markersGroup = markersLayerRef.current;
    if (!markersGroup) return;

    markersGroup.clearLayers();
    markerByIdRef.current.clear();

    points.forEach((point) => {
      const isSelected = activeSelectedId === point.id;
      const marker = L.marker([point.latitude, point.longitude], {
        icon: createSafePinIcon(point, isSelected),
        title: `${point.deviceName} (${point.ownerName})`,
      });

      marker.bindPopup(buildSafePopupElement(point), { maxWidth: 270 });
      marker.on('click', () => {
        setOpenInfoId(point.id);
        onSelectPointRef.current?.(point.id);
      });

      marker.addTo(markersGroup);
      markerByIdRef.current.set(point.id, marker);
    });
  }, [points, activeSelectedId]);

  // Fit bounds on initial load, recenter tap, or self coordinate changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || points.length === 0) return;

    const triggerKey =
      mode === 'self'
        ? `${pointsKey}#${fitSequence}`
        : `${points.map((p) => p.id).sort().join(',')}#${fitSequence}`;

    if (lastAutoKeyRef.current === triggerKey) return;
    lastAutoKeyRef.current = triggerKey;

    if (points.length === 1) {
      const only = points[0];
      const currentZoom = map.getZoom();
      map.setView([only.latitude, only.longitude], currentZoom < 15 ? 17 : currentZoom, {
        animate: true,
      });
      return;
    }

    const bounds = L.latLngBounds(points.map((p) => [p.latitude, p.longitude] as [number, number]));
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 17 });
  }, [mode, points, pointsKey, fitSequence]);

  // Pan smoothly and open popup when selecting a fleet device row
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== 'fleet' || !selectedPointId) return;
    if (lastSelectedIdRef.current === selectedPointId) return;
    lastSelectedIdRef.current = selectedPointId;

    const target = points.find((p) => p.id === selectedPointId);
    if (!target) return;

    const targetZoom = map.getZoom() < 14 ? 15 : map.getZoom();
    map.setView([target.latitude, target.longitude], targetZoom, { animate: true });
    markerByIdRef.current.get(selectedPointId)?.openPopup();
  }, [mode, points, selectedPointId]);

  if (points.length === 0) {
    return (
      <div
        className={`w-full ${heightClass} ${
          flush ? 'border-t border-[#1E3A5F]' : 'rounded-xl border border-[#1E3A5F]'
        } bg-[#0A1628] flex flex-col items-center justify-center p-6 text-center space-y-3`}
      >
        <div className="w-11 h-11 rounded-full bg-[#162C4D] text-[#5393FF] flex items-center justify-center">
          <MapPin className="w-5 h-5" />
        </div>
        <div className="space-y-1 max-w-md">
          <p className="text-sm font-semibold text-white">{emptyTitle}</p>
          <p className="text-xs text-white/70">{emptyDescription}</p>
        </div>
        {emptyActionLabel && onEmptyAction && (
          <button
            type="button"
            onClick={onEmptyAction}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2979FF] text-white text-xs font-semibold hover:bg-[#1E63D6] inline-flex items-center gap-2 cursor-pointer"
          >
            <LocateFixed className="w-4 h-4" />
            {emptyActionLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="w-full space-y-2.5">
      <div
        className={`w-full flex flex-wrap items-center justify-between gap-2 ${
          flush ? 'px-5' : ''
        }`}
      >
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0A1628] border border-[#1E3A5F]">
          <button
            type="button"
            onClick={() => setMapStyle('satellite')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mapStyle === 'satellite'
                ? 'bg-[#2979FF] text-white'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <Satellite className="w-3.5 h-3.5" />
            Satellite
          </button>
          <button
            type="button"
            onClick={() => setMapStyle('hybrid')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              mapStyle === 'hybrid'
                ? 'bg-[#2979FF] text-white'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Satellite + Labels
          </button>
        </div>

        <button
          type="button"
          onClick={() => setFitSequence((n) => n + 1)}
          className="px-3 py-1.5 rounded-xl bg-[#0A1628] border border-[#1E3A5F] text-white text-xs font-semibold hover:bg-[#162C4D] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Crosshair className="w-3.5 h-3.5 text-[#5393FF]" />
          {mode === 'self' ? 'Center on Me' : `Fit All (${points.length})`}
        </button>
      </div>

      <div
        ref={containerRef}
        className={`w-full ${heightClass} ${
          flush ? 'border-t border-[#1E3A5F]' : 'rounded-xl border border-[#1E3A5F]'
        } overflow-hidden bg-[#0A1628] relative z-0`}
      />
    </div>
  );
};
