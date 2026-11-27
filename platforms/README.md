# PhySketch Lab as a program

This folder holds the three wrappers that turn PhySketch Lab into a regular program, one for each platform. The app code lives in the parent folder and is shared by all of them. Each wrapper takes the single file `Physketch.html`, made by `tools/build.py`, and opens it in its own window, without a browser and without an internet connection.

| Folder | Platform | Tool | Output |
|---|---|---|---|
| `windows` | Windows 10 and 11 | Tauri | `dist/PhySketch-Lab-Setup-0.2-alpha.exe` installer and `dist/PhySketch-Lab-0.2-alpha-portable.exe` portable |
| `linux` | Ubuntu 22.04 and newer, Linux Mint 21 and newer, Debian 12 | Tauri inside Docker | `dist/physketch-lab_0.2-alpha_amd64.deb` package and `dist/PhySketch-Lab-0.2-alpha-x86_64.AppImage` portable |
| `android` | Android 7 and newer, phones and tablets | Capacitor | `dist/PhySketch-Lab-0.2-alpha.apk`, and `dist/PhySketch-Lab-0.2-alpha.aab` for Google Play |

Each folder has its own README with the steps. The portable files open with a double click and need no installation, which suits a USB stick or a computer without administrator rights.

Internal names keep the earlier name Physketch, so that old scenes still open and updates install over older versions. These are the `.physk` extension, the executable name `physketch` and the app identifiers.

## Version

The version lives only in the `APP_VERSION` constant in `js/app.js`, for example `0.2 alpha`. The page and the three platforms read it through `app-version.js`. Tauri writes it as `0.2.0-alpha`, and the files in `dist` carry it as `0.2-alpha`.

For Android, `androidVersionCode` in `version.json` must also go up by one before each new apk, otherwise devices and Google Play do not accept it as an update. This number only grows.

## What changes inside a program

The page detects by itself that it runs inside a program, through `js/host.js`.

- Saving a scene opens the system save dialog on Windows and Linux. On Android it opens the share menu, from where the scene can be saved to Files or Drive, or sent.
- A scene link points to the public page https://jslafas.sites.sch.gr/physketch/, because the address of the page inside a program exists only on that device. A scene made on a tablet therefore opens in any browser. If the app moves, change the `PUBLIC_URL` constant in `js/host.js`.
- On Windows and Linux a `.physk` file opens with a double click. If the program is already open, the scene goes to the same window, which asks before replacing what is on the sheet.
- Links in the About panel open in the device browser.
- On Android the app fills the whole screen, so that a child drawing near the edge does not pull down the notifications. The system bars come back for a moment with a swipe from the edge.

## Icon

`icon.png` is made with `python tools/make_icon.py` from the app folder. When it changes, the Windows and Linux icons are made again with `tauri icon`, and the Android ones with `android/make-art.py`.

## Where scenes and settings are kept

The autosaved scene, the grade level and the language are kept inside each program, separately from the browser. A scene made in the browser moves to a program with Save and then Open.

The identifiers `com.physketch.desktop` for Windows and Linux and `com.physketch.app` for Android must never change. They decide where the data is kept and whether a new version installs over the old one.
