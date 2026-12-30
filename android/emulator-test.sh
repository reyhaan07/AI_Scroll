#!/usr/bin/env bash
# Installs the app on a running emulator and runs AppTest, with the accessibility service turned on.
set -euo pipefail
cd "$(dirname "$0")"
./gradlew --console=plain installFullDebug installFullDebugAndroidTest
adb shell pm grant com.reyhaan07.aiscroll android.permission.CAMERA
# Starting a test stops the app, which turns its accessibility service off, so turn it on while the test waits.
(
  for _ in $(seq 1 10); do
    sleep 4
    adb shell settings put secure enabled_accessibility_services com.reyhaan07.aiscroll/com.reyhaan07.aiscroll.TouchService || true
    adb shell settings put secure accessibility_enabled 1 || true
  done
  adb exec-out screencap -p > /tmp/during.png || true
) &
adb logcat -c || true
adb shell am instrument -w com.reyhaan07.aiscroll.test/androidx.test.runner.AndroidJUnitRunner | tee /tmp/result.txt
wait
adb logcat -d -s AiScroll AndroidRuntime | tail -40
# Leave the app open, camera on, for a screenshot.
adb shell pm grant com.reyhaan07.aiscroll android.permission.CAMERA
adb shell am start -W -n com.reyhaan07.aiscroll/.MainActivity
sleep 4
adb exec-out screencap -p > /tmp/screen.png
# Shown in the log too, as small pictures.
for f in /tmp/during.png /tmp/screen.png; do
  echo "PICTURE $f"
  ffmpeg -loglevel error -y -i "$f" -vf scale=320:-1 -q:v 8 -f mjpeg - | base64 -w 0 || true
  echo
done
grep -q '^OK (2 tests)' /tmp/result.txt
