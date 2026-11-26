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

  {
    id: 'dark-mode-toggle',
    title: 'Dark mode toggle',
    description: 'Adds a persisted light/dark theme toggle using a namespaced localStorage key.',
    benefit: 'Let visitors switch themes and remember their preference on this device.',
    keywords: ['dark mode', 'dark theme', 'night mode', 'theme toggle', 'light dark switch', 'color theme'],
    conflicts: ['Existing theme variables or theme toggles may need integration.'],
    present: (s) => /artx-theme-toggle|artx-theme-mode/.test(s),
    build: () => `<button id="artx-theme-toggle" type="button" aria-pressed="false">Switch theme</button>
<style>
html[data-artx-theme="dark"]{color-scheme:dark;background:#111827;color:#f3f4f6}
html[data-artx-theme="dark"] body{background:#111827;color:#f3f4f6}
#artx-theme-toggle{padding:9px 13px;border:1px solid currentColor;border-radius:10px;background:transparent;color:inherit;cursor:pointer}
</style>
<script>
(function(){var root=document.documentElement,button=document.getElementById('artx-theme-toggle');if(!button)return;var key='artx-theme-mode';var mode='light';try{mode=localStorage.getItem(key)||'light';}catch(e){}function apply(){root.dataset.artxTheme=mode;button.setAttribute('aria-pressed',String(mode==='dark'));button.textContent=mode==='dark'?'Use light mode':'Use dark mode';}button.addEventListener('click',function(){mode=mode==='dark'?'light':'dark';try{localStorage.setItem(key,mode);}catch(e){}apply();});apply();})();
</script>`,
  },
  {
    id: 'back-to-top',
    title: 'Back to top button',
    description: 'Adds a keyboard-accessible floating button that appears after scrolling.',
    benefit: 'Make long pages easier to navigate on mobile and desktop.',
    keywords: ['back to top', 'scroll to top', 'top button', 'go to top', 'return to top'],
    conflicts: ['An existing floating action button may overlap.'],
    present: (s) => /artx-back-to-top/.test(s),
    build: () => `<button id="artx-back-to-top" type="button" aria-label="Back to top" hidden>↑</button>
<style>#artx-back-to-top{position:fixed;right:18px;bottom:18px;z-index:9997;width:44px;height:44px;border:0;border-radius:50%;background:#4f46e5;color:white;font-size:22px;box-shadow:0 4px 16px #0003;cursor:pointer}#artx-back-to-top:focus-visible{outline:3px solid currentColor;outline-offset:3px}</style>
<script>
(function(){var button=document.getElementById('artx-back-to-top');if(!button)return;function update(){button.hidden=window.scrollY<320;}window.addEventListener('scroll',update,{passive:true});button.addEventListener('click',function(){window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});});update();})();
</script>`,
  },
  {
    id: 'reading-time',
    title: 'Estimated reading time',
    description: 'Calculates and displays an approximate reading time for the main content.',
    benefit: 'Give readers a quick estimate before they start.',
    keywords: ['reading time', 'read time', 'minutes to read', 'reading duration', 'time to read'],
    conflicts: ['An existing reading-time label may be duplicated.'],
    present: (s) => /artx-reading-time/.test(s),
    build: () => `<p id="artx-reading-time" aria-live="polite"></p>
<script>
(function(){var target=document.querySelector('main')||document.querySelector('article')||document.body;var output=document.getElementById('artx-reading-time');if(!output||!target)return;var words=(target.innerText||target.textContent||'').trim().split(/\\s+/).filter(Boolean).length;var minutes=Math.max(1,Math.ceil(words/200));output.textContent='About '+minutes+' min read';})();
</script>`,
  },
  {
    id: 'image-lightbox',
    title: 'Image lightbox viewer',
    description: 'Lets visitors open content images in a simple accessible full-screen overlay.',
    benefit: 'Inspect images at a larger size without a third-party library.',
    keywords: ['image lightbox', 'zoom image', 'image zoom', 'enlarge images', 'full screen image', 'photo viewer'],
    conflicts: ['Existing image click handlers or gallery plugins may conflict.'],
    present: (s) => /artx-image-lightbox/.test(s),
    build: () => `<style>
#artx-image-lightbox{position:fixed;inset:0;z-index:10000;display:none;place-items:center;padding:24px;background:#000e;cursor:zoom-out}
#artx-image-lightbox[aria-hidden="false"]{display:grid}
#artx-image-lightbox img{max-width: min(100%,1200px);max-height:90vh;object-fit:contain}
#artx-image-lightbox button{position:absolute;top:16px;right:16px;background:#fff;color:#111;border:0;border-radius:50%;width:42px;height:42px;font-size:24px}
</style>
<div id="artx-image-lightbox" aria-hidden="true" role="dialog" aria-label="Image preview"><button type="button" aria-label="Close image preview">×</button><img alt=""></div>
<script>
(function(){var overlay=document.getElementById('artx-image-lightbox');if(!overlay)return;var preview=overlay.querySelector('img'),close=overlay.querySelector('button'),previous=null;function hide(){overlay.setAttribute('aria-hidden','true');preview.removeAttribute('src');if(previous)previous.focus();}document.querySelectorAll('main img,article img').forEach(function(img){img.style.cursor='zoom-in';img.addEventListener('click',function(){previous=img;preview.src=img.currentSrc||img.src;preview.alt=img.alt||'Expanded image';overlay.setAttribute('aria-hidden','false');close.focus();});});close.addEventListener('click',hide);overlay.addEventListener('click',function(e){if(e.target===overlay)hide();});document.addEventListener('keydown',function(e){if(e.key==='Escape'&&overlay.getAttribute('aria-hidden')==='false')hide();});})();
</script>`,
  },
  {
    id: 'external-link-safety',
    title: 'External link safety',
    description: 'Adds rel=noopener to target=_blank links and marks external links for safe new-tab behavior.',
    benefit: 'Reduce tabnabbing risk for links that open a new tab.',
    keywords: ['external link security', 'noopener', 'safe external links', 'secure links', 'link security', 'target blank security'],
    conflicts: ['Review links that intentionally rely on opener communication.'],
    present: (s) => /artx-external-link-safety/.test(s),
    build: () => `<script>
(function(){document.documentElement.dataset.artxExternalLinkSafety='true';document.querySelectorAll('a[target="_blank"]').forEach(function(link){var rel=new Set((link.getAttribute('rel')||'').split(/\\s+/).filter(Boolean));rel.add('noopener');rel.add('noreferrer');link.setAttribute('rel',Array.from(rel).join(' '));});})();
</script>`,
  },
  {
    id: 'responsive-table',
    title: 'Responsive table wrapper',
    description: 'Wraps wide tables in a horizontal scroll container on small screens.',
    benefit: 'Prevent tables from breaking narrow mobile layouts.',
    keywords: ['responsive table', 'mobile table', 'table overflow', 'horizontal table scroll', 'mobile friendly table'],
    conflicts: ['Existing table wrappers and sticky columns should be checked.'],
    present: (s) => /artx-responsive-table/.test(s),
    build: () => `<style>.artx-responsive-table{max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}.artx-responsive-table table{min-width:520px;width:100%}.artx-responsive-table:focus-visible{outline:2px solid #6366f1;outline-offset:2px}</style>
<script>
(function(){document.querySelectorAll('table').forEach(function(table){if(table.closest('.artx-responsive-table'))return;var wrapper=document.createElement('div');wrapper.className='artx-responsive-table';wrapper.tabIndex=0;wrapper.setAttribute('role','region');wrapper.setAttribute('aria-label','Scrollable data table');table.parentNode.insertBefore(wrapper,table);wrapper.appendChild(table);});})();
</script>`,
  },
  {
    id: 'text-search-filter',
    title: 'Live content search',
    description: 'Adds a search field that filters elements marked with data-artx-search-item.',
    benefit: 'Let visitors quickly find matching cards or list entries.',
    keywords: ['search filter', 'live search', 'filter cards', 'search list', 'content search', 'filter items'],
    conflicts: ['Mark intended items with data-artx-search-item; it does not guess card selectors.'],
    present: (s) => /artx-content-search/.test(s),
    build: () => `<label for="artx-content-search">Search items</label><input id="artx-content-search" type="search" placeholder="Type to filter…" autocomplete="off">
<p id="artx-content-search-status" aria-live="polite"></p>
<style>#artx-content-search{display:block;width:100%;max-width:420px;padding:10px;border:1px solid #8888;border-radius:9px;background:transparent;color:inherit}#artx-content-search-status{font-size:12px;opacity:.7}</style>
<script>
(function(){var input=document.getElementById('artx-content-search'),status=document.getElementById('artx-content-search-status');if(!input)return;var items=Array.from(document.querySelectorAll('[data-artx-search-item]'));function filter(){var query=input.value.trim().toLocaleLowerCase();var visible=0;items.forEach(function(item){var match=(item.textContent||'').toLocaleLowerCase().includes(query);item.hidden=!match;if(match)visible++;});status.textContent=visible+' of '+items.length+' items shown';}input.addEventListener('input',filter);filter();})();
</script>`,
  },
  {
    id: 'accessible-accordions',
    title: 'Accessible FAQ accordions',
    description: 'Enhances details/summary FAQ sections with consistent spacing and focus styles.',
    benefit: 'Provide keyboard-friendly expandable content using native HTML elements.',
    keywords: ['accordion', 'faq accordion', 'expand collapse', 'collapsible sections', 'faq toggle'],
    conflicts: ['Only native details/summary elements are styled; custom accordion widgets remain unchanged.'],
    present: (s) => /artx-accordion-style/.test(s),
    build: () => `<style>
details.artx-accordion-style{border:1px solid #8886;border-radius:10px;padding:12px;margin-block:8px}
details.artx-accordion-style summary{cursor:pointer;font-weight:600}
details.artx-accordion-style summary:focus-visible{outline:2px solid #6366f1;outline-offset:4px;border-radius:3px}
details.artx-accordion-style[open] summary{margin-bottom:10px}
</style>
<script>
(function(){document.querySelectorAll('details').forEach(function(item){item.classList.add('artx-accordion-style');});})();
</script>`,
  },
  {
    id: 'copy-selected-text',
    title: 'Copy selected text button',
    description: 'Adds a button to copy text selected by the visitor.',
    benefit: 'Make quoting and reusing selected content easier.',
    keywords: ['copy selected text', 'copy selection', 'copy highlighted text', 'clipboard selection'],
    conflicts: ['Browser clipboard permissions may restrict copying on insecure origins.'],
    present: (s) => /artx-copy-selection/.test(s),
    build: () => `<button id="artx-copy-selection" type="button">Copy selected text</button>
<style>#artx-copy-selection{padding:9px 13px;border:1px solid #8888;border-radius:9px;background:transparent;color:inherit;cursor:pointer}</style>
<script>
(function(){var button=document.getElementById('artx-copy-selection');if(!button)return;button.addEventListener('click',async function(){var selected=window.getSelection();var text=selected?selected.toString().trim():'';if(!text){button.textContent='Select text first';}else{try{await navigator.clipboard.writeText(text);button.textContent='Copied';}catch(e){button.textContent='Clipboard unavailable';}}window.setTimeout(function(){button.textContent='Copy selected text';},1800);});})();
</script>`,
  },
  {
    id: 'keyboard-top-shortcut',
    title: 'Keyboard navigation shortcuts',
    description: 'Adds a small help hint and a safe Alt+ArrowUp shortcut to return to page top.',
    benefit: 'Offer an optional keyboard shortcut without overriding form editing keys.',
    keywords: ['keyboard shortcut', 'keyboard navigation', 'shortcut keys', 'accessibility shortcut', 'alt up'],
    conflicts: ['The Alt+ArrowUp combination may be used by browser or assistive technology.'],
    present: (s) => /artx-keyboard-shortcut-hint/.test(s),
    build: () => `<p id="artx-keyboard-shortcut-hint" class="artx-keyboard-shortcut-hint">Tip: press Alt + ↑ to return to the top</p>
<style>.artx-keyboard-shortcut-hint{font-size:12px;opacity:.65}</style>
<script>
(function(){document.addEventListener('keydown',function(event){if(event.altKey&&event.key==='ArrowUp'&&!event.target.closest('input,textarea,select,[contenteditable="true"]')){event.preventDefault();window.scrollTo({top:0,behavior:'smooth'});}});})();
</script>`,
  },

  {
    id: 'table-csv-export',
    title: 'Export table to CSV',
    description: 'Adds a button to download the first data table as a CSV file.',
    benefit: 'Move visible table data into spreadsheet apps without a server or library.',
    keywords: ['export table to csv', 'export csv', 'export table csv', 'download csv', 'table csv', 'spreadsheet export', 'export data table'],
    conflicts: ['Exports the first table only; check whether it is the intended data table.'],
    present: (s) => /artx-table-csv-export/.test(s),
    build: () => `<button id="artx-table-csv-export" type="button">Export table as CSV</button>
<style>#artx-table-csv-export{padding:9px 13px;border:1px solid #8888;border-radius:9px;background:transparent;color:inherit;cursor:pointer}</style>
<script>
(function(){var button=document.getElementById('artx-table-csv-export');if(!button)return;button.addEventListener('click',function(){var table=document.querySelector('table');if(!table)return;var rows=Array.from(table.rows).map(function(row){return Array.from(row.cells).map(function(cell){return '"'+(cell.innerText||cell.textContent||'').replace(/"/g,'""').replace(/\\r?\\n/g,' ')+'"';}).join(',');});var blob=new Blob([rows.join('\\r\\n')],{type:'text/csv;charset=utf-8'});var url=URL.createObjectURL(blob);var link=document.createElement('a');link.href=url;link.download='table-export.csv';link.click();setTimeout(function(){URL.revokeObjectURL(url);},1000);});})();
</script>`,
  },
  {
    id: 'copy-code-blocks',
    title: 'Copy code block buttons',
    description: 'Adds a copy button to each preformatted code block.',
    benefit: 'Let visitors copy examples with one tap.',
    keywords: ['copy code', 'copy code block', 'copy snippets', 'code copy button', 'copy programming examples'],
    conflicts: ['Existing code-toolbar controls may be duplicated.'],
    present: (s) => /artx-copy-code/.test(s),
    build: () => `<style>.artx-code-wrap{position:relative}.artx-copy-code{position:absolute;right:8px;top:8px;padding:5px 9px;border:1px solid #8888;border-radius:7px;background:#fff;color:#111;font:12px system-ui;cursor:pointer}</style>
<script>
(function(){document.querySelectorAll('pre').forEach(function(pre){if(pre.parentElement.classList.contains('artx-code-wrap'))return;var wrap=document.createElement('div');wrap.className='artx-code-wrap';pre.parentNode.insertBefore(wrap,pre);wrap.appendChild(pre);var button=document.createElement('button');button.type='button';button.className='artx-copy-code';button.textContent='Copy';button.addEventListener('click',async function(){var code=pre.innerText||pre.textContent||'';try{await navigator.clipboard.writeText(code);button.textContent='Copied';}catch(e){button.textContent='Copy unavailable';}setTimeout(function(){button.textContent='Copy';},1500);});wrap.appendChild(button);});})();
</script>`,
  },
  {
    id: 'word-counter',
    title: 'Live word counter',
    description: 'Adds a word count and character count below textareas and contenteditable fields.',
    benefit: 'Help writers track text length while composing.',
    keywords: ['word counter', 'word count', 'text word count', 'count words', 'character and word count'],
    conflicts: ['Existing editor counters may duplicate the status line.'],
    present: (s) => /artx-word-count/.test(s),
    build: () => `<style>.artx-word-count{display:block;margin:4px 0 10px;font:12px system-ui;opacity:.7}</style>
<script>
(function(){document.querySelectorAll('textarea,[contenteditable="true"]').forEach(function(field){if(field.dataset.artxWordCount)return;field.dataset.artxWordCount='true';var output=document.createElement('output');output.className='artx-word-count';output.setAttribute('aria-live','polite');field.insertAdjacentElement('afterend',output);function update(){var value='value'in field?field.value:(field.innerText||'');var words=value.trim()?value.trim().split(/\\s+/).length:0;output.textContent=words+' words · '+value.length+' characters';}field.addEventListener('input',update);update();});})();
</script>`,
  },
  {
    id: 'font-size-controls',
    title: 'Reading text size controls',
    description: 'Adds accessible increase, decrease and reset controls for main content text.',
    benefit: 'Make long-form content easier to read without changing the page layout permanently.',
    keywords: ['font size controls', 'text size', 'increase font', 'decrease font', 'larger text', 'reading font size'],
    conflicts: ['Existing typography controls or fixed-size layouts may need visual review.'],
    present: (s) => /artx-font-size-controls/.test(s),
    build: () => `<div id="artx-font-size-controls" role="group" aria-label="Text size controls"><button type="button" data-step="-1" aria-label="Decrease text size">A−</button><button type="button" data-step="0" aria-label="Reset text size">A</button><button type="button" data-step="1" aria-label="Increase text size">A+</button></div>
<style>#artx-font-size-controls{display:flex;gap:6px}#artx-font-size-controls button{padding:7px 10px;border:1px solid #8888;border-radius:8px;background:transparent;color:inherit;cursor:pointer}</style>
<script>
(function(){var group=document.getElementById('artx-font-size-controls'),target=document.querySelector('main')||document.body;if(!group)return;var size=100;group.addEventListener('click',function(event){var button=event.target.closest('button[data-step]');if(!button)return;var step=Number(button.dataset.step);size=step===0?100:Math.min(140,Math.max(90,size+step*10));target.style.fontSize=size+'%';});})();
</script>`,
  },
  {
    id: 'high-contrast-mode',
    title: 'High contrast mode',
    description: 'Adds a toggle that increases contrast for page text, borders and focus indicators.',
    benefit: 'Improve readability for visitors who prefer stronger visual contrast.',
    keywords: ['high contrast', 'contrast mode', 'increase contrast', 'accessibility contrast', 'strong contrast'],
    conflicts: ['Custom brand colors may look different while contrast mode is enabled.'],
    present: (s) => /artx-contrast-toggle|data-artx-contrast/.test(s),
    build: () => `<button id="artx-contrast-toggle" type="button" aria-pressed="false">High contrast</button>
<style>html[data-artx-contrast="on"] body{background:#fff!important;color:#000!important}html[data-artx-contrast="on"] body *{border-color:#333!important}html[data-artx-contrast="on"] a{color:#0037b8!important;text-decoration:underline!important}html[data-artx-contrast="on"] :focus-visible{outline:3px solid #d00000!important;outline-offset:3px!important}#artx-contrast-toggle{padding:8px 12px;border:2px solid currentColor;border-radius:8px;background:transparent;color:inherit;cursor:pointer}</style>
<script>
(function(){var button=document.getElementById('artx-contrast-toggle');if(!button)return;var on=false;button.addEventListener('click',function(){on=!on;document.documentElement.dataset.artxContrast=on?'on':'off';button.setAttribute('aria-pressed',String(on));});})();
</script>`,
  },
  {
    id: 'reading-focus-mode',
    title: 'Distraction-free reading mode',
    description: 'Adds a toggle that narrows the main reading column and temporarily hides common page chrome.',
    benefit: 'Help visitors focus on article content on smaller or busy pages.',
    keywords: ['focus mode', 'reading mode', 'distraction free', 'reader mode', 'clean reading'],
    conflicts: ['Review if the artifact uses header, nav, aside or footer elements as essential controls.'],
    present: (s) => /artx-focus-mode-toggle|data-artx-focus-mode/.test(s),
    build: () => `<button id="artx-focus-mode-toggle" type="button" aria-pressed="false">Focus reading</button>
<style>html[data-artx-focus-mode="on"] body>header,html[data-artx-focus-mode="on"] body>nav,html[data-artx-focus-mode="on"] body>footer,html[data-artx-focus-mode="on"] body>aside{display:none!important}html[data-artx-focus-mode="on"] main{max-width:760px!important;margin-inline:auto!important;padding-inline:clamp(16px,4vw,40px)!important;line-height:1.8!important}#artx-focus-mode-toggle{padding:8px 12px;border:1px solid #8888;border-radius:8px;background:transparent;color:inherit;cursor:pointer}</style>
<script>
(function(){var button=document.getElementById('artx-focus-mode-toggle');if(!button)return;var on=false;button.addEventListener('click',function(){on=!on;document.documentElement.dataset.artxFocusMode=on?'on':'off';button.setAttribute('aria-pressed',String(on));button.textContent=on?'Exit focus mode':'Focus reading';});})();
</script>`,
  },
  {
    id: 'sticky-elements',
    title: 'Sticky element helper',
    description: 'Makes elements marked with data-artx-sticky stay near the top while scrolling.',
    benefit: 'Keep a chosen navigation strip or toolbar available on long pages.',
    keywords: ['sticky', 'sticky header', 'sticky navigation', 'sticky toolbar', 'sticky element', 'fixed nav on scroll'],
    conflicts: ['Only elements explicitly marked data-artx-sticky are affected; check stacking and mobile space.'],
    present: (s) => /artx-sticky-helper/.test(s),
    build: () => `<style>[data-artx-sticky].artx-sticky-helper{position:sticky;top:0;z-index:1000}</style>
<script>
(function(){document.querySelectorAll('[data-artx-sticky]').forEach(function(element){element.classList.add('artx-sticky-helper');});})();
</script>`,
  },
  {
    id: 'scroll-reveal',
    title: 'Scroll reveal animation',
    description: 'Reveals only elements marked with data-artx-reveal as they enter the viewport.',
    benefit: 'Add subtle entrance motion to selected sections without a library.',
    keywords: ['scroll reveal', 'reveal on scroll', 'fade in on scroll', 'entrance animation', 'animate sections'],
    conflicts: ['Add data-artx-reveal to chosen elements; reduced-motion users receive no animation.'],
    present: (s) => /artx-scroll-reveal/.test(s),
    build: () => `<style>.artx-scroll-reveal{opacity:0;transform:translateY(12px);transition:opacity .45s ease,transform .45s ease}.artx-scroll-reveal.is-visible{opacity:1;transform:none}@media(prefers-reduced-motion:reduce){.artx-scroll-reveal{opacity:1;transform:none;transition:none}}</style>
<script>
(function(){var items=document.querySelectorAll('[data-artx-reveal]');if(!('IntersectionObserver'in window)||matchMedia('(prefers-reduced-motion: reduce)').matches){items.forEach(function(item){item.classList.add('is-visible');});return;}items.forEach(function(item){item.classList.add('artx-scroll-reveal');});var observer=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target);}});},{threshold:.12});items.forEach(function(item){observer.observe(item);});})();
</script>`,
  },
  {
    id: 'native-share',
    title: 'Native share button',
    description: 'Adds a share button using the device share sheet with a copy-link fallback.',
    benefit: 'Share a page through available mobile apps without third-party services.',
    keywords: ['native share', 'share button', 'share page', 'mobile share', 'web share api'],
    conflicts: ['Native sharing requires browser support and may require a secure context.'],
    present: (s) => /artx-native-share/.test(s),
    build: () => `<button id="artx-native-share" type="button">Share this page</button>
<style>#artx-native-share{padding:9px 13px;border:1px solid #8888;border-radius:9px;background:transparent;color:inherit;cursor:pointer}</style>
<script>
(function(){var button=document.getElementById('artx-native-share');if(!button)return;button.addEventListener('click',async function(){var data={title:document.title,url:location.href};try{if(navigator.share){await navigator.share(data);button.textContent='Shared';}else if(navigator.clipboard){await navigator.clipboard.writeText(data.url);button.textContent='Link copied';}else{button.textContent='Sharing unavailable';}}catch(error){if(error&&error.name!=='AbortError')button.textContent='Could not share';}setTimeout(function(){button.textContent='Share this page';},1800);});})();
</script>`,
  },
  {
    id: 'local-bookmarks',
    title: 'Save local bookmarks',
    description: 'Adds save buttons to elements marked with data-artx-bookmark and stores saved labels on this device.',
    benefit: 'Let visitors keep a small private reading list with no account or cloud storage.',
    keywords: ['bookmark', 'save for later', 'reading list', 'favorite items', 'save items locally'],
    conflicts: ['Mark only intended cards or sections with data-artx-bookmark; labels are taken from their text.'],
    present: (s) => /artx-local-bookmarks/.test(s),
    build: () => `<section id="artx-local-bookmarks" aria-label="Saved items"><h3>Saved items</h3><ul></ul></section>
<style>#artx-local-bookmarks{padding:12px;border:1px solid #8886;border-radius:10px}#artx-local-bookmarks button{margin:4px;padding:5px 8px;border:1px solid #8888;border-radius:7px;background:transparent;color:inherit;cursor:pointer}#artx-local-bookmarks li{margin:5px 0}</style>
<script>
(function(){var panel=document.querySelector('#artx-local-bookmarks ul'),key='artx-local-bookmarks-v1';if(!panel)return;var saved=[];try{saved=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(saved))saved=[];}catch(e){}function render(){panel.replaceChildren();saved.forEach(function(item,index){var li=document.createElement('li'),label=document.createElement('span'),remove=document.createElement('button');label.textContent=item;remove.type='button';remove.textContent='Remove';remove.addEventListener('click',function(){saved.splice(index,1);persist();});li.append(label,remove);panel.appendChild(li);});}function persist(){try{localStorage.setItem(key,JSON.stringify(saved));}catch(e){}render();}document.querySelectorAll('[data-artx-bookmark]').forEach(function(element){if(element.querySelector('.artx-bookmark-button'))return;var button=document.createElement('button');button.type='button';button.className='artx-bookmark-button';button.textContent='Save for later';button.addEventListener('click',function(){var label=(element.getAttribute('data-artx-bookmark')||element.querySelector('h1,h2,h3,h4')?.textContent||element.textContent||'Saved item').trim().slice(0,120);if(!saved.includes(label)){saved.push(label);persist();button.textContent='Saved';}else{button.textContent='Already saved';}});element.appendChild(button);});render();})();
</script>`,
  },

];

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const SYNONYMS: Record<string, string[]> = {
  andhar: ['dark mode', 'dark theme', 'night mode'],
  aandhar: ['dark mode', 'dark theme', 'night mode'],
  rati: ['dark mode', 'night mode'],
  din: ['light mode', 'light theme'],
  mobile: ['responsive', 'mobile friendly'],
  phone: ['responsive', 'mobile friendly'],
  fast: ['performance', 'lazy loading', 'image optimization'],
  speed: ['performance', 'lazy loading', 'image optimization'],
  copy: ['clipboard', 'copy link', 'copy selected text'],
  share: ['copy link', 'share link'],
  upar: ['back to top', 'scroll to top'],
  top: ['back to top', 'scroll to top'],
  search: ['live search', 'search filter', 'content search'],
  bisari: ['search filter', 'live search', 'content search'],
  filter: ['search filter', 'live search'],
  accordion: ['faq accordion', 'expand collapse'],
  khuli: ['expand collapse', 'accordion'],
  bondho: ['expand collapse', 'accordion'],
  suraksha: ['external link security', 'safe external links'],
  security: ['external link security', 'safe external links'],
  table: ['responsive table', 'sortable table'],
  image: ['image lightbox', 'image zoom'],
  photo: ['image lightbox', 'image zoom'],
  time: ['reading time', 'read time'],
  csv: ['export table csv', 'download csv', 'spreadsheet export'],
  code: ['copy code', 'copy code block', 'copy snippets'],
  lekha: ['word count', 'text size'],
  dangor: ['larger text', 'increase font'],
  contrast: ['high contrast', 'accessibility contrast'],
  focus: ['focus mode', 'reading mode'],
  sticky: ['sticky header', 'sticky navigation'],
  animation: ['scroll reveal', 'reveal on scroll'],
  bookmark: ['save for later', 'reading list'],
};

function expandIntent(value: string): string {
  const base = normalize(value);
  const words = base.split(/\s+/).filter(Boolean);
  const expanded = new Set([base, ...words]);
  for (const word of words) {
    for (const phrase of SYNONYMS[word] || []) expanded.add(normalize(phrase));
  }
  return Array.from(expanded).join(' ');
}

/** Match a natural-language request against known local capabilities. */
export function matchLocalUpgrades(prompt: string, source: string, limit = 5): LocalUpgradeMatch[] {
  const originalRequest = normalize(prompt);
  const request = expandIntent(prompt);
  if (!request) return [];
  const tokens = new Set(request.split(/\s+/));
  return FEATURES.map((feature) => {
    const score = feature.keywords.reduce((total, keyword) => {
      const normalized = normalize(keyword);
      if (originalRequest.includes(normalized)) return total + (normalized.includes(' ') ? 8 : 6);
      if (request.includes(normalized)) return total + (normalized.includes(' ') ? 3 : 2);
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
