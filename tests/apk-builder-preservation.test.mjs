import { readFileSync } from 'node:fs';
const builder=readFileSync(new URL('../lib/apk-builder/packageBuilder.ts',import.meta.url),'utf8');
const workflow=readFileSync(new URL('../.github/workflows/android-apk.yml',import.meta.url),'utf8');
const checks=[
 ['main HTML5 file is copied directly without rewriting',builder.includes("web.file('index.html',o.htmlFile)")],
 ['HTML splash is not injected into the main document',!builder.includes('appSource=') && !builder.includes('artifex-html-splash')],
 ['HTML splash remains a separate packaged asset',builder.includes("web.file(splashHtmlName,await o.customSplash!.text())") || builder.includes("web.file(splashHtmlName, o.customSplash)") || builder.includes("web.file(splashHtmlName,await o.customSplash.text())")],
 ['Auto rotate maps to full sensor orientation',workflow.includes('"unspecified":"fullSensor"')],
 ['portrait and landscape locks are applied from build config',workflow.includes('"portrait":"portrait","landscape":"landscape"')],
 ['Android activity keeps hardware acceleration enabled',workflow.includes('android:hardwareAccelerated="true"')],
];
let failed=0; for(const [name,ok] of checks){console.log((ok?'PASS ':'FAIL ')+name);if(!ok)failed++;}
console.log((checks.length-failed)+' passed, '+failed+' failed'); if(failed)process.exit(1);
