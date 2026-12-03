# ARTIFEX temporary APK build relay

Uses only the dedicated Workers KV namespace binding `APK_TEMP` (namespace ID: `7673642af12c4b30a5450d5de74269f7`). No R2 bucket is used. Artifact source is uploaded as one temporary ZIP and expires after 24 hours; successful builds delete the input ZIP and retain the APK only until its TTL expires.

## Worker secrets
- `GITHUB_TOKEN`: fine-grained GitHub token restricted to this repository, with Actions read/write.
- `WORKER_SHARED_SECRET`: long random secret used for runner-to-Worker authentication and HMAC signing of release-dispatch proofs.
- `ARTIFEX_OWNER_BUILD_TOKEN`: separate high-entropy owner-only token. Never expose it in source control, logs, or public app configuration. The owner enters it only in the signed-release UI. Release requests fail closed when this secret is absent.

## GitHub Actions configuration
- Repository variable `ARTIFEX_WORKER_URL`: deployed Worker URL.
- Repository secret `ARTIFEX_WORKER_SECRET`: exactly the same value as Worker `WORKER_SHARED_SECRET`; the workflow uses it to verify the dispatch HMAC proof.
- Existing signing secrets: `ARTIFEX_RELEASE_KEYSTORE_BASE64`, `ARTIFEX_RELEASE_STORE_PASSWORD`, `ARTIFEX_RELEASE_KEY_ALIAS`, and `ARTIFEX_RELEASE_KEY_PASSWORD`.

## Build modes
- Debug APK: public build mode, no private keystore or owner token required.
- Owner Signed Release APK: requires the owner token at the Worker, a key alias matching `ARTIFEX_RELEASE_KEY_ALIAS`, and a fresh HMAC proof verified again inside GitHub Actions. Direct manual workflow dispatch cannot bypass this proof check.

The keystore and passwords remain in GitHub Secrets and are never sent from the browser.

## Endpoints
- POST `/jobs?type=debug`: submit a debug build.
- POST `/jobs?type=release&alias=...`: submit a release build with `X-Owner-Build-Token`.
- GET `/jobs/{jobId}`: poll status.
- GET `/jobs/{jobId}/download`: download the generated APK.
- Runner-only input/result endpoints require the shared secret.
