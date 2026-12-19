# MapTHis316 for Android (GrapheneOS)

The same map as the website, as an app on the phone. Built for GrapheneOS: it uses Android's own GPS, not Google Play
services, so it works with or without sandboxed Google Play. No ads, no analytics, no trackers. Your pins, gate codes
and keys stay on the phone and are left out of cloud backup.

## What's different from the website

- **Keep tracking with screen off** (layers menu, under Battery saver). While it's on, the app's GPS keeps your
  breadcrumb trail, odometers, IFTA state miles and trip log counting with the screen off. A notification shows the
  whole time, with a Stop tracking button. When you open the map again, everything catches up on the drive.
  When you've been parked 3 minutes, GPS checks only every 30 seconds to save battery.
- **Walkie-Talkie: Stay On Air** (New England Trucking Map, Walkie-Talkie > Settings, app only). The website can
  only listen while its page is open and on screen (it hangs up after 2 minutes out of sight). With Stay On Air on,
  the app keeps listening with the screen off or while you're in another app, and the loud incoming alert still
  plays. A notification ("Walkie-Talkie on air · Ch 19") shows the whole time, with a Stop button. It goes off by
  itself when you turn the Walkie-Talkie off or leave the trucking map. Uses more battery; Battery usage
  **Unrestricted** keeps Android from cutting it off. Phone Notifications in the same Settings shows who's calling
  when the map isn't on screen.
- **Walkie-Talkie through Bluetooth**: when you key up with a Bluetooth headset or the truck's hands-free connected,
  the app talks through its microphone (Android's own audio routing, no extra apps), and lets it go a few seconds
  after you stop. The first time you talk, Android asks to allow the microphone.
- **Walkie-Talkie PTT button** (app only): a headset, remote or push-to-talk accessory works press and hold.
  Settings > Set PTT Button learns any button. Button Mode switches to Tap to Talk.
- **Opens with no signal**: the map library is inside the app. Map tiles still need signal unless you've kept them
  with offline maps.
- **Live planes work without the relay**: the app isn't a website, so the plane feeds' website block doesn't apply.
- **Back up and exports** go to the phone's Downloads folder. **Share** opens Android's share sheet.
- The app keeps its own copy of your data, separate from the website in Vanadium/Chrome. To bring your pins over:
  open the website, More, Back up; then in the app, More, Restore, and pick that file from Downloads.

## Install (GrapheneOS)

1. On the Pixel, open the latest release: https://github.com/Spagz316/MapTHis316/releases/latest
2. Tap `MapTHis316-1.0.N.apk` to download it, then tap the download to open it.
3. The first time, GrapheneOS asks to allow installs from your browser: Settings, then turn on
   "Allow from this source". Go back and tap Install.
4. Open MapTHis316. When it asks for location, pick **While using the app** and **Precise**.
   "Allow all the time" isn't needed: tracking runs as a foreground service with a notification.
5. Turn on **Keep tracking with screen off** in the layers menu. Allow notifications so you can see and stop it.
   Android then asks whether the app may run in the background without limits: tap Allow so long drives aren't cut off.

GrapheneOS settings to leave on for the app (Settings, Apps, MapTHis316, Permissions): **Location**, **Network**
(map tiles, weather, planes) and **Sensors** (the compass). Battery usage: **Unrestricted** is best for tracking.

### With ObtainX / Obtainium

Add the app from `https://github.com/Spagz316/MapTHis316`. Each build is a normal release tagged `app-v1.0.N`
with the APK attached, and the version code goes up every build, so updates install over the old app and keep your data.
The signing certificate's SHA-256 is in each release's notes.

## How it's built

- `android/` is a Capacitor 9 project. `android/app/src/main/java/.../TrackerService.java` is the GPS service,
  `MapAppPlugin.java` connects it to the map. `WalkiePlugin.java` and `OnAirService.java` are the Walkie-Talkie's
  phone side (Stay On Air, Bluetooth routing, call notifications), used by talk.js when it's there.
- `app/android-app.js` is the add-on only the app loads. `app/build-www.mjs` copies the website's files into `www/`
  for the app, swaps unpkg.com for local copies and adds the add-on. The website's own files are never changed.
- `.github/workflows/android-app.yml` builds on every push to the `android-app` branch, runs `npm test`, signs the APK
  and publishes the release. The signing key is never in the repo: it comes from repository secrets
  `MAPTHIS316_KEYSTORE_B64` and `MAPTHIS316_KEYSTORE_PASSWORD` if they exist, or else is made on the first build and
  kept in the Actions cache (GitHub drops cache entries unused for 7 days; if that happens, the next build gets a new
  key and the app has to be uninstalled once before the update, so Back up first).
