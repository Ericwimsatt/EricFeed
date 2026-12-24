#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
jdk="${JAVA_HOME:-}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
build="$PWD/android/build"
keystore="${ERICFEED_ANDROID_KEYSTORE:-$build/debug.keystore}"

if [[ ! -x "$jdk/bin/javac" || ! -x "$tools/aapt2" || ! -f "$platform" ]]; then
    echo 'Set JAVA_HOME to a JDK and ANDROID_HOME to an SDK with Android API 35 and Build Tools 35.0.0.' >&2
    exit 1
fi
export JAVA_HOME="$jdk"
export PATH="$jdk/bin:$PATH"

mkdir -p "$build/assets" "$build/classes" "$build/dex"
./node_modules/.bin/vite build --mode android --outDir "$build/assets/web"
rm "$build/assets/web/sw.js" "$build/assets/web/manifest.webmanifest"
"$tools/aapt2" compile --dir android/res -o "$build/resources.zip"
"$tools/aapt2" link -I "$platform" --manifest android/AndroidManifest.xml \
    -A "$build/assets" -o "$build/unsigned.apk" "$build/resources.zip"
javac --release 8 -classpath "$platform" -d "$build/classes" android/src/dev/ericfeed/viewer/ReaderActivity.java
jar cf "$build/classes.jar" -C "$build/classes" .
"$tools/d8" --lib "$platform" --min-api 28 --output "$build/dex" "$build/classes.jar"
(cd "$build/dex" && zip -q "$build/unsigned.apk" classes.dex)
"$tools/zipalign" -f 4 "$build/unsigned.apk" "$build/aligned.apk"

if [[ ! -f "$keystore" ]]; then
    keytool -genkeypair -keystore "$keystore" -storepass android -keypass android \
        -alias androiddebugkey -dname "CN=Android Debug" -keyalg RSA -keysize 2048 -validity 10000
fi
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias androiddebugkey --ks-pass pass:android \
    --out "$build/ericfeed-debug.apk" "$build/aligned.apk"
"$tools/apksigner" verify "$build/ericfeed-debug.apk"
echo "$build/ericfeed-debug.apk"
