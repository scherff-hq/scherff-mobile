# Build the Android app

## Requirements

- Bun 1.4 or newer, Node 22, JDK 21, the Android SDK (platform and build tools; `ANDROID_HOME` set or `android/local.properties` with `sdk.dir`).
- The `core` submodule: `git submodule update --init`.
- `bun install` in the repository root.

## Signing

Release and preview builds are signed with your key. Create one once and keep it: an APK signed with a different key cannot be installed over yours.

```sh
keytool -genkeypair -v -keystore release.keystore -alias scherff -keyalg RSA -keysize 4096 -validity 10000
```

Gradle reads these settings from environment variables or `-P` properties:

| Setting                       | Meaning                                                           |
| ----------------------------- | ----------------------------------------------------------------- |
| `SCHERFF_KEYSTORE_FILE`       | Path to the keystore                                              |
| `SCHERFF_KEYSTORE_PASSWORD`   | Keystore password                                                 |
| `SCHERFF_KEY_ALIAS`           | Key alias                                                         |
| `SCHERFF_KEY_PASSWORD`        | Key password                                                      |
| `SCHERFF_OTA_PUBLIC_KEY_FILE` | Public key (PEM) that checks the signature of bundle updates      |
| `SCHERFF_VERSION_CODE`        | Optional, default is the current time in minutes                  |
| `SCHERFF_VERSION_NAME`        | Optional, default is `scherffVersionName` in `version.properties` |

## Build

```sh
cd android
./gradlew :app:assembleRelease
```

`assemblePreview` builds a variant with the application id suffix `.preview`, which installs next to the release app. Add its package to your Firebase project too. The `e2e` variant needs no Firebase file and no signing; it is for emulator tests.

## Update address

The app has no built-in server address. After pairing, app updates are read from `<hub>/ota/apk/latest.json` and bundle updates from `<hub>/ota/hot-updater` of the paired hub. See the main README for publishing to your hub.
