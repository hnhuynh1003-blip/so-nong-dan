#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
out="$(realpath -m "${1:?Pass an output directory}")"
sdk="${ANDROID_HOME:?Android SDK required}"
tools="$sdk/build-tools/35.0.0"
jar="$sdk/platforms/android-35/android.jar"
mkdir -p "$out"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{classes,dex,assets/rice,res/drawable}
cd "$root"
cp index.html style.css manifest.webmanifest icon.svg icon-192.png icon-512.png "$tmp/assets/rice/"
cp -R js "$tmp/assets/rice/"
cp icon-192.png "$tmp/res/drawable/app_icon.png"
javac --release 8 -classpath "$jar" -d "$tmp/classes" android/rice-first/MainActivity.java
mapfile -t classes < <(find "$tmp/classes" -name '*.class' | sort)
"$tools/d8" --min-api 26 --lib "$jar" --output "$tmp/dex" "${classes[@]}"
"$tools/aapt2" compile --dir "$tmp/res" -o "$tmp/resources.zip"
"$tools/aapt2" link --manifest android/rice-first/AndroidManifest.xml -I "$jar" \
    -A "$tmp/assets" -o "$tmp/base.apk" "$tmp/resources.zip"
(cd "$tmp/dex" && zip -q "$tmp/base.apk" classes.dex)
"$tools/zipalign" -f 4 "$tmp/base.apk" "$out/SoNongDan-unsigned.apk"
"$tools/zipalign" -c 4 "$out/SoNongDan-unsigned.apk"
"$tools/aapt2" dump badging "$out/SoNongDan-unsigned.apk" | sed -n '1p'
for file in index.html style.css js/rice-first/app.js js/rice-first/voice.js; do
    cmp "$file" <(unzip -p "$out/SoNongDan-unsigned.apk" "assets/rice/$file")
done
