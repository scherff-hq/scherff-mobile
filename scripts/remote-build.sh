#!/usr/bin/env bash
set -euo pipefail

BUILD_TYPE="${1:-preview}"
BASE="$HOME/Projects/scherff-mobile-build"
SRC="$BASE/src"
SIGN="$BASE/signing"
rm -f "$SRC/android/app/google-services.json"
trap 'rm -rf "$SIGN" "$SRC/android/app/google-services.json"' EXIT

case "$BUILD_TYPE" in
  preview|release) ABI=arm64-v8a ;;
  e2e) ABI=x86_64 ;;
  *) echo "unknown build type: $BUILD_TYPE" >&2; exit 2 ;;
esac

export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-21-openjdk-amd64}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export ANDROID_USER_HOME="$BASE/android-home"
export GRADLE_USER_HOME="$BASE/gradle-home"
export NVM_DIR="$HOME/.nvm"
. "$NVM_DIR/nvm.sh"
nvm use 22 >/dev/null
export PATH="$JAVA_HOME/bin:$PATH"

if [ "$BUILD_TYPE" != e2e ]; then
  cp "$SIGN/google-services.json" "$SRC/android/app/google-services.json"
  prop() { sed -n "s/^$1=//p" "$SIGN/keystore.properties"; }
  export SCHERFF_KEYSTORE_FILE="$SIGN/release.keystore"
  export SCHERFF_KEYSTORE_PASSWORD="$(prop storePassword)"
  export SCHERFF_KEY_ALIAS="$(prop keyAlias)"
  export SCHERFF_KEY_PASSWORD="$(prop keyPassword)"
  export SCHERFF_OTA_PUBLIC_KEY_FILE="$SIGN/public-key.pem"
fi

link_native_tools() {
  local dir name version target tmp
  tmp="$(mktemp -d)"
  for dir in "$SRC"/node_modules/lightningcss-darwin-arm64 "$SRC"/node_modules/@*/*darwin-arm64; do
    [ -d "$dir" ] || continue
    target="${dir/darwin-arm64/linux-x64-gnu}"
    [ -d "$target" ] && continue
    name="${target#"$SRC"/node_modules/}"
    version="$(sed -n 's/^ *"version": "\(.*\)",$/\1/p' "$dir/package.json" | head -1)"
    npm install --prefix "$tmp" --no-save --no-package-lock --ignore-scripts --no-audit --no-fund "$name@$version" >/dev/null
    mkdir -p "$(dirname "$target")"
    cp -R "$tmp/node_modules/$name" "$target"
  done
  rm -rf "$tmp"
}

link_native_tools

mkdir -p "$ANDROID_USER_HOME" "$GRADLE_USER_HOME"
if [ "$BUILD_TYPE" = e2e ]; then sed -i 's/ALLOW_PLAIN_HTTP = false/ALLOW_PLAIN_HTTP = true/' "$SRC/src/build.ts"; fi
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > "$SRC/android/local.properties"

cd "$SRC/android"
start=$(date +%s)
nice -n 15 ./gradlew --no-daemon --max-workers=2 \
  "-Dorg.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=512m" \
  "-PreactNativeArchitectures=$ABI" \
  "-Pkotlin.compiler.execution.strategy=in-process" \
  ":app:assemble$(printf '%s' "${BUILD_TYPE^}")"
echo "build seconds: $(( $(date +%s) - start ))"
