# Build an ARTIFEX artifact APK from an Android phone (no Termux)

This branch is the input branch for the GitHub-hosted Android build. GitHub Actions builds the APK on an Ubuntu runner; your phone only uploads the App Kit ZIP and downloads the resulting APK.

## Build an APK from any HTML5 code

The cloud workflow accepts any one of these inputs on the `android-build-input` branch:

- `artifact.html` — a single standalone HTML file (HTML, CSS and JavaScript should be embedded or use reachable URLs).
- `html5-project.zip` — a website/project ZIP containing an `index.html` plus its relative CSS, JS, images, fonts and other assets.
- `android-kit.zip` — the complete Android App Kit exported by ARTIFEX Studio; use this to include the artifact's configured native splash resources and app metadata.

### From your Android phone

1. Open ARTIFEX Studio: https://pdfly-source.github.io/ARTIFEX-Studio/
2. To create an artifact, open the HTML editor, paste or type your HTML5 code, or import an `.html` file. Preview it, then save it as an artifact in the local library.
3. For a one-file build, rename the HTML file to exactly `artifact.html`. For a project with assets, ZIP the folder so its `index.html` and related files are inside the ZIP, then name it exactly `html5-project.zip`. To preserve ARTIFEX native splash/app metadata, download the artifact's Android App Kit ZIP and name it `android-kit.zip`.
4. Open https://github.com/PDFly-source/ARTIFEX-Studio/tree/android-build-input in your phone browser. Choose **Add file → Upload files** and upload ONE of the three inputs above. Commit to the `android-build-input` branch.
5. Open https://github.com/PDFly-source/ARTIFEX-Studio/actions/workflows/android-apk.yml and select **Run workflow** on the `android-build-input` branch if the upload did not automatically start a run. Or open the run created by the upload.
6. When the run succeeds, open its **Artifacts** section and download `artifex-android-apks`. Extract it and install `artifex-debug.apk` on your phone.

### Input and packaging notes

- For `artifact.html` and `html5-project.zip`, the workflow wraps the web files in a Capacitor Android shell and uses the HTML `<title>` as the app name. The generic input route uses the default native splash; use `android-kit.zip` to carry ARTIFEX's custom native splash and metadata.
- The project ZIP must contain an `index.html` (or `index.htm`) and preserve relative paths. Server-side PHP/Node APIs, databases, and paths that only exist on a development machine are not bundled into a static APK.
- External network resources still require internet access unless you bundle them locally.
- The workflow checks ZIP paths before extraction to reject path traversal entries.

## Important signing information

- The workflow always creates an installable **debug-signed APK** using GitHub's temporary runner debug key. This is for testing and sideloading only; it is not a stable update identity. A later run may use a different debug key, so Android may require uninstalling the previous debug build before installing the next one.
- A stable release APK requires a persistent private keystore and four GitHub Actions secrets: `ARTIFEX_RELEASE_KEYSTORE_BASE64`, `ARTIFEX_KEY_ALIAS`, `ARTIFEX_STORE_PASSWORD`, and `ARTIFEX_KEY_PASSWORD`.
- Never commit a keystore or passwords to this repository. Do not use an APK signed by a shared/public key for a production app.
- Play Protect remains enabled. Android may show an unknown-source warning; allow installs only from the app you used to open the APK, if you trust the build.
- GitHub Actions artifacts are retained for 14 days. Download and keep your own copy.

The repository does not automatically have access to files stored only on your phone. Uploading the App Kit ZIP is required before a per-artifact APK can be built.
