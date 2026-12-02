import { inventoryArtifactFunctions, mapFunctionUpgrades } from '@/lib/evolution/functionMap';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean | undefined) {
  if (condition) { passed += 1; console.log('  PASS  ' + name); }
  else { failures.push(name); console.log('  FAIL  ' + name); }
}

function run() {
  const existing = `
<script>
function saveArtifact() {
  const message = "brace } inside string";
  /* } in comment */
  return message;
}
const renderPreview = (item) => {
  if (!item) { return null; }
  return { title: item.title };
};
const untouched = function () { return 'stay'; };
</script>`;
  const incoming = `
<script>
function saveArtifact() {
  return persistNewFormat();
}
const renderPreview = (item) => {
  return renderCard(item);
};
function addToolbar() { return true; }
</script>`;
  const inventory = inventoryArtifactFunctions(existing);
  check('finds named function declarations', inventory.some((item) => item.name === 'saveArtifact' && item.kind === 'function'));
  check('finds arrow function declarations', inventory.some((item) => item.name === 'renderPreview' && item.kind === 'arrow'));
  check('reports exact line ranges', inventory.every((item) => item.startLine > 0 && item.endLine >= item.startLine));
  check('keeps string and comment braces inside function body', inventory.find((item) => item.name === 'saveArtifact')?.preview.includes('brace } inside string'));
  check('classifies function-expression assignments accurately', inventory.some((item) => item.name === 'untouched' && item.kind === 'function-expression'));

  const mapped = mapFunctionUpgrades(existing, incoming);
  check('maps same-name function to a replacement candidate', mapped.candidates.some((item) => item.name === 'saveArtifact'));
  check('maps same-name arrow function to a replacement candidate', mapped.candidates.some((item) => item.name === 'renderPreview'));
  check('keeps unmatched incoming function separate', mapped.unmatchedIncoming.some((item) => item.name === 'addToolbar'));
  check('does not modify source during mapping', existing.includes('return persistNewFormat') === false && incoming.includes('return persistNewFormat'));
  check('provides static analysis limitations', mapped.notes.some((note) => note.includes('Static source inventory')));

  const ambiguous = mapFunctionUpgrades('function run(){return 1;} function run(){return 2;}', 'function run(){return 3;}');
  check('does not propose replacement when existing function names are ambiguous', ambiguous.candidates.length === 0 && ambiguous.duplicateExisting.includes('run'));

  console.log('\\n' + passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) process.exit(1);
}
run();
