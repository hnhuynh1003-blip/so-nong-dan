# Rice First Android 1.0.0-rc.1

Package ID: `vn.sonongdan.ricefirst`. Android 8.0+ (API 26). The APK bundles the
same Rice First UI and calculation modules as Engineering. The Android
installation has separate local storage from Preview. Import a JSON backup to
move existing records to Android. Keep the backup outside the app.

Voice uses the installed Android speech provider with Vietnamese (vi-VN),
partial results and online preference. The user's online consent still applies.
An online-capable speech provider must be installed and enabled. The owner
must verify microphone permission, actual Vietnamese recognition, incoming calls,
airplane mode and reconnect, app restart, plus file backup and restore on device.

Before creating the release tag, configure repository Actions secrets
`RICE_ANDROID_KEYSTORE_BASE64`, `RICE_ANDROID_KEYSTORE_PASSWORD`, and
`RICE_ANDROID_KEY_PASSWORD`. Configure variables `RICE_ANDROID_KEY_ALIAS` and
`RICE_ANDROID_CERT_SHA256` from the release key certificate. Keep an encrypted
offline backup of the original keystore and its credentials. Reuse that key for
all updates to this package. GitHub Actions never generates the release key.

Once all checks pass on the exact commit, pushing `rice-first-v1.0.0-rc.1` to
that commit runs verification, then signs and publishes `SoNongDan.apk` directly
as an owner-test prerelease. Engineering push artifacts are unsigned build
evidence. They are not suitable for installing or distribution.
