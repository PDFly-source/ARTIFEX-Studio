# ARTIFEX temporary APK build relay

Uses only the dedicated Workers KV namespace binding `APK_TEMP` (namespace ID: `7673642af12c4b30a5450d5de74269f7`). No R2 bucket is used. Artifact source is uploaded as one temporary ZIP and expires after 24 hours; successful builds delete the input ZIP and retain the APK only until its TTL expires.

## Worker secrets
- `GITHUB_TOKEN`: fine-grained GitHub token restricted to this repository, with Actions read/write.
- `WORKER_SHARED_SECRET`: long random secret used only for runner-to-Worker authentication.

## GitHub Actions configuration
- Repository variable `ARTIFEX_WORKER_URL`: deployed Worker URL.
- Repository secret `ARTIFEX_WORKER_SECRET`: same value as Worker `WORKER_SHARED_SECRET`.

## Endpoints
- POST `/jobs`: submit a single artifact App Kit ZIP (max 20 MiB).
- GET `/jobs/{jobId}`: poll status.
- GET `/jobs/{jobId}/download`: download the generated APK.
- Runner-only input/result endpoints require the shared secret.

Builds are debug-signed APKs for sideload testing. Configure a stable private release keystore separately before distributing updates.