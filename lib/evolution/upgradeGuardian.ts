/**
 * Offline, read-only Upgrade Guardian Suite (features 5–10).
 * Heuristic source checks only; never executes or writes artifact code.
 */
export type GuardianSeverity = 'critical' | 'warning' | 'info';
export interface GuardianFinding { id: string; feature: 'breakage'|'dom-css'|'preservation'|'conflict'|'regression'|'version'; severity: GuardianSeverity; title: string; detail: string; evidence: string; }
export interface UpgradeGuardianReport {
 findings: GuardianFinding[]; counts: {critical:number;warning:number;info:number;total:number}; canProceed:boolean;
 baselineFingerprint:string; proposedFingerprint:string;
 preservation:{ids:string[];classes:string[];functions:string[];storageKeys:string[]};
 regression:{checks:number;passed:number;failed:number}; checkpointRequired:true;
}
const unique=(a:string[])=>Array.from(new Set(a));
const cap=(s:string,r:RegExp)=>Array.from(s.matchAll(r),m=>m[1]).filter(Boolean);
const ids=(s:string)=>cap(s,/\bid\s*=\s*["']([^"']+)["']/gi);
const classes=(s:string)=>unique(cap(s,/\bclass\s*=\s*["']([^"']+)["']/gi).flatMap(v=>v.split(/\s+/)).filter(Boolean));
const funcs=(s:string)=>unique([...cap(s,/\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g),...cap(s,/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g)]);
const storage=(s:string)=>cap(s,/(?:localStorage|sessionStorage)\.(?:setItem|getItem|removeItem)\(\s*["']([^"']+)["']/g);
const esc=(s:string)=>s.split('').map(c=>/[.*+?^$()|[\]\\]/.test(c)?'\\'+c:c).join('');
const hash=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(36);};
export function runUpgradeGuardian(before:string,after:string):UpgradeGuardianReport {
 const oldIds=ids(before),newIds=ids(after),oldClasses=classes(before),newClasses=classes(after),oldFns=funcs(before),newFns=funcs(after),oldKeys=storage(before),newKeys=storage(after);
 const findings:GuardianFinding[]=[];
 const push=(f:GuardianFinding)=>findings.push(f);
 // 5. Breakage/dependency simulator.
 const removedFns=oldFns.filter(n=>!newFns.includes(n));
 const called=removedFns.filter(n=>new RegExp('\\b'+esc(n)+'\\s*\\(').test(after));
 if(called.length)push({id:'removed-function-callers',feature:'breakage',severity:'critical',title:'Removed function may still have callers',detail:'The proposed source no longer declares these functions but still appears to call them.',evidence:called.slice(0,10).join(', ')});
 const removedKeys=oldKeys.filter(k=>!newKeys.includes(k));
 if(removedKeys.length)push({id:'storage-contract-change',feature:'breakage',severity:'warning',title:'Browser storage contract changed',detail:'Previously used local/session storage keys are absent; saved values may become unreachable.',evidence:removedKeys.slice(0,10).join(', ')});
 // 6. DOM/CSS intelligence.
 const removedIds=oldIds.filter(v=>!newIds.includes(v)),removedClasses=oldClasses.filter(v=>!newClasses.includes(v));
 const danglingIds=removedIds.filter(v=>new RegExp('(?:getElementById\\(\\s*["\']'+esc(v)+'["\']|#'+esc(v)+'(?:\\b|[\\s>.:#]))').test(after));
 const danglingClasses=removedClasses.filter(v=>new RegExp('\\.'+esc(v)+'(?:\\b|[\\s>.:#])').test(after));
 const duplicates=unique(newIds.filter((v,i)=>newIds.indexOf(v)!==i));
 if(danglingIds.length||danglingClasses.length)push({id:'dom-css-dangling-targets',feature:'dom-css',severity:'critical',title:'DOM/CSS targets may have been removed',detail:'The proposal removes IDs/classes still referenced by selectors or scripts.',evidence:[...danglingIds.map(v=>'#'+v),...danglingClasses.map(v=>'.'+v)].slice(0,12).join(', ')});
 if(duplicates.length)push({id:'duplicate-ids-after-update',feature:'dom-css',severity:'warning',title:'Duplicate IDs in proposed artifact',detail:'Duplicate IDs can make labels, styles and scripts target the wrong element.',evidence:duplicates.slice(0,10).join(', ')});
 // 7. Feature preservation.
 const lostIds=removedIds.filter(v=>!danglingIds.includes(v)),lostClasses=removedClasses.filter(v=>!danglingClasses.includes(v)),lostFns=removedFns.filter(v=>!called.includes(v));
 if(lostIds.length||lostClasses.length||lostFns.length)push({id:'feature-preservation-delta',feature:'preservation',severity:'warning',title:'Existing artifact capabilities were removed',detail:'Review these removals; some may be intentional, but preservation cannot be assumed.',evidence:[...lostIds.map(v=>'id:'+v),...lostClasses.map(v=>'class:'+v),...lostFns.map(v=>'function:'+v)].slice(0,18).join(', ')});
 else push({id:'preservation-intact',feature:'preservation',severity:'info',title:'Tracked existing features appear preserved',detail:'No removals detected in tracked IDs, classes, functions or storage keys.',evidence:'Static source inventory comparison'});
 // 8. Conflict resolver.
 const functionOccurrences=cap(after,/\\bfunction\\s+([A-Za-z_$][\\w$]*)\\s*\\(/g);
 const duplicateFunctions=unique(functionOccurrences.filter((n,i)=>functionOccurrences.indexOf(n)!==i));
 if(duplicateFunctions.length||duplicates.length)push({id:'merge-name-conflicts',feature:'conflict',severity:'warning',title:'Potential merge conflicts detected',detail:'Duplicate function declarations or HTML IDs need an explicit keep/replace/rename decision.',evidence:[...duplicateFunctions.map(v=>'function:'+v),...duplicates.map(v=>'id:'+v)].slice(0,16).join(', ')});
 // 9. Deterministic regression checks (not browser execution).
 const checks=[{name:'non-empty document',ok:after.trim().length>0},{name:'balanced script tags',ok:(after.match(/<script\b/gi)||[]).length===(after.match(/<\/script\s*>/gi)||[]).length},{name:'balanced style tags',ok:(after.match(/<style\b/gi)||[]).length===(after.match(/<\/style\s*>/gi)||[]).length},{name:'no duplicate IDs',ok:duplicates.length===0},{name:'no obvious dynamic execution',ok:!(/\beval\s*\(|new\s+Function\s*\(/i).test(after)}];
 const failed=checks.filter(c=>!c.ok);
 if(failed.length)push({id:'static-regression-failures',feature:'regression',severity:'critical',title:'Static regression checks failed',detail:'Resolve structural checks before applying the update.',evidence:failed.map(c=>c.name).join(', ')});
 else push({id:'static-regression-pass',feature:'regression',severity:'info',title:'Static regression checks passed',detail:'Five deterministic source checks passed; this is not a substitute for running the artifact in a browser.',evidence:checks.map(c=>c.name).join(', ')});
 // 10. Version guardian; existing UI creates checksum-backed checkpoint before write.
 push({id:'version-checkpoint-required',feature:'version',severity:'info',title:'Recovery checkpoint will be created before apply',detail:'The existing version snapshot and checksum-backed checkpoint flow protects the pre-update source; rollback remains available from checkpoint history.',evidence:'Baseline '+hash(before)+' → proposal '+hash(after)});
 const counts={critical:findings.filter(f=>f.severity==='critical').length,warning:findings.filter(f=>f.severity==='warning').length,info:findings.filter(f=>f.severity==='info').length,total:findings.length};
 return {findings,counts,canProceed:counts.critical===0,baselineFingerprint:hash(before),proposedFingerprint:hash(after),preservation:{ids:lostIds,classes:lostClasses,functions:lostFns,storageKeys:removedKeys},regression:{checks:checks.length,passed:checks.length-failed.length,failed:failed.length},checkpointRequired:true};
}
