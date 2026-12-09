#!/usr/bin/env bash
# Generates/refreshes the native Android project from the built web app (dist/).
set -euo pipefail
cd "$(dirname "$0")/.."

[ -d dist ] || { echo "Run 'npm run build' first"; exit 1; }
[ -d android ] || npx cap add android
npx cap sync android

MANIFEST=android/app/src/main/AndroidManifest.xml
# add_perm NAME [extra attributes]
add_perm() { grep -q "\"$1\"" "$MANIFEST" || sed -i "s#<application#<uses-permission android:name=\"$1\"${2:-} />\n    <application#" "$MANIFEST"; }
add_perm android.permission.ACCESS_FINE_LOCATION
add_perm android.permission.ACCESS_COARSE_LOCATION
add_perm android.permission.ACCESS_BACKGROUND_LOCATION
add_perm android.permission.POST_NOTIFICATIONS
add_perm android.permission.USE_EXACT_ALARM
add_perm android.permission.SCHEDULE_EXACT_ALARM ' android:maxSdkVersion="32"'
add_perm android.permission.RECEIVE_BOOT_COMPLETED
add_perm android.permission.WAKE_LOCK
add_perm android.permission.FOREGROUND_SERVICE
add_perm android.permission.FOREGROUND_SERVICE_SPECIAL_USE
add_perm android.permission.FOREGROUND_SERVICE_LOCATION
add_perm android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS
# 5-minute refresh of the temperature/humidity notification (RainAlarm.java)
grep -q 'RainAlarm' "$MANIFEST" || sed -i 's#</application>#    <receiver android:name=".RainAlarm" android:exported="false">\n            <intent-filter>\n                <action android:name="android.intent.action.BOOT_COMPLETED" />\n                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />\n            </intent-filter>\n        </receiver>\n    </application>#' "$MANIFEST"
# The foreground service that holds the temperature/humidity notification and follows your location (WeatherService.java)
grep -q 'WeatherService' "$MANIFEST" || sed -i 's#</application>#    <service android:name=".WeatherService" android:exported="false" android:foregroundServiceType="specialUse|location">\n            <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Ongoing notification with the temperature and humidity at the weather station nearest to the user, refreshed every few minutes" />\n        </service>\n    </application>#' "$MANIFEST"
grep -q 'android:foregroundServiceType="specialUse|location"' "$MANIFEST" || { echo "Could not add WeatherService to the manifest"; exit 1; }
grep -q 'screenOrientation' "$MANIFEST" || sed -i 's#<activity#<activity android:screenOrientation="portrait"#' "$MANIFEST"

# Launcher icon: the radar, in Nova 2's app icon family (drawn by scripts/make_icon.py into assets/android-icons): an adaptive icon with
# its two layers and a themed version, and plain icons for older launchers. Capacitor's own icons go first, so no
# two files share a name.
RES=android/app/src/main/res
rm -f "$RES"/mipmap-*/ic_launcher*.png "$RES"/mipmap-*/ic_launcher*.webp
rm -rf "$RES"/mipmap-anydpi-v26
cp -r assets/android-icons/. "$RES"/

# Native code: safe-area padding (camera cutout) + background rain alerts
JAVA_DIR=android/app/src/main/java/com/sabbogota/idiger
mkdir -p "$JAVA_DIR" "$RES/drawable"
cp assets/android-native/*.java "$JAVA_DIR"/
cp assets/android-native/res/drawable/*.xml "$RES/drawable"/

# WorkManager (runs the background rain check even when the app is closed)
GRADLE=android/app/build.gradle
grep -q "androidx.work:work-runtime" "$GRADLE" || \
  sed -i '0,/^dependencies {/s//dependencies {\n    implementation "androidx.work:work-runtime:2.10.0"/' "$GRADLE"
grep -q "androidx.work:work-runtime" "$GRADLE" || { echo "Could not add WorkManager dependency"; exit 1; }

# The version people see in Settings, from package.json (2.1.0 -> versionName "2.1.0", versionCode 201)
VERSION=$(node -p "require('./package.json').version")
CODE=$(node -p "const [a, b] = require('./package.json').version.split('.').map(Number); a * 100 + b")
sed -i "s/versionCode [0-9][0-9]*/versionCode $CODE/; s/versionName \"[^\"]*\"/versionName \"$VERSION\"/" "$GRADLE"

# Signing: in CI the workflow signs the finished APK with the fixed key from the
# SIGNING_KEYSTORE_BASE64 repository secret, so every build can update the installed app.

echo "Android project ready in ./android"
