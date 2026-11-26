import { inspectUpgradePatch } from '@/lib/evolution/patchPreflight';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean) {
  if (condition) { passed += 1; console.log('  PASS  ' + name); }
  else { failures.push(name); console.log('  FAIL  ' + name); }
}

function run() {
  const safe = inspectUpgradePatch('<main><h1>Existing</h1></main>', '<button id="artx-new-action" type="button">Open</button>');
  check('namespaced additive patch is safe', safe.level === 'safe');
  check('reports patch size and IDs', safe.estimatedBytes > 0 && safe.addedIds.includes('artx-new-action'));
  check('empty patch is blocked', inspectUpgradePatch('<main></main>', '').level === 'blocked');
  check('existing snippet is blocked as duplicate', inspectUpgradePatch('<div id="artx-x"></div>', '<div id="artx-x"></div>').level === 'blocked');
  check('ID conflict with artifact is blocked', inspectUpgradePatch('<div id="shared"></div>', '<button id="shared"></button>').level === 'blocked');
  check('duplicate IDs inside patch are blocked', inspectUpgradePatch('', '<div id="same"></div><span id="same"></span>').level === 'blocked');
  check('eval pattern is blocked', inspectUpgradePatch('', '<script>eval("1")</script>').level === 'blocked');
  check('remote executable script is blocked', inspectUpgradePatch('', '<script src="https://example.test/a.js"></script>').level === 'blocked');
  check('inline event handler requests review', inspectUpgradePatch('', '<button onclick="go()">Go</button>').level === 'review');
  check('global body CSS requests review', inspectUpgradePatch('', '<style>body{color:red}</style>').level === 'review');
  check('namespaced local storage is reported', inspectUpgradePatch('', '<script>localStorage.setItem("artx-notes-v1","x")</script>').findings.some((item) => item.id === 'local-storage'));
  check('un-namespaced local storage requests review', inspectUpgradePatch('', '<script>localStorage.setItem("notes","x")</script>').level === 'review');
  check('sticky feature reports missing target markup', inspectUpgradePatch('<main></main>', '<script>document.querySelectorAll("[data-artx-sticky]")</script>').level === 'review');
  check('static review limitation is always stated', safe.findings.some((item) => item.id === 'manual-review'));
  console.log('\n' + passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) process.exit(1);
}
run();
