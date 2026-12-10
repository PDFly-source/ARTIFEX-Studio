import { getDb, type DeviceCredential } from '@/lib/db/database';
export type { DeviceCredential } from '@/lib/db/database';

export const PLATFORM_API_BASE = 'https://artifex-platform-api.sbn50088.workers.dev';

export interface PlatformProject {
  id: string;
  title: string;
  description: string | null;
  project_kind?: 'user' | 'buyer_copy';
  status: 'active' | 'archived' | 'deleted';
  created_at?: number;
  updated_at?: number;
  public_url?: string | null;
  publication_status?: 'published' | 'unpublished' | null;
}
type BootstrapResponse = { device: { id: string; createdAt: number }; accessToken: string };
type DeviceResponse = { device: { id: string; access: 'anonymous' } };
type ProjectsResponse = { projects: PlatformProject[] };
type ProjectResponse = { project: PlatformProject };
export interface PlatformPublication {
  id: string;
  slug: string;
  url: string;
  revisionId: string;
  status: 'published';
}
async function requirePlatformCredential(): Promise<DeviceCredential> {
  const credential = await getPlatformDevice();
  if (!credential || !(await verifyPlatformDevice(credential))) {
    throw new Error('Connect this device before managing cloud projects.');
  }
  return credential;
}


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

function auth(credential: DeviceCredential): HeadersInit {
  return { Authorization: `Bearer ${credential.accessToken}` };
}

export async function getPlatformDevice(): Promise<DeviceCredential | undefined> {
  return getDb().deviceCredentials.get('platform-device');
}

export async function restorePlatformDevice(credential: DeviceCredential): Promise<DeviceCredential> {
  if (credential.id !== 'platform-device' || credential.apiBase !== PLATFORM_API_BASE ||
      !/^artx_dev_[A-Za-z0-9_-]{40,80}$/.test(credential.accessToken) || !credential.deviceId) {
    throw new Error('Invalid ARTIFEX device recovery file.');
  }
  if (!(await verifyPlatformDevice(credential))) throw new Error('This device recovery key is invalid or has been revoked.');
  await getDb().deviceCredentials.put(credential);
  return credential;
}

