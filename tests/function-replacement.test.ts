import { buildFunctionReplacement } from '@/lib/evolution/functionReplacement';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean | undefined) {
  if (condition) { passed += 1; console.log('  PASS  ' + name); }
  else { failures.push(name); console.log('  FAIL  ' + name); }
}

const existing = [
  '<script>',
  'function saveArtifact(id) {',
  '  return oldSave(id);',
  '}',
  'function keepLibrary() { return "untouched"; }',
  'saveArtifact("demo");',
  '</script>',
].join('\n');
const incoming = [
  '<script>',
  'function saveArtifact(id) {',
  '  return persistArtifact(id, { versioned: true });',
  '}',
  '</script>',
].join('\n');

const preview = buildFunctionReplacement(existing, incoming, 'saveArtifact');
check('creates a valid replacement preview for one matching function', preview.ok);
check('replaces only the selected function source range', preview.merged.includes('persistArtifact') && !preview.merged.includes('oldSave'));
check('preserves unrelated function code byte-for-byte', preview.merged.includes('function keepLibrary() { return "untouched"; }'));
check('preserves caller code outside the replaced function', preview.merged.includes('saveArtifact("demo");'));
check('reports references outside the function body', preview.externalReferences > 0);
check('does not mutate either input source', existing.includes('oldSave') && incoming.includes('persistArtifact'));

const missing = buildFunctionReplacement(existing, incoming, 'notThere');
check('rejects a missing target function', !missing.ok && Boolean(missing.reason));

const duplicate = buildFunctionReplacement(
  existing + '\nfunction saveArtifact(id) { return anotherSave(id); }',
  incoming,
  'saveArtifact'
);
check('rejects ambiguous duplicate existing function names', Boolean(!duplicate.ok && duplicate.reason?.includes('duplicated')));

const duplicateIncoming = buildFunctionReplacement(
  existing,
  incoming + '\nfunction saveArtifact(id) { return otherSave(id); }',
  'saveArtifact'
);
check('rejects duplicate incoming declarations', Boolean(!duplicateIncoming.ok && duplicateIncoming.reason?.includes('duplicate')));

const changedSignature = buildFunctionReplacement(
  existing,
  incoming.replace('saveArtifact(id)', 'saveArtifact(id, options)'),
  'saveArtifact'
);
check('rejects incompatible parameter counts', Boolean(!changedSignature.ok && changedSignature.reason?.includes('parameter counts')));

const changedStyle = buildFunctionReplacement(
  existing,
  incoming.replace('function saveArtifact(id)', 'const saveArtifact = (id) =>'),
  'saveArtifact'
);
check('rejects function declaration style changes', Boolean(!changedStyle.ok && changedStyle.reason?.includes('styles differ')));

console.log('\n' + passed + ' passed, ' + failures.length + ' failed');
if (failures.length) process.exit(1);
