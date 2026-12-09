import { getDb, type DeviceCredential } from '@/lib/db/database';

export const PLATFORM_API_BASE = 'https://artifex-platform-api-staging.sbn50088.workers.dev';

type BootstrapResponse = {
  device: { id: string; createdAt: number };
  accessToken: string;
};
type DeviceResponse = { device: { id: string; access: 'anonymous' } };

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${PLATFORM_API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
    cache: 'no-store',
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof body?.error === 'string' ? body.error : `Platform request failed (${response.status})`);
  }
  return body as T;
}

export async function getPlatformDevice(): Promise<DeviceCredential | undefined> {
  return getDb().deviceCredentials.get('platform-device');
}

export async function verifyPlatformDevice(credential: DeviceCredential): Promise<boolean> {
  try {
    const result = await apiRequest<DeviceResponse>('/v1/device', {
      headers: { Authorization: `Bearer ${credential.accessToken}` },
    });
    return result.device.id === credential.deviceId;
  } catch {
    return false;
  }
}

export async function connectPlatformDevice(): Promise<DeviceCredential> {
  const table = getDb().deviceCredentials;
  const existing = await table.get('platform-device');
  if (existing && await verifyPlatformDevice(existing)) return existing;
  if (existing) await table.delete('platform-device');

  const result = await apiRequest<BootstrapResponse>('/v1/device/bootstrap', {
    method: 'POST',
    body: '{}',
  });
  const credential: DeviceCredential = {
    id: 'platform-device',
    deviceId: result.device.id,
    accessToken: result.accessToken,
    apiBase: PLATFORM_API_BASE,
    createdAt: result.device.createdAt,
  };
  await table.put(credential);
  return credential;
}
