# Build a production-signed ARTIFEX Android APK

The Main Android APK Builder packages the HTML5 app and builds it on a temporary GitHub-hosted Ubuntu runner. The output is a **release-signed APK**, not a debug APK.

## One-time GitHub Actions setup

In the repository, open **Settings → Secrets and variables → Actions → Repository secrets** and confirm these four secrets are present. Use values from the same permanent private Android keystore:

- `ARTIFEX_RELEASE_KEYSTORE_BASE64` — single-line Base64 encoding of the private `.jks` or `.keystore` file.
- `ARTIFEX_RELEASE_STORE_PASSWORD` — keystore password.
- `ARTIFEX_RELEASE_KEY_ALIAS` — exact alias inside the keystore.
- `ARTIFEX_RELEASE_KEY_PASSWORD` — password for that alias.

Do not add a `NAME=` prefix to the Base64 secret. Do not commit the keystore or any password to the repository. The workflow checks all four secrets, decodes the keystore into the ephemeral runner, validates the keystore and alias with `keytool`, then configures Gradle release signing. It fails closed if any check fails.

## Build an APK from ARTIFEX Studio

1. Open [ARTIFEX Studio](https://pdfly-source.github.io/ARTIFEX-Studio/).
2. Open **Android APK Builder**.
3. Select the main HTML5 file and any supporting files.
4. Set the app name, package ID and version. Keep the package ID stable for app updates.
5. Optionally add launcher icon, splash artwork and Android permissions.
6. Select **Build Signed Release APK** and keep the page open while the job runs.
7. The builder downloads the APK only after the workflow completes Gradle `assembleRelease`, verifies the APK with Android `apksigner`, and returns it through the temporary download service.

## Verification and updates

The workflow uploads `artifex-release.apk` and `SHA256SUMS.txt` as run artifacts. The APK signer must be the same permanent signing identity for every update of the same Android package ID. Back up the keystore and passwords securely; losing them can prevent future in-place updates.

If a build fails, open its GitHub Actions run and inspect the first failed step. A run whose job/step names say `build-debug` or `Build debug and signed release APKs` belongs to an older workflow revision; start a fresh build after the latest workflow changes are deployed.

Google Play publishing is not included. This workflow creates and verifies a sideloadable production release APK.
