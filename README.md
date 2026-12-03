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

## The look: Nova

Since 2.0 the app is drawn in [Nova](https://github.com/daveroz/Nova_Visuals), the visual language of Worldly and
LotoLab: a black room; cards of smoky navy glass you see by their edges (an icy rim lit at the top left, a bevel
inside it, one glint), frosted over the map; one colour of light, Worldly's ice (#8FCBFF). Amber means "needs a look"
(rain now, a station raining near you), green "fine"; the map's official IDIGER symbols keep their colours.
Futura 100 in spaced capitals where it acts, sentences where you read; big readings in polished silver. At the head of
the page, the robot's face, which looks up when it rains somewhere and winks when you change tabs.

- `src/index.css`: Nova's tokens and kit (its `tokens/nova.css`, prefixed `nv-`): glass cards, rims, dark and lit
  buttons, chips, discs, lists, the segmented control, the slider, the frosted bars and tab bar.
- `src/nova/`: the face (`face.js` + `eyes.json`, Nova's own) and its React wrapper `Face.tsx`; `Segmented.tsx`.
- `public/fonts/`: Futura 100 Text Medium and Bold.
- The page: `Header.tsx` (face, name, a line, refresh; status chips), the map with its round buttons and glass panels
  (`SABMap.tsx`), the legend card (`StationLegendTable.tsx`), a station's card (`StationDetailsModal.tsx`), and the
  tab bar (Lluvias, Temperatura, Humedad) in `App.tsx`.

## The app icon

Nova's crystal ball, as Worldly's and LotoLab's, made a rain radar: the radar's rings cut in clear glass, its sweep in
the ice light, a raindrop in polished silver on the centre disc and one blip in amber: rain found. `scripts/make_icon.py`
draws it (numpy and Pillow) and writes the adaptive icon's layers, its themed (monochrome) version and the older
launchers' icons into `assets/android-icons/` (which `scripts/android-setup.sh` copies into the Android project), and
the web app's icons into `public/`. Run `python3 scripts/make_icon.py` from the repository root after changing it.

The version (`package.json`) becomes the Android app's version name and code.

## Changes from the web/AI Studio version
- Removed `server.ts` (Express proxy). Radar list/frames and SAB calls are now direct.
- Live radar is the latest frame from the IDIGER list; falls back to a bundled image.
- Removed the unused AI-diagnosis, PWA-install and old MapView components
  (the diagnosis needed a server-side Gemini key; never ship that key in an APK).
- Leaflet CSS is bundled instead of loaded from unpkg.
