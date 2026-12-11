# SAB Bogotá (IDIGER) — Android app

Standalone Android build of the SAB web app (React + Leaflet) using Capacitor.
No server is needed: sensor data comes from `app.sab.gov.co` and radar frames from
`evp.sire.gov.co`, both via native HTTP (no CORS). If the sensor API is down the
app falls back to the bundled station data, as before.

## Build the APK

**GitHub Actions (no local setup):** every push to `main` builds the app and puts the APK at
**https://github.com/daveroz/SAB-Monitor/releases/download/latest/SAB_Monitor.apk**, which always
has the newest build. Each run's **Actions** page also has `SAB_Monitor.apk` to download directly,
not inside a zip. You can start a build by hand from Actions → "Build APK" → Run workflow.

Every build is signed with the same key, so each new APK installs over the last one and keeps
the app's data. The key lives in the repository secret **`SIGNING_KEYSTORE_BASE64`** (Settings →
Secrets and variables → Actions): the keystore file, base64-encoded, with password `android` and
alias `androiddebugkey`. Without the secret, builds are signed with a throwaway key and aren't
published. If the phone says **"package conflicts with an existing package"**, the copy on it was
signed with another key (an older build): uninstall it once and install the new APK.

**Locally** (Node 22, JDK 21, Android SDK):

    npm install
    npm run android:apk
    # → android/app/build/outputs/apk/debug/app-debug.apk

Install on a phone: allow "install unknown apps", then open the APK.

## The look: Nova 2, the driver display

Since 3.0 the app is drawn in [Nova 2](https://github.com/daveroz/Nova_Visuals), the driver display: black and steps
of grey, square corners, thin grey frames, one accent (clay #C18B68) on what's chosen and on the line under a figure.
Sage means "fine"; clay with a word means "needs a look" (rain now, a station raining near you); the map's official
IDIGER symbols keep their colours, and the base map is turned to greys. Futura 100: bold spaced capitals for what acts
and names, sentences for what's read.

A station's card is one list: first its reading (today's rain and the latest reading, whether it's raining, and the
category with its range; or the temperature or humidity, the station's state and the category), then the station
itself (altitude, coordinates, technology, last report). Until 3.0.5 the reading sat above the list as a driver
display, the figure with four framed readouts round it. Changing tab, a light glides along the tab bar; a switch's frame slides to your choice with a glint
through it; a round button's ring lights once round. Buttons, tabs and switches give a light tick (the phone's own
touch feedback, so it follows the phone's setting). With "remove animations" on, nothing moves.

- `src/index.css`: Nova's tokens and kit (its `tokens/nova.css`, prefixed `nv-`): cards, buttons, readings, lists,
  the switch, the slider, the bars and tab bar, the driver display; Tailwind's colours and corners mapped to Nova's.
- `src/nova/`: `motion.js` (Nova's motion, as in Nova_Visuals), `kit.ts` (the tick, the touch's time, the ring),
  `Readout.tsx` (a display's framed readout; kept with Nova's kit, unused since 3.0.5), `Segmented.tsx` (the switch: tap or swipe).
- `assets/android-native/FeelPlugin.java`: the tick, through Android's haptic feedback.
- `public/fonts/`: Futura 100 Text Medium and Bold.
- The page: `Header.tsx` (kicker, name, a line, refresh; framed readings), the map with its round buttons and panels
  (`SABMap.tsx`), the legend card (`StationLegendTable.tsx`), a station's card (`StationDetailsModal.tsx`), and the
  tab bar (Lluvias, Temperatura, Humedad) in `App.tsx`.

## The temperature and humidity notification

A notification that stays in the shade with the temperature and humidity at the stations nearest to you (and their
localidad), kept current with the app closed. It's the notification of a foreground service
(`WeatherService.java`), so Android keeps the app running and lets it use the network in Doze:

- It refreshes every 5 minutes: an exact alarm wakes the phone for it (`RainAlarm.java`), with the service's own timer
  and a 15-minute WorkManager job (`RainWorker.java`) behind it, and right away when the screen comes on if the last
  refresh is over 2 minutes old. Its time shows how old the readings are.
- It follows you: the service listens to Android's low-power position (Wi-Fi and cell towers, plus any fix another app
  gets) and refreshes as soon as you're 250 m from where its stations were picked. `Locations.java` keeps the best
  recent position (the app's own GPS fix while it's open, or a newer one from Android).
- A station that has stopped reporting (no reading in 3 hours) is skipped for the nearest one that still reports.

The first time the app has your location it asks, once each, for location "all the time" (so the service can follow
you even after a reboot, before you open the app again) and to turn off battery optimisation for the app (so Android
doesn't hold back the refreshes). Some phones (Xiaomi, Huawei, Oppo, Samsung…) also have their own battery saver: set
SAB Monitor to "no restrictions" / allow autostart there if the notification still stops updating.

## The app icon

A weather radar in Nova 2's app icon family (the same family as the trip planner's, LotoLab's, Worldly's…): on black,
two range rings in one light grey line and the sweep in clay. `scripts/make_icon.py` draws it with `scripts/app_icon.py` (Nova_Visuals' `tools/app_icon.py`; numpy and
Pillow) and writes the adaptive icon's layers, its themed (monochrome) version and the older launchers' icons into
`assets/android-icons/` (which `scripts/android-setup.sh` copies into the Android project), and the web app's icons
into `public/`. Run `python3 scripts/make_icon.py` from the repository root after changing it.

The version (`package.json`) becomes the Android app's version name and code.

## Changes from the web/AI Studio version
- Removed `server.ts` (Express proxy). Radar list/frames and SAB calls are now direct.
- Live radar is the latest frame from the IDIGER list; falls back to a bundled image.
- Removed the unused AI-diagnosis, PWA-install and old MapView components
  (the diagnosis needed a server-side Gemini key; never ship that key in an APK).
- Leaflet CSS is bundled instead of loaded from unpkg.
