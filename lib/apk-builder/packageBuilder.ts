import JSZip from 'jszip';

export interface ApkBuilderOptions {
  htmlFile: File; supportFiles: File[]; appName: string; packageId: string;
  versionName: string; versionCode: number; description: string; tagline: string;
  themeColor: string; accentColor?: string; themeMode?: 'system' | 'light' | 'dark';
  onboardingEnabled?: boolean; onboardingTitle?: string; onboardingSubtitle?: string;
  customIcon?: File | null; customSplash?: File | null;
  orientation?: 'portrait' | 'landscape' | 'unspecified';
  offlineMode?: boolean;
  buildProfile?: 'testing' | 'offline' | 'release-prep';
  releaseNotes?: string;
  permissions?: { camera: boolean; microphone: boolean; location: boolean; notifications: boolean; files: boolean };
}
const safePath=(v:string)=>{const normalized=v.replace(/\\/g,'/');if(!normalized||normalized.startsWith('/')||/^[a-z]:\//i.test(normalized)||normalized.split('/').some(x=>x==='..'))throw new Error('Unsafe supporting-file path. Remove absolute paths and parent-directory segments.');const p=normalized.split('/').filter(x=>x&&x!=='.');if(!p.length)throw new Error('Invalid supporting-file path.');return p.join('/')};
const slug=(v:string)=>v.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,36)||'app';
const esc=(v:string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
async function png(svg:string,w:number,h:number):Promise<Blob>{const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));try{const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');if(!x)throw new Error('Image renderer unavailable.');x.drawImage(im,0,0,w,h);return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('PNG render failed.')),'image/png'));}finally{URL.revokeObjectURL(url)}}
async function imagePng(file:File,limit:number):Promise<Blob>{if(!file.type.startsWith('image/')||file.size>limit)throw new Error('Invalid or oversized branding image.');const u=URL.createObjectURL(file);try{const im=new Image();im.src=u;await im.decode();const s=Math.min(1,2048/Math.max(im.naturalWidth,im.naturalHeight));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.naturalWidth*s));c.height=Math.max(1,Math.round(im.naturalHeight*s));const x=c.getContext('2d');if(!x)throw new Error('Image renderer unavailable.');x.drawImage(im,0,0,c.width,c.height);return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('Image conversion failed.')),'image/png'));}finally{URL.revokeObjectURL(u)}}
function analyse(source:string,color:string){const d=new DOMParser().parseFromString(source,'text/html');const title=d.querySelector('title')?.textContent?.trim()||'';const description=d.querySelector('meta[name="description"]')?.getAttribute('content')||'';const text=(title+' '+description+' '+(d.body?.textContent||'').slice(0,4000)).toLowerCase();const found=[...source.matchAll(/#[0-9a-f]{6}\b/gi)].map(x=>x[0].toUpperCase());const colors=[...new Set(found)].slice(0,2);if(!colors.length)colors.push(/^#[0-9a-f]{6}$/i.test(color)?color:'#2563EB');if(colors.length===1)colors.push('#8B5CF6');const keywords=['media','music','video','photo','shop','store','finance','travel','food','game','fitness','education','portfolio','dashboard','chat','social'].filter(x=>text.includes(x));return{title,description,colors,keywords};}
function markSvg(colors:string[]){return '<defs><linearGradient id="g"><stop stop-color="'+colors[0]+'"/><stop offset="1" stop-color="'+colors[1]+'"/></linearGradient></defs><rect x="24" y="24" width="976" height="976" rx="230" fill="#0B1022"/><rect x="44" y="44" width="936" height="936" rx="210" fill="url(#g)"/><path d="M300 260h250c180 0 300 110 300 250S730 760 550 760H300V260zm175 150v200h60c80 0 135-38 135-100s-55-100-135-100h-60z" fill="none" stroke="#fff" stroke-width="68" stroke-linejoin="round"/>';}
export async function buildApkBuilderPackage(o:ApkBuilderOptions):Promise<Blob>{
 if(!o.htmlFile||!/\.(html|htm)$/i.test(o.htmlFile.name))throw new Error('Upload the main HTML5 file first. This is mandatory.');
 if(o.htmlFile.size>15*1024*1024)throw new Error('Main HTML file exceeds 15 MiB.');
 const source=await o.htmlFile.text();if(!/^\s*<!doctype html/i.test(source.slice(0,1000))||!/<html[\s>]/i.test(source.slice(0,10000)))throw new Error('A valid HTML5 document with <!doctype html> is required.');
 if(!o.appName.trim())throw new Error('App name is required.');
 if(!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/i.test(o.packageId))throw new Error('Package ID must look like com.company.myapp.');
 if(!Number.isInteger(o.versionCode)||o.versionCode<1)throw new Error('Version code must be a positive whole number.');
 const supportBytes=o.supportFiles.reduce((sum,file)=>sum+file.size,0);if(supportBytes>15*1024*1024)throw new Error('Supporting files exceed 15 MiB. Remove large or unused files.');
 const seenPaths=new Set<string>();for(const file of o.supportFiles){const raw=file.webkitRelativePath||file.name;const relative=file.webkitRelativePath?raw.split('/').slice(1).join('/'):raw;const path=safePath(relative);const key=path.toLocaleLowerCase('en-US');if(seenPaths.has(key))throw new Error('Duplicate supporting-file path: '+path+'. Keep only one copy.');seenPaths.add(key);}
 if(o.appName.trim().length>48)throw new Error('App name must be 48 characters or fewer.');if(!o.versionName.trim()||o.versionName.length>32)throw new Error('Version name is required and must be 32 characters or fewer.');if(!/^#[0-9a-f]{6}$/i.test(o.themeColor))throw new Error('Choose a valid six-digit theme colour.');
 const meta=analyse(source,o.themeColor), colors=meta.colors;
 const symbol='<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">'+markSvg(colors)+'</svg>';
 const lockup='<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="500" viewBox="0 0 1600 500"><rect width="1600" height="500" fill="none"/><g transform="translate(25 0) scale(.47)">'+markSvg(colors)+'</g><text x="540" y="205" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="108" font-weight="700">'+esc(o.appName.slice(0,28))+'</text><path d="M540 270H1500" stroke="'+colors[0]+'" stroke-width="6"/><text x="540" y="365" fill="#E0E7FF" font-family="Arial,sans-serif" font-size="34" letter-spacing="6">'+esc(o.tagline.slice(0,52))+'</text></svg>';
 const icon=o.customIcon?await imagePng(o.customIcon,4*1024*1024):await png(symbol,1024,1024);
 const splashIsHtml=!!o.customSplash&&(/\.(html?|xhtml)$/i.test(o.customSplash.name)||o.customSplash.type==='text/html');
 let splashHtmlName='';
 let appSource=source;
 if(splashIsHtml){
   if(o.customSplash!.size>4*1024*1024)throw new Error('HTML splash file exceeds 4 MiB.');
   const splashSource=await o.customSplash!.text();
   if(!/<html[\s>]/i.test(splashSource)&&!/<body[\s>]/i.test(splashSource))throw new Error('The selected HTML splash must contain a valid HTML or body element.');
   splashHtmlName=safePath(o.customSplash!.name).split('/').pop()||'ARTIFEX_Splash.html';
   const splashUrl='./'+splashHtmlName;
   const overlay='<div id="artifex-html-splash" role="dialog" aria-label="App splash screen" style="position:fixed;inset:0;z-index:2147483647;background:#000;opacity:1;transition:opacity .35s ease"><iframe title="App splash artwork" src="'+splashUrl.replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'" style="display:block;width:100%;height:100%;border:0" allow="autoplay"></iframe></div>';
   const boot='<script>(function(){function show(){var node=document.getElementById("artifex-html-splash");if(!node)return;var close=function(){if(!node.isConnected)return;node.style.opacity="0";window.setTimeout(function(){node.remove()},380)};node.addEventListener("click",close,{once:true});window.setTimeout(close,2800)}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",show,{once:true});else show()})();</script>';
   appSource=/<\/body\s*>/i.test(source)?source.replace(/<\/body\s*>/i,overlay+boot+'</body>'):source+overlay+boot;
 }
 const accent=/^#[0-9a-f]{6}$/i.test(o.accentColor||'')?(o.accentColor as string):'#8B5CF6';
 const themeMode=o.themeMode||'system';
 const themeCss='<style id="artifex-app-theme">:root{color-scheme:'+(themeMode==='system'?'light dark':themeMode)+';--artifex-primary:'+o.themeColor+';--artifex-accent:'+accent+'}'+(themeMode==='dark'?'html,body{background:#0b1020!important;color:#f8fafc!important}':themeMode==='light'?'html,body{background:#fff!important;color:#111827!important}':'@media(prefers-color-scheme:dark){html,body{background-color:#0b1020;color:#f8fafc}}')+'</style><meta name="theme-color" content="'+o.themeColor+'">';
 appSource=/<\/head\s*>/i.test(appSource)?appSource.replace(/<\/head\s*>/i,themeCss+'</head>'):themeCss+appSource;
 if(o.onboardingEnabled){
   const title=esc((o.onboardingTitle||'Welcome to your app').slice(0,64));
   const subtitle=esc((o.onboardingSubtitle||'A better experience starts here.').slice(0,140));
   const onboarding='<section id="artifex-onboarding" role="dialog" aria-modal="true" aria-labelledby="artifex-onboarding-title" style="position:fixed;inset:0;z-index:2147483000;display:none;place-items:center;padding:24px;background:linear-gradient(145deg,'+o.themeColor+',#111827);color:#fff;font-family:system-ui,sans-serif"><div style="width:min(100%,420px);text-align:center"><div style="margin:0 auto 24px;width:72px;height:72px;border-radius:24px;background:'+accent+';display:grid;place-items:center;font-size:32px">✦</div><h1 id="artifex-onboarding-title" style="font-size:28px;font-weight:750;margin:0 0 12px">'+title+'</h1><p style="font-size:15px;line-height:1.6;opacity:.82;margin:0 0 32px">'+subtitle+'</p><button id="artifex-onboarding-continue" style="width:100%;padding:15px;border:0;border-radius:14px;background:'+accent+';color:white;font-weight:700">Continue</button><button id="artifex-onboarding-skip" style="margin-top:12px;padding:12px 20px;border:0;background:transparent;color:white;opacity:.8">Skip</button></div></section>';
   const onboardingScript='<script>(function(){try{var key="artifex-onboarding-seen-v1";if(localStorage.getItem(key))return;var root=document.getElementById("artifex-onboarding");if(!root)return;root.style.display="grid";var done=function(){try{localStorage.setItem(key,"1")}catch(e){}root.remove()};document.getElementById("artifex-onboarding-continue").addEventListener("click",done);document.getElementById("artifex-onboarding-skip").addEventListener("click",done)}catch(e){}})();</script>';
   const onboardingBlock=onboarding+onboardingScript;
   appSource=/<\/body\s*>/i.test(appSource)?appSource.replace(/<\/body\s*>/i,onboardingBlock+'</body>'):appSource+onboardingBlock;
 }
 const brand=splashIsHtml?await png(lockup,1600,500):o.customSplash?await imagePng(o.customSplash,8*1024*1024):await png(lockup,1600,500);
 const zip=new JSZip(),web=zip.folder('www');if(!web)throw new Error('Cannot create web app folder.');
 appSource=/<\/body\s*>/i.test(appSource)?appSource.replace(/<\/body\s*>/i,'<script src="./artifex-native.js"></script></body>'):appSource+'<script src="./artifex-native.js"></script>';
 web.file('index.html',appSource);
 if(splashIsHtml&&o.customSplash)web.file(splashHtmlName,await o.customSplash.text());
 for(const f of o.supportFiles){const raw=f.webkitRelativePath||f.name;const relative=f.webkitRelativePath?raw.split('/').slice(1).join('/'):raw;const path=safePath(relative);if(path.toLowerCase()!=='index.html')web.file(path,f);}
 zip.file('assets/icon-only.png',new Uint8Array(await icon.arrayBuffer()));
 zip.file('assets/icon.png',new Uint8Array(await icon.arrayBuffer()));
 zip.file('assets/splash.png',new Uint8Array(await brand.arrayBuffer()));
 zip.file('assets/branding.png',new Uint8Array(await brand.arrayBuffer()));
 web.file('manifest.webmanifest',JSON.stringify({name:o.appName,short_name:o.appName.slice(0,24),description:o.description,start_url:'./',scope:'./',display:'standalone',background_color:o.themeColor,theme_color:o.themeColor,icons:[{src:'./icons/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any maskable'}]},null,2));
 zip.file('app-meta.json',JSON.stringify({appName:o.appName,packageId:o.packageId,versionName:o.versionName,versionCode:o.versionCode,description:o.description,tagline:o.tagline,targetSdk:36,minSdk:24,buildType:'debug',buildProfile:o.buildProfile||'testing',releaseNotes:(o.releaseNotes||'').slice(0,4000),htmlAnalysis:meta,splashMode:splashIsHtml?'native-then-html-in-app-splash':'single-native-system-splash',htmlSplashFile:splashHtmlName||null,supportFileCount:o.supportFiles.length,nativeBridge:true,nativeFeatures:['back-navigation','share-sheet','document-picker','network-monitor','device-info','camera','geolocation','local-notifications']},null,2));
 zip.file('android-build-config.json',JSON.stringify({schemaVersion:1,appName:o.appName,packageId:o.packageId,versionName:o.versionName,versionCode:o.versionCode,targetSdk:36,minSdk:24,orientation:o.orientation||'unspecified',offlineMode:o.offlineMode??true,buildType:'debug',buildProfile:o.buildProfile||'testing',releaseNotes:(o.releaseNotes||'').slice(0,4000),themeColor:o.themeColor,accentColor:accent,themeMode,onboardingEnabled:Boolean(o.onboardingEnabled),onboardingTitle:o.onboardingTitle||'',onboardingSubtitle:o.onboardingSubtitle||'',permissions:o.permissions||{camera:false,microphone:false,location:false,notifications:true,files:true},nativeBridge:true},null,2));
 zip.file('capacitor.config.ts',"import type { CapacitorConfig } from '@capacitor/cli';\nconst config: CapacitorConfig = { appId: "+JSON.stringify(o.packageId)+", appName: "+JSON.stringify(o.appName)+", webDir: 'www', plugins: { SplashScreen: { launchShowDuration: 0, launchAutoHide: true, backgroundColor: "+JSON.stringify(o.themeColor)+", showSpinner: false } } };\nexport default config;\n");
 zip.file('scripts/apply-native-branding.mjs', String.raw`import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
const root=process.cwd(),res=resolve(root,'android/app/src/main/res'),target=resolve(res,'drawable-nodpi');
mkdirSync(target,{recursive:true});
const meta=JSON.parse(readFileSync(resolve(root,'app-meta.json'),'utf8'));
const htmlSplash=meta.splashMode==='native-then-html-in-app-splash';
const styles=resolve(res,'values/styles.xml');
if(!existsSync(styles)) throw new Error('Android launch theme not found.');
let xml=readFileSync(styles,'utf8');
const re=/<style([^>]*name="AppTheme.NoActionBarLaunch"[^>]*)>/;
if(!re.test(xml)) throw new Error('Could not locate Android launch theme; refusing unsafe splash configuration.');
xml=xml.replace(re, (m,attrs) => '<style'+attrs.replace(/parent="[^"]+"/,'parent="Theme.SplashScreen"')+'>');
if(htmlSplash){
  // Android 12+ requires a system splash surface. Use a transparent 1px icon and no logo/branding,
  // so the user sees only the matching solid background before the HTML splash takes over.
  const drawable=resolve(res,'drawable');
  mkdirSync(drawable,{recursive:true});
  // Use aapt-safe vector XML instead of a hand-embedded PNG (which can fail AAPT2 resource compilation).
  writeFileSync(resolve(drawable,'artifex_transparent.xml'),
    '<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="1dp" android:height="1dp" android:viewportWidth="1" android:viewportHeight="1"><path android:fillColor="#00000000" android:pathData="M0,0h1v1h-1z"/></vector>');
}else{
  copyFileSync(resolve(root,'assets/branding.png'),resolve(target,'branding.png'));
}
const bg=(process.env.ARTIFEX_SPLASH_BG||'10172A').replace('#','');
const items=[
  '<item name="android:windowSplashScreenBackground">#'+bg+'</item>',
  '<item name="android:windowSplashScreenAnimatedIcon">'+(htmlSplash?'@drawable/artifex_transparent':'@mipmap/ic_launcher')+'</item>',
  ...(htmlSplash?[]:['<item name="android:windowSplashScreenBrandingImage">@drawable/branding</item>']),
  '<item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>'
];
for(const item of items){const name=item.match(/name="([^"]+)"/)[1];if(!xml.includes(name))xml=xml.replace(re,m=>m+'\n    '+item);}
writeFileSync(styles,xml);
console.log(htmlSplash?'HTML splash mode: system splash reduced to a plain matching background with transparent icon.':'Native branded splash configured.');
`);
 zip.file('package.json',JSON.stringify({name:slug(o.appName),version:'1.0.0',private:true,scripts:{'android:prepare':'npx cap add android && npx cap sync android && npx capacitor-assets generate --android && node scripts/apply-native-branding.mjs'},dependencies:{'@capacitor/android':'^8.0.0','@capacitor/core':'^8.0.0','@capacitor/splash-screen':'^8.0.0','@capacitor/app':'^8.0.0','@capacitor/share':'^8.0.0','@capacitor/network':'^8.0.0','@capacitor/device':'^8.0.0','@capacitor/camera':'^8.0.0','@capacitor/geolocation':'^8.0.0','@capacitor/local-notifications':'^8.0.0'},devDependencies:{'@capacitor/cli':'^8.0.0','@capacitor/assets':'^3.0.5',esbuild:'^0.28.2',typescript:'^5.9.3'}},null,2));
 zip.file('scripts/native-bridge.ts', String.raw`import { App } from '@capacitor/app';
import { Share } from '@capacitor/share';
import { Network } from '@capacitor/network';
import { Device } from '@capacitor/device';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import { LocalNotifications } from '@capacitor/local-notifications';

type Options={title?:string;text?:string;url?:string;files?:string[];accept?:string;multiple?:boolean;quality?:number;message?:string;at?:number};
const emit=(name:string,detail:unknown)=>window.dispatchEvent(new CustomEvent('artifex:'+name,{detail}));
const pickFile=(o:Options={})=>new Promise<File[]|null>(resolve=>{const input=document.createElement('input');input.type='file';input.accept=o.accept||'*/*';input.multiple=Boolean(o.multiple);input.onchange=()=>resolve(input.files?Array.from(input.files):null);input.oncancel=()=>resolve(null);input.click();});
const api={
 platform:()=>({native:Boolean((window as any).Capacitor?.isNativePlatform?.()),name:(window as any).Capacitor?.getPlatform?.()||'web'}),
 share:async(o:Options)=>{if(o.files?.length){if(!navigator.canShare?.({files:[]}))throw new Error('File sharing is not supported on this device.');const files=await Promise.all(o.files.map(async path=>{const response=await fetch(path);if(!response.ok)throw new Error('Could not read shared file: '+path);const blob=await response.blob();return new File([blob],path.split('/').pop()||'shared-file',{type:blob.type});}));if(!navigator.canShare({files}))throw new Error('Selected files cannot be shared.');return navigator.share({files,title:o.title,text:o.text});}if((window as any).Capacitor?.isNativePlatform?.())return Share.share({title:o.title,text:o.text,url:o.url,dialogTitle:'Share with'});if(navigator.share)return navigator.share({title:o.title,text:o.text,url:o.url});const value=[o.title,o.text,o.url].filter(Boolean).join('\n');if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);return {copied:true};}throw new Error('Share is not supported by this browser.');},
 pickFile,
 network:()=>Network.getStatus(),
 watchNetwork:()=>Network.addListener('networkStatusChange',status=>emit('network',status)),
 device:async()=>({...(await Device.getInfo()),id:await Device.getId()}),
 requestPermission:async(name:'camera'|'location'|'notifications'|'microphone')=>{if(name==='camera')return Camera.requestPermissions();if(name==='location')return Geolocation.requestPermissions();if(name==='notifications')return LocalNotifications.requestPermissions();if(name==='microphone'){if(!navigator.mediaDevices?.getUserMedia)throw new Error('Microphone capture is unavailable in this WebView.');const stream=await navigator.mediaDevices.getUserMedia({audio:true});stream.getTracks().forEach(track=>track.stop());return {microphone:'granted'};}throw new Error('Unsupported permission.');},
 capturePhoto:async(o:Options={})=>Camera.getPhoto({quality:Math.max(30,Math.min(100,o.quality||85)),allowEditing:false,resultType:CameraResultType.DataUrl,source:CameraSource.Prompt}),
 currentPosition:()=>Geolocation.getCurrentPosition({enableHighAccuracy:false,timeout:15000}),
 scheduleNotification:async(o:Options)=>{let permission=await LocalNotifications.checkPermissions();if(permission.display!=='granted')permission=await LocalNotifications.requestPermissions();if(permission.display!=='granted')throw new Error('Notification permission was not granted.');return LocalNotifications.schedule({notifications:[{id:Math.floor(Date.now()%2147483647),title:o.title||'Notification',body:o.message||o.text||'',schedule:{at:new Date(o.at||Date.now()+1000)}}]});},
 onBack:(callback:()=>void)=>App.addListener('backButton',event=>{if(event.canGoBack)window.history.back();else callback();}),
 exit:()=>App.exitApp()
};
(window as any).ArtifexNative=api;
Network.getStatus().then(status=>emit('network',status)).catch(()=>{});
Network.addListener('networkStatusChange',status=>emit('network',status)).catch(()=>{});
App.addListener('backButton',event=>{if(event.canGoBack)window.history.back();else emit('back',{});}).catch(()=>{});
Device.getInfo().then(info=>emit('device',info)).catch(()=>{});
window.dispatchEvent(new CustomEvent('artifex:ready',{detail:{version:1}}));
`);
 zip.file('README.md','# '+o.appName+'\n\nGenerated by ARTIFEX APK Builder. Capacitor 8; Android API 36 (Android 16); minimum API 24. Build profile: `+(o.buildProfile||'testing')+`. Output type: debug-signed APK only; release-prep does not sign a production APK. HTML5 and assets are packaged in a temporary workspace, not Artifact Library.\n\n## Native Android bridge\n\nThe bundled `www/artifex-native.js` exposes `window.ArtifexNative` to your app after the `artifex:ready` event. Available methods: `platform()`, `share({title,text,url})`, `pickFile({accept,multiple})`, `network()`, `watchNetwork()`, `device()`, `requestPermission(name)`, `capturePhoto({quality})`, `currentPosition()`, `scheduleNotification({title,message,at})`, `onBack(callback)`, and `exit()`.\n\nThe bridge emits `artifex:network`, `artifex:device`, and `artifex:back` events. Native permissions remain opt-in in the Builder and Android can show runtime permission prompts. File picking uses Android WebView document picker; file sharing depends on Android Web Share support. Microphone access uses WebView `getUserMedia` when supported.\n\nNative Android launch branding is followed, when selected, by a full-screen HTML splash that auto-closes after 2.8 seconds. Remote push notifications require a separate push provider; this bridge supports local scheduled notifications only.\n');
 const output=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:6}});if(output.size>20*1024*1024)throw new Error('Compressed Android build package exceeds the 20 MiB cloud limit. Remove or optimize large media assets.');return output;
}
