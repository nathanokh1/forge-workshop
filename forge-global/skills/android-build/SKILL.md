---
name: android-build
description: Build, install, test and sign a native Android app with Gradle and adb, on Mac, Windows or Linux, including projects that pull in a Swift core built with the Swift SDK for Android. Use this whenever you need to compile an Android app, run it on a phone or emulator, read device logs, run instrumented tests, or make a signed release AAB.
---

# Android build

Everyday commands for building and testing an Android app, from the command line, so an agent can do it without Android Studio.

## When to use
- Building, installing or running the app; running unit or on-device tests; reading crash logs.
- Making a signed release AAB.
- Not for uploading to Google Play: use `play-release`.

## Setup check (run first in a new session)
1. `adb devices` shows the phone as `device` (not `unauthorized`). If unauthorized, ask the person to tap Allow on the phone.
2. `./gradlew --version` works from `android/` (Windows: `gradlew.bat`).
3. `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) points at the SDK. Android Studio installs it.
4. If the project has a Swift core: `swift sdk list` shows an Android SDK, and the NDK is installed (Mac or Linux only; Windows uses the prebuilt library from CI).

## Steps

### Debug build and run
```bash
cd android
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n <applicationId>/.MainActivity
```

### Tests
```bash
./gradlew test                    # JVM unit tests
./gradlew connectedAndroidTest    # on the plugged-in phone
```

### Logs
```bash
adb logcat -c                      # clear
adb logcat *:E                     # errors only
adb logcat --pid=$(adb shell pidof -s <applicationId>)
```
A native crash shows `Fatal signal` and a backtrace: read the first frames that name the project's own library.

### Release AAB
```bash
./gradlew bundleRelease
```
- Output: `app/build/outputs/bundle/release/app-release.aab`.
- Signing values come from environment variables or `~/.gradle/gradle.properties`, never from files in the repo.
- To play a release build on the phone, use `bundletool build-apks --connected-device` then `bundletool install-apks`, or build a signed release APK with `assembleRelease`.
- If the release build crashes and debug doesn't, suspect R8: check `app/build/outputs/mapping/release/` and add keep rules for JNI and reflection entry points.

### Swift core for Android (when the project has one)
```bash
swift build --swift-sdk <android-sdk-name-from-swift-sdk-list> --static-swift-stdlib -c release
```
- Use the arm64 target for real phones and x86_64 for most emulators.
- Copy the built `.so` files into `app/src/main/jniLibs/<abi>/`, or let CI publish them as a library.

### Frame timing
- `adb shell dumpsys gfxinfo <applicationId>` gives a quick janky-frames count.
- For real numbers, use a Macrobenchmark module with `FrameTimingMetric`.

## Rules
- Test on the physical phone before calling anything done.
- Never commit a keystore or passwords.
- Every milestone ends with a release build that was installed and played.
