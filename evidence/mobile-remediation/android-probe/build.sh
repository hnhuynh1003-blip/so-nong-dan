#!/usr/bin/env bash
set -euo pipefail
src="$(cd "$(dirname "$0")" && pwd)"
out="${1:?Pass an output directory}"
sdk="${ANDROID_HOME:?Android SDK required}"
tools="$sdk/build-tools/35.0.0"
jar="$sdk/platforms/android-35/android.jar"
mkdir -p "$out"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/classes" "$tmp/dex"
javac --release 8 -classpath "$jar" -d "$tmp/classes" "$src/VoiceProbe.java"
mapfile -t classes < <(find "$tmp/classes" -name '*.class')
"$tools/d8" --min-api 31 --lib "$jar" --output "$tmp/dex" "${classes[@]}"
"$tools/aapt2" link --manifest "$src/AndroidManifest.xml" -I "$jar" -o "$tmp/base.apk"
(cd "$tmp/dex" && zip -q "$tmp/base.apk" classes.dex)
"$tools/zipalign" -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
keytool -genkeypair -keystore "$tmp/probe.jks" -storepass android -keypass android -alias probe -keyalg RSA -keysize 2048 -validity 365 -dname 'CN=SND Voice Probe' >/dev/null 2>&1
"$tools/apksigner" sign --ks "$tmp/probe.jks" --ks-pass pass:android --out "$out/SND-Voice-Probe.apk" "$tmp/aligned.apk"
"$tools/apksigner" verify "$out/SND-Voice-Probe.apk"
