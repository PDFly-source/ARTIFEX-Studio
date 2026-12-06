# ARTIFEX Studio

**Create. Preview. Organize. Own.**

A frontend-only, local-first HTML5 artifact workspace. Every artifact, version snapshot and
collection lives in your browser's IndexedDB. There is no account system, no backend, no
remote database and no cloud sync. Download your work whenever you want, in a format you
can open anywhere.

Live app: **https://pdfly-source.github.io/ARTIFEX-Studio/**

---

## What it does

- **HTML5 editor** built on CodeMirror 6 with HTML syntax highlighting, line numbers, find
  and replace, format, paste, import, cursor/word/byte stats and multiple editor tabs.
- **Sandboxed preview** in an opaque-origin iframe. The preview never combines
  `allow-scripts` with `allow-same-origin`. Scripts stay off unless you explicitly allow
  sandboxed execution, and even then the frame cannot reach the workspace database.
- **Artifact library** with CRUD, favorites, pinning, collections, tags, notes, custom
  labels, grid/list views, sorting, date filters, bulk tag/move/trash, ZIP export and
  single-file download straight from the list.
- **Version history** with snapshots, a timeline, source view and line-by-line diff
  comparison, plus safe restore.
- **Backup and restore**: checksummed workspace JSON, collection-foldered ZIP bundles,
  standalone `.html` exports, integrity validation, duplicate-ID conflict handling.
- **Workspace tools**: global search, tag manager, multi-device preview lab, static
  HTML/CSS/JS/accessibility inspectors, artifact relationship map, storage and duplicate
  manager, privacy permission center, trash and recovery.
- **PWA**: installable, offline-capable service worker with base-path-safe asset paths,
  dark/light/system themes.

## Stack

| Concern | Choice |
| --- | --- |
| Framework | Next.js (App Router, static export) |
| Language | TypeScript, React 19 |
| Editor | CodeMirror 6 |
| Persistence | IndexedDB via Dexie |
| Preferences | LocalStorage (theme, editor settings only) |
| Exports | Blob/File downloads, JSZip |
| Styling | Tailwind CSS v4 with CSS variables |
| Hosting | GitHub Pages + Cloudflare Pages via separate GitHub Actions workflows |

## Local development

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run lint
npm run build      # static export into ./out
```

## Deployment

`.github/workflows/deploy.yml` builds the static export and publishes it with the official
GitHub Pages actions:

1. `actions/configure-pages`
2. `actions/upload-pages-artifact` (uploads `./out`)
3. `actions/deploy-pages`

Permissions are limited to `contents: read`, `pages: write` and `id-token: write`, with a
single concurrent deployment. Every push to `main` redeploys.

Cloudflare Pages is deployed independently by `.github/workflows/deploy-cloudflare.yml`. It builds the same static export with `NEXT_PUBLIC_BASE_PATH=''` (root hosting), then uploads `out/` using Wrangler Direct Upload. It does not use Cloudflare's Git integration and does not replace the GitHub Pages deployment. Configure the GitHub Actions repository variable `CLOUDFLARE_ACCOUNT_ID` and repository secret `CLOUDFLARE_API_TOKEN` before enabling production deployments. The token needs permission to create and deploy Cloudflare Pages projects. The production URL is https://artifex-studio.pages.dev.

The app is built with `basePath: '/ARTIFEX-Studio'` so it works from the project-page URL.
Change `basePath`/`assetPrefix` in `next.config.ts` if you fork it under a different name,
or to `''` for a custom domain or user site.

## Privacy model

- No network calls are made with your artifact content. There is no analytics, no telemetry
  and no third-party script.
- Artifacts are stored in the browser profile that created them. Clearing site data deletes
  them, which is why the app tracks your last export and offers a backup reminder.
- Imported HTML is always treated as untrusted: it is rendered inside a sandboxed iframe,
  never injected into the app document, and never evaluated by the app itself.

## Honest browser limitations

- **Storage is per browser and per device.** IndexedDB is not synced between browsers,
  profiles, or devices, and private/incognito windows discard it on close.
- **Quota is finite.** Browsers cap IndexedDB per origin (often a few hundred MB to a few GB).
  The Storage Manager reports usage and duplicates; large artifacts can still fail to save.
- **Eviction is possible.** Under storage pressure browsers may evict site data. Install the
  PWA and export backups regularly.
- **Offline use requires one online visit first** so the service worker can cache the shell.
  After that the app opens without a network.
- **No real-time collaboration or sharing backend.** Sharing happens by exporting HTML/ZIP
  files or QR codes pointing at a URL you host yourself.
- **Sandbox limits are intentional.** Preview scripts cannot access workspace data, which
  also means some artifacts behave differently in preview than in a normal browser tab.
- **Not every HTML file is an "app".** Files that depend on server APIs, cookies or
  same-origin storage cannot work inside the sandbox.

## Repository layout

```
app/            Next.js routes, global styles, manifest
components/     Editor, preview, artifacts, workspace tools, shared UI
lib/            Storage (Dexie), search, backup, preview sandbox, HTML analysis, PWA
hooks/          Workspace state and preferences
types/          Shared TypeScript types
public/         Icons, manifest assets, service worker
.github/        Pages deployment workflow
```

## Gift & Surprise Studio

`/gifts` adds a second product surface next to HTML5 artifacts: a no-code gift
personalizer, six interactive templates, and a backend-free sharing format.

- **Projects** live in their own IndexedDB table (`giftProjects`, Dexie v4) and
  are never mixed into the artifact library. Any gift can still be opened in the
  normal editor as a standalone HTML artifact.
- **Sharing** uses a URL fragment (`#gift=<version>.<encoding>.<payload>`), so the
  payload never reaches the static host in a request. Payloads are JSON,
  compressed with `CompressionStream` when available, then Base64URL encoded.
  Oversized gifts fall back to standalone HTML or ZIP export.
