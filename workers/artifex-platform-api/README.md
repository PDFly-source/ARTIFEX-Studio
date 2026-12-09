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
- `PUT /v1/projects/:uuid/source` — uploads a validated immutable HTML project bundle (max 40 files / 900 KB).
- `POST /v1/projects/:uuid/publish` — publishes the latest revision at a public `/p/:slug` URL.
- `DELETE /v1/projects/:uuid/publication` — unpublishes the public URL.

The Settings screen now includes device connect/verify/revoke, cloud project create/list/delete, local HTML source upload, publish, unpublish and persisted public URL display. The source upload and publish endpoints use a dedicated Workers KV namespace for immutable project bundles; D1 stores only revision/publication metadata. Public HTML is served from the Worker with a sandboxed CSP. Publishing is staging-only until the custom production domain and production resources are configured.

## Storage and security

- Cloudflare R2 is intentionally not used and must not be introduced.
- D1 stores metadata and revision pointers only; full HTML/CSS/JS bundles live in the dedicated Workers KV namespace.
- Cloudflare R2 is not used.
- CORS is allowlisted to the two ARTIFEX hosts plus `STUDIO_ORIGINS`.
- All API responses are no-store; request bodies are size-limited.
- The device token is a bearer secret. Add platform rate limiting and token rotation/revocation UI before broad public launch.

## Migrations

Apply `0001_initial.sql`, `0002_anonymous_devices.sql`, then `0003_project_source_key.sql` to each environment. Never rerun a migration against a database where it has already been applied.

## Staging

- D1: `artifex-platform-staging` (`47d92f87-3961-4dee-b6b0-42be191c618c`)
- Worker: `artifex-platform-api-staging`
- URL: `https://artifex-platform-api-staging.sbn50088.workers.dev`
- Staging D1 migrations 0001–0003 are applied; Worker binds D1 and `PROJECT_ASSETS` KV.
- Production Worker/D1 are not changed.

## Next gates

1. Add platform rate limiting and a recovery-key rotation/revocation workflow before broad public launch. Recovery export/import is implemented; losing the recovery file permanently loses access to the anonymous device identity.
2. Keep the end-to-end staging publish smoke test in CI; it now verifies D1 readiness, anonymous device bootstrap, project create, source upload, publish, public URL content, listing, unpublish and post-unpublish 404.
3. Build the official product catalogue, owner-only product upload/version controls and buyer copy-to-project flow. The main app remains login-free; owner mutation APIs must use a separate server-side owner credential and must not be exposed to the browser.
4. Add checkout/entitlements only after a payment provider, refund rules and signed webhook verification are selected.


- Device recovery: export/import the anonymous device credential JSON from Settings; it is validated against the API before being stored locally. Keep this file private like a password.
- Publishing UI: selected HTML artifacts publish with their locally attached artifact assets. Assets are copied into the versioned KV source bundle (up to the Worker limits); local originals remain unchanged. Existing live projects can be updated and unpublished.
- Staging live smoke: the CI workflow executes a real request sequence against the deployed staging Worker and checks the public URL and unpublish behavior.
- Staging deployment: Worker `artifex-platform-api-staging` binds D1 and `PROJECT_ASSETS` KV; no R2 binding exists.
