import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import { Timestamp } from 'firebase/firestore';
import { Crosshair, Layers, LocateFixed, MapPin, Satellite } from 'lucide-react';
import { formatFirestoreTimestamp } from '../types/guardian';
import { FreeSatelliteMap } from './FreeSatelliteMap';

export interface SatelliteMapPoint {
  id: string;
  deviceName: string;
  ownerName: string;
  familyName?: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  batteryPercent?: number;
  charging?: boolean;
  networkConnected?: boolean;
  networkType?: string;
  monitoringEnabled?: boolean;
  updatedAt?: Timestamp | null;
  isSelf?: boolean;
}

interface SatelliteLiveMapProps {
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

type SatelliteStyleMode = 'satellite' | 'hybrid';

const DEFAULT_FALLBACK_CENTER = { lat: -1.2921, lng: 36.8219 }; // Nairobi

const MapViewportController: React.FC<{
  points: SatelliteMapPoint[];
  selectedPointId: string | null;
  fitSequence: number;
  mode: 'self' | 'fleet';
}> = ({ points, selectedPointId, fitSequence, mode }) => {
  const map = useMap();
  const lastAutoKeyRef = useRef<string>('');
  const lastSelectedIdRef = useRef<string | null>(null);

  const pointsKey = useMemo(
    () =>
      points
        .map((p) => `${p.id}:${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`)
        .sort()
        .join('|'),
    [points]
  );

  // Fit bounds on initial points load, explicit recenter click, or self live coordinate move
  useEffect(() => {
    if (!map || points.length === 0) return;

    const triggerKey =
      mode === 'self'
        ? `${pointsKey}#${fitSequence}`
        : `${points.map((p) => p.id).sort().join(',')}#${fitSequence}`;

    if (lastAutoKeyRef.current === triggerKey) return;
    lastAutoKeyRef.current = triggerKey;

    if (points.length === 1) {
      const only = points[0];
      map.panTo({ lat: only.latitude, lng: only.longitude });
      const currentZoom = map.getZoom();
      if (typeof currentZoom !== 'number' || currentZoom < 15) {
        map.setZoom(17);
      }
      return;
    }

    const lats = points.map((p) => p.latitude);
    const lngs = points.map((p) => p.longitude);
    map.fitBounds(
      {
        north: Math.max(...lats),
        south: Math.min(...lats),
        east: Math.max(...lngs),
        west: Math.min(...lngs),
      },
      56
    );
  }, [map, points, pointsKey, fitSequence, mode]);

  // Pan smoothly when a user selects a specific device marker/row in fleet mode
  useEffect(() => {
    if (!map || mode !== 'fleet' || !selectedPointId) return;
    if (lastSelectedIdRef.current === selectedPointId) return;
    lastSelectedIdRef.current = selectedPointId;

    const target = points.find((p) => p.id === selectedPointId);
    if (!target) return;
    map.panTo({ lat: target.latitude, lng: target.longitude });
    const currentZoom = map.getZoom();
    if (typeof currentZoom === 'number' && currentZoom < 14) {
      map.setZoom(15);
    }
  }, [map, mode, points, selectedPointId]);

  return null;
};

const DeviceAdvancedMarker: React.FC<{
  point: SatelliteMapPoint;
  isSelected: boolean;
  isInfoOpen: boolean;
  onMarkerClick: (id: string) => void;
  onCloseInfo: () => void;
}> = ({ point, isSelected, isInfoOpen, onMarkerClick, onCloseInfo }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const background = point.isSelf
    ? '#2979FF'
    : point.monitoringEnabled === false
    ? '#F59E0B'
    : '#10B981';
  const borderColor = isSelected ? '#FFFFFF' : point.isSelf ? '#93C5FD' : '#065F46';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: point.latitude, lng: point.longitude }}
        title={`${point.deviceName} (${point.ownerName})`}
        onClick={() => onMarkerClick(point.id)}
      >
        <Pin
          background={background}
          borderColor={borderColor}
          glyphColor="#FFFFFF"
          scale={isSelected ? 1.25 : 1.05}
        />
      </AdvancedMarker>

      {isInfoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={270} onCloseClick={onCloseInfo}>
          <div className="text-[#0B162C] space-y-1.5 text-xs p-0.5 min-w-[200px]">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-sm text-[#0B162C] truncate">{point.deviceName}</p>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  point.monitoringEnabled === false
                    ? 'bg-[#FEF3C7] text-[#D97706]'
                    : 'bg-[#D1FAE5] text-[#059669]'
                }`}
              >
                {point.monitoringEnabled === false ? 'Paused' : 'Live'}
              </span>
            </div>
            <p className="text-[#475569]">
              Owner: <span className="font-semibold text-[#0B162C]">{point.ownerName}</span>
            </p>
            {point.familyName && (
              <p className="text-[#475569]">
                Family: <span className="font-semibold text-[#0B162C]">{point.familyName}</span>
              </p>
            )}
            <p className="font-mono text-[11px] text-[#334155] tabular-nums">
              {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}
              {typeof point.accuracyMeters === 'number' ? ` (±${point.accuracyMeters}m)` : ''}
            </p>
            {(typeof point.batteryPercent === 'number' || point.networkType) && (
              <p className="text-[11px] text-[#475569] font-mono tabular-nums">
                {typeof point.batteryPercent === 'number'
                  ? `Battery ${point.batteryPercent}%${point.charging ? ' ⚡' : ''}`
                  : ''}
                {point.networkType
                  ? ` · ${point.networkConnected === false ? 'Offline' : point.networkType}`
                  : ''}
              </p>
            )}
            {point.updatedAt && (
              <p className="text-[11px] text-[#64748B]">
                Updated: {formatFirestoreTimestamp(point.updatedAt)}
              </p>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const SatelliteLiveMap: React.FC<SatelliteLiveMapProps> = ({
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
  const [openInfoId, setOpenInfoId] = useState<string | null>(
    () => points[0]?.id ?? null
  );
  const [fitSequence, setFitSequence] = useState(0);

  const mapsApiKey =
    (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  const initialCenter = useMemo(() => {
    const first = points[0];
    if (first) {
      return { lat: first.latitude, lng: first.longitude };
    }
    return DEFAULT_FALLBACK_CENTER;
  }, [points]);

  const activeSelectedId = selectedPointId ?? openInfoId;

  const handleMarkerClick = (id: string) => {
    setOpenInfoId((prev) => (prev === id ? null : id));
    onSelectPoint?.(id);
  };

  if (!mapsApiKey) {
    return (
      <FreeSatelliteMap
        mode={mode}
        points={points}
        selectedPointId={selectedPointId}
        onSelectPoint={onSelectPoint}
        heightClass={heightClass}
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
        emptyActionLabel={emptyActionLabel}
        onEmptyAction={onEmptyAction}
        flush={flush}
      />
    );
  }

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
      {/* Map Style & Recenter Toolbar */}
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

      {/* Explicit Sized Container for Google Map (CF2) */}
      <div
        className={`w-full ${heightClass} ${
          flush ? 'border-t border-[#1E3A5F]' : 'rounded-xl border border-[#1E3A5F]'
        } overflow-hidden bg-[#0A1628]`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          mapTypeId={mapStyle}
          defaultCenter={initialCenter}
          defaultZoom={mode === 'self' ? 17 : 12}
          gestureHandling="greedy"
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl={true}
          zoomControl={true}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <MapViewportController
            points={points}
            selectedPointId={selectedPointId ?? null}
            fitSequence={fitSequence}
            mode={mode}
          />

          {points.map((point) => (
            <DeviceAdvancedMarker
              key={point.id}
              point={point}
              isSelected={activeSelectedId === point.id}
              isInfoOpen={openInfoId === point.id}
              onMarkerClick={handleMarkerClick}
              onCloseInfo={() => setOpenInfoId(null)}
            />
          ))}
        </GoogleMap>
      </div>
    </div>
  );
};
