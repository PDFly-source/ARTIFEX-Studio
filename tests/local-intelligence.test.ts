import { getLocalUpgradeCatalog, matchLocalUpgrades } from '@/lib/evolution/localIntelligence';

let passed = 0;
const failures: string[] = [];
function check(name: string, condition: boolean) {
  if (condition) { passed += 1; console.log('  PASS  ' + name); }
  else { failures.push(name); console.log('  FAIL  ' + name); }
}

const SOURCE = '<!doctype html><html><body><main><h1>Existing app</h1><form><textarea maxlength="120"></textarea></form></main></body></html>';

function run() {
  const catalog = getLocalUpgradeCatalog(SOURCE);
  check('provides twenty local feature builders', catalog.length === 20);
  check('all local feature ids are unique', new Set(catalog.map((item) => item.id)).size === 20);
  check('every local feature produces a non-empty patch', catalog.every((item) => item.snippet.trim().length > 0));
  check('notification request matches toast patch', matchLocalUpgrades('Add toast notifications for success and error messages', SOURCE)[0]?.id === 'toast-center');
  check('reading progress request matches progress patch', matchLocalUpgrades('Add a reading progress bar', SOURCE)[0]?.id === 'reading-progress');
  check('copy link request matches clipboard patch', matchLocalUpgrades('Add a copy page link button', SOURCE)[0]?.id === 'copy-page-link');
  check('print request matches print/PDF patch', matchLocalUpgrades('Add print and save as PDF', SOURCE)[0]?.id === 'print-page');
  check('character counter request matches counter patch', matchLocalUpgrades('Show remaining character count in textarea', SOURCE)[0]?.id === 'live-character-counter');
  check('form validation request matches validation patch', matchLocalUpgrades('Add required form validation', SOURCE)[0]?.id === 'form-validation');
  check('private notes request matches local notes patch', matchLocalUpgrades('Add private local notes', SOURCE)[0]?.id === 'local-notes');
  check('table sorting request matches sortable table patch', matchLocalUpgrades('Make my data table sortable', SOURCE)[0]?.id === 'table-sort');
  check('image optimization request matches lazy loading patch', matchLocalUpgrades('Optimize images with lazy loading', SOURCE)[0]?.id === 'image-lazy-loading');
  check('text export request matches download patch', matchLocalUpgrades('Add download content as text export', SOURCE)[0]?.id === 'download-text');

  check('dark mode request matches theme patch', matchLocalUpgrades('Add a dark mode toggle', SOURCE)[0]?.id === 'dark-mode-toggle');
  check('Assamese romanized synonym andhar matches dark mode', matchLocalUpgrades('andhar mode add kora', SOURCE)[0]?.id === 'dark-mode-toggle');
  check('back to top request matches navigation patch', matchLocalUpgrades('Add a back to top button', SOURCE)[0]?.id === 'back-to-top');
  check('reading time request matches estimate patch', matchLocalUpgrades('Show estimated reading time', SOURCE)[0]?.id === 'reading-time');
  check('image zoom request matches lightbox patch', matchLocalUpgrades('Allow visitors to zoom images in a lightbox', SOURCE)[0]?.id === 'image-lightbox');
  check('external link security request matches safe link patch', matchLocalUpgrades('Secure external links with noopener', SOURCE)[0]?.id === 'external-link-safety');
  check('mobile table request matches responsive table patch', matchLocalUpgrades('Make table mobile responsive', SOURCE)[0]?.id === 'responsive-table');
  check('search filter request matches content search patch', matchLocalUpgrades('Add live search filter for cards', SOURCE)[0]?.id === 'text-search-filter');
  check('FAQ accordion request matches accessible accordion patch', matchLocalUpgrades('Add expandable FAQ accordion', SOURCE)[0]?.id === 'accessible-accordions');
  check('selected text request matches copy selection patch', matchLocalUpgrades('Add copy selected text button', SOURCE)[0]?.id === 'copy-selected-text');
  check('keyboard shortcut request matches shortcut patch', matchLocalUpgrades('Add keyboard navigation shortcut', SOURCE)[0]?.id === 'keyboard-top-shortcut');
\n  check('unknown requests are not guessed', matchLocalUpgrades('Invent a custom blockchain-powered holographic AI editor', SOURCE).length === 0);
  const withToast = SOURCE + '<div id="artx-toast-region"></div>';
  check('already installed feature is excluded', !matchLocalUpgrades('Add toast notification', withToast).some((item) => item.id === 'toast-center'));
  check('empty prompt returns no matches', matchLocalUpgrades('   ', SOURCE).length === 0);
  console.log('\\n' + passed + ' passed, ' + failures.length + ' failed');
  if (failures.length) process.exit(1);
}
run();