- **Encryption** (optional) derives an AES-GCM key from a passphrase with PBKDF2
  (SHA-256, 210k iterations, random salt + IV). The passphrase is never stored and
  never placed in the URL.
- **Expiry and one-view** are honest, browser-local features: expiry is checked
  against the device clock and one-view uses device-local storage, so both can be
  bypassed by another browser, cleared site data, or a changed clock.
- **Media** is processed locally (canvas resize, WebP/JPEG, MediaRecorder). Nothing
  is uploaded, and microphone access is only requested after an explicit action.

### Phase 1 foundation

The first expansion phase adds the product foundation around the existing gift
engine:

- **Dashboard** — thirteen working destinations (Create, My Gift Projects,
  Romantic / Birthday / Anniversary / Friendship / Long-Distance templates,
  Secret Message Capsules, Recently Edited, Shared Previews, Exported Packages,
  Search, Favorite Templates). Every tile filters the library or moves focus to a
  real control; there are no dead buttons.
- **Collections** — a separate `giftCollections` table. Collections can be
  created, renamed and deleted; deleting one keeps its projects and moves them to
  Unfiled. A collection name typed in the personalizer is created on first save.
- **Project detail view** — rename, tag add/remove, collection assignment, privacy
  summary and export history for a single project, updated live from IndexedDB.
- **Export history** — HTML, ZIP and bundle exports are logged per project
  (`exportHistory`); the dashboard's Exported Packages section reads from it.
- **Schema v4 migration** — additive only: new `collectionId`, `exportHistory`,
  `lastPreviewedAt` and `schemaVersion` fields are backfilled in place, unknown
  fields are preserved, and the artifact, version, collection and backup tables
  are untouched. `tests/db.migration.test.ts` proves it against fake-indexeddb.

### Phase 2 — No-code personalizer & premium template vault

Phase 2 turns the gift engine into a product a non-technical creator can finish
without touching HTML:

- **Ten-step wizard** — template, recipient, sender, messages, theme, photos,
  voice note, privacy, preview, generate. Progress is mirrored to a local draft
  so a refresh never loses typed work, and the Next button stays disabled while a
  required field is invalid.
