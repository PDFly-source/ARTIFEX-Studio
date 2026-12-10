'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CloudDownload, ExternalLink, Package, RefreshCw, ShieldCheck, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/shared/ui';
import {
  claimStoreProduct, copyStoreProduct, createOwnerStoreProduct, listStoreProducts,
  publishOwnerStoreProduct, uploadOwnerStoreProduct, type StoreProduct,
} from '@/lib/platform/client';

type Props = { onCopyComplete: (project: { id: string; title: string }) => void };
type AccessModel = 'free' | 'one_time' | 'subscription';

const card = 'rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5';
const field = 'w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]';

function money(minor: number | null, currency: string) {
  if (minor == null) return 'Price not set';
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(minor / 100); }
  catch { return (minor / 100).toFixed(2) + ' ' + currency; }
}

async function encodeFiles(files: FileList | File[]): Promise<Record<string, { content: string; encoding: 'utf8' | 'base64' }>> {
  if (!files.length || files.length > 40) throw new Error('Choose 1–40 project files.');
  const output: Record<string, { content: string; encoding: 'utf8' | 'base64' }> = {};
  let total = 0;
  for (const file of Array.from(files)) {
    const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const parts = relative.replace(/\\\\/g, '/').split('/');
    const path = parts.length > 1 ? parts.slice(1).join('/') : file.name;
    if (!path || path.startsWith('/') || path.split('/').some(part => !part || part === '.' || part === '..')) continue;
    const bytes = new Uint8Array(await file.arrayBuffer());
    total += bytes.byteLength;
    if (total > 900_000) throw new Error('The total package must be under 900 KB.');
    if (/\\.(html?|css|js|json|svg|txt|xml|webmanifest)$/i.test(path)) {
      output[path] = { content: new TextDecoder().decode(bytes), encoding: 'utf8' };
    } else {
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      output[path] = { content: btoa(binary), encoding: 'base64' };
    }
  }
  if (!output['index.html']) throw new Error('Package must include an index.html file.');
  return output;
}

