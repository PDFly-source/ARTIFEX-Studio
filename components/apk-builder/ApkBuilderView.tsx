'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FileCode2, ImagePlus, Package, ShieldCheck, Smartphone, Upload, Loader2, Sparkles, Clock3, Zap, Info, History, Download, Trash2, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/shared/ui';
import { buildApkBuilderPackage, type ApkBuilderOptions } from '@/lib/apk-builder/packageBuilder';
import { buildAndDownloadApkPackage, type ApkBuildResult } from '@/lib/artifacts/apkBuildService';
import { deleteApkBuild, downloadStoredApk, listApkBuilds, type ApkBuildSummary } from '@/lib/apk-builder/buildHistory';

const inputClass = 'mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]';
const labelClass = 'block text-xs font-medium text-[var(--text-secondary)]';

export function ApkBuilderView() {
  const [html, setHtml] = useState<File | null>(null);
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewMode, setPreviewMode] = useState<'mobile'|'tablet'>('mobile');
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
  const [accentColor, setAccentColor] = useState('#8B5CF6');
  const [themeMode, setThemeMode] = useState<'system'|'light'|'dark'>('system');
  const [onboardingEnabled, setOnboardingEnabled] = useState(false);
  const [onboardingTitle, setOnboardingTitle] = useState('Welcome to your app');
  const [onboardingSubtitle, setOnboardingSubtitle] = useState('A better experience starts here.');
  const [orientation, setOrientation] = useState<'portrait'|'landscape'|'unspecified'>('unspecified');
  const [offlineMode, setOfflineMode] = useState(true);
  const [buildProfile, setBuildProfile] = useState<'testing'|'offline'|'release-prep'>('testing');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [permissions, setPermissions] = useState({camera:false,microphone:false,location:false,notifications:true,files:true});
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [buildComplete, setBuildComplete] = useState(false);
  const [lastBuild, setLastBuild] = useState<ApkBuildResult | null>(null);
  const [buildHistory, setBuildHistory] = useState<ApkBuildSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [report, setReport] = useState<{title:string;description:string;keywords:string[];colors:string[]}|null>(null);
  const [brandColors, setBrandColors] = useState<string[]>([]);
  const [diagnostics, setDiagnostics] = useState<{level:'error'|'warning'|'info';message:string}[]>([]);
  const [diagnosticsRun, setDiagnosticsRun] = useState(false);
  const refreshBuildHistory = async () => {
    try { setBuildHistory(await listApkBuilds()); }
    catch { setBuildHistory([]); }
    finally { setHistoryLoading(false); }
  };
  useEffect(() => {
    let active = true;
    listApkBuilds().then(records => { if (active) setBuildHistory(records); })
      .catch(() => { if (active) setBuildHistory([]); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, []);
  const [analysingBrand, setAnalysingBrand] = useState(false);
  const packageIdValid = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/i.test(packageId);
  const versionCodeValid = /^\d+$/.test(versionCode) && Number(versionCode)>0 && Number.isSafeInteger(Number(versionCode));
  const supportBytes = support.reduce((total,file)=>total+file.size,0);
  const ready = Boolean(html && name.trim() && packageIdValid && versionCodeValid && versionName.trim() && supportBytes <= 15*1024*1024 && html.size <= 15*1024*1024);

  const analyse = async (file: File) => {
    const source = await file.text();
    setPreviewHtml(source);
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

  const analyseBrandImages = async () => {
    const files = [icon, splash].filter((f): f is File => Boolean(f));
    if (!files.length) { toast.error('Choose a logo or splash artwork first.'); return; }
    setAnalysingBrand(true);
    try {
      type Lab = [number, number, number];
      const samples: Lab[] = [];
      const toLab = (r:number,g:number,b:number):Lab => {
        const linear = (v:number) => { v/=255; return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4); };
        const R=linear(r),G=linear(g),B=linear(b);
        const x=(R*0.4124564+G*0.3575761+B*0.1804375)/0.95047;
        const y=(R*0.2126729+G*0.7151522+B*0.0721750);
        const z=(R*0.0193339+G*0.1191920+B*0.9503041)/1.08883;
        const f=(t:number)=>t>0.008856?Math.cbrt(t):(7.787*t+16/116);
        const X=f(x),Y=f(y),Z=f(z);
        return [116*Y-16,500*(X-Y),200*(Y-Z)];
      };
      const addRgb=(r:number,g:number,b:number,weight=1)=>{ for(let n=0;n<weight;n++) samples.push(toLab(r,g,b)); };
      for (const file of files) {
        if (/\.(html?|xhtml)$/i.test(file.name) || file.type==='text/html') {
          const source=await file.text();
          for (const m of source.matchAll(/#([0-9a-f]{6})\b/gi)) addRgb(parseInt(m[1].slice(0,2),16),parseInt(m[1].slice(2,4),16),parseInt(m[1].slice(4,6),16),3);
          for (const m of source.matchAll(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/gi)) addRgb(Math.min(255,+m[1]),Math.min(255,+m[2]),Math.min(255,+m[3]),3);
          continue;
        }
        if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp)$/i.test(file.name)) continue;
        const url=URL.createObjectURL(file);
        try {
          const image=new Image(); image.src=url; await image.decode();
          const canvas=document.createElement('canvas'); canvas.width=96; canvas.height=96;
          const ctx=canvas.getContext('2d',{willReadFrequently:true}); if(!ctx) continue;
          ctx.drawImage(image,0,0,96,96);
          const pixels=ctx.getImageData(0,0,96,96).data;
          for(let i=0;i<pixels.length;i+=4) {
            if(pixels[i+3]<150) continue;
            const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
            if(Math.max(r,g,b)-Math.min(r,g,b)<12 && (r+g+b)/3>242) continue;
            samples.push(toLab(r,g,b));
          }
        } finally { URL.revokeObjectURL(url); }
      }
      if(samples.length<3) throw new Error('No usable image pixels or CSS colours found.');
      const distance=(a:Lab,b:Lab)=>Math.pow(a[0]-b[0],2)+Math.pow(a[1]-b[1],2)+Math.pow(a[2]-b[2],2);
      const centers:Lab[]=[samples.reduce((best,s)=>Math.abs(s[1])+Math.abs(s[2])>Math.abs(best[1])+Math.abs(best[2])?s:best,samples[0])];
      while(centers.length<5) {
        let candidate=samples[0],best=-1;
        for(const sample of samples) { const d=Math.min(...centers.map(c=>distance(sample,c))); if(d>best){best=d;candidate=sample;} }
        if(best<90) break;
        centers.push(candidate);
      }
      let assignments=new Array(samples.length).fill(0);
      for(let pass=0;pass<18;pass++) {
        const sums=centers.map(()=>[0,0,0,0]);
        samples.forEach((sample,i)=>{
          let winner=0,dist=Infinity;
          centers.forEach((center,j)=>{const d=distance(sample,center);if(d<dist){dist=d;winner=j;}});
          assignments[i]=winner; const s=sums[winner];s[0]+=sample[0];s[1]+=sample[1];s[2]+=sample[2];s[3]++;
        });
        centers.forEach((center,j)=>{const s=sums[j];if(s[3])centers[j]=[s[0]/s[3],s[1]/s[3],s[2]/s[3]];});
      }
      const counts=centers.map((_,i)=>assignments.filter(x=>x===i).length);
      const toHex=(lab:Lab)=>{
        const fy=(lab[0]+16)/116,fx=lab[1]/500+fy,fz=fy-lab[2]/200;
        const inv=(t:number)=>{const t3=t*t*t;return t3>0.008856?t3:(t-16/116)/7.787;};
        const x=0.95047*inv(fx),y=inv(fy),z=1.08883*inv(fz);
        const R=x*3.2404542+y*(-1.5371385)+z*(-0.4985314),G=x*(-0.969266)+y*1.8760108+z*0.041556,B=x*0.0556434+y*(-0.2040259)+z*1.0572252;
        const enc=(q:number)=>Math.max(0,Math.min(255,Math.round(255*(q<=0.0031308?12.92*q:1.055*Math.pow(Math.max(0,q),1/2.4)-0.055))));
        return '#'+[enc(R),enc(G),enc(B)].map(q=>q.toString(16).padStart(2,'0')).join('').toUpperCase();
      };
      const palette=centers.map((c,i)=>({hex:toHex(c),count:counts[i]})).filter(x=>x.count>0).sort((a,b)=>b.count-a.count).map(x=>x.hex).filter((c,i,a)=>a.indexOf(c)===i).slice(0,5);
      if(!palette.length) throw new Error('Could not detect a usable brand palette.');
      setBrandColors(palette); setThemeColor(palette[0]);
      toast.success('Perceptual colour clustering complete. Primary background applied.');
    } catch(e) { toast.error(e instanceof Error?e.message:'Could not analyse branding artwork.'); }
    finally { setAnalysingBrand(false); }
  };

  const runPreflight = async () => {
    if (!html) { toast.error('Select your main HTML5 file first.'); return; }
    const source = await html.text();
    const doc = new DOMParser().parseFromString(source, 'text/html');
    const results: {level:'error'|'warning'|'info';message:string}[] = [];
    if (!doc.querySelector('meta[name="viewport"]')) results.push({level:'warning',message:'Missing viewport meta tag. The app may not scale correctly on Android phones.'});
    if (!doc.querySelector('title')?.textContent?.trim()) results.push({level:'warning',message:'Missing document title.'});
    if (!doc.documentElement.lang) results.push({level:'warning',message:'Missing HTML lang attribute. Set a language such as en or as.'});
    if (!doc.querySelector('meta[charset]')) results.push({level:'warning',message:'Missing character encoding declaration. Add UTF-8.'});
    const refs = [...doc.querySelectorAll('script[src],link[href],img[src],source[src],video[poster],audio[src]')].map(el => el.getAttribute('src') || el.getAttribute('href') || el.getAttribute('poster') || '').filter(Boolean);
    const remote = refs.filter(ref => ref.toLowerCase().startsWith('http://') || ref.toLowerCase().startsWith('https://'));
    if (remote.length) results.push({level:offlineMode?'warning':'info',message:remote.length+' external asset URL(s) detected. '+(offlineMode?'Offline mode may not load these assets without network access.':'These assets require an internet connection.')});
    const localRefs = refs.filter(ref => !['http://','https://','data:','blob:','//','#'].some(prefix => ref.toLowerCase().startsWith(prefix)));
    const supportPaths = new Set(support.map(file => (file.webkitRelativePath || file.name).split(String.fromCharCode(92)).join('/').split('/').slice(1).join('/').toLowerCase()));
    const missing = [...new Set(localRefs)].filter(ref => { let clean = ref.split(/[?#]/)[0]; try { clean = decodeURIComponent(clean); } catch { /* Keep malformed URL text for warning. */ } clean = clean.startsWith('./') ? clean.slice(2) : clean; clean = clean.toLowerCase(); return clean && !supportPaths.has(clean) && !supportPaths.has(clean.split('/').pop() || clean) && clean !== 'favicon.ico'; });
    if (missing.length) results.push({level:'warning',message:'Potentially missing local assets: '+missing.slice(0,5).join(', ')+(missing.length>5?' and '+(missing.length-5)+' more.':'.')});
    if (source.includes('eval(') || source.includes('new Function(')) results.push({level:'warning',message:'Dynamic code execution patterns detected. Review embedded scripts before distributing the APK.'});
    if (permissions.camera && !source.includes('getUserMedia') && !source.includes('ArtifexNative.capturePhoto')) results.push({level:'info',message:'Camera permission is enabled, but no camera API usage was detected in the entry HTML.'});
    if (permissions.location && !source.includes('geolocation') && !source.includes('ArtifexNative.currentPosition')) results.push({level:'info',message:'Location permission is enabled, but no location API usage was detected in the entry HTML.'});
    if (!results.length) results.push({level:'info',message:'No common packaging issues detected. Test the installed APK on a real Android device before release.'});
    setDiagnostics(results); setDiagnosticsRun(true); toast.success('Pre-build diagnostics complete.');
  };

  const exportBuildProfile = () => {
    const config = {schemaVersion:1,appName:name,packageId,versionName,versionCode,description,tagline,themeColor,accentColor,themeMode,onboardingEnabled,onboardingTitle,onboardingSubtitle,orientation,offlineMode,buildProfile,releaseNotes,permissions};
    const blob = new Blob([JSON.stringify(config,null,2)+'\\n'],{type:'application/json'});
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download=(name.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'artifex')+'-android-profile.json';
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); toast.success('Build profile exported.');
  };

  const importBuildProfile = async (file: File) => {
    try {
      if(file.size>128*1024) throw new Error('Profile file exceeds 128 KiB.');
      const data=JSON.parse(await file.text());
      if(data.schemaVersion!==1 || typeof data.appName!=='string' || typeof data.packageId!=='string' || typeof data.versionName!=='string' || !['testing','offline','release-prep'].includes(data.buildProfile)) throw new Error('Unsupported or invalid ARTIFEX build profile.');
      if(data.permissions && Object.keys(data.permissions).some(k=>!['camera','microphone','location','notifications','files'].includes(k))) throw new Error('Profile contains unknown permission fields.');
      setName(data.appName.slice(0,80)); setPackageId(data.packageId); setVersionName(data.versionName.slice(0,32)); setVersionCode(String(Math.max(1,Math.floor(Number(data.versionCode)||1))));
      setDescription(String(data.description||'').slice(0,500)); setTagline(String(data.tagline||'').slice(0,80));
      if(/^#[0-9a-f]{6}$/i.test(data.themeColor)) setThemeColor(data.themeColor); if(/^#[0-9a-f]{6}$/i.test(data.accentColor)) setAccentColor(data.accentColor);
      if(['system','light','dark'].includes(data.themeMode)) setThemeMode(data.themeMode); setOnboardingEnabled(Boolean(data.onboardingEnabled));
      setOnboardingTitle(String(data.onboardingTitle||'Welcome to your app').slice(0,64)); setOnboardingSubtitle(String(data.onboardingSubtitle||'A better experience starts here.').slice(0,140));
      if(['portrait','landscape','unspecified'].includes(data.orientation)) setOrientation(data.orientation); setOfflineMode(Boolean(data.offlineMode)); setBuildProfile(data.buildProfile);
      setReleaseNotes(String(data.releaseNotes||'').slice(0,4000));
      if(data.permissions) setPermissions({camera:Boolean(data.permissions.camera),microphone:Boolean(data.permissions.microphone),location:Boolean(data.permissions.location),notifications:Boolean(data.permissions.notifications),files:Boolean(data.permissions.files)});
      setDiagnostics([]); setDiagnosticsRun(false); toast.success('Build profile imported. Re-select your HTML, icon and splash files.');
    } catch(e) { toast.error(e instanceof Error?e.message:'Could not import build profile.'); }
  };
  const onBuild = async () => {
    if(!html) { toast.error('Upload the main HTML5 file.'); return; }
    setBuildComplete(false); setBusy(true); setStatus('Analysing HTML5 source…');
    try {
      const options: ApkBuilderOptions = {htmlFile:html,supportFiles:support,appName:name,packageId,versionName,versionCode:Number(versionCode),description,tagline,themeColor,accentColor,themeMode,onboardingEnabled,onboardingTitle,onboardingSubtitle,customIcon:icon,customSplash:splash,orientation,offlineMode,buildProfile,releaseNotes,permissions};
      const zip = await buildApkBuilderPackage(options);
      setStatus('Sending temporary Android build package…');
      const result = await buildAndDownloadApkPackage(zip,name,setStatus,{packageId,versionName,versionCode:Number(versionCode)});
      setLastBuild(result);
      await refreshBuildHistory();
      setBuildComplete(true); setStatus(result.historySaved ? 'APK downloaded, checksum calculated and saved to local history.' : 'APK downloaded and checksum calculated. Local history is unavailable.');
      toast.success('Your Android APK is ready!');
    } catch(e) { toast.error(e instanceof Error ? e.message : 'APK build failed.'); }
    finally { setBusy(false); }
  };

  return <div className="mx-auto w-full max-w-5xl space-y-6 pb-10">
    <section className="relative overflow-hidden rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-7">
      <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[var(--accent-primary)]/10 blur-3xl"/>
      <div className="relative flex items-start gap-4">
        <span className="rounded-2xl border border-[var(--accent-primary)]/20 bg-[var(--accent-primary)]/10 p-3 text-[var(--accent-primary)]"><Smartphone className="h-7 w-7"/></span>
        <div className="min-w-0 flex-1"><p className="text-[11px] font-bold uppercase tracking-[.2em] text-[var(--accent-primary)]">ARTIFEX · Native app studio</p><h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Android APK Builder</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">Turn your HTML5 experience into an installable Android app. Add your own icon, launch screen, app identity and device capabilities — then build and download.</p></div>
      </div>
      <div className="relative mt-6 grid grid-cols-3 gap-2">
        {[['HTML5','Your app'],['Branding','Your identity'],['APK','Installable']].map(([a,b])=><div key={a} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-main)]/80 p-3"><p className="text-sm font-semibold">{a}</p><p className="mt-1 text-[11px] text-[var(--text-secondary)]">{b}</p></div>)}
      </div>
    </section>

    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2"><FileCode2 className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">1. App source files</h2></div>
      <label className={labelClass}>Main HTML5 file <span className="text-red-500">* Mandatory</span><input className={inputClass} type="file" accept=".html,.htm,text/html" onChange={e=>{const f=e.target.files?.[0]||null;setHtml(f);setReport(null);if(f) analyse(f).catch(()=>toast.error('Could not analyse HTML file.'));}}/></label>
      {html && <p className="text-xs text-[var(--status-success)]">Selected: {html.name} · {(html.size/1024).toFixed(1)} KB</p>}
      {html && html.size > 15*1024*1024 && <p className="text-xs text-red-500">Main HTML file exceeds the 15 MiB source limit.</p>}
      <label className={labelClass}>Supporting files and project folder (CSS, JS, images, fonts, media)<input className={inputClass} type="file" multiple {...({ webkitdirectory: true, directory: true } as Record<string, boolean>)} onChange={e=>setSupport(Array.from(e.target.files||[]))}/></label>
      <p className="text-xs text-[var(--text-secondary)]">Choose your project folder to preserve relative paths for CSS, JS, images and fonts. Then select its main HTML file above. Upload limit: 20 MiB compressed package.</p>
      {support.length>0 && <p className="text-xs text-[var(--status-success)]">{support.length} supporting files selected · {(supportBytes/1024/1024).toFixed(2)} MiB source data</p>}
      {supportBytes > 15*1024*1024 && <p className="text-xs text-red-500">Supporting files exceed the 15 MiB source limit. Remove large or unused files.</p>}
    </section>

    {previewHtml && <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Live app preview</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">Sandboxed preview of your selected HTML5 entry file. External assets may not load until bundled.</p></div><div className="flex gap-1 rounded-xl bg-[var(--bg-main)] p-1"><button type="button" onClick={()=>setPreviewMode('mobile')} aria-pressed={previewMode==='mobile'} className={`rounded-lg px-3 py-1.5 text-xs ${previewMode==='mobile'?'bg-[var(--accent-primary)] text-white':'text-[var(--text-secondary)]'}`}>Phone</button><button type="button" onClick={()=>setPreviewMode('tablet')} aria-pressed={previewMode==='tablet'} className={`rounded-lg px-3 py-1.5 text-xs ${previewMode==='tablet'?'bg-[var(--accent-primary)] text-white':'text-[var(--text-secondary)]'}`}>Tablet</button></div></div>
      <div className="mx-auto rounded-[2rem] border-[5px] border-slate-700 bg-black p-2 shadow-2xl transition-all" style={{width:previewMode==='mobile'?'min(100%, 300px)':'min(100%, 560px)'}}>
        <div className="overflow-hidden rounded-[1.35rem] bg-white" style={{height:previewMode==='mobile'?'540px':'390px'}}><iframe title="HTML5 Android app preview" srcDoc={previewHtml} sandbox="allow-scripts allow-forms" className="h-full w-full border-0"/></div>
      </div>
      <p className="text-center text-[11px] text-[var(--text-secondary)]">Preview is isolated from ARTIFEX Studio. It does not execute in the final APK build environment.</p>
    </section>}
        {html && <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Pre-build diagnostics</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">Scan HTML metadata, linked assets, offline dependencies and selected permissions before compiling.</p></div><Button type="button" variant="secondary" onClick={()=>void runPreflight()}>Run diagnostics</Button></div>
      {diagnosticsRun && <div className="space-y-2" aria-live="polite">{diagnostics.map((item,i)=><div key={i} className="flex gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-xs"><span className={item.level==='error'?'text-red-500':item.level==='warning'?'text-amber-500':'text-[var(--status-success)]'}>{item.level.toUpperCase()}</span><p className="flex-1 leading-5">{item.message}</p></div>)}</div>}
    </section>}
<section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2"><Package className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">2. App identity and version</h2></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>App name *<input className={inputClass} value={name} onChange={e=>setName(e.target.value)} placeholder="My Premium App"/></label>
        <label className={labelClass}>Package ID *<input className={inputClass} value={packageId} onChange={e=>setPackageId(e.target.value.trim())} placeholder="com.company.myapp" aria-invalid={!packageIdValid}/>{!packageIdValid && <span className="mt-1 block text-[11px] text-red-500">Use at least three dot-separated parts, e.g. com.company.myapp.</span>}</label>
        <label className={labelClass}>Version name<input className={inputClass} value={versionName} onChange={e=>setVersionName(e.target.value)}/></label>
        <label className={labelClass}>Version code<input className={inputClass} type="number" min="1" step="1" value={versionCode} onChange={e=>setVersionCode(e.target.value)} aria-invalid={!versionCodeValid}/>{!versionCodeValid && <span className="mt-1 block text-[11px] text-red-500">Enter a positive whole number.</span>}</label>
      </div>
      <label className={labelClass}>App description<textarea className={inputClass} rows={2} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Describe your app"/></label>
      <label className={labelClass}>Brand tagline<input className={inputClass} value={tagline} onChange={e=>setTagline(e.target.value)} placeholder="YOUR APP • YOUR EXPERIENCE"/></label>
      {report && <div className="rounded-xl border border-[var(--status-success)]/30 bg-[var(--status-success)]/5 p-3 text-xs"><p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4"/> HTML5 analysis complete</p><p className="mt-1">Detected title: {report.title || 'Not set'} · Content hints: {report.keywords.join(', ') || 'General app'} · Palette: {report.colors.join(', ') || 'Generated premium palette'}</p></div>}
    </section>

    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2"><ImagePlus className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">3. Launcher icon and splash branding</h2></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>Custom launcher icon (optional)<input className={inputClass} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setIcon(e.target.files?.[0]||null)}/><span className="mt-1 block text-[11px]">Or choose generated premium icon based on HTML analysis.</span></label>
        <label className={labelClass}>Custom splash artwork (optional)<input className={inputClass} type="file" accept="*/*" onChange={e=>{const f=e.target.files?.[0]||null;const ok=!!f&&(/\.(html?|xhtml|png|jpe?g|webp)$/i.test(f.name)||f.type==='text/html'||['image/png','image/jpeg','image/webp'].includes(f.type));if(f&&!ok){toast.error("Choose an HTML, PNG, JPG or WebP splash file.");e.target.value="";setSplash(null);return;}setSplash(f);setBrandColors([]);}}/><span className="mt-1 block text-[11px]">Choose an HTML splash (e.g. Cineflow_Splash.html) or PNG/JPG/WebP image. HTML splash replaces the branded native launch screen.</span></label>
      </div>
      <div className="space-y-2">
        <label className={labelClass}>Brand background colour<input className={inputClass} type="color" value={themeColor} onChange={e=>setThemeColor(e.target.value)}/></label>
        <Button type="button" variant="secondary" disabled={analysingBrand || (!icon && !splash)} onClick={analyseBrandImages}>{analysingBrand ? 'Analysing image colours…' : 'Auto-detect colours from logo & splash'}</Button>
        {brandColors.length>0 && <div className="flex flex-wrap gap-2">{brandColors.map(c=><button type="button" key={c} onClick={()=>setThemeColor(c)} title={`Apply ${c}`} className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-2 py-1.5 text-xs"><span className="h-6 w-6 rounded-lg border border-white/20" style={{backgroundColor:c}}/>{c}{themeColor===c?' · Applied':''}</button>)}</div>}
        <p className="text-xs text-[var(--text-secondary)]">Analyse uploaded logo, image or HTML/CSS splash artwork using perceptual colour clustering. Tap a swatch to apply it as the Android splash/background colour.</p>
      </div>
      <p className="text-xs text-[var(--text-secondary)]">When HTML splash is selected, Android still requires a brief plain system launch surface; its icon and branding are hidden, then your HTML splash appears full-screen.</p>
    </section>

    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">4. App Theme & Onboarding Studio</h2></div>
      <p className="text-xs text-[var(--text-secondary)]">These settings are packaged into your app and work offline. Your original HTML file is not modified.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>App appearance<select className={inputClass} value={themeMode} onChange={e=>setThemeMode(e.target.value as typeof themeMode)}><option value="system">Follow Android system</option><option value="light">Always light</option><option value="dark">Always dark</option></select></label>
        <label className={labelClass}>Accent colour<input className={inputClass} type="color" value={accentColor} onChange={e=>setAccentColor(e.target.value)}/></label>
      </div>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3"><span><span className="block text-sm font-semibold">First-launch onboarding</span><span className="mt-1 block text-xs text-[var(--text-secondary)]">Show a welcome screen once, with Skip and Continue controls.</span></span><input aria-label="Enable first-launch onboarding" type="checkbox" checked={onboardingEnabled} onChange={e=>setOnboardingEnabled(e.target.checked)} className="h-5 w-5"/></label>
      {onboardingEnabled && <div className="grid gap-3 sm:grid-cols-2"><label className={labelClass}>Welcome heading<input className={inputClass} maxLength={64} value={onboardingTitle} onChange={e=>setOnboardingTitle(e.target.value)}/></label><label className={labelClass}>Welcome description<input className={inputClass} maxLength={140} value={onboardingSubtitle} onChange={e=>setOnboardingSubtitle(e.target.value)}/></label></div>}
      <div className="flex items-center gap-2 rounded-xl bg-[var(--bg-main)] p-3"><span className="h-8 w-8 rounded-lg" style={{background:themeColor}}/><span className="h-8 w-8 rounded-lg" style={{background:accentColor}}/><span className="text-xs text-[var(--text-secondary)]">Palette preview · {themeMode} appearance</span></div>
    </section>

    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">5. Android capabilities</h2></div>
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
      <div><h2 className="font-semibold">Build profile backup</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">Export or restore app identity, theme, onboarding, permissions and build settings. HTML, icon and splash files are not embedded in the profile.</p></div>
      <div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" onClick={exportBuildProfile}>Export profile JSON</Button><label className="inline-flex cursor-pointer items-center rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium"><Upload className="mr-2 h-4 w-4"/>Import profile JSON<input className="sr-only" type="file" accept="application/json,.json" onChange={e=>{const file=e.target.files?.[0];if(file)void importBuildProfile(file);e.currentTarget.value='';}}/></label></div>
    </section>
<section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
      <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">6. Build and release</h2></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>Build profile<select className={inputClass} value={buildProfile} onChange={e=>{const value=e.target.value as typeof buildProfile;setBuildProfile(value);if(value==='offline')setOfflineMode(true);}}><option value="testing">Testing · debug APK</option><option value="offline">Offline · debug APK</option><option value="release-prep">Release preparation · debug APK</option></select><span className="mt-1 block text-[11px]">Profiles change the packaged build configuration. Every current cloud build is debug-signed; release preparation does not create a production-signed APK.</span></label>
        <label className={labelClass}>Release notes<textarea className={inputClass} rows={3} maxLength={4000} value={releaseNotes} onChange={e=>setReleaseNotes(e.target.value)} placeholder="What changed in this version? These notes are included in the exported build metadata."/></label>
      </div>
      <div className="rounded-xl border border-[var(--status-warning)]/30 bg-[var(--status-warning)]/5 p-3 text-xs leading-5"><AlertCircle className="mr-1 inline h-4 w-4"/> Release signing is a separate protected step. Never reuse the Android debug key for production. A stable private release keystore is required for updates to install over the previous version.</div>
      <Button disabled={!ready || busy} onClick={onBuild} className="min-h-12 w-full justify-center sm:w-auto"><Upload className="h-4 w-4"/>{busy ? 'Building your APK…' : 'Build Android APK'}</Button>
      {buildComplete && <div role="status" aria-live="polite" className="relative overflow-hidden rounded-2xl border border-[var(--status-success)]/40 bg-[var(--status-success)]/10 p-5">
        <div className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full bg-[var(--status-success)]/15 blur-3xl"/>
        <div className="relative flex flex-col items-center text-center">
          <div className="artifex-success-pop flex h-20 w-20 items-center justify-center rounded-full border border-[var(--status-success)]/30 bg-[var(--status-success)]/15 text-[var(--status-success)] shadow-lg"><svg viewBox="0 0 52 52" className="h-12 w-12" fill="none" aria-hidden="true"><circle cx="26" cy="26" r="23" stroke="currentColor" strokeWidth="2.5" className="artifex-success-ring"/><path d="m14 27 8 8 17-18" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="artifex-success-check"/></svg></div>
          <p className="mt-4 text-xs font-bold uppercase tracking-[.2em] text-[var(--status-success)]">Build completed</p>
          <h3 className="mt-1 text-xl font-bold">Your APK is ready!</h3>
          <p className="mt-2 max-w-md text-sm leading-6 text-[var(--text-secondary)]">The APK was downloaded and passed the builder&apos;s file verification. Install it on your Android device to test your app.</p>
          {lastBuild && <div className="mt-4 w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 text-left">
            <div className="flex items-center justify-between gap-2"><p className="text-[10px] font-semibold text-[var(--text-secondary)]">APK SHA-256</p><button type="button" onClick={()=>{void navigator.clipboard?.writeText(lastBuild.sha256);toast.success('SHA-256 copied.');}} className="inline-flex items-center gap-1 text-xs text-[var(--accent-primary)]"><Copy className="h-3 w-3"/>Copy</button></div>
            <p className="mt-1 break-all font-mono text-[11px]">{lastBuild.sha256}</p>
            <p className="mt-2 text-[11px] text-[var(--text-secondary)]">{(lastBuild.size/1024/1024).toFixed(2)} MiB · {lastBuild.historySaved?'Saved on this device':'Local history unavailable'}</p>
          </div>}
          <div className="mt-4 grid w-full max-w-md grid-cols-2 gap-2 text-left">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3"><p className="text-[10px] text-[var(--text-secondary)]">APP NAME</p><p className="mt-1 truncate text-sm font-semibold">{name}</p></div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3"><p className="text-[10px] text-[var(--text-secondary)]">VERSION</p><p className="mt-1 text-sm font-semibold">{versionName} ({versionCode})</p></div>
          </div>
          <button type="button" onClick={()=>setBuildComplete(false)} className="mt-4 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bg-main)]">Build another APK</button>
        </div>
      </div>}
      {busy && <div role="status" aria-live="polite" className="overflow-hidden rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/5 p-4">
        <div className="flex items-center gap-3"><span className="rounded-xl bg-[var(--accent-primary)]/15 p-2 text-[var(--accent-primary)]"><Loader2 className="h-5 w-5 animate-spin"/></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold">Your Android app is being built</p><p className="mt-1 text-xs text-[var(--text-secondary)]">{status || 'Preparing build…'}</p></div><span className="text-xs font-semibold text-[var(--accent-primary)] animate-pulse">IN PROGRESS</span></div>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[var(--border-subtle)]"><div className="h-full w-2/5 rounded-full bg-[var(--accent-primary)]" style={{animation:'artifex-apk-progress 1.6s ease-in-out infinite alternate'}}/></div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-[10px] text-[var(--text-secondary)]"><span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3"/>Package</span><span className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin"/>Compile</span><span className="flex items-center gap-1"><Clock3 className="h-3 w-3"/>Download</span></div>
        <p className="mt-3 text-xs text-[var(--text-secondary)]">Keep this page open while the build runs. It may take several minutes; the APK downloads automatically when ready.</p>
      </div>}
      <div className="grid gap-2 sm:grid-cols-3"><div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3"><p className="text-xs font-semibold">Before building</p><p className="mt-1 text-[11px] leading-5 text-[var(--text-secondary)]">Check your main HTML file, linked assets and package ID.</p></div><div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3"><p className="text-xs font-semibold">During build</p><p className="mt-1 text-[11px] leading-5 text-[var(--text-secondary)]">Keep this page open while the cloud runner works.</p></div><div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3"><p className="text-xs font-semibold">After download</p><p className="mt-1 text-[11px] leading-5 text-[var(--text-secondary)]">Install and test on a device before sharing the APK.</p></div></div>
      <p className="text-[11px] text-[var(--text-secondary)]">Build runs in a temporary isolated workspace. Your source project is not added to Artifact Library.</p>
    </section>
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><History className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">7. Local APK build history</h2></div><button type="button" onClick={()=>void refreshBuildHistory()} className="text-xs font-medium text-[var(--accent-primary)]">Refresh</button></div>
      <p className="text-xs text-[var(--text-secondary)]">Build records and APK files are stored only in this browser on this device. Clearing site data or browser storage removes them.</p>
      {historyLoading ? <p className="text-xs text-[var(--text-secondary)]">Loading local history…</p> : buildHistory.length===0 ? <p className="rounded-xl bg-[var(--bg-main)] p-4 text-xs text-[var(--text-secondary)]">No saved builds yet. Your successful APK builds will appear here.</p> : <div className="space-y-2">
        {buildHistory.map(item=><div key={item.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-semibold">{item.appName}</p><p className="mt-1 text-[11px] text-[var(--text-secondary)]">{item.versionName} ({item.versionCode}) · {(item.size/1024/1024).toFixed(2)} MiB</p><p className="mt-1 text-[10px] text-[var(--text-secondary)]">{new Date(item.builtAt).toLocaleString()}</p></div><div className="flex shrink-0 gap-2"><button type="button" onClick={()=>downloadStoredApk(item.id).then(ok=>ok?toast.success('APK download started.'):toast.error('Saved APK file is unavailable.')).catch(()=>toast.error('Could not read saved APK.'))} className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-2 text-xs"><Download className="h-3.5 w-3.5"/>Download</button><button type="button" aria-label="Delete saved APK" onClick={()=>deleteApkBuild(item.id).then(refreshBuildHistory).then(()=>toast.success('Build removed from local history.')).catch(()=>toast.error('Could not delete build.'))} className="rounded-lg border border-[var(--border-subtle)] p-2 text-[var(--status-danger)]"><Trash2 className="h-3.5 w-3.5"/></button></div></div>
          <p className="mt-2 break-all font-mono text-[10px] text-[var(--text-secondary)]">SHA-256: {item.sha256}</p>
        </div>)}
      </div>}
    </section>
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-[var(--accent-primary)]"/><h2 className="font-semibold">Included in your APK</h2></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex gap-3 rounded-xl bg-[var(--bg-main)] p-3"><Zap className="mt-0.5 h-4 w-4 text-[var(--accent-primary)]"/><div><p className="text-sm font-medium">Native Android package</p><p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">HTML5 app bundled inside a Capacitor Android shell, ready for sideload installation.</p></div></div>
        <div className="flex gap-3 rounded-xl bg-[var(--bg-main)] p-3"><ShieldCheck className="mt-0.5 h-4 w-4 text-[var(--accent-primary)]"/><div><p className="text-sm font-medium">Permission-aware build</p><p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">Only the selected Android capabilities are added to the manifest.</p></div></div>
        <div className="flex gap-3 rounded-xl bg-[var(--bg-main)] p-3"><ImagePlus className="mt-0.5 h-4 w-4 text-[var(--accent-primary)]"/><div><p className="text-sm font-medium">Custom app branding</p><p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">Launcher icon, native splash assets and optional HTML splash artwork.</p></div></div>
        <div className="flex gap-3 rounded-xl bg-[var(--bg-main)] p-3"><Info className="mt-0.5 h-4 w-4 text-[var(--accent-primary)]"/><div><p className="text-sm font-medium">Build details</p><p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">Android API 36 target · minimum API 24 · APK checksum included in workflow output.</p></div></div>
      </div>
      <div className="rounded-xl border border-[var(--status-warning)]/30 bg-[var(--status-warning)]/5 p-3 text-xs leading-5 text-[var(--text-secondary)]"><strong className="text-[var(--text-primary)]">Testing vs production:</strong> The current one-click output is a debug-signed APK for testing and sideloading. For long-term updates, use a private release keystore and keep it backed up securely. Google Play publishing is not part of this builder flow.</div>
    </section>
    <style>{'@keyframes artifex-apk-progress{from{transform:translateX(-25%)}to{transform:translateX(175%)}} @keyframes artifex-success-pop{0%{transform:scale(.55);opacity:0}70%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}} @keyframes artifex-success-ring{0%{stroke-dasharray:0 145}100%{stroke-dasharray:145 145}} @keyframes artifex-success-check{0%{stroke-dasharray:0 40;opacity:0}100%{stroke-dasharray:40 40;opacity:1}} .artifex-success-pop{animation:artifex-success-pop .55s cubic-bezier(.2,.8,.2,1) both} .artifex-success-ring{stroke-dasharray:145;animation:artifex-success-ring .65s ease-out both} .artifex-success-check{stroke-dasharray:40;animation:artifex-success-check .45s .35s ease-out both} @media(prefers-reduced-motion:reduce){.artifex-success-pop,.artifex-success-ring,.artifex-success-check{animation:none!important}}'}</style>
  </div>;
}
