'use client';

import { useCallback, useEffect, useState } from 'react';
import { Cloud, CloudOff, RefreshCw, ShieldCheck, Trash2, FolderPlus, FolderOpen } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/shared/ui';
import { getDb } from '@/lib/db/database';
import {
  connectPlatformDevice,
  createPlatformProject,
  deletePlatformProject,
  getPlatformDevice,
  listPlatformProjects,
  revokePlatformDevice,
  uploadPlatformProjectSource,
  publishPlatformProject,
  unpublishPlatformProject,
  verifyPlatformDevice,
  type PlatformProject,
} from '@/lib/platform/client';

type Status = 'checking' | 'not-connected' | 'connected' | 'offline' | 'connecting';

async function loadPlatformSnapshot(): Promise<{ status: Status; deviceId: string; projects: PlatformProject[] }> {
  try {
    const credential = await getPlatformDevice();
    if (!credential) return { status: 'not-connected', deviceId: '', projects: [] };
    const valid = await verifyPlatformDevice(credential);
    if (!valid) return { status: 'offline', deviceId: credential.deviceId, projects: [] };
    const projects = await listPlatformProjects();
    return { status: 'connected', deviceId: credential.deviceId, projects };
  } catch {
    return { status: 'offline', deviceId: '', projects: [] };
  }
}

