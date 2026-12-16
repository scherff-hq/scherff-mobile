#!/usr/bin/env bash
set -euo pipefail

APK="$1"
EXPECTED_ID="$2"
MAX_BYTES="${3:-94371840}"
SDK="${ANDROID_HOME:-$HOME/Android/sdk}"
TOOLS="$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)"
AAPT="$TOOLS/aapt2"

size=$(stat -c %s "$APK")
echo "size bytes: $size"
[ "$size" -lt "$MAX_BYTES" ] || { echo "apk is larger than $MAX_BYTES bytes" >&2; exit 1; }

badging=$("$AAPT" dump badging "$APK")
echo "$badging" | grep -E "^package:|^native-code:|^minSdkVersion|^targetSdkVersion|^sdkVersion|^application-label:"
echo "$badging" | grep -q "package: name='$EXPECTED_ID'" || { echo "unexpected application id" >&2; exit 1; }

manifest=$("$AAPT" dump xmltree --file AndroidManifest.xml "$APK")
echo "$manifest" | grep -E "uses-permission|usesCleartextTraffic|allowBackup|networkSecurityConfig|debuggable" || true
if echo "$manifest" | grep -qE "usesCleartextTraffic.*(true|0xffffffff)"; then
  echo "manifest permits cleartext traffic" >&2
  exit 1
fi
echo "$manifest" | grep -q "allowBackup.*0x0" || { echo "allowBackup is not false" >&2; exit 1; }

config=$("$AAPT" dump resources "$APK" | grep -A1 "xml/network_security_config" | grep -o "res/[^ ]*\.xml" | head -1)
config_xml=$("$AAPT" dump xmltree --file "$config" "$APK")
echo "$config_xml"
if echo "$config_xml" | grep -q "cleartextTrafficPermitted.*true\|cleartextTrafficPermitted.*0xffffffff"; then
  if [ "$EXPECTED_ID" != "com.scherffhq.mobile.e2e" ]; then
    echo "network config permits cleartext traffic" >&2
    exit 1
  fi
fi
echo "$badging" | grep -E "debuggable" || true
"$SDK/build-tools/$(basename "$TOOLS")/apksigner" verify --print-certs "$APK" | head -2 | cut -c1-60
