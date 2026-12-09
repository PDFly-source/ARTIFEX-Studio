# ARTIFEX Platform API

Shared API for the two Main Site priorities: anonymous-device project workspace and (later) the Owner-published Official Store. The separate premium Owner Portal remains deferred.

## Identity — no login

- No Google sign-in, email/password, account registration or login screen.
- A browser creates an anonymous device identity via `POST /v1/device/bootstrap`.
- The API returns a high-entropy bearer token once; only its SHA-256 hash is stored in D1.
- The browser must keep the token in local device storage and send it as `Authorization: Bearer ...`.
- Device tokens are credentials. Never put them in URLs, logs, screenshots or source control.
- Clearing browser data or losing the token means access to that device's cloud metadata is lost. Cross-device recovery/export is not implemented yet.
- This is device ownership, not verified real-world identity. Anyone with the token can act as that device.

## Current endpoints

- `GET /health/live`
- `GET /health/ready`
- `GET /v1/meta`
- `POST /v1/device/bootstrap` — empty JSON body; creates a device identity and returns token once. Staging migration 0002 has been applied.
- `GET /v1/device` — validates the device token.
- `DELETE /v1/device` — revokes the current device token.
- `GET /v1/projects` — lists up to 100 project metadata records owned by the device.
- `POST /v1/projects` — creates a project metadata record (`title`, optional `description`).
- `GET /v1/projects/:uuid` — reads one owned project.
- `PATCH /v1/projects/:uuid` — updates title/description of one owned project.
- `DELETE /v1/projects/:uuid` — soft-deletes one owned project record.

The Settings screen now includes device connect/verify/revoke and cloud project metadata create/list/delete controls. These are metadata records only: project HTML/CSS/JS source upload, revisions, public URLs and publish/update/unpublish pipeline are not yet implemented. Do not present metadata creation as live publishing.

## Storage and security

- Cloudflare R2 is intentionally not used and must not be introduced.
- D1 stores metadata only; never store full HTML/CSS/JS bundles in D1.
- GitHub repository storage/publishing is not connected yet.
- CORS is allowlisted to the two ARTIFEX hosts plus `STUDIO_ORIGINS`.
- All API responses are no-store; request bodies are size-limited.
- The device token is a bearer secret. Add platform rate limiting and token rotation/revocation UI before broad public launch.

## Migrations

Apply `0001_initial.sql` once, then `0002_anonymous_devices.sql` to each environment. Never rerun a migration against a database where it has already been applied unless it is idempotent.

## Staging

- D1: `artifex-platform-staging` (`47d92f87-3961-4dee-b6b0-42be191c618c`)
- Worker: `artifex-platform-api-staging`
- URL: `https://artifex-platform-api-staging.sbn50088.workers.dev`
- Staging D1 migration 0002 is applied and verified; the staging Worker is deployed with its D1 binding.
- Production Worker/D1 are not changed.

## Next gates

1. Add and validate browser-side device token storage/recovery UX without changing local-first Dexie.
2. Connect project source revisions through a restricted GitHub integration; implement publish/update/unpublish and verify public URLs.
3. Build the official product catalogue and Owner-only publishing controls (no login means Owner control needs a separate secure owner credential design before any admin mutation API).
4. Add checkout/entitlements only after payment provider and verified webhooks are selected.
