# Build an ARTIFEX artifact APK from an Android phone (no Termux)

This branch is the input branch for the GitHub-hosted Android build. GitHub Actions builds the APK on an Ubuntu runner; your phone only uploads the App Kit ZIP and downloads the resulting APK.

## Build one artifact

1. Open ARTIFEX Studio on your phone: https://pdfly-source.github.io/ARTIFEX-Studio/
2. Open the artifact you want to package and choose its Android App Kit / native app download option. Download the ZIP.
3. Open this repository in your phone browser: https://github.com/PDFly-source/ARTIFEX-Studio/tree/android-build-input
4. Use **Add file → Upload files** on the `android-build-input` branch. Upload the downloaded ZIP and name it exactly `android-kit.zip` (replace the previous file if present). Commit the change to `android-build-input`.
5. Open Actions → **Build ARTIFEX artifact Android APK**. Wait for the workflow to finish.
6. Open the completed run → Artifacts → download `artifex-android-apks`. Extract it on your phone and install `artifex-debug.apk`.

## Important signing information

- The workflow always creates an installable **debug-signed APK** using GitHub's temporary runner debug key. This is for testing and sideloading only; it is not a stable update identity. A later run may use a different debug key, so Android may require uninstalling the previous debug build before installing the next one.
- A stable release APK requires a persistent private keystore and four GitHub Actions secrets: `ARTIFEX_RELEASE_KEYSTORE_BASE64`, `ARTIFEX_KEY_ALIAS`, `ARTIFEX_STORE_PASSWORD`, and `ARTIFEX_KEY_PASSWORD`.
- Never commit a keystore or passwords to this repository. Do not use an APK signed by a shared/public key for a production app.
- Play Protect remains enabled. Android may show an unknown-source warning; allow installs only from the app you used to open the APK, if you trust the build.
- GitHub Actions artifacts are retained for 14 days. Download and keep your own copy.

The repository does not automatically have access to files stored only on your phone. Uploading the App Kit ZIP is required before a per-artifact APK can be built.
