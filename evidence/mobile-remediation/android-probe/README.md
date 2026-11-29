# SND Voice Probe

This isolated Android 12+ app tests the on-device system recognizer for vi-VN. On Android 13+, use the support and download buttons to inspect language availability and request a package. Then enable airplane mode, grant the microphone permission, and tap Listen. The screen displays transcript callbacks and elapsed milliseconds. It sends no data to the weighing app and declares no internet permission.

Read at least 20 sample weights with the target phone offline, recording the expected digits, first usable interim, speech-end, final, and errors. Measure final minus speech-end for native recognition. Use Voice Dock settings for web metrics, including durable save acknowledgement and the next microphone start. The under-one-second target needs a real-device result.

If the system recognizer lacks Vietnamese offline, try the small Vietnamese Vosk model with a constrained digit grammar and an unknown-word rejection path on Android. Compare accuracy and latency with the same recordings before bundling any model. Neither model nor external service is included in the probe.

Build with Android platform 35 and build-tools 35.0.0 using `bash build.sh <output-dir>`. The CI APK uses an ephemeral test signature and a separate package name.
