#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK_ROOT="${ANDROID_SDK_ROOT:-$ROOT/.android-sdk}"
OUT="$ROOT/dist/tablet"
WWW="$OUT/www"
BUILD="$OUT/apk-build"
KEYSTORE="${ALPHA_BOARD_TABLET_KEYSTORE:-$HOME/.config/alpha-board/tablet-release.keystore}"
KEY_ALIAS="${ALPHA_BOARD_TABLET_KEY_ALIAS:-alphaboard}"
STOREPASS="${ALPHA_BOARD_TABLET_STOREPASS:-}"
KEYPASS="${ALPHA_BOARD_TABLET_KEYPASS:-$STOREPASS}"
VERSION="$(node -p "require('$ROOT/package.json').version")"
VERSION_CODE="$(node -p "const p=require('$ROOT/package.json').version.split('.').map(Number); p[0]*10000+p[1]*100+p[2]")"
APK="$OUT/Alpha-Board-Tablet-${VERSION}.apk"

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
mkdir -p "$BUILD/compiled" "$BUILD/gen" "$BUILD/classes" "$BUILD/apk" "$BUILD/assets"
# WebView loads file:///android_asset/www/index.html, which Android maps to assets/www/.
cp -a "$WWW" "$BUILD/assets/www"

"$BUILD_TOOLS/aapt2" compile --dir "$ROOT/android/tablet/res" -o "$BUILD/compiled" || true
if [[ -d "$ROOT/android/tablet/res" ]]; then
  "$BUILD_TOOLS/aapt2" link \
    -o "$BUILD/apk/base.apk" \
    -I "$ANDROID_JAR" \
    -A "$BUILD/assets" \
    --manifest "$ROOT/android/tablet/AndroidManifest.xml" \
    --java "$BUILD/gen" \
    --min-sdk-version 26 \
    --target-sdk-version 34 \
    --version-code "$VERSION_CODE" \
    --version-name "$VERSION" \
    "$BUILD/compiled"/*.flat
else
  "$BUILD_TOOLS/aapt2" link \
    -o "$BUILD/apk/base.apk" \
    -I "$ANDROID_JAR" \
    -A "$BUILD/assets" \
    --manifest "$ROOT/android/tablet/AndroidManifest.xml" \
    --min-sdk-version 26 \
    --target-sdk-version 34 \
    --version-code "$VERSION_CODE" \
    --version-name "$VERSION"
fi

JAVA_SOURCES=()
while IFS= read -r source; do
  JAVA_SOURCES+=("$source")
done < <(find "$ROOT/android/tablet/src" -name '*.java' | sort)
if [[ "${#JAVA_SOURCES[@]}" -lt 1 ]]; then
  echo "No tablet Java sources found." >&2
  exit 1
fi

javac -encoding UTF-8 -source 8 -target 8 \
  -bootclasspath "$ANDROID_JAR" \
  -d "$BUILD/classes" \
  "${JAVA_SOURCES[@]}"

"$BUILD_TOOLS/d8" --min-api 26 --output "$BUILD" "$BUILD/classes/com/alphaboard/tablet/"*.class

cp "$BUILD/apk/base.apk" "$BUILD/apk/unsigned.apk"
(
  cd "$BUILD"
  zip -q -r apk/unsigned.apk classes.dex
)

"$BUILD_TOOLS/zipalign" -f 4 "$BUILD/apk/unsigned.apk" "$BUILD/apk/aligned.apk"

if [[ ! -f "$KEYSTORE" ]]; then
  echo "Tablet release keystore is missing: $KEYSTORE" >&2
  echo "Create it once, keep it off this public repo, and reuse it for every later APK." >&2
  echo "Default path: \$HOME/.config/alpha-board/tablet-release.keystore" >&2
  echo "Or set ALPHA_BOARD_TABLET_KEYSTORE to the keystore file." >&2
  echo "Passwords: ALPHA_BOARD_TABLET_STOREPASS and ALPHA_BOARD_TABLET_KEYPASS." >&2
  exit 1
fi
if [[ -z "$STOREPASS" ]]; then
  echo "Set ALPHA_BOARD_TABLET_STOREPASS to sign the tablet APK." >&2
  exit 1
fi
if [[ -z "$KEYPASS" ]]; then
  echo "Set ALPHA_BOARD_TABLET_KEYPASS, or leave it unset to reuse ALPHA_BOARD_TABLET_STOREPASS." >&2
  exit 1
fi

"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$STOREPASS" \
  --key-pass "pass:$KEYPASS" \
  --out "$APK" \
  "$BUILD/apk/aligned.apk"

"$BUILD_TOOLS/apksigner" verify --verbose "$APK"
python3 - "$APK" <<'PY'
import sys, zipfile
apk = sys.argv[1]
needed = [
    "assets/www/index.html",
    "assets/www/styles.css",
    "assets/www/tablet.css",
    "assets/www/app.js",
    "assets/www/tablet-bridge.js",
    "assets/www/shared/harvestables.json",
    "assets/www/shared/system-catalog.json",
]
with zipfile.ZipFile(apk) as zf:
    names = set(zf.namelist())
missing = [name for name in needed if name not in names]
if missing:
    raise SystemExit("APK is missing WebView assets: " + ", ".join(missing))
if "www/index.html" in names and "assets/www/index.html" not in names:
    raise SystemExit("APK packed www/ at the archive root; WebView cannot load file:///android_asset/www/index.html")
print("APK contains WebView assets under assets/www/")
PY
echo "$APK"
