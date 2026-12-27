#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK_ROOT="${ANDROID_SDK_ROOT:-$ROOT/.android-sdk}"
OUT="$ROOT/dist/tablet"
WWW="$OUT/www"
BUILD="$OUT/apk-build"
KEYSTORE="$OUT/alpha-board-tablet.keystore"
APK="$OUT/Alpha-Board-Tablet.apk"

mkdir -p "$OUT" "$SDK_ROOT"

if [[ ! -x "$SDK_ROOT/cmdline-tools/latest/bin/sdkmanager" ]]; then
  TMP="$(mktemp -d)"
  curl -fsSL "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip" -o "$TMP/tools.zip"
  unzip -q "$TMP/tools.zip" -d "$TMP"
  mkdir -p "$SDK_ROOT/cmdline-tools"
  rm -rf "$SDK_ROOT/cmdline-tools/latest"
  mv "$TMP/cmdline-tools" "$SDK_ROOT/cmdline-tools/latest"
  rm -rf "$TMP"
fi

export ANDROID_SDK_ROOT="$SDK_ROOT"
export ANDROID_HOME="$SDK_ROOT"
set +o pipefail
yes | "$SDK_ROOT/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK_ROOT" \
  "platforms;android-34" "build-tools;34.0.0"
set -o pipefail

node "$ROOT/scripts/pack-tablet-www.js"

BUILD_TOOLS="$SDK_ROOT/build-tools/34.0.0"
ANDROID_JAR="$SDK_ROOT/platforms/android-34/android.jar"
rm -rf "$BUILD"
mkdir -p "$BUILD/compiled" "$BUILD/gen" "$BUILD/classes" "$BUILD/apk"

"$BUILD_TOOLS/aapt2" compile --dir "$ROOT/android/tablet/res" -o "$BUILD/compiled" || true
if [[ -d "$ROOT/android/tablet/res" ]]; then
  "$BUILD_TOOLS/aapt2" link \
    -o "$BUILD/apk/base.apk" \
    -I "$ANDROID_JAR" \
    --manifest "$ROOT/android/tablet/AndroidManifest.xml" \
    --java "$BUILD/gen" \
    --min-sdk-version 26 \
    --target-sdk-version 34 \
    --version-code 23 \
    --version-name 1.0.23 \
    "$BUILD/compiled"/*.flat
else
  "$BUILD_TOOLS/aapt2" link \
    -o "$BUILD/apk/base.apk" \
    -I "$ANDROID_JAR" \
    --manifest "$ROOT/android/tablet/AndroidManifest.xml" \
    --min-sdk-version 26 \
    --target-sdk-version 34 \
    --version-code 23 \
    --version-name 1.0.23
fi

javac -encoding UTF-8 -source 8 -target 8 \
  -bootclasspath "$ANDROID_JAR" \
  -d "$BUILD/classes" \
  "$ROOT/android/tablet/src/com/alphaboard/tablet/MainActivity.java"

"$BUILD_TOOLS/d8" --min-api 26 --output "$BUILD" "$BUILD/classes/com/alphaboard/tablet/"*.class

cp "$BUILD/apk/base.apk" "$BUILD/apk/unsigned.apk"
(
  cd "$BUILD"
  zip -q -r apk/unsigned.apk classes.dex
)
(
  cd "$WWW/.."
  zip -q -r "$BUILD/apk/unsigned.apk" www
)

"$BUILD_TOOLS/zipalign" -f 4 "$BUILD/apk/unsigned.apk" "$BUILD/apk/aligned.apk"

if [[ ! -f "$KEYSTORE" ]]; then
  keytool -genkeypair -keystore "$KEYSTORE" -alias alphaboard -keyalg RSA -keysize 2048 \
    -validity 10000 -storepass alphaboard -keypass alphaboard \
    -dname "CN=Alpha Board Tablet, OU=Tablet, O=Alpha Board, L=Local, ST=Local, C=US" >/dev/null
fi

"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:alphaboard \
  --key-pass pass:alphaboard \
  --out "$APK" \
  "$BUILD/apk/aligned.apk"

"$BUILD_TOOLS/apksigner" verify --verbose "$APK"
echo "$APK"
