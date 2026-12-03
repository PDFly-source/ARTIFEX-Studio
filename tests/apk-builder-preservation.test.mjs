import { readFileSync } from 'node:fs';
const builder=readFileSync(new URL('../lib/apk-builder/packageBuilder.ts',import.meta.url),'utf8');
const workflow=readFileSync(new URL('../.github/workflows/android-apk.yml',import.meta.url),'utf8');
const checks=[
 ['main HTML5 file is copied directly without rewriting',builder.includes("web.file('index.html',o.htmlFile)")],
 ['HTML splash is not injected into the main document',!builder.includes('appSource=') && !builder.includes('artifex-html-splash')],
 ['HTML splash remains a separate packaged asset',builder.includes("web.file(splashHtmlName,splashSource)") && builder.includes("web.file('index.html',launchSplashHtml)") && builder.includes("window.SPLASH_NEXT='./artifex-original-index.html';")],
 ['custom HTML splash without handoff hook gets an automatic redirect',builder.includes('if(launchSplashHtml===splashSource') && builder.includes('window.location.replace(target)')],
 ['custom HTML splash preserves an existing SPLASH_NEXT hook',builder.includes('launchSplashHtml=splashSource.replace(redirect') && builder.includes("window.SPLASH_NEXT='./artifex-original-index.html';")],
 ['Auto rotate maps to full sensor orientation',workflow.includes('"unspecified":"fullSensor"')],
 ['portrait and landscape locks are applied from build config',workflow.includes('"portrait":"portrait","landscape":"landscape"')],
 ['Android activity keeps hardware acceleration enabled',workflow.includes('android:hardwareAccelerated="true"')],
];
let failed=0; for(const [name,ok] of checks){console.log((ok?'PASS ':'FAIL ')+name);if(!ok)failed++;}
console.log((checks.length-failed)+' passed, '+failed+' failed'); if(failed)process.exit(1);
