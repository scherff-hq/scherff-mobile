# Scherff mobile

The Android app for [Scherff](https://github.com/scherff-hq/scherff), a self-hosted, open source control center for AI coding agents (Claude Code and Gemini today) across all your machines. With the app you read chats, answer questions and permission requests, open a live terminal, send and receive files and manage alarms of your own hub from your phone, with push notifications. It is React Native and TypeScript. The shared UI, client and protocol packages come from the `core` git submodule, which is the [Scherff core repository](https://github.com/scherff-hq/scherff). What Scherff is, how to run a hub and the roadmap are described there.

An iPhone app is planned and open for contributors; see the [roadmap](https://github.com/scherff-hq/scherff#roadmap--contributions-welcome). Until then iPhone users can use the hub's web panel in the browser or Telegram.

The app is not tied to any server. It talks to the hub it was paired with, and gets its app and bundle updates from that same hub. Before pairing it sends nothing to any server of yours; the Firebase Messaging library may still contact Google when the app starts, because it initialises itself at launch.

## Get the source

```sh
git clone --recurse-submodules https://github.com/scherff-hq/scherff-mobile.git
cd scherff-mobile
bun install
```

Needs Bun 1.4 or newer, Node 22 and, to build the APK, JDK 21 and the Android SDK.

## Check the code

```sh
bun run check
```

This runs the formatter check, lint, type check, the jest tests and the script tests.

## Build the APK

Details are in [docs/install/android-build.md](docs/install/android-build.md). In short you need:

1. Your own signing key: `keytool -genkeypair -v -keystore release.keystore -alias scherff -keyalg RSA -keysize 4096 -validity 10000`.
2. Your own Firebase project and `android/app/google-services.json` ([docs/install/push-firebase.md](docs/install/push-firebase.md)). The build stops without this file, and the app code expects Firebase to be present.
3. An update signing key pair for bundle updates (see Publish updates below). Its public half is built into the APK.

Then:

```sh
export SCHERFF_KEYSTORE_FILE=/path/to/release.keystore
export SCHERFF_KEYSTORE_PASSWORD=...
export SCHERFF_KEY_ALIAS=scherff
export SCHERFF_KEY_PASSWORD=...
export SCHERFF_OTA_PUBLIC_KEY_FILE=/path/to/public-key.pem
cd android && ./gradlew :app:assembleRelease
```

The APK is `android/app/build/outputs/apk/release/app-release.apk`. Keystores, passwords and `google-services.json` are never committed; the repository ignores them.

## Push notifications

Push goes through your own Firebase project, so nobody else sees your notification traffic. Without a Firebase project the app cannot be built from this source. Without the hub's service account key (`fcmServiceAccountFile` on the hub) the app builds and works, but the hub sends no push. Setup: [docs/install/push-firebase.md](docs/install/push-firebase.md).

## Pair with your hub

You need a running hub served over https ([quick start](https://github.com/scherff-hq/scherff/blob/main/docs/quick-start.md)). In the hub's web panel open Control, Devices, Connect a device, then scan the QR code in the app or paste the link. From then on the hub address stored at pairing is used for everything, including updates.

## Publish updates to your hub

There are two kinds, both uploaded to your hub with `scripts/release-ota.sh`:

- Bundle updates (JavaScript only) through hot-updater.
- New APKs, which the app offers in a banner and installs after a checksum check.

One-time setup:

1. Create the update signing key pair: `mkdir -p ~/.config/scherff-android/ota-signing && cd ~/.config/scherff-android/ota-signing && openssl genrsa -out private-key.pem 4096 && openssl rsa -in private-key.pem -pubout -out public-key.pem`. Build the APK with `SCHERFF_OTA_PUBLIC_KEY_FILE` pointing at `public-key.pem`.
2. Copy the hub's admin token (the file `adapters/web/ota/admin-token` in the hub data folder) to `~/.config/scherff-android/ota-admin-token`.
3. The hub's update admin port (7789) listens on localhost only. Reach it, for example with an ssh tunnel, and use that address as `SCHERFF_HUB_ORIGIN`.

Paths can be changed with `SCHERFF_SECRETS_DIR`, `SCHERFF_OTA_TOKEN_FILE` and `SCHERFF_OTA_SIGNING_KEY`. The release command:

```sh
export SCHERFF_HUB_ORIGIN=http://127.0.0.1:7789
scripts/release-ota.sh bundle "what changed"
scripts/release-ota.sh apk app-release.apk <versionCode> "release notes"
scripts/release-ota.sh list
```

`bundle` refuses to run if native code changed since `fingerprint.json` was committed: build and release a new APK first. `apk` checks the package name and version code with `aapt2` (set `AAPT2` or `ANDROID_HOME`). `SCHERFF_VERSION_CODE` and `SCHERFF_VERSION_NAME` set the version when building.

## Other build scripts

`scripts/build-on-box.sh` builds on a remote Linux machine over ssh (`MOBILE_BUILD_HOST=user@host`), copying the signing files for the length of the build only.

## License

MIT, see [LICENSE](LICENSE).
