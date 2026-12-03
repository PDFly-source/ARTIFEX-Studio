# ARTIFEX temporary APK build relay

Uses the dedicated Workers KV namespace binding `APK_TEMP`. Uploaded source ZIPs and returned APKs are temporary and expire automatically.

## Worker configuration

- Worker secret `GITHUB_TOKEN`: repository-scoped GitHub token with Actions read/write permission.
- Worker secret `WORKER_SHARED_SECRET`: long random runner-to-Worker authentication secret.
- Repository variable `ARTIFEX_WORKER_URL`: deployed Worker URL.
- Repository secret `ARTIFEX_WORKER_SECRET`: same value as Worker `WORKER_SHARED_SECRET`.

## GitHub Actions release-signing secrets

The Main Android APK Builder workflow requires these four repository secrets, all from the same permanent private keystore:

- `ARTIFEX_RELEASE_KEYSTORE_BASE64`
- `ARTIFEX_RELEASE_STORE_PASSWORD`
- `ARTIFEX_RELEASE_KEY_ALIAS`
- `ARTIFEX_RELEASE_KEY_PASSWORD`

The workflow decodes and validates the keystore, configures the generated Capacitor Android Gradle project to use the private release key, builds with `assembleRelease`, verifies the resulting APK with Android `apksigner`, calculates SHA-256, then sends the verified APK to this relay. Debug-signed output is not returned by the Main Builder.

## Endpoints

- POST `/jobs`: submit an isolated Android app package.
- GET `/jobs/{jobId}`: poll build status.
- GET `/jobs/{jobId}/download`: download the APK.
- Runner-only input/result endpoints require the shared secret.

Source ZIPs and APKs are stored temporarily in Workers KV and expire after the configured TTL. The source package is deleted after a successful APK return.
