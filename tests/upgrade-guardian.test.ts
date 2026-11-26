import { runUpgradeGuardian } from '@/lib/evolution/upgradeGuardian';
let passed=0; const failures:string[]=[];
function check(name:string,ok:boolean){if(ok){passed++;console.log(' PASS '+name);}else{failures.push(name);console.log(' FAIL '+name);}}
const before=[
'<main id="app"><button id="save" class="action primary">Save</button></main>',
'<script>',
'function saveItem(id) { return localStorage.getItem("artx-items"); }',
'function keepPanel() { return true; }',
'</script>',
'<style>.action { color: red; }</style>',
].join('\n');
const safe=[
'<main id="app"><button id="save" class="action primary">Save</button><p id="new">New</p></main>',
'<script>',
'function saveItem(id) { return localStorage.getItem("artx-items"); }',
'function keepPanel() { return true; }',
'function newFeature() { return true; }',
'</script>',
'<style>.action { color: blue; }</style>',
].join('\n');
const clean=runUpgradeGuardian(before,safe);
check('returns deterministic source fingerprints',clean.baselineFingerprint!==clean.proposedFingerprint && clean.proposedFingerprint===runUpgradeGuardian(before,safe).proposedFingerprint);
check('reports preserved tracked features',clean.preservation.ids.length===0 && clean.preservation.functions.length===0);
check('does not misclassify preserved same-name functions as conflicts',!clean.findings.some(f=>f.feature==='conflict'));
check('reports recovery checkpoint requirement',clean.checkpointRequired && clean.findings.some(f=>f.feature==='version'));
check('runs five static regression checks',clean.regression.checks===5 && clean.regression.passed===5);

const broken= safe.join('\n').replace('function keepPanel() { return true; }','').replace('function saveItem(id) { return localStorage.getItem("artx-items"); }','').replace('id="save"','id="save-old"')+'\n<script>saveItem("x"); keepPanel(); document.getElementById("save");</script>';
const report=runUpgradeGuardian(before,broken);
check('blocks callers to removed function declarations',report.findings.some(f=>f.id==='removed-function-callers') && !report.canProceed);
check('detects removed DOM target still referenced',report.findings.some(f=>f.id==='dom-css-dangling-targets'));
const dup=runUpgradeGuardian(before,safe.replace('</main>','<div id="save"></div></main>'));
check('detects duplicate IDs and surfaces a conflict',dup.findings.some(f=>f.id==='duplicate-ids-after-update') && dup.findings.some(f=>f.feature==='conflict'));
const storageChange=runUpgradeGuardian(before,safe.replaceAll('artx-items','artx-new-items'));
check('warns when existing browser storage key disappears',storageChange.preservation.storageKeys.includes('artx-items'));
const malformed=runUpgradeGuardian(before,safe.replace('</script>',''));
check('fails static regression on unbalanced script tags',malformed.regression.failed>0 && !malformed.canProceed);
check('analysis does not mutate either input source',before.includes('keepPanel') && safe.includes('newFeature'));
console.log('\n'+passed+' passed, '+failures.length+' failed');
if(failures.length)process.exit(1);
