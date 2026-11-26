import { analyzeArtifactSource } from '@/lib/evolution/analyzeArtifact';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean) {
  if (condition) { passed += 1; console.log('  PASS  ' + name); }
  else { failures.push(name); console.log('  FAIL  ' + name); }
}

function run() {
  const source = `<!doctype html>
<html><head><script src="https://cdn.example.test/app.js"></script><link rel="stylesheet" href="/app.css"></head>
<body><img src="hero.jpg"><div id="same"></div><span id="same"></span>
<button onclick="run()">Go</button><script>eval("x")</script></body></html>`;
  const result = analyzeArtifactSource(source);
  check('counts duplicate ids', result.duplicateIds.includes('same') && result.stats.duplicateIdCount === 1);
  check('finds external dependencies', result.stats.externalDependencies === 1);
  check('detects inline event handlers', result.stats.inlineHandlers === 1);
  check('detects dynamic code pattern', result.findings.some((finding) => finding.id === 'dynamic-code' && finding.level === 'error'));
  check('detects missing viewport', result.findings.some((finding) => finding.id === 'viewport'));
  check('counts script and image elements', result.stats.scripts === 2 && result.stats.images === 1);
  check('classifies external script dependency', result.dependencies.some((item) => item.kind === 'script' && item.external));
  check('reports static-analysis limitation', result.findings.some((finding) => finding.id === 'static-analysis-limit'));
  const clean = analyzeArtifactSource('<html><head><meta name="viewport" content="width=device-width"></head><body><main>Hi</main></body></html>');
  check('handles clean self-contained source', clean.stats.duplicateIdCount === 0 && clean.stats.externalDependencies === 0);

  const upgraded = analyzeArtifactSource('<div id="artx-table-csv-export"></div><div id="artx-copy-code"></div><div id="artx-word-count"></div><div id="artx-font-size-controls"></div><div id="artx-contrast-toggle"></div><div id="artx-focus-mode-toggle"></div><div class="artx-sticky-helper"></div><div class="artx-scroll-reveal"></div><div id="artx-native-share"></div><div id="artx-local-bookmarks"></div>');
  check('detects the ten new upgrade capabilities', upgraded.detectedCapabilities.length === 10);
  console.log('\\n' + passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) process.exit(1);
}
run();
