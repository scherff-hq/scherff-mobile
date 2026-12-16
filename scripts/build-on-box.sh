#!/usr/bin/env bash
set -euo pipefail

: "${MOBILE_BUILD_HOST:?set MOBILE_BUILD_HOST to the ssh target of the build machine}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE_BASE='~/Projects/scherff-mobile-build'
BUILD_TYPE="${BUILD_TYPE:-preview}"

case "$BUILD_TYPE" in
  preview) APP_ID=com.scherffhq.mobile.preview ;;
  e2e) APP_ID=com.scherffhq.mobile.e2e ;;
  release) APP_ID=com.scherffhq.mobile ;;
  *) echo "unknown BUILD_TYPE: $BUILD_TYPE" >&2; exit 2 ;;
esac

sync_sources() {
  ssh "$MOBILE_BUILD_HOST" "mkdir -p $REMOTE_BASE/src"
  rsync -a --delete \
    --exclude '.git' --exclude 'build-out' --exclude 'android/build' --exclude 'android/app/build' \
    --exclude 'android/.gradle' --exclude 'android/app/.cxx' --exclude 'android/local.properties' --exclude 'android/app/google-services.json' \
    "$ROOT/" "$MOBILE_BUILD_HOST:$REMOTE_BASE/src/"
}

SECRETS_DIR="${SCHERFF_SECRETS_DIR:-$HOME/.config/scherff-android}"

FIREBASE_DIR="${SCHERFF_FIREBASE_DIR:-$HOME/.config/scherff-firebase}"

send_signing() {
  [ "$BUILD_TYPE" = e2e ] && return 0
  ssh "$MOBILE_BUILD_HOST" "umask 077; rm -rf $REMOTE_BASE/signing; mkdir -p $REMOTE_BASE/signing"
  scp -q "$SECRETS_DIR/release.keystore" "$SECRETS_DIR/keystore.properties" "$SECRETS_DIR/ota-signing/public-key.pem" "$FIREBASE_DIR/google-services.json" "$MOBILE_BUILD_HOST:$REMOTE_BASE/signing/"
}

drop_signing() {
  ssh "$MOBILE_BUILD_HOST" "rm -rf $REMOTE_BASE/signing" || true
}

resolve_version_code() {
  [ -n "${SCHERFF_VERSION_CODE:-}" ] && { echo "$SCHERFF_VERSION_CODE"; return; }
  : "${SCHERFF_HUB_ORIGIN:?set SCHERFF_VERSION_CODE, or SCHERFF_HUB_ORIGIN so the next versionCode can be read from the hub}"
  local released
  released="$(curl --fail -sS -H 'cache-control: no-cache' "$SCHERFF_HUB_ORIGIN/ota/apk/latest.json" | jq -er '.versionCode | select(type == "number" and . >= 1 and . == floor)')" \
    || { echo "could not read the last released versionCode from $SCHERFF_HUB_ORIGIN/ota/apk/latest.json: set SCHERFF_VERSION_CODE explicitly" >&2; return 1; }
  local minutes=$(( $(date +%s) / 60 ))
  echo $(( minutes > released ? minutes : released + 1 ))
}

start() {
  VERSION_CODE="$(resolve_version_code)" || exit 1
  echo "versionCode: $VERSION_CODE"
  sync_sources
  trap 'drop_signing; exit 1' INT TERM
  send_signing || { drop_signing; exit 1; }
  ssh "$MOBILE_BUILD_HOST" "cd $REMOTE_BASE && rm -f build.exit && \
    nohup bash -c 'SCHERFF_VERSION_CODE=$VERSION_CODE bash src/scripts/remote-build.sh $BUILD_TYPE > build.log 2>&1; echo \$? > build.exit' > /dev/null 2>&1 & echo \$! > build.pid" || { drop_signing; exit 1; }
  trap - INT TERM
  echo "started; follow with: $0 status"
}

status() {
  ssh "$MOBILE_BUILD_HOST" "cd $REMOTE_BASE && tail -n 15 build.log; if [ -f build.exit ]; then echo \"exit: \$(cat build.exit)\"; else echo running; fi"
}

fetch() {
  mkdir -p "$ROOT/build-out"
  rsync -a "$MOBILE_BUILD_HOST:$REMOTE_BASE/src/android/app/build/outputs/apk/$BUILD_TYPE/app-$BUILD_TYPE.apk" "$ROOT/build-out/"
  ssh "$MOBILE_BUILD_HOST" "bash $REMOTE_BASE/src/scripts/inspect-apk.sh $REMOTE_BASE/src/android/app/build/outputs/apk/$BUILD_TYPE/app-$BUILD_TYPE.apk $APP_ID"
}

case "${1:-}" in
  start) start ;;
  status) status ;;
  fetch) fetch ;;
  *) echo "usage: MOBILE_BUILD_HOST=user@host $0 start|status|fetch" >&2; exit 2 ;;
esac
