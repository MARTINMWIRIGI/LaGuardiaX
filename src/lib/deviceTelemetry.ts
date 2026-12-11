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
    batteryPercent,
    charging,
    networkConnected,
    networkType,
  };
}

export function requestBrowserGeolocationPermission(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => resolve(true),
      () => resolve(false),
      { enableHighAccuracy: true, timeout: 6000 }
    );
  });
}
