import JSZip from 'jszip';

export interface ApkBuilderOptions {
  htmlFile: File; supportFiles: File[]; appName: string; packageId: string;
  versionName: string; versionCode: number; description: string; tagline: string;
  themeColor: string; customIcon?: File | null; customSplash?: File | null;
  orientation?: 'portrait' | 'landscape' | 'unspecified';
  offlineMode?: boolean;
  permissions?: { camera: boolean; microphone: boolean; location: boolean; notifications: boolean; files: boolean };
}
const safePath=(v:string)=>{const p=v.replace(/\\/g,'/').split('/').filter(x=>x&&x!=='.'&&x!=='..');if(!p.length)throw new Error('Invalid supporting-file path.');return p.join('/')};
const slug=(v:string)=>v.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,36)||'app';
const esc=(v:string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
async function png(svg:string,w:number,h:number):Promise<Blob>{const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));try{const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');if(!x)throw new Error('Image renderer unavailable.');x.drawImage(im,0,0,w,h);return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('PNG render failed.')),'image/png'));}finally{URL.revokeObjectURL(url)}}
async function imagePng(file:File,limit:number):Promise<Blob>{if(!file.type.startsWith('image/')||file.size>limit)throw new Error('Invalid or oversized branding image.');const u=URL.createObjectURL(file);try{const im=new Image();im.src=u;await im.decode();const s=Math.min(1,2048/Math.max(im.naturalWidth,im.naturalHeight));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.naturalWidth*s));c.height=Math.max(1,Math.round(im.naturalHeight*s));const x=c.getContext('2d');if(!x)throw new Error('Image renderer unavailable.');x.drawImage(im,0,0,c.width,c.height);return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('Image conversion failed.')),'image/png'));}finally{URL.revokeObjectURL(u)}}
async function splashPng(file:File,limit:number,bg:string):Promise<Blob>{if(!file.type.startsWith('image/')||file.size>limit)throw new Error('Invalid or oversized splash image.');const u=URL.createObjectURL(file);try{const im=new Image();im.src=u;await im.decode();const size=2732,c=document.createElement('canvas');c.width=size;c.height=size;const x=c.getContext('2d');if(!x)throw new Error('Splash renderer unavailable.');x.fillStyle=bg;x.fillRect(0,0,size,size);const scale=Math.min(size/im.naturalWidth,size/im.naturalHeight),w=im.naturalWidth*scale,h=im.naturalHeight*scale;x.drawImage(im,(size-w)/2,(size-h)/2,w,h);return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('Splash image conversion failed.')),'image/png'));}finally{URL.revokeObjectURL(u)}}
function analyse(source:string,color:string){const d=new DOMParser().parseFromString(source,'text/html');const title=d.querySelector('title')?.textContent?.trim()||'';const description=d.querySelector('meta[name="description"]')?.getAttribute('content')||'';const text=(title+' '+description+' '+(d.body?.textContent||'').slice(0,4000)).toLowerCase();const found=[...source.matchAll(/#[0-9a-f]{6}\b/gi)].map(x=>x[0].toUpperCase());const colors=[...new Set(found)].slice(0,2);if(!colors.length)colors.push(/^#[0-9a-f]{6}$/i.test(color)?color:'#2563EB');if(colors.length===1)colors.push('#8B5CF6');const keywords=['media','music','video','photo','shop','store','finance','travel','food','game','fitness','education','portfolio','dashboard','chat','social'].filter(x=>text.includes(x));return{title,description,colors,keywords};}
function markSvg(colors:string[]){return '<defs><linearGradient id="g"><stop stop-color="'+colors[0]+'"/><stop offset="1" stop-color="'+colors[1]+'"/></linearGradient></defs><rect x="24" y="24" width="976" height="976" rx="230" fill="#0B1022"/><rect x="44" y="44" width="936" height="936" rx="210" fill="url(#g)"/><path d="M300 260h250c180 0 300 110 300 250S730 760 550 760H300V260zm175 150v200h60c80 0 135-38 135-100s-55-100-135-100h-60z" fill="none" stroke="#fff" stroke-width="68" stroke-linejoin="round"/>';}
export async function buildApkBuilderPackage(o:ApkBuilderOptions):Promise<Blob>{
 if(!o.htmlFile||!/\.(html|htm)$/i.test(o.htmlFile.name))throw new Error('Upload the main HTML5 file first. This is mandatory.');
 if(o.htmlFile.size>15*1024*1024)throw new Error('Main HTML file exceeds 15 MiB.');
 const source=await o.htmlFile.text();if(!/^\s*<!doctype html/i.test(source.slice(0,1000))||!/<html[\s>]/i.test(source.slice(0,10000)))throw new Error('A valid HTML5 document with <!doctype html> is required.');
 if(!o.appName.trim())throw new Error('App name is required.');
 if(!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/i.test(o.packageId))throw new Error('Package ID must look like com.company.myapp.');
 if(!Number.isInteger(o.versionCode)||o.versionCode<1)throw new Error('Version code must be a positive whole number.');
 const meta=analyse(source,o.themeColor), colors=meta.colors;
 const symbol='<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">'+markSvg(colors)+'</svg>';
 const lockup='<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="500" viewBox="0 0 1600 500"><rect width="1600" height="500" fill="none"/><g transform="translate(25 0) scale(.47)">'+markSvg(colors)+'</g><text x="540" y="205" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="108" font-weight="700">'+esc(o.appName.slice(0,28))+'</text><path d="M540 270H1500" stroke="'+colors[0]+'" stroke-width="6"/><text x="540" y="365" fill="#E0E7FF" font-family="Arial,sans-serif" font-size="34" letter-spacing="6">'+esc(o.tagline.slice(0,52))+'</text></svg>';
 const icon=o.customIcon?await imagePng(o.customIcon,4*1024*1024):await png(symbol,1024,1024);
 const splashIsHtml=!!o.customSplash&&(/\.(html?|xhtml)$/i.test(o.customSplash.name)||o.customSplash.type==='text/html');
 let splashHtmlName='';
 if(splashIsHtml){
   if(o.customSplash!.size>4*1024*1024)throw new Error('HTML splash file exceeds 4 MiB.');
   const splashSource=await o.customSplash!.text();
   if(!/<html[\s>]/i.test(splashSource)&&!/<body[\s>]/i.test(splashSource))throw new Error('The selected HTML splash must contain a valid HTML or body element.');
   splashHtmlName=safePath(o.customSplash!.name).split('/').pop()||'ARTIFEX_Splash.html';
 }
 const brand=splashIsHtml?await png(lockup,1600,500):o.customSplash?await splashPng(o.customSplash,8*1024*1024,o.themeColor):await png(lockup,1600,500);
 const zip=new JSZip(),web=zip.folder('www');if(!web)throw new Error('Cannot create web app folder.');
 // Never rewrite, inject into, or normalize the user's main HTML5 document.
 web.file('index.html',o.htmlFile);
 if(splashIsHtml&&o.customSplash)web.file(splashHtmlName,await o.customSplash.text());
 if(o.customSplash&&!splashIsHtml)web.file('artifex-custom-splash.png',new Uint8Array(await brand.arrayBuffer()));
 for(const f of o.supportFiles){const raw=f.webkitRelativePath||f.name;const relative=f.webkitRelativePath?raw.split('/').slice(1).join('/'):raw;const path=safePath(relative);if(path.toLowerCase()!==o.htmlFile.name.toLowerCase()&&path.toLowerCase()!=='index.html')web.file(path,f);}
 zip.file('assets/icon-only.png',new Uint8Array(await icon.arrayBuffer()));
 zip.file('assets/icon.png',new Uint8Array(await icon.arrayBuffer()));
 zip.file('assets/splash.png',new Uint8Array(await brand.arrayBuffer()));
 zip.file('assets/branding.png',new Uint8Array(await brand.arrayBuffer()));
 web.file('manifest.webmanifest',JSON.stringify({name:o.appName,short_name:o.appName.slice(0,24),description:o.description,start_url:'./',scope:'./',display:'standalone',background_color:o.themeColor,theme_color:o.themeColor,icons:[{src:'./icons/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any maskable'}]},null,2));
 zip.file('app-meta.json',JSON.stringify({appName:o.appName,packageId:o.packageId,versionName:o.versionName,versionCode:o.versionCode,description:o.description,tagline:o.tagline,targetSdk:36,minSdk:24,buildType:'release',htmlAnalysis:meta,splashMode:splashIsHtml?'native-then-html-in-app-splash':(o.customSplash?'native-custom-image':'native-default-branding'),htmlSplashFile:splashHtmlName||null,supportFileCount:o.supportFiles.length},null,2));
 zip.file('android-build-config.json',JSON.stringify({schemaVersion:1,appName:o.appName,packageId:o.packageId,versionName:o.versionName,versionCode:o.versionCode,targetSdk:36,minSdk:24,orientation:o.orientation||'unspecified',offlineMode:o.offlineMode??true,themeColor:o.themeColor,permissions:o.permissions||{camera:false,microphone:false,location:false,notifications:true,files:true}},null,2));
 zip.file('capacitor.config.ts',"import type { CapacitorConfig } from '@capacitor/cli';\nconst config: CapacitorConfig = { appId: "+JSON.stringify(o.packageId)+", appName: "+JSON.stringify(o.appName)+", webDir: 'www', plugins: { SplashScreen: { launchShowDuration: 2800, launchAutoHide: true, backgroundColor: "+JSON.stringify(o.themeColor)+", androidSplashResourceName: 'splash', androidScaleType: 'CENTER_CROP', splashFullScreen: true, splashImmersive: true, showSpinner: false } } };\nexport default config;\n");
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
  '<item name="android:background">@drawable/splash</item>',
  '<item name="android:windowSplashScreenAnimatedIcon">'+(htmlSplash?'@drawable/artifex_transparent':'@drawable/splash')+'</item>',
  ...(htmlSplash?[]:['<item name="android:windowSplashScreenBrandingImage">@drawable/branding</item>']),
  '<item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>'
];
for(const item of items){const name=item.match(/name="([^"]+)"/)[1];if(!xml.includes(name))xml=xml.replace(re,m=>m+'\n    '+item);}
writeFileSync(styles,xml);
console.log(htmlSplash?'HTML splash mode: system splash reduced to a plain matching background with transparent icon.':'Native branded splash configured.');
`);
 zip.file('package.json',JSON.stringify({name:slug(o.appName),version:'1.0.0',private:true,scripts:{'android:prepare':'npx cap add android && npx cap sync android && npx capacitor-assets generate --android && node scripts/apply-native-branding.mjs'},dependencies:{'@capacitor/android':'^8.0.0','@capacitor/core':'^8.0.0','@capacitor/splash-screen':'^8.0.0'},devDependencies:{'@capacitor/cli':'^8.0.0','@capacitor/assets':'^3.0.5',typescript:'^5.9.3'}},null,2));
 zip.file('scripts/apply-artifex-android-bridge.mjs', String.raw\`import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
const config=JSON.parse(readFileSync('android-build-config.json','utf8'));
const meta=JSON.parse(readFileSync('app-meta.json','utf8'));
const javaPath=resolve('android/app/src/main/java',config.packageId.replace(/\\\\./g,'/'),'MainActivity.java');
mkdirSync(dirname(javaPath),{recursive:true});
const htmlSplash=meta.splashMode==='native-then-html-in-app-splash';
const imageSplash=meta.splashMode==='native-custom-image';
const splashMarkup=htmlSplash
 ? '<iframe title="App splash" src="'+String(meta.htmlSplashFile||'').replace(/["<>]/g,'')+'" style="width:100%;height:100%;border:0;background:'+config.themeColor+'"></iframe>'
 : (imageSplash ? '<img alt="" src="artifex-custom-splash.png" style="width:100%;height:100%;object-fit:contain">' : '');
const overlay=splashMarkup
 ? "try{var root=document.createElement('div');root.id='__artifex_splash';root.style.cssText='position:fixed;inset:0;z-index:2147483647;background:"+config.themeColor+";display:flex;align-items:center;justify-content:center';root.innerHTML="+JSON.stringify(splashMarkup)+";document.documentElement.appendChild(root);setTimeout(function(){root.style.transition='opacity .25s';root.style.opacity='0';setTimeout(function(){root.remove()},300)},2600)}catch(e){}"
 : '';
const js="(function(){try{if(window.__artifexBridgeReady)return;window.__artifexBridgeReady=true;var native=window.ArtifexNative;if(native){window.ArtifexNativeOrientation={lock:function(v){native.setOrientation(String(v||''))},unlock:function(){native.setOrientation('unlock')}};if(screen&&screen.orientation){try{screen.orientation.lock=function(v){native.setOrientation(String(v||''));return Promise.resolve()};screen.orientation.unlock=function(){native.setOrientation('unlock')}}catch(e){}}}"+overlay+"}catch(e){}})();";
const javaSource =
 'package '+config.packageId+';\\n'+
 'import android.content.pm.ActivityInfo;\\nimport android.os.Bundle;\\nimport android.webkit.JavascriptInterface;\\nimport android.webkit.WebView;\\nimport com.getcapacitor.BridgeActivity;\\nimport com.getcapacitor.WebViewListener;\\n'+
 'public class MainActivity extends BridgeActivity {\\n'+
 ' private final Object artifexNative=new Object(){ @JavascriptInterface public void setOrientation(String value){runOnUiThread(()->{if(value==null||value.equalsIgnoreCase("unlock")||value.equalsIgnoreCase("any"))setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);else if(value.toLowerCase().contains("landscape"))setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);else if(value.toLowerCase().contains("portrait"))setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);});}};\\n'+
 ' @Override protected void onCreate(Bundle savedInstanceState){super.onCreate(savedInstanceState);if(getBridge()==null)return;WebView webView=getBridge().getWebView();webView.addJavascriptInterface(artifexNative,"ArtifexNative");getBridge().addWebViewListener(new WebViewListener(){@Override public void onPageLoaded(WebView view){view.evaluateJavascript('+JSON.stringify(js)+',null);}});}\\n'+
 '}\\n';
writeFileSync(javaPath,javaSource);
console.log('ARTIFEX native orientation bridge and per-app splash overlay installed; source index.html remains unchanged.');
\`);
 zip.file('README.md','# '+o.appName+'\n\nGenerated by ARTIFEX APK Builder. Capacitor 8; Android API 36 (Android 16); minimum API 24. HTML5 and assets are packaged in a temporary workspace, not Artifact Library. Native Android launch branding followed, when selected, by a full-screen HTML splash that auto-closes after 2.8 seconds.\n');
 return zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:1}});
}
