#!/usr/bin/env bash
set -euo pipefail

: "${SCHERFF_HUB_ORIGIN:?set SCHERFF_HUB_ORIGIN to the hub admin address, for example https://hub.example.com}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SECRETS_DIR="${SCHERFF_SECRETS_DIR:-$HOME/.config/scherff-android}"
CLI="$ROOT/node_modules/.bin/hot-updater"
CHANNEL="${CHANNEL:-production}"
APP_ID="${SCHERFF_APP_ID:-com.scherffhq.mobile}"
AUTH_HEADER="$(mktemp)"
trap 'rm -f "$AUTH_HEADER"' EXIT
printf 'authorization: Bearer %s\n' "$(tr -d '\n' < "${SCHERFF_OTA_TOKEN_FILE:-$SECRETS_DIR/ota-admin-token}")" > "$AUTH_HEADER"

aapt2_path() {
  if [ -n "${AAPT2:-}" ]; then echo "$AAPT2"; return; fi
  local sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
  ls -d "$sdk"/build-tools/*/aapt2 2>/dev/null | sort -V | tail -1 || true
}

badging_field() {
  printf '%s\n' "$1" | sed -n "s/^package:.* $2='\([^']*\)'.*/\1/p" | head -1
}

cd "$ROOT"
case "${1:-}" in
  bundle)
    MESSAGE="${2:?usage: $0 bundle <message>}"
    "$CLI" fingerprint create >/dev/null
    if [ -n "$(git -C "$ROOT" status --porcelain -- fingerprint.json)" ]; then
      echo "native code changed since fingerprint.json was committed: build and install a new APK, release it, commit the updated fingerprint.json, then release the bundle; if no new APK is meant, run git checkout fingerprint.json and undo the native change" >&2
      exit 1
    fi
    "$CLI" deploy -p android -c "$CHANNEL" -m "$MESSAGE"
    ;;
  list) "$CLI" bundle list -p android -c "$CHANNEL" ;;
  disable) "$CLI" bundle disable -y "${2:?usage: $0 disable <bundle id>}" ;;
  enable) "$CLI" bundle enable -y "${2:?usage: $0 enable <bundle id>}" ;;
  apk)
    APK="${2:?usage: $0 apk <file.apk> <versionCode> <notes>}"
    CODE="${3:?usage: $0 apk <file.apk> <versionCode> <notes>}"
    AAPT="$(aapt2_path)"
    [ -n "$AAPT" ] && [ -x "$AAPT" ] || { echo "aapt2 not found: set AAPT2, ANDROID_HOME or ANDROID_SDK_ROOT" >&2; exit 1; }
    BADGING="$("$AAPT" dump badging "$APK")"
    APK_PACKAGE="$(badging_field "$BADGING" name)"
    APK_CODE="$(badging_field "$BADGING" versionCode)"
    VERSION_NAME="$(badging_field "$BADGING" versionName)"
    [ "$APK_PACKAGE" = "$APP_ID" ] || { echo "apk package is $APK_PACKAGE, expected $APP_ID" >&2; exit 1; }
    [ "$APK_CODE" = "$CODE" ] || { echo "apk versionCode is $APK_CODE, not $CODE" >&2; exit 1; }
    [ -n "$VERSION_NAME" ] || { echo "apk has no versionName" >&2; exit 1; }
    curl --fail-with-body -sS -X PUT -H "@$AUTH_HEADER" -H "x-version-name: $VERSION_NAME" \
      -H "x-notes: $(printf '%s' "${4:-}" | jq -sRr @uri)" --data-binary "@$APK" "$SCHERFF_HUB_ORIGIN/ota/admin/apk/$CODE"
    ;;
  *) echo "usage: SCHERFF_HUB_ORIGIN=https://hub $0 bundle <message> | list | disable <id> | enable <id> | apk <file> <versionCode> <notes>" >&2; exit 2 ;;
esac