export function StoreView({ onCopyComplete }: Props) {
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [busySlug, setBusySlug] = useState('');
  const [claimed, setClaimed] = useState<string[]>([]);
  const [ownerKey, setOwnerKey] = useState('');
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('HTML5 Templates');
  const [accessModel, setAccessModel] = useState<AccessModel>('free');
  const [price, setPrice] = useState('99');
  const [billingInterval, setBillingInterval] = useState<'month' | 'year'>('month');
  const [licenseText, setLicenseText] = useState('Personal use. You may customize and publish your own copy. Redistribution or resale of the original package is not permitted.');
  const [packageFiles, setPackageFiles] = useState<FileList | null>(null);
  const [changelog, setChangelog] = useState('Initial release');

  const refresh = useCallback(async () => {
    setLoading(true);
    try { setProducts(await listStoreProducts()); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not load Store.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    let cancelled = false;
    listStoreProducts()
      .then(items => { if (!cancelled) setProducts(items); })
      .catch(error => { if (!cancelled) toast.error(error instanceof Error ? error.message : 'Could not load Store.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const claim = async (product: StoreProduct) => {
    setBusySlug(product.slug);
    try {
      await claimStoreProduct(product.slug);
      setClaimed(prev => prev.includes(product.slug) ? prev : [...prev, product.slug]);
      toast.success('Free product added to your device library.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not claim product.'); }
    finally { setBusySlug(''); }
  };

  const copy = async (product: StoreProduct) => {
    setBusySlug(product.slug);
    try {
      const project = await copyStoreProduct(product.slug);
      toast.success('Your editable copy has been created.');
      onCopyComplete(project);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not copy product.'); }
    finally { setBusySlug(''); }
  };

  const createProduct = async () => {
    if (!ownerKey.trim()) { toast.error('Enter the Owner Publisher key.'); return; }
    if (!title.trim() || !slug.trim() || !packageFiles) { toast.error('Add a title, URL slug and HTML project package.'); return; }
    setBusySlug('owner');
    try {
      const files = await encodeFiles(packageFiles);
      const product = await createOwnerStoreProduct(ownerKey.trim(), {
        title: title.trim(), slug: slug.trim().toLowerCase(), summary: summary.trim(),
        description: description.trim(), category, accessModel,
        priceMinor: accessModel === 'free' ? 0 : Math.round(Number(price) * 100),
        currency: 'INR', billingInterval: accessModel === 'subscription' ? billingInterval : undefined,
        licenseText: licenseText.trim(),
      });
      await uploadOwnerStoreProduct(ownerKey.trim(), product.id, files, changelog);
      await publishOwnerStoreProduct(ownerKey.trim(), product.id);
      toast.success('Official product published to the Store.');
      setTitle(''); setSlug(''); setSummary(''); setDescription(''); setPackageFiles(null);
      const input = document.getElementById('artifex-store-package') as HTMLInputElement | null;
      if (input) input.value = '';
      await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Product publishing failed.'); }
    finally { setBusySlug(''); }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent-primary)]"><Package className="h-4 w-4" /> Official Marketplace</div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">ARTIFEX Store</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">Discover official HTML5 projects, claim free releases, and create your own editable copy.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={loading}><RefreshCw className="h-4 w-4" /> Refresh</Button>
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className={card}><div className="text-xs text-[var(--text-secondary)]">Official releases</div><div className="mt-2 text-2xl font-semibold">{products.length}</div></div>
        <div className={card}><div className="text-xs text-[var(--text-secondary)]">Free to claim</div><div className="mt-2 text-2xl font-semibold">{products.filter(p => p.accessModel === 'free').length}</div></div>
        <div className={card}><div className="text-xs text-[var(--text-secondary)]">Payments</div><div className="mt-2 text-sm font-semibold">Checkout not enabled</div><div className="mt-1 text-xs text-[var(--text-secondary)]">Paid access stays locked until verified payment setup.</div></div>
      </section>

      {loading ? <div className={card + ' text-sm text-[var(--text-secondary)]'}>Loading official releases…</div> : products.length === 0 ? (
        <div className={card + ' py-12 text-center'}><Package className="mx-auto h-9 w-9 text-[var(--text-secondary)]" /><h2 className="mt-3 font-semibold">No official releases yet</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">The Owner Publisher can add the first official HTML5 project.</p></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {products.map(product => (
            <article key={product.id} className={card + ' flex flex-col gap-3'}>
              <div className="flex items-start justify-between gap-2"><span className="rounded-full bg-[var(--accent-primary)]/10 px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary)]">{product.category || 'Official project'}</span>{product.accessModel === 'free' ? <span className="text-sm font-semibold">Free</span> : <span className="text-sm font-semibold">{money(product.priceMinor, product.currency)}{product.accessModel === 'subscription' ? '/' + product.billingInterval : ''}</span>}</div>
              <div><h2 className="text-lg font-semibold">{product.title}</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">{product.summary || product.description || 'Official ARTIFEX release.'}</p></div>
              {product.version && <div className="text-xs text-[var(--text-secondary)]">Version {product.version}{product.changelog ? ' · ' + product.changelog : ''}</div>}
              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                {product.accessModel === 'free' ? <>
                  <Button size="sm" variant="secondary" disabled={busySlug === product.slug || claimed.includes(product.slug)} onClick={() => void claim(product)}>{claimed.includes(product.slug) ? <><CheckCircle2 className="h-4 w-4" /> Claimed</> : 'Claim free'}</Button>
                  <Button size="sm" variant="primary" disabled={busySlug === product.slug} onClick={() => void copy(product)}><CloudDownload className="h-4 w-4" /> Create my copy</Button>
                </> : <Button size="sm" variant="secondary" disabled><ShieldCheck className="h-4 w-4" /> Checkout unavailable</Button>}
              </div>
            </article>
          ))}
        </div>
      )}

      <section className={card}>
        <button type="button" className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOwnerOpen(v => !v)}><span><span className="block font-semibold">Owner Publisher</span><span className="mt-1 block text-xs text-[var(--text-secondary)]">Create and publish official products. The owner key stays in this tab&apos;s memory only.</span></span><span className="text-sm text-[var(--accent-primary)]">{ownerOpen ? 'Close' : 'Open'}</span></button>
        {ownerOpen && <div className="mt-5 space-y-4 border-t border-[var(--border-subtle)] pt-4">
          <div className="rounded-lg bg-[var(--bg-main)] p-3 text-xs text-[var(--text-secondary)]">Owner API access is a server-side secret. Never paste it into a public project or share it. This panel does not save the key to local storage.</div>
          <input className={field} type="password" autoComplete="off" placeholder="Owner Publisher key" value={ownerKey} onChange={e => setOwnerKey(e.target.value)} />
          <div className="grid gap-3 sm:grid-cols-2"><input className={field} placeholder="Official product title" value={title} onChange={e => setTitle(e.target.value)} /><input className={field} placeholder="unique-url-slug" value={slug} onChange={e => setSlug(e.target.value)} /></div>
          <input className={field} placeholder="Short product summary" maxLength={280} value={summary} onChange={e => setSummary(e.target.value)} />
          <textarea className={field} rows={3} placeholder="Product description" value={description} onChange={e => setDescription(e.target.value)} />
          <div className="grid gap-3 sm:grid-cols-2"><input className={field} placeholder="Category" value={category} onChange={e => setCategory(e.target.value)} /><select className={field} value={accessModel} onChange={e => setAccessModel(e.target.value as AccessModel)}><option value="free">Free</option><option value="one_time">One-time purchase (checkout pending)</option><option value="subscription">Subscription (checkout pending)</option></select></div>
          {accessModel !== 'free' && <div className="grid gap-3 sm:grid-cols-2"><input className={field} type="number" min="1" step="0.01" value={price} onChange={e => setPrice(e.target.value)} placeholder="Price INR" /><select className={field} value={billingInterval} onChange={e => setBillingInterval(e.target.value as 'month' | 'year')} disabled={accessModel !== 'subscription'}><option value="month">Monthly</option><option value="year">Yearly</option></select></div>}
          <textarea className={field} rows={2} value={licenseText} onChange={e => setLicenseText(e.target.value)} aria-label="License terms" />
          <input className={field} type="file" multiple accept=".html,.htm,.css,.js,.json,.svg,.txt,.xml,.webmanifest,.png,.jpg,.jpeg,.gif,.webp,.ico,.woff,.woff2" id="artifex-store-package" onChange={e => setPackageFiles(e.target.files)} />
          <p className="text-xs text-[var(--text-secondary)]">Select project files including index.html. Maximum 40 files / 900 KB. For nested assets, select files from a directory using your browser&apos;s directory picker if available.</p>
          <input className={field} value={changelog} onChange={e => setChangelog(e.target.value)} placeholder="Release notes" />
          <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-[var(--text-secondary)]">Only free products can be published until verified checkout is connected.</span><Button variant="primary" disabled={busySlug === 'owner'} onClick={() => void createProduct()}><Upload className="h-4 w-4" /> {busySlug === 'owner' ? 'Publishing…' : 'Publish official product'}</Button></div>
        </div>}
      </section>
    </div>
  );
}
