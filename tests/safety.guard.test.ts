/**
 * Safety layer checks: pre-merge guard, feature flags and checkpoint rollback.
 * Runs the real modules against fake-indexeddb; no mocks of the logic.
 */
import 'fake-indexeddb/auto';

import { runStaticGuard } from '@/lib/safety/guard';
import { detectFeatures, toggleFeature, FEATURE_TOGGLE_CSS } from '@/lib/safety/features';
import {
  createCheckpoint,
  deleteCheckpoint,
  listCheckpoints,
  restoreCheckpoint,
  verifyCheckpoint,
} from '@/lib/safety/checkpoints';
import { getDb } from '@/lib/db/database';
import type { Artifact } from '@/types';

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const ORIGINAL = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Guard target</title>
  <style>.hero{color:#111}</style>
</head>
<body>
  <section id="hero" class="hero"><h1>Original</h1></section>
  <footer id="foot"><p>Footer stays</p></footer>
  <script>function boot(){return 1;}</script>
</body>
</html>`;

const merged = (extraHead = '', extraBody = '', extraScript = '') =>
  ORIGINAL.replace('</style>', `${extraHead}</style>`)
    .replace('</footer>', `</footer>${extraBody}`)
    .replace('</script>', `${extraScript}</script>`);

console.log('\n== A. Structural checks ==');
{
  const clean = runStaticGuard(ORIGINAL, merged());
  check('a clean merge is not blocked', clean.status !== 'BLOCKED', clean.summary);
  check('counts are reported', typeof clean.counts.errors === 'number' && typeof clean.counts.warnings === 'number');

  const duplicate = runStaticGuard(ORIGINAL, merged('', '<div id="hero">dup</div>'));
  check('duplicate id is an error', duplicate.errors.some((f) => f.message.includes('Duplicate id')));
  check('duplicate id blocks the merge', duplicate.status === 'BLOCKED');

  const lostRoot = runStaticGuard(ORIGINAL, '<section>only a fragment</section>');
  check('missing html root is an error', lostRoot.errors.some((f) => f.message.includes('<html>')));
  check('fragment-only merge is blocked', lostRoot.status === 'BLOCKED');

  const empty = runStaticGuard(ORIGINAL, '   ');
  check('empty merge is blocked', empty.status === 'BLOCKED');

  const brokenAnchor = runStaticGuard(ORIGINAL, merged('', '<a href="#missing">go</a>'));
  check('broken anchor is a warning', brokenAnchor.warnings.some((f) => f.message.includes('#missing')));
  check('broken anchor does not block', brokenAnchor.status !== 'BLOCKED');
}

console.log('\n== B. JavaScript checks ==');
{
  const duplicateFn = runStaticGuard(ORIGINAL, merged('', '', 'function boot(){return 2;}'));
  check('duplicate function is an error', duplicateFn.errors.some((f) => f.category === 'javascript'));
  check('duplicate function blocks', duplicateFn.status === 'BLOCKED');

  const unbalanced = runStaticGuard(ORIGINAL, merged('', '', 'if(true){'));
  check('unbalanced braces are reported', unbalanced.errors.some((f) => f.message.includes('braces')));

  const runtimeApi = runStaticGuard(ORIGINAL, merged('', '', 'new IntersectionObserver(function(){});'));
  check(
    'runtime-only API use is labelled runtime-required',
    runtimeApi.runtimeRequired.some((f) => f.message.includes('IntersectionObserver'))
  );
  check(
    'runtime-only API does not block',
    runtimeApi.status !== 'BLOCKED',
    runtimeApi.status
  );
}

console.log('\n== C. CSS and dependency checks ==');
{
  const duplicateSelector = runStaticGuard(ORIGINAL, merged('.hero{color:red}'));
  check('duplicate selector is reported', duplicateSelector.findings.some((f) => f.category === 'css'));
  check('duplicate selector does not block', duplicateSelector.status !== 'BLOCKED');

  const missingKeyframes = runStaticGuard(ORIGINAL, merged('.spin{animation:spin 1s linear infinite}'));
  check('missing keyframes is a warning', missingKeyframes.warnings.some((f) => f.message.includes('spin')));

  const external = runStaticGuard(ORIGINAL, merged('', '<script src="https://cdn.example.com/x.js"></script>'));
  check('external script is a dependency warning', external.warnings.some((f) => f.category === 'dependency'));
  check('external script does not block', external.status !== 'BLOCKED');

  const globalRule = runStaticGuard(ORIGINAL, merged('body{background:#000}'));
  check('global selector leakage is reported', globalRule.warnings.some((f) => f.message.includes('whole document')));
}

console.log('\n== D. Feature flags ==');
{
  const flagged = ORIGINAL.replace(
    '</footer>',
    `</footer>
  <section data-artx-feature="countdown" data-artx-feature-name="Countdown" data-artx-feature-version="1.2.0" data-artx-feature-description="Timer badge">
    <p>10</p>
  </section>`
  );

  const features = detectFeatures(flagged);
  check('feature is detected', features.length === 1 && features[0].id === 'countdown');
  check('feature metadata is read', features[0]?.name === 'Countdown' && features[0]?.versionAdded === '1.2.0');
  check('feature starts enabled', features[0]?.enabled === true);
  check('css-only lifecycle without hooks', features[0]?.lifecycle === 'css-only');

  const off = toggleFeature(flagged, 'countdown', false);
  check('toggle succeeds', off.ok);
  check('disabled attribute written', off.source.includes('data-artx-feature-enabled="false"'));
  check('toggle stylesheet added', off.source.includes('data-artx-feature-toggle'));
  check('toggle rule hides the wrapper', off.source.includes(FEATURE_TOGGLE_CSS));
  check('source is not deleted', off.source.includes('<p>10</p>'));
  check('detected as disabled', detectFeatures(off.source)[0]?.enabled === false);

  const back = toggleFeature(off.source, 'countdown', true);
  check('re-enable writes true', back.source.includes('data-artx-feature-enabled="true"'));
  check('only one toggle stylesheet', (back.source.match(/data-artx-feature-toggle/g) || []).length === 1);

  const unknown = toggleFeature(flagged, 'ghost', false);
  check('unknown feature is refused', !unknown.ok && unknown.source === flagged);

  const withHooks = flagged.replace('function boot(){return 1;}', 'function boot(){return 1;} window.ArtxFeatures={countdown:{enable(){},disable(){},destroy(){}}};');
  check('lifecycle hooks detected', detectFeatures(withHooks)[0]?.lifecycle === 'js-module');
}

console.log('\n== E. Checkpoints and rollback ==');
{
  const artifact: Artifact = {
    id: 'art_safety_test',
    title: 'Safety target',
    description: '',
    source: ORIGINAL,
    thumbnail: null,
    collectionId: null,
    tags: [],
    isFavorite: false,
    isPinned: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    currentVersionId: null,
    metadata: {
      byteSize: ORIGINAL.length,
      lineCount: 12,
      wordCount: 20,
      charCount: ORIGINAL.length,
      sourceFingerprint: 'x',
      hasExternalResources: false,
      externalResourceCount: 0,
      hasInlineScripts: true,
    },
  };

  await getDb().artifacts.put(artifact);

  const checkpoint = await createCheckpoint({
    artifact,
    validation: { status: 'WARNINGS', errors: 0, warnings: 2, smoke: 'passed' },
  });
  check('checkpoint created', Boolean(checkpoint.id) && checkpoint.artifactId === artifact.id);
  check('verified label when smoke passed', checkpoint.label === 'Verified Working Checkpoint');
  check('checksum stored', checkpoint.sourceChecksum.length === 64);
  check('checksum verifies', await verifyCheckpoint(checkpoint));

  const unverified = await createCheckpoint({
    artifact,
    validation: { status: 'WARNINGS', errors: 0, warnings: 1, smoke: null },
  });
  check('honest label without smoke', unverified.label === 'Pre-Update Recovery Checkpoint');

  // Change the artifact, then roll back.
  await getDb().artifacts.update(artifact.id, { source: ORIGINAL.replace('Original', 'Changed') });
  const restore = await restoreCheckpoint(checkpoint.id);
  check('restore succeeds', restore.ok, restore.error);
  const after = await getDb().artifacts.get(artifact.id);
  check('exact source restored', after?.source === ORIGINAL);
  check('identity preserved', after?.id === artifact.id);
  check('version recorded for the rollback', (await getDb().versions.where('artifactId').equals(artifact.id).count()) >= 1);
  check('rollback logged', (await getDb().activities.where('artifactId').equals(artifact.id).toArray()).some((a) => a.type === 'rollback'));

  // Checksum mismatch must refuse.
  await getDb().checkpoints.update(checkpoint.id, { sourceChecksum: 'deadbeef'.repeat(8) });
  const tampered = await restoreCheckpoint(checkpoint.id);
  check('tampered checkpoint refused', !tampered.ok);
  check('artifact untouched after refusal', (await getDb().artifacts.get(artifact.id))?.source === ORIGINAL);

  // Missing artifact must fail without throwing.
  const orphan = await createCheckpoint({
    artifact: { ...artifact, id: 'art_missing', currentVersionId: null },
    validation: { status: 'READY_TO_APPLY', errors: 0, warnings: 0, smoke: null },
  });
  await getDb().artifacts.delete('art_missing');
  const orphanRestore = await restoreCheckpoint(orphan.id);
  check('missing artifact handled', !orphanRestore.ok && Boolean(orphanRestore.error));

  await deleteCheckpoint(unverified.id);
  check('deleted checkpoint hidden from list', (await listCheckpoints(artifact.id)).every((row) => row.id !== unverified.id));
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(`Failures: ${failures.join(', ')}`);
  process.exit(1);
}
