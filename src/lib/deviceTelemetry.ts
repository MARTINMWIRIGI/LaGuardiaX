import { DeviceTelemetrySnapshot, NetworkTransportType } from '../types/guardian';

const DEVICE_ID_STORAGE_KEY = 'guardianx_device_unique_id';

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      return existing;
    }
    const randomHex =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : Math.random().toString(16).slice(2, 18).padEnd(16, '0');
    const generated = `gx-${randomHex}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `gx-${Math.random().toString(16).slice(2, 18).padEnd(16, '0')}`;
  }
}

export function getDefaultDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Web Browser Device';
  const ua = navigator.userAgent;
  let browser = 'Browser';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) browser = 'Chrome';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browser = 'Safari';

  let os = 'Web';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} on ${os}`.slice(0, 60);
}

interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<{
    level: number;
    charging: boolean;
  }>;
  connection?: {
    type?: string;
    effectiveType?: string;
  };
}

export function captureCurrentCoordinates(): Promise<{
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
} | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          resolve(null);
          return;
        }
        const acc = Number.isFinite(pos.coords.accuracy)
          ? Math.max(0, Math.min(100000, Math.round(pos.coords.accuracy)))
          : null;
        resolve({
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
          accuracyMeters: acc,
        });
      },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 }
    );
  });
}

export async function readDeviceTelemetrySnapshot(): Promise<DeviceTelemetrySnapshot> {
  const nav = (typeof navigator !== 'undefined' ? navigator : undefined) as
    | NavigatorWithBattery
    | undefined;

  let locationPermissionGranted = false;
  let gpsEnabled = false;
  if (nav && 'permissions' in nav && typeof nav.permissions?.query === 'function') {
    try {
      const perm = await nav.permissions.query({ name: 'geolocation' });
      locationPermissionGranted = perm.state === 'granted';
      gpsEnabled = perm.state === 'granted' && 'geolocation' in nav;
    } catch {
      locationPermissionGranted = false;
      gpsEnabled = Boolean(nav && 'geolocation' in nav);
    }
  } else if (nav && 'geolocation' in nav) {
    gpsEnabled = true;
  }

  let latitude: number | null = null;
  let longitude: number | null = null;
  let accuracyMeters: number | null = null;
  if (locationPermissionGranted) {
    const coords = await captureCurrentCoordinates();
    if (coords) {
      latitude = coords.latitude;
      longitude = coords.longitude;
      accuracyMeters = coords.accuracyMeters;
      gpsEnabled = true;
    }
  }

  let batteryPercent = 100;
  let charging = true;
  if (nav && typeof nav.getBattery === 'function') {
    try {
      const battery = await nav.getBattery();
      batteryPercent = Math.max(0, Math.min(100, Math.round(battery.level * 100)));
      charging = Boolean(battery.charging);
    } catch {
      // Fallback when Battery API is restricted
    }
  }

  const networkConnected = nav ? Boolean(nav.onLine) : true;
  let networkType: NetworkTransportType = 'NONE';
  if (networkConnected) {
    const connType = nav?.connection?.type?.toLowerCase() ?? '';
    const effective = nav?.connection?.effectiveType?.toLowerCase() ?? '';
    if (connType === 'wifi') networkType = 'WIFI';
    else if (connType === 'cellular' || /2g|3g|4g|5g/.test(effective)) networkType = 'CELLULAR';
    else if (connType === 'ethernet') networkType = 'ETHERNET';
    else networkType = 'WIFI';
  }

  return {
    locationPermissionGranted,
    gpsEnabled,
    latitude,
    longitude,
    accuracyMeters,
    batteryPercent,
    charging,
    networkConnected,
    networkType,
  };
}

export async function requestBrowserGeolocationPermission(): Promise<boolean> {
  const coords = await captureCurrentCoordinates();
  return coords !== null;
}

export function distanceMetersBetween(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function watchBrowserCoordinates(
  onUpdate: (coords: {
    latitude: number;
    longitude: number;
    accuracyMeters: number | null;
  }) => void
): () => void {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return () => {};
  }
  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const acc = Number.isFinite(pos.coords.accuracy)
        ? Math.max(0, Math.min(100000, Math.round(pos.coords.accuracy)))
        : null;
      onUpdate({
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        accuracyMeters: acc,
      });
    },
    () => {
      // Permission denied or sensor unavailable; leave snapshot intact
    },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
  );

  return () => {
    try {
      navigator.geolocation.clearWatch(watchId);
    } catch {
      // Ignore clearWatch errors
    }
  };
}