export function PlatformDeviceCard() {
  const [status, setStatus] = useState<Status>('checking');
  const [deviceId, setDeviceId] = useState('');
  const [projects, setProjects] = useState<PlatformProject[]>([]);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [localArtifacts, setLocalArtifacts] = useState<Array<{ id: string; title: string; source: string }>>([]);
  const [selectedArtifactId, setSelectedArtifactId] = useState('');
  const [publishedUrls, setPublishedUrls] = useState<Record<string, string>>({});

  const refreshProjects = useCallback(async () => {
    const items = await listPlatformProjects();
    setProjects(items);
  }, []);

  const check = useCallback(async () => {
    const snapshot = await loadPlatformSnapshot();
    setDeviceId(snapshot.deviceId);
    setProjects(snapshot.projects);
    setStatus(snapshot.status);
  }, []);

  useEffect(() => {
    let active = true;
    void getDb().artifacts.toArray().then((items) => {
      if (active) setLocalArtifacts(items.map(({ id, title, source }) => ({ id, title, source })));
    }).catch(() => undefined);
    void loadPlatformSnapshot().then((snapshot) => {
      if (!active) return;
      setDeviceId(snapshot.deviceId);
      setProjects(snapshot.projects);
      setStatus(snapshot.status);
    });
    return () => { active = false; };
  }, []);

  const connect = async () => {
    setBusy(true);
    setStatus('connecting');
    try {
      const credential = await connectPlatformDevice();
      setDeviceId(credential.deviceId);
      setStatus('connected');
      await refreshProjects();
      toast.success('This device is connected to ARTIFEX Platform.');
    } catch (error) {
      setStatus('not-connected');
      toast.error(error instanceof Error ? error.message : 'Could not connect this device.');
    } finally {
      setBusy(false);
    }
  };

  const createProject = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    setBusy(true);
    try {
      await createPlatformProject({ title: cleanTitle });
      setTitle('');
      await refreshProjects();
      toast.success('Cloud project metadata created.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create project.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setPublishedUrls(Object.fromEntries(projects.filter((project) => project.public_url && project.publication_status === 'published').map((project) => [project.id, project.public_url as string])));
  }, [projects]);

  const publishSelectedArtifact = async () => {
    const artifact = localArtifacts.find((item) => item.id === selectedArtifactId);
    if (!artifact) return;
    setBusy(true);
    try {
      const project = await createPlatformProject({ title: artifact.title, description: 'Published from ARTIFEX Studio local project.' });
      await uploadPlatformProjectSource(project.id, artifact.source);
      const publication = await publishPlatformProject(project.id);
      setPublishedUrls((current) => ({ ...current, [project.id]: publication.url }));
      await refreshProjects();
      toast.success('Project published. Your public URL is ready.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not publish project.'); }
    finally { setBusy(false); }
  };

  const unpublish = async (projectId: string) => {
    setBusy(true);
    try {
      await unpublishPlatformProject(projectId);
      setPublishedUrls((current) => { const next = { ...current }; delete next[projectId]; return next; });
      toast.success('Project unpublished.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not unpublish project.'); }
    finally { setBusy(false); }
  };

  const removeProject = async (id: string) => {
    setBusy(true);
    try {
      await deletePlatformProject(id);
      await refreshProjects();
      toast.success('Cloud project record deleted.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete project.');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm('Revoke this device identity? This browser will lose access to its platform projects.')) return;
    setBusy(true);
    try {
      await revokePlatformDevice();
      setDeviceId('');
      setProjects([]);
      setStatus('not-connected');
      toast.success('Device access revoked.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not revoke this device.');
    } finally {
      setBusy(false);
    }
  };

  const connected = status === 'connected';
  const label = status === 'checking' ? 'Checking' : status === 'connecting' ? 'Connecting' : connected ? 'Connected' : status === 'offline' ? 'Unavailable' : 'Not connected';

  return (
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]">
          {connected ? <Cloud className="h-5 w-5" /> : <CloudOff className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">ARTIFEX Platform — This Device</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">No login, email, password or account. A private device credential identifies this browser only.</p>
        </div>
        <span className="rounded-full border border-[var(--border-subtle)] px-2 py-1 text-[10px] text-[var(--text-secondary)]">{label}</span>
      </div>

      {deviceId && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
          <div className="text-[10px] uppercase tracking-wide text-[var(--text-secondary)]">Device ID</div>
          <div className="mt-1 break-all font-mono text-xs text-[var(--text-primary)]">{deviceId}</div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" disabled={busy || status === 'checking'} onClick={connected ? () => void check() : () => void connect()}>
          {connected ? <RefreshCw className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          {connected ? 'Verify & Refresh' : status === 'connecting' ? 'Connecting…' : 'Connect This Device'}
        </Button>
        {connected && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void disconnect()}><Trash2 className="h-3.5 w-3.5" /> Revoke Device</Button>}
      </div>

      {connected && (
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]"><FolderOpen className="h-4 w-4" /> Cloud Project Records</div>
            <span className="text-xs text-[var(--text-secondary)]">{projects.length} records</span>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">Publish an existing local HTML artifact to a public shareable URL. Source bundles are stored in Cloudflare KV; no login is required.</p>
          <div className="flex flex-wrap gap-2">
            <select value={selectedArtifactId} onChange={(event) => setSelectedArtifactId(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-primary)]">
              <option value="">Choose a local HTML project…</option>
              {localArtifacts.map((artifact) => <option key={artifact.id} value={artifact.id}>{artifact.title}</option>)}
            </select>
            <Button size="sm" variant="primary" disabled={busy || !selectedArtifactId} onClick={() => void publishSelectedArtifact()}>Publish project</Button>
          </div>
          <div className="flex gap-2">
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="New project title" className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]" />
            <Button size="sm" variant="primary" disabled={busy || !title.trim()} onClick={() => void createProject()}><FolderPlus className="h-3.5 w-3.5" /> Create</Button>
          </div>
          {projects.length > 0 && (
            <ul className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)]">
              {projects.map((project) => (
                <li key={project.id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-[var(--text-primary)]">{project.title}</div>
                    <div className="text-[10px] text-[var(--text-secondary)]">{project.status}</div>
                  </div>
                  {publishedUrls[project.id] && <a href={publishedUrls[project.id]} target="_blank" rel="noreferrer" className="min-w-0 flex-1 break-all text-xs text-[var(--accent-primary)] underline">Open live URL</a>}
                  {project.publication_status === 'published' && <button type="button" disabled={busy} onClick={() => void unpublish(project.id)} className="rounded-md px-2 py-1 text-xs text-[var(--status-error)]">Unpublish</button>}
                  <button type="button" disabled={busy} onClick={() => void removeProject(project.id)} aria-label={`Delete ${project.title}`} className="rounded-md p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--status-error)] disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
        The device token is stored in this browser&apos;s IndexedDB and is never displayed again. Clearing browser data or losing this device removes access to its platform identity. Recovery and cross-device transfer are not available yet. Your existing local projects remain separate and unchanged.
      </p>
    </section>
  );
}