export async function verifyPlatformDevice(credential: DeviceCredential): Promise<boolean> {
  try {
    const result = await apiRequest<DeviceResponse>('/v1/device', { headers: auth(credential) });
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

export async function revokePlatformDevice(): Promise<void> {
  const credential = await getPlatformDevice();
  if (!credential) return;
  await apiRequest<{ ok: boolean; revoked: boolean }>('/v1/device', {
    method: 'DELETE',
    headers: auth(credential),
  });
  await getDb().deviceCredentials.delete('platform-device');
}

export async function listPlatformProjects(): Promise<PlatformProject[]> {
  const credential = await getPlatformDevice();
  if (!credential || !(await verifyPlatformDevice(credential))) throw new Error('Connect this device before managing cloud projects.');
  const result = await apiRequest<ProjectsResponse>('/v1/projects', { headers: auth(credential) });
  return result.projects;
}

export async function createPlatformProject(input: { title: string; description?: string }): Promise<PlatformProject> {
  const credential = await getPlatformDevice();
  if (!credential || !(await verifyPlatformDevice(credential))) throw new Error('Connect this device before creating a cloud project.');
  const result = await apiRequest<ProjectResponse>('/v1/projects', {
    method: 'POST',
    headers: auth(credential),
    body: JSON.stringify(input),
  });
  return result.project;
}

export async function updatePlatformProject(id: string, patch: { title?: string; description?: string | null }): Promise<PlatformProject> {
  const credential = await getPlatformDevice();
  if (!credential || !(await verifyPlatformDevice(credential))) throw new Error('Connect this device before updating a cloud project.');
  const result = await apiRequest<ProjectResponse>(`/v1/projects/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: auth(credential),
    body: JSON.stringify(patch),
  });
  return result.project;
}

export async function deletePlatformProject(id: string): Promise<void> {
  const credential = await getPlatformDevice();
  if (!credential || !(await verifyPlatformDevice(credential))) throw new Error('Connect this device before deleting a cloud project.');
  await apiRequest<{ ok: boolean }>(`/v1/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: auth(credential),
  });
}

export async function uploadPlatformProjectSource(
  projectId: string,
  files: Record<string, { content: string; encoding: 'utf8' | 'base64' }>,
): Promise<{ revision: { id: string; revisionNumber: number; sha256: string; totalBytes: number; fileCount: number } }> {
  const credential = await requirePlatformCredential();
  return apiRequest(`/v1/projects/${encodeURIComponent(projectId)}/source`, {
    method: 'PUT',
    headers: auth(credential),
    body: JSON.stringify({ files }),
  });
}

export async function publishPlatformProject(projectId: string, slug?: string): Promise<PlatformPublication> {
  const credential = await requirePlatformCredential();
  const result = await apiRequest<{ publication: PlatformPublication }>(`/v1/projects/${encodeURIComponent(projectId)}/publish`, {
    method: 'POST',
    headers: auth(credential),
    body: JSON.stringify(slug ? { slug } : {}),
  });
  return result.publication;
}

export async function unpublishPlatformProject(projectId: string): Promise<void> {
  const credential = await requirePlatformCredential();
  await apiRequest<{ ok: boolean; status: string }>(`/v1/projects/${encodeURIComponent(projectId)}/publication`, {
    method: 'DELETE',
    headers: auth(credential),
  });
}

export interface StoreProduct {
  id: string; slug: string; title: string; summary: string | null; description: string | null;
  category: string | null; accessModel: 'free' | 'one_time' | 'subscription';
  priceMinor: number | null; currency: string; billingInterval: 'month' | 'year' | null;
  licenseText: string | null; version: number | null; changelog: string | null;
  checkoutAvailable: boolean;
}
export async function listStoreProducts(): Promise<StoreProduct[]> {
  const result = await apiRequest<{ products: StoreProduct[] }>('/v1/store/products');
  return result.products;
}
export async function claimStoreProduct(slug: string): Promise<void> {
  const credential = await requirePlatformCredential();
  await apiRequest('/v1/store/products/' + encodeURIComponent(slug) + '/claim', {
    method: 'POST', headers: auth(credential), body: '{}',
  });
}
export async function copyStoreProduct(slug: string): Promise<{ id: string; title: string }> {
  const credential = await requirePlatformCredential();
  // Free claims are idempotent; ensure entitlement exists before creating a buyer copy.
  await apiRequest('/v1/store/products/' + encodeURIComponent(slug) + '/claim', {
    method: 'POST', headers: auth(credential), body: '{}',
  });
  const result = await apiRequest<{ project: { id: string; title: string } }>('/v1/store/products/' + encodeURIComponent(slug) + '/copy', {
    method: 'POST', headers: auth(credential), body: '{}',
  });
  return result.project;
}
export async function downloadPlatformProjectSource(projectId: string): Promise<Record<string, { content: string; encoding: 'utf8' | 'base64' }>> {
  const credential = await requirePlatformCredential();
  const result = await apiRequest<{ files: Record<string, { content: string; encoding: 'utf8' | 'base64' }> }>(
    '/v1/projects/' + encodeURIComponent(projectId) + '/source',
    { headers: auth(credential) }
  );
  return result.files;
}
export async function createOwnerStoreProduct(
  ownerKey: string,
  input: { title: string; slug: string; summary?: string; description?: string; category?: string; accessModel: 'free' | 'one_time' | 'subscription'; priceMinor?: number; currency?: string; billingInterval?: 'month' | 'year'; licenseText?: string }
): Promise<{ id: string; slug: string; title: string; status: 'draft' }> {
  const result = await apiRequest<{ product: { id: string; slug: string; title: string; status: 'draft' } }>('/v1/owner/products', {
    method: 'POST', headers: { Authorization: 'Bearer ' + ownerKey }, body: JSON.stringify(input),
  });
  return result.product;
}
export async function uploadOwnerStoreProduct(
  ownerKey: string,
  productId: string,
  files: Record<string, { content: string; encoding: 'utf8' | 'base64' }>,
  changelog?: string
): Promise<void> {
  await apiRequest('/v1/owner/products/' + encodeURIComponent(productId) + '/source', {
    method: 'PUT', headers: { Authorization: 'Bearer ' + ownerKey }, body: JSON.stringify({ files, changelog }),
  });
}
export async function publishOwnerStoreProduct(ownerKey: string, productId: string): Promise<void> {
  await apiRequest('/v1/owner/products/' + encodeURIComponent(productId) + '/publish', {
    method: 'POST', headers: { Authorization: 'Bearer ' + ownerKey }, body: '{}',
  });
}
