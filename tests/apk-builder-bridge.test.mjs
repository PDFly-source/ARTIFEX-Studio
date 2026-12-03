import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../lib/apk-builder/packageBuilder.ts',import.meta.url),'utf8');
const workflow=readFileSync(new URL('../.github/workflows/android-apk.yml',import.meta.url),'utf8');
const packageJson=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const checks=[
 ['native bridge is included in the generated build package',source.includes("zip.file('scripts/native-bridge.ts'") && source.includes('artifex-native.js')],
 ['native bridge bundles into the packaged app before Capacitor sync',workflow.includes('npx esbuild scripts/native-bridge.ts') && workflow.indexOf('npx esbuild scripts/native-bridge.ts')<workflow.indexOf('npx cap sync android')],
 ['native share and file picker APIs are present',source.includes('share:async') && source.includes('pickFile,')],
 ['network state and network change events are exposed',source.includes('Network.getStatus()') && source.includes('networkStatusChange')],
 ['device information and native back handling are exposed',source.includes('Device.getInfo()') && source.includes('App.addListener(\'backButton\'')],
 ['camera, location and local notification APIs are included',source.includes('Camera.getPhoto') && source.includes('Geolocation.getCurrentPosition') && source.includes('LocalNotifications.schedule')],
 ['native plugin dependencies are declared for generated app',source.includes("'@capacitor/share':'^8.0.0'") && source.includes("'@capacitor/network':'^8.0.0'") && source.includes("'@capacitor/camera':'^8.0.0'") && source.includes("'@capacitor/geolocation':'^8.0.0'") && source.includes("'@capacitor/local-notifications':'^8.0.0'")],
 ['manifest setup adds network state permission',workflow.includes('android.permission.ACCESS_NETWORK_STATE')],
 ['orientation configuration is applied to Android activity',workflow.includes("re.search(r'<activity\\b'") && workflow.includes('android:screenOrientation=')],
 ['APK bridge regression test is part of CI',packageJson.scripts['test:ci'].includes('test:apk-builder-bridge')],
 ['native bridge remains bundled as a local asset for offline operation',source.includes("appSource.replace(/<\\/body") && source.includes('./artifex-native.js')]
];
let failed=0;
for(const [name,ok] of checks){console.log((ok?'PASS ':'FAIL ')+name);if(!ok)failed++;}
console.log((checks.length-failed)+' passed, '+failed+' failed');
if(failed)process.exit(1);
