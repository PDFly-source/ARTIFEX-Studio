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
| Hosting | GitHub Pages via GitHub Actions |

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

- **Projects** live in their own IndexedDB table (`giftProjects`, Dexie v3) and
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

Tests: `npx esbuild tests/gift.selftest.ts --bundle --platform=node --format=esm --alias:@=./ --outfile=/tmp/gift.selftest.mjs && node /tmp/gift.selftest.mjs`
