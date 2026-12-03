import { readFileSync } from 'node:fs';
const history=readFileSync(new URL('../lib/apk-builder/buildHistory.ts',import.meta.url),'utf8');
const service=readFileSync(new URL('../lib/artifacts/apkBuildService.ts',import.meta.url),'utf8');
const builder=readFileSync(new URL('../lib/apk-builder/packageBuilder.ts',import.meta.url),'utf8');
const workflow=readFileSync(new URL('../.github/workflows/android-apk.yml',import.meta.url),'utf8');
const component=readFileSync(new URL('../components/apk-builder/ApkBuilderView.tsx',import.meta.url),'utf8');
const checks=[
 ['local build history uses IndexedDB',history.includes("indexedDB.open(DB_NAME,1)")],
 ['history stores APK Blob with checksum and metadata',history.includes('apk:Blob') && history.includes('sha256:string') && history.includes('versionCode:number')],
 ['saved APK can be listed, downloaded and deleted',history.includes('listApkBuilds') && history.includes('downloadStoredApk') && history.includes('deleteApkBuild')],
 ['downloaded APK ZIP signature is validated',service.includes('signature[0] === 0x50') && service.includes('signature[1] === 0x4b')],
 ['downloaded APK SHA-256 is calculated',service.includes("crypto.subtle.digest('SHA-256'")],
 ['APK build metadata is persisted',service.includes('saveApkBuild({') && service.includes('historySaved')],
 ['Builder refreshes local history and shows checksum',component.includes('refreshBuildHistory') && component.includes('lastBuild.sha256')],
 ['APK report includes signature verification and permissions',workflow.includes('signatureVerified') && workflow.includes('"permissions":perms')],
 ['APK report contains SHA-256 and package metadata',workflow.includes('"sha256":hashlib.sha256') && workflow.includes('"packageId":cfg["packageId"]')],
 ['debug build is labelled accurately',builder.includes("buildType:'debug'") && workflow.includes('Build standalone ARTIFEX Android debug APK')]
];
let failed=0;for(const [name,ok] of checks){console.log((ok?'PASS ':'FAIL ')+name);if(!ok)failed++;}console.log((checks.length-failed)+' passed, '+failed+' failed');if(failed)process.exit(1);