- **Safe variable engine** — `{{PARTNER_NAME}}`, `{{SENDER_NAME}}`,
  `{{SPECIAL_DATE}}`, `{{LOVE_NOTE}}`, `{{SECRET_MESSAGE}}`, `{{PHOTO_1..3}}`,
  `{{VOICE_NOTE}}` and `{{CUSTOM_TITLE}}`. Text is HTML-escaped, media URLs are
  scheme-checked (data URLs of the expected type only), unknown tokens are
  removed, and `{{TOKEN|fallback}}` keeps optional fields optional.
  `tests/gift.phase2.test.ts` runs a ten-payload XSS matrix plus the full render
  path.
- **Six interactive templates** — the proposal gains an escapable playful decline
  button, the birthday box actually lifts its lid onto a cake whose candles go
  out by tap or microphone, the anniversary counter renders days/hours/minutes/
  seconds with an explicit invalid-date warning, envelopes state audio
  availability and honour date locks, the mixtape only shows play controls where
  audio exists, and the apology meter moves as questions are answered.
- **Media pipeline** — dimension and size validation, canvas resize, WebP with a
  JPEG fallback, in-place replace, remove and remove-all, with byte totals shown
  per photo. Originals on disk are never modified and nothing is uploaded.
- **Export validation** — `validateGiftExport()` inspects the real standalone
  document before download: doctype, inline styles, template marker, unresolved
  placeholders, external network references, embedded media count, and a large
  package warning (4 MB) with a hard 24 MB limit. Blocking errors stop the export
  instead of shipping a broken file.
- **Isolation** — previews and receiver mode run in an iframe with
  `allow-scripts` and no `allow-same-origin`, so gift content never reaches the
  app's IndexedDB, storage or DOM.

### Phase 3 — Magic links, receiver mode & privacy engine

Phase 3 completes the sharing engine. Everything still runs in the browser.

- **Receiver mode.** Any `#gift=` fragment opens a full-screen experience instead
  of the workspace, including a damaged or empty one, so a broken link shows a
  clear error rather than dropping the recipient into the dashboard. The flow is
  welcome screen (recipient, sender, expiry, one-view notice) → open → gift, with
  loading, invalid-link, expired-link, wrong-passphrase, corrupted-payload and
  sealed screens, plus an exit control that clears the fragment.
- **Magic links.** Payloads live in the URL fragment, deflate-compressed with
  `CompressionStream` when available and Base64URL encoded. The decoder is strict:
  version, encoding marker, base64 alphabet, JSON shape, schema fields and a
  decoded-size ceiling are all checked before anything renders. Over the link
  limit the creator is offered standalone HTML or ZIP, and media is never
  silently dropped.
- **Encryption.** PBKDF2-SHA256 (210k iterations) derives an AES-GCM-256 key from
  the passphrase; salt (16 bytes) and IV (12 bytes) are fresh for every export.
  The plaintext is compressed *before* encryption, so private links stay close in
  size to public ones. A structurally damaged envelope (wrong salt/IV length,
  truncated ciphertext) is reported as damaged instead of pretending the
  passphrase was wrong. The passphrase is never stored and never placed in the URL.
- **Expiry.** `never`, `24h`, `3d`, `7d` and a custom timestamp are stored as an
  explicit epoch millisecond in the payload and shown to both creator and
  recipient. Enforcement is client-side and best-effort: a device clock or local
  code can bypass it, and the UI says so.
- **One-view.** A device-local record in `localStorage` marks the first open,
  optionally starts the creator's countdown, and seals the gift on the next load.
  It is per browser and per device; clearing site data, forwarding the link or
  opening it elsewhere bypasses it. Nothing claims global revocation.
- **QR share card.** The card encodes the real share URL (never a placeholder),
  and both PNG and SVG downloads are available next to copy, native share and a
  print-friendly layout. The Phase 3 suite decodes the downloaded PNG and asserts
  it scans back to the exact link.
- **Isolation.** Gift documents render in a sandboxed iframe with
  `allow-scripts` and no `allow-same-origin`, so they cannot touch IndexedDB,
  storage or the parent DOM. Messages are accepted only from that exact frame and
  only when they match the documented channel and event schema.

### Tests

