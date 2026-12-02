'use client';

import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, FileCode2, ImagePlus, Package, ShieldCheck, Smartphone, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/shared/ui';
import { buildApkBuilderPackage, type ApkBuilderOptions } from '@/lib/apk-builder/packageBuilder';
import { buildAndDownloadApkPackage } from '@/lib/artifacts/apkBuildService';

const inputClass = 'mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]';
const labelClass = 'block text-xs font-medium text-[var(--text-secondary)]';

export function ApkBuilderView() {
  const [html, setHtml] = useState<File | null>(null);
  const [support, setSupport] = useState<File[]>([]);
  const [icon, setIcon] = useState<File | null>(null);
  const [splash, setSplash] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [packageId, setPackageId] = useState('com.example.myapp');
  const [versionName, setVersionName] = useState('1.0.0');
  const [versionCode, setVersionCode] = useState('1');
  const [description, setDescription] = useState('');
  const [tagline, setTagline] = useState('YOUR APP • YOUR EXPERIENCE');
  const [themeColor, setThemeColor] = useState('#10172A');
  const [orientation, setOrientation] = useState<'portrait'|'landscape'|'unspecified'>('unspecified');
  const [offlineMode, setOfflineMode] = useState(true);
  const [permissions, setPermissions] = useState({camera:false,microphone:false,location:false,notifications:true,files:true});
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{title:string;description:string;keywords:string[];colors:string[]}|null>(null);
  const ready = Boolean(html && name.trim() && /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/i.test(packageId) && Number(versionCode)>0);

  const analyse = async (file: File) => {
    const source = await file.text();
    const doc = new DOMParser().parseFromString(source, 'text/html');
    const title = doc.querySelector('title')?.textContent?.trim() || '';
    const desc = doc.querySelector('meta[name="description"]')?.getAttribute('content') || '';
    const text = (title+' '+desc+' '+(doc.body?.textContent||'').slice(0,5000)).toLowerCase();
    const keywords = ['media','music','video','photo','shop','store','finance','travel','food','game','fitness','education','portfolio','dashboard','chat','social'].filter(x=>text.includes(x));
    const colors = [...new Set([...source.matchAll(/#[0-9a-f]{6}\b/gi)].map(x=>x[0].toUpperCase()))].slice(0,2);
    setReport({title,description:desc,keywords,colors});
    if(!name.trim()) setName(title || file.name.replace(/\.(html?|xhtml)$/i,''));
    if(!description.trim()) setDescription(desc);
  };

  const onBuild = async () => {
    if(!html) { toast.error('Upload the main HTML5 file.'); return; }
    setBusy(true); setStatus('Analysing HTML5 source…');
    try {
      const options: ApkBuilderOptions = {htmlFile:html,supportFiles:support,appName:name,packageId,versionName,versionCode:Number(versionCode),description,tagline,themeColor,customIcon:icon,customSplash:splash,orientation,offlineMode,permissions};
      const zip = await buildApkBuilderPackage(options);
      setStatus('Sending temporary Android build package…');
      await buildAndDownloadApkPackage(zip,name,setStatus);
      toast.success('Android build returned. Check the downloaded APK package.');
    } catch(e) { toast.error(e instanceof Error ? e.message : 'APK build failed.'); }
    finally { setBusy(false); }
  };

  return <div className="mx-auto w-full max-w-5xl space-y-6 pb-10">
    <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-7">
      <div className="flex items-start gap-3"><span className="rounded-2xl bg-[var(--accent-primary)]/10 p-3 text-[var(--accent-primary)]"><Smartphone className="h-6 w-6"/></span><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-[var(--accent-primary)]">Independent build service</p><h1 className="mt-1 text-2xl font-semibold">Android APK Builder</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">Build directly from an HTML5 upload. This service does not save build projects or packages into Artifact Library.</p></div></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {[['HTML5 upload','Required · main entry point'],['Branding','Custom or generated defaults'],['Android target','API 36 · Android 16']].map(([a,b])=><div key={a} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3"><p className="text-sm font-semibold">{a}</p><p className="mt-1 text-xs text-[var(--text-secondary)]">{b}</p></div>)}
      </div>
    </section>

    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2"><FileCode2 className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">1. App source files</h2></div>
      <label className={labelClass}>Main HTML5 file <span className="text-red-500">* Mandatory</span><input className={inputClass} type="file" accept=".html,.htm,text/html" onChange={e=>{const f=e.target.files?.[0]||null;setHtml(f);setReport(null);if(f) analyse(f).catch(()=>toast.error('Could not analyse HTML file.'));}}/></label>
      {html && <p className="text-xs text-[var(--status-success)]">Selected: {html.name} · {(html.size/1024).toFixed(1)} KB</p>}
      <label className={labelClass}>Supporting files and project folder (CSS, JS, images, fonts, media)<input className={inputClass} type="file" multiple {...({ webkitdirectory: true, directory: true } as Record<string, boolean>)} onChange={e=>setSupport(Array.from(e.target.files||[]))}/></label>
      <p className="text-xs text-[var(--text-secondary)]">Choose your project folder to preserve relative paths for CSS, JS, images and fonts. Then select its main HTML file above. Upload limit: 20 MiB compressed package.</p>
      {support.length>0 && <p className="text-xs text-[var(--status-success)]">{support.length} supporting files selected · {(support.reduce((n,x)=>n+x.size,0)/1024/1024).toFixed(2)} MiB source data</p>}
    </section>

    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2"><Package className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">2. App identity and version</h2></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>App name *<input className={inputClass} value={name} onChange={e=>setName(e.target.value)} placeholder="My Premium App"/></label>
        <label className={labelClass}>Package ID *<input className={inputClass} value={packageId} onChange={e=>setPackageId(e.target.value)} placeholder="com.company.myapp"/></label>
        <label className={labelClass}>Version name<input className={inputClass} value={versionName} onChange={e=>setVersionName(e.target.value)}/></label>
        <label className={labelClass}>Version code<input className={inputClass} type="number" min="1" value={versionCode} onChange={e=>setVersionCode(e.target.value)}/></label>
      </div>
      <label className={labelClass}>App description<textarea className={inputClass} rows={2} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Describe your app"/></label>
      <label className={labelClass}>Brand tagline<input className={inputClass} value={tagline} onChange={e=>setTagline(e.target.value)} placeholder="YOUR APP • YOUR EXPERIENCE"/></label>
      {report && <div className="rounded-xl border border-[var(--status-success)]/30 bg-[var(--status-success)]/5 p-3 text-xs"><p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4"/> HTML5 analysis complete</p><p className="mt-1">Detected title: {report.title || 'Not set'} · Content hints: {report.keywords.join(', ') || 'General app'} · Palette: {report.colors.join(', ') || 'Generated premium palette'}</p></div>}
    </section>

    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2"><ImagePlus className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">3. Launcher icon and splash branding</h2></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>Custom launcher icon (optional)<input className={inputClass} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setIcon(e.target.files?.[0]||null)}/><span className="mt-1 block text-[11px]">Or choose generated premium icon based on HTML analysis.</span></label>
        <label className={labelClass}>Custom splash artwork (optional)<input className={inputClass} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setSplash(e.target.files?.[0]||null)}/><span className="mt-1 block text-[11px]">Default generates symbol + app name + tagline lockup.</span></label>
      </div>
      <label className={labelClass}>Brand background colour<input className={inputClass} type="color" value={themeColor} onChange={e=>setThemeColor(e.target.value)}/></label>
      <p className="text-xs text-[var(--text-secondary)]">One branded Android 16+ system splash is configured. The HTML splash is not injected as a second launch screen.</p>
    </section>

    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">4. Android capabilities</h2></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>Screen orientation<select className={inputClass} value={orientation} onChange={e=>setOrientation(e.target.value as typeof orientation)}><option value="unspecified">Auto rotate</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
        <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={offlineMode} onChange={e=>setOfflineMode(e.target.checked)}/> Offline-first mode (no Internet permission)</label>
      </div>
      <p className="text-xs font-semibold">Opt-in Android permissions — only enable what the HTML app needs</p>
      <div className="grid grid-cols-2 gap-3 text-sm">
        {([['camera','Camera'],['microphone','Microphone'],['location','Location'],['notifications','Notifications'],['files','File access']] as const).map(([key,label])=><label key={key} className="flex items-center gap-2"><input type="checkbox" checked={permissions[key]} onChange={e=>setPermissions(p=>({...p,[key]:e.target.checked}))}/>{label}</label>)}
      </div>
      <p className="text-xs text-[var(--text-secondary)]">Sensitive permissions are off by default. Android may still require runtime permission prompts inside the app.</p>
    </section>
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
      <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">5. Build and release</h2></div>
      <div className="rounded-xl border border-[var(--status-warning)]/30 bg-[var(--status-warning)]/5 p-3 text-xs leading-5"><AlertCircle className="mr-1 inline h-4 w-4"/> Release signing is a separate protected step. Never reuse the Android debug key for production. A stable private release keystore is required for updates to install over the previous version.</div>
      <Button disabled={!ready || busy} onClick={onBuild}><Upload className="h-4 w-4"/>{busy ? status || 'Building…' : 'Build Android APK'}</Button>
      <p className="text-[11px] text-[var(--text-secondary)]">Temporary build package only; not added to Artifact Library. Build output is downloaded after server verification.</p>
    </section>
  </div>;
}
