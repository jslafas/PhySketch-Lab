# PhySketch Lab for Android

The PhySketch Lab app for phones and tablets with Android 7 and newer, built with Capacitor. The page of the app is packed inside the apk, so it works without an internet connection. The package identifier is `com.physketch.app` and must never change.

## Building

The version that users see is read from `APP_VERSION` in `js/app.js`. Before each new release, raise `androidVersionCode` in `../version.json` by one. Devices and Google Play then accept the new build as an update and keep the scenes and settings. Then:

```powershell
npm install
```

```powershell
npm run build
```

`build-apk.js` first makes the single file `Physketch.html`, copies it into `www`, updates the Android project and runs Gradle. Two files end up in `dist`, and older ones are removed. `PhySketch-Lab-0.2-alpha.apk` installs directly on a device. `PhySketch-Lab-0.2-alpha.aab` is uploaded to Google Play, with a guide in the `play-store` folder.

## Installing on a tablet

Send the apk to the device, for example by email, Google Drive or a USB cable. Open it and allow installing from an unknown source when the device asks.

## Differences from the web app

- The app asks for no permissions, not even internet access, because it runs entirely on the device. Links in About open in the browser.
- The app fills the whole screen. The system bars come back for a moment with a swipe from the top or bottom edge.
- Saving a scene opens the share menu, from where the scene is saved to Files or Drive, or sent to another device.
- Opening a scene shows all files, because Android does not know the `.physk` extension.

## Signing key

The `keystore` folder and `keystore.properties` hold the key that signs the apk and its password. They are never committed to git. Keep a backup in a safe place. Every update must be signed with the same key, otherwise a device does not accept it as an update, and the old app has to be removed first together with its scenes.

To build with your own key, make one with the Java `keytool` and write its details in `keystore.properties`, with the fields `storeFile`, `storePassword`, `keyAlias` and `keyPassword`. Without it the apk is unsigned and the build stops with a message.

## Tools

- Node.js and Python
- Java 21, because Capacitor 8 needs this version, in `JAVA_HOME` or `PHYSKETCH_JAVA_HOME`
- Android SDK, in `ANDROID_HOME`

On the computer where the app is developed the tools live in `E:\Android`, and `build-apk.js` finds them there without any variables.

## Files

- `build-apk.js` makes the app, the apk and the bundle for Google Play
- `make-art.py` makes the icons and the splash screen from `../icon.png`
- `android/app/src/main/java/com/physketch/app/MainActivity.java` the full-screen mode
- `android/app/build.gradle` the version and the signing
- `play-store` the store listing, images, privacy policy and publishing guide