```bash
npm run test:unit        # pure logic: payload, crypto, rendering, migrations
npm run test:migration   # real Dexie v3 -> v4 upgrade on fake-indexeddb
npm run test:phase2      # Phase 2: XSS matrix, six templates, export validation
npm run test:phase3      # Phase 3: encoding, encryption, expiry, one-view, QR
npm run test:e2e         # Phase 1 browser suite against the static export
npm run test:e2e:phase2  # per-template Phase 2 browser suite
npm run test:e2e:phase3  # receiver mode, encryption, expiry, one-view, QR scans
npm test                 # all seven, in order
```

`npm run test:e2e` serves `out/` and drives a local Chrome through
`puppeteer-core`; set `PUPPETEER_EXECUTABLE_PATH` if Chrome is not at
`/usr/bin/google-chrome`. It covers desktop, drawer and mobile bottom-bar
navigation, the personalizer, exports, share links, receiver mode, encryption,
one-view, ZIP packages, QR share cards, collections, the detail view, export
history, search and sort, delete confirmation, offline reload, and the existing
artifact workspace.

`npm run test:e2e:phase2` walks all six templates through create, personalise,
preview, interact, save, export, then opens each exported file from disk to prove
it renders offline, responds to its controls, carries its media and has no
horizontal overflow at 390 px. It also covers hostile input through the real UI,
empty optional fields, ZIP contents and the export-check panel.

`npm run test:e2e:phase3` opens real generated links in fresh browser contexts:
valid, empty, corrupted, truncated and unsupported-version links, the encrypted
flow with a wrong and then correct passphrase, an expired gift, a one-view gift
across a reload and across separate storage, the sandbox boundary (no IndexedDB,
no parent DOM), a downloaded PNG QR decoded back to the exact URL, an SVG card,
and the receiver at 390 px.

## Phase 4 — premium interactions, hardening and release

### Interactions

- **Heartbeat unlock** (`data-hold`): press and hold the glowing heart for three
  seconds. A progress ring fills, the heart beats while held, releasing early
  cancels, and `navigator.vibrate` is used only when the browser exposes it.
  Scrolling is blocked only while the pointer is down. A plain
  `data-hold-skip` button is the keyboard and screen-reader path; no biometric
  or fingerprint API is involved.
- **Birthday candle**: the microphone is requested only after the user presses
  the blow button, the reason is stated first, and volume is measured locally
  with an RMS threshold (`data-threshold`, default 0.14). Tracks stop the moment
  the candle is out, on cancel and on unmount. Tap-to-extinguish always works,
  and permission denial or an unsupported browser is explained instead of hidden.
- **Voice note capsule**: MediaRecorder with a 15 second default cap, stop,
  playback, pause, re-record, delete, duration readout, size limits, format
  detection and local re-encode where the browser supports it. Recordings are
  never uploaded; oversized packages fall back to ZIP instead of truncating.
- **Scratch card**: HTML5 canvas with gold or silver surface, pointer and touch
  scratching, progress calculation, reveal animation and an accessible reveal
  button. The scratch layer is decoration, not cryptographic protection.
- **Treasure hunt**: three configurable clues with heart/star objects, progress,
  optional hints and a final reveal once all three are found.
- **Voucher / final surprise**: an optional closing card the sender writes
  themselves. The rendered gift states that ARTIFEX does not verify, redeem or
  guarantee any value and that nothing there is a payment.
- **Branding**: watermark, creator name, optional creator logo and footer, all
  inlined into preview, standalone HTML, ZIP packages and QR share cards.

### Local license architecture

`lib/gift/license.ts` records an edition on the device from a manual code
(`ARTIFEX-<EDITION>-<NONCE>-<CHECKSUM>`). The checksum is a public function of
the code, so it is a convenience, never payment proof, and there is no server,
subscription or transaction verification anywhere in the app. A future signed
license would embed a public verification key here and keep the private signing
key outside this repository.

### Tests

```bash
npm run test          # every unit + browser suite
npm run test:phase4   # phase 4 unit checks
npm run test:e2e:phase4
```

Residual risks are documented in `SECURITY.md`.
