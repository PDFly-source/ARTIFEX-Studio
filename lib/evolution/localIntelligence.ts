/**
 * ARTIFEX Local Intelligence Engine
 *
 * Deterministic, fully offline feature matching and patch generation.
 * It does not call a model, network, remote API, or backend. It proposes
 * small namespaced HTML/CSS/JS fragments for the existing merge/approval flow.
 */

export interface LocalUpgradeMatch {
  id: string;
  title: string;
  description: string;
  benefit: string;
  score: number;
  alreadyPresent: boolean;
  conflicts: string[];
  snippet: string;
}

interface LocalFeature {
  id: string;
  title: string;
  description: string;
  benefit: string;
  keywords: string[];
  conflicts: string[];
  build: () => string;
  present: (source: string) => boolean;
}

const FEATURES: LocalFeature[] = [
  {
    id: 'toast-center',
    title: 'Toast notification helper',
    description: 'Adds a reusable accessible toast region and window.artxToast(message, type).',
    benefit: 'Show success, error and info feedback without a dependency.',
    keywords: ['toast', 'notification', 'notifications', 'alert', 'snackbar', 'success message', 'error message', 'feedback message'],
    conflicts: ['An existing toast system may duplicate notifications.'],
    present: (s) => /artx-toast-region|artxToast/.test(s),
    build: () => `<div id="artx-toast-region" class="artx-toast-region" aria-live="polite" aria-atomic="false"></div>
<style>
.artx-toast-region{position:fixed;right:16px;top:16px;z-index:9999;display:grid;gap:8px;width:min(360px, calc(100vw - 32px));pointer-events:none}
.artx-toast{padding:12px 14px;border-radius:12px;background:#172033;color:#fff;box-shadow:0 8px 28px #0003;font:500 14px/1.4 system-ui;pointer-events:auto;opacity:0;transform:translateY(-6px);animation:artx-toast-in .18s ease forwards}
.artx-toast[data-type="error"]{background:#7f1d1d}.artx-toast[data-type="success"]{background:#14532d}
@keyframes artx-toast-in{to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.artx-toast{animation:none;opacity:1;transform:none}}
</style>
<script>
(function(){if(window.artxToast)return;var region=document.getElementById('artx-toast-region');if(!region)return;
window.artxToast=function(message,type){var item=document.createElement('div');item.className='artx-toast';item.dataset.type=['success','error','info'].includes(type)?type:'info';item.setAttribute('role',item.dataset.type==='error'?'alert':'status');item.textContent=String(message||'');region.appendChild(item);window.setTimeout(function(){item.remove();},3600);};})();
</script>`,
  },
  {
    id: 'reading-progress',
    title: 'Reading progress bar',
    description: 'Adds a lightweight top progress indicator based on document scroll position.',
    benefit: 'Readers can see how far they are through a long page.',
    keywords: ['reading progress', 'scroll progress', 'progress bar', 'page progress', 'reading indicator'],
    conflicts: ['An existing fixed top progress bar may overlap.'],
    present: (s) => /artx-reading-progress/.test(s),
    build: () => `<div id="artx-reading-progress" class="artx-reading-progress" role="progressbar" aria-label="Reading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div>
<style>#artx-reading-progress{position:fixed;inset:0 auto auto 0;height:3px;width:0;background:#6366f1;z-index:9998;transition:width .08s linear}</style>
<script>
(function(){var bar=document.getElementById('artx-reading-progress');if(!bar)return;var queued=false;function update(){var max=document.documentElement.scrollHeight-innerHeight;var value=max>0?Math.min(100,Math.max(0,scrollY/max*100)):0;bar.style.width=value+'%';bar.setAttribute('aria-valuenow',String(Math.round(value)));queued=false;}window.addEventListener('scroll',function(){if(!queued){queued=true;requestAnimationFrame(update);}},{passive:true});window.addEventListener('resize',update);update();})();
</script>`,
  },
  {
    id: 'copy-page-link',
    title: 'Copy page link button',
    description: 'Adds a button that copies the current page URL, with a safe fallback.',
    benefit: 'Visitors can share the current page quickly.',
    keywords: ['copy link', 'copy url', 'share link', 'share page', 'copy page url', 'clipboard'],
    conflicts: ['An existing share/copy-link button may duplicate the action.'],
    present: (s) => /artx-copy-page-link/.test(s),
    build: () => `<button id="artx-copy-page-link" type="button" class="artx-copy-page-link">Copy page link</button>
<style>.artx-copy-page-link{padding:9px 13px;border:1px solid #8888;border-radius:10px;background:transparent;color:inherit;font:inherit;cursor:pointer}.artx-copy-page-link:focus-visible{outline:2px solid #6366f1;outline-offset:3px}</style>
<script>
(function(){var button=document.getElementById('artx-copy-page-link');if(!button)return;button.addEventListener('click',async function(){var value=location.href;try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(value);}else{var field=document.createElement('textarea');field.value=value;field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();var ok=document.execCommand('copy');field.remove();if(!ok)throw new Error('Copy unavailable');}button.textContent='Link copied';}catch(error){button.textContent='Copy unavailable';}window.setTimeout(function(){button.textContent='Copy page link';},1800);});})();
</script>`,
  },
  {
    id: 'print-page',
    title: 'Print / save as PDF',
    description: 'Adds a print button and print-friendly rules without a PDF library.',
    benefit: 'Visitors can print or save the artifact as PDF from the browser.',
    keywords: ['print', 'print page', 'save as pdf', 'pdf export', 'print button'],
    conflicts: ['An existing print control may duplicate the button.'],
    present: (s) => /artx-print-page/.test(s),
    build: () => `<button id="artx-print-page" type="button" class="artx-print-page">Print / Save PDF</button>
<style>.artx-print-page{padding:9px 13px;border:1px solid #8888;border-radius:10px;background:transparent;color:inherit;font:inherit;cursor:pointer}@media print{#artx-print-page,.artx-print-page{display:none!important}body{background:#fff!important;color:#000!important}a{color:inherit!important;text-decoration:underline}}</style>
<script>(function(){var button=document.getElementById('artx-print-page');if(button)button.addEventListener('click',function(){window.print();});})();</script>`,
  },
  {
    id: 'live-character-counter',
    title: 'Live character counter',
    description: 'Adds a live counter to the first textarea that has a maxlength attribute.',
    benefit: 'Users can see remaining characters while writing.',
    keywords: ['character counter', 'character count', 'remaining character count', 'text counter', 'count characters', 'remaining characters', 'textarea counter', 'word limit'],
    conflicts: ['An existing counter on the same textarea may be duplicated.'],
    present: (s) => /artx-character-count/.test(s),
    build: () => `<style>.artx-character-count{display:block;margin-top:5px;font:12px system-ui;opacity:.7}.artx-character-count[data-limit="true"]{color:#b91c1c;opacity:1}</style>
<script>
(function(){var field=document.querySelector('textarea[maxlength],input[maxlength][type="text"]');if(!field||field.dataset.artxCounter)return;field.dataset.artxCounter='true';var counter=document.createElement('output');counter.className='artx-character-count';counter.id='artx-character-count';counter.setAttribute('aria-live','polite');field.insertAdjacentElement('afterend',counter);function update(){var max=Number(field.getAttribute('maxlength'))||0;var left=Math.max(0,max-field.value.length);counter.textContent=left+' characters remaining';counter.dataset.limit=String(left===0);}field.addEventListener('input',update);update();})();
</script>`,
  },
  {
    id: 'form-validation',
    title: 'Accessible form validation',
    description: 'Adds inline validation feedback to required fields on existing forms.',
    benefit: 'Catches missing required fields and focuses the first invalid input.',
    keywords: ['form validation', 'validate form', 'required fields', 'input validation', 'form errors', 'validation'],
    conflicts: ['Custom validation logic may need to be preserved and reviewed.'],
    present: (s) => /artx-form-error/.test(s),
    build: () => `<style>.artx-form-error{display:block;color:#b91c1c;font:12px system-ui;margin-top:4px}.artx-invalid{outline:2px solid #b91c1c!important;outline-offset:2px}</style>
<script>
(function(){document.querySelectorAll('form').forEach(function(form){if(form.dataset.artxValidation)return;form.dataset.artxValidation='true';form.addEventListener('submit',function(event){var first=null;form.querySelectorAll('[required]').forEach(function(field){var invalid=!field.checkValidity();field.classList.toggle('artx-invalid',invalid);var old=field.parentElement&&field.parentElement.querySelector(':scope > .artx-form-error');if(old)old.remove();if(invalid){if(!first)first=field;var note=document.createElement('span');note.className='artx-form-error';note.textContent=field.validationMessage||'This field is required.';field.insertAdjacentElement('afterend',note);}});if(first){event.preventDefault();first.focus();}},true);form.addEventListener('input',function(event){var field=event.target;if(field.matches('[required]')&&field.checkValidity()){field.classList.remove('artx-invalid');var note=field.parentElement&&field.parentElement.querySelector(':scope > .artx-form-error');if(note)note.remove();}});});})();
</script>`,
  },
  {
    id: 'local-notes',
    title: 'Private local notes',
    description: 'Adds a small notes panel saved only in this browser using localStorage.',
    benefit: 'Keep personal notes without an account or server.',
    keywords: ['notes', 'local notes', 'private notes', 'memo', 'notepad', 'save notes'],
    conflicts: ['An existing notes panel or localStorage key with this prefix may conflict.'],
    present: (s) => /artx-local-notes/.test(s),
    build: () => `<section id="artx-local-notes" class="artx-local-notes"><label for="artx-local-notes-input">My private notes</label><textarea id="artx-local-notes-input" rows="4" placeholder="Notes are saved on this device…"></textarea><small id="artx-local-notes-status" aria-live="polite">Saved locally on this device</small></section>
<style>.artx-local-notes{display:grid;gap:8px;max-width:560px;padding:14px;border:1px solid #8886;border-radius:12px;color:inherit}.artx-local-notes textarea{width:100%;padding:10px;border:1px solid #8888;border-radius:8px;background:transparent;color:inherit;font:inherit}.artx-local-notes small{opacity:.7}</style>
<script>
(function(){var field=document.getElementById('artx-local-notes-input');var status=document.getElementById('artx-local-notes-status');if(!field)return;var key='artx-local-notes-v1';try{field.value=localStorage.getItem(key)||'';}catch(error){status.textContent='Local storage is unavailable in this browser.';}var timer;field.addEventListener('input',function(){window.clearTimeout(timer);status.textContent='Saving…';timer=window.setTimeout(function(){try{localStorage.setItem(key,field.value);status.textContent='Saved locally on this device';}catch(error){status.textContent='Could not save in this browser.';}},250);});})();
</script>`,
  },
  {
    id: 'table-sort',
    title: 'Sortable data table',
    description: 'Makes the first table sortable by clicking its column headings.',
    benefit: 'Visitors can sort table data without a library.',
    keywords: ['sort table', 'sortable table', 'table sorting', 'sort columns', 'data table'],
    conflicts: ['Existing table sorting behavior should be checked before applying.'],
    present: (s) => /artx-table-sort/.test(s),
    build: () => `<style>.artx-table-sort th{cursor:pointer}.artx-table-sort th:focus-visible{outline:2px solid #6366f1;outline-offset:2px}.artx-table-sort th[aria-sort="ascending"]::after{content:" ↑"}.artx-table-sort th[aria-sort="descending"]::after{content:" ↓"}</style>
<script>
(function(){var table=document.querySelector('table');if(!table||table.dataset.artxSortable)return;table.dataset.artxSortable='true';table.classList.add('artx-table-sort');var head=table.tHead;if(!head||!head.rows.length)return;Array.from(head.rows[0].cells).forEach(function(th,index){th.tabIndex=0;th.setAttribute('role','button');function sort(){var rows=Array.from(table.tBodies).flatMap(function(body){return Array.from(body.rows);});var ascending=th.getAttribute('aria-sort')!=='ascending';head.querySelectorAll('[aria-sort]').forEach(function(node){node.removeAttribute('aria-sort');});th.setAttribute('aria-sort',ascending?'ascending':'descending');rows.sort(function(a,b){var x=(a.cells[index]?.textContent||'').trim(),y=(b.cells[index]?.textContent||'').trim();var nx=Number(x.replace(/[^0-9.-]/g,'')),ny=Number(y.replace(/[^0-9.-]/g,''));var numeric=x!==''&&y!==''&&Number.isFinite(nx)&&Number.isFinite(ny);var cmp=numeric?nx-ny:x.localeCompare(y,undefined,{numeric:true,sensitivity:'base'});return ascending?cmp:-cmp;});var body=table.tBodies[0];if(body)rows.forEach(function(row){body.appendChild(row);});}th.addEventListener('click',sort);th.addEventListener('keydown',function(event){if(event.key==='Enter'||event.key===' '){event.preventDefault();sort();}});});})();
</script>`,
  },
  {
    id: 'image-lazy-loading',
    title: 'Image loading optimizer',
    description: 'Adds lazy loading and async decoding to below-the-fold images.',
    benefit: 'Can reduce initial page work on image-heavy artifacts.',
    keywords: ['lazy loading', 'image optimization', 'lazy images', 'faster images', 'image performance', 'loading images'],
    conflicts: ['Hero images intended for eager loading should be excluded.'],
    present: (s) => /artx-lazy-images/.test(s),
    build: () => `<script>
(function(){document.documentElement.dataset.artxLazyImages='true';var images=Array.from(document.images);images.forEach(function(image,index){if(index>0&&!image.loading)image.loading='lazy';if(!image.decoding)image.decoding='async';});})();
</script>`,
  },
  {
    id: 'download-text',
    title: 'Download content as text',
    description: 'Adds a button to download the main content as a plain text file.',
    benefit: 'Visitors can keep an offline text copy without a server.',
    keywords: ['download text', 'export text', 'save content', 'download content', 'text export'],
    conflicts: ['An existing export/download button may overlap.'],
    present: (s) => /artx-download-text/.test(s),
    build: () => `<button id="artx-download-text" type="button" class="artx-download-text">Download text</button>
<style>.artx-download-text{padding:9px 13px;border:1px solid #8888;border-radius:10px;background:transparent;color:inherit;font:inherit;cursor:pointer}</style>
<script>
(function(){var button=document.getElementById('artx-download-text');if(!button)return;button.addEventListener('click',function(){var main=document.querySelector('main')||document.body;var text=main.innerText||main.textContent||'';var blob=new Blob([text],{type:'text/plain;charset=utf-8'});var url=URL.createObjectURL(blob);var link=document.createElement('a');link.href=url;link.download='artifact-content.txt';document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);});})();
</script>`,
  },
];

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Match a natural-language request against known local capabilities. */
export function matchLocalUpgrades(prompt: string, source: string, limit = 5): LocalUpgradeMatch[] {
  const request = normalize(prompt);
  if (!request) return [];
  const tokens = new Set(request.split(/\s+/));
  return FEATURES.map((feature) => {
    const score = feature.keywords.reduce((total, keyword) => {
      const normalized = normalize(keyword);
      if (request.includes(normalized)) return total + (normalized.includes(' ') ? 4 : 3);
      const words = normalized.split(' ');
      const overlap = words.filter((word) => tokens.has(word)).length;
      return total + (overlap === words.length ? 2 : 0);
    }, 0);
    const alreadyPresent = feature.present(source);
    return {
      id: feature.id,
      title: feature.title,
      description: feature.description,
      benefit: feature.benefit,
      score,
      alreadyPresent,
      conflicts: feature.conflicts,
      snippet: alreadyPresent ? '' : feature.build(),
    };
  }).filter((item) => item.score > 0 && !item.alreadyPresent)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Suggestions for UI cards that are relevant to this artifact and not present yet. */
export function getLocalUpgradeCatalog(source: string): LocalUpgradeMatch[] {
  return FEATURES.filter((feature) => !feature.present(source)).map((feature) => ({
    id: feature.id,
    title: feature.title,
    description: feature.description,
    benefit: feature.benefit,
    score: 0,
    alreadyPresent: false,
    conflicts: feature.conflicts,
    snippet: feature.build(),
  }));
}
