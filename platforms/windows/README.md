# PhySketch Lab for Windows

The PhySketch Lab program for Windows 10 and 11, built with Tauri. It runs in its own window with the WebView2 of Windows, without opening a browser and without an internet connection.

## Building

You need Node.js, Python, Rust and the Visual Studio C++ Build Tools. People who use the program need none of these.

```powershell
npm install
```

```powershell
npm run build
```

`build.js` first makes the single file `Physketch.html` from the app code, copies it into `app` and then builds the program. Two files end up in `dist`, and older ones are removed. The version is read from `APP_VERSION` in `js/app.js`.

- `PhySketch-Lab-Setup-0.2-alpha.exe` installs the program, with a Start menu shortcut and the `.physk` file association.
- `PhySketch-Lab-0.2-alpha-portable.exe` is the same program in one file, which opens with a double click without installing, for example from a USB stick.

## Installing

The installer works for the current user, without administrator rights, into `%LOCALAPPDATA%\PhySketch Lab`. The first time, Windows may say that it protected the computer, because the file has no digital signature. Choose More info and then Run anyway. Where WebView2 is missing, the installer downloads it. Windows 11 already has it.

The installer links `.physk` files to the program, so a scene opens with a double click.

## The portable program

The portable `.exe` needs no installation and no administrator rights. It needs only WebView2, which Windows 11 and up-to-date Windows 10 already have. Windows may show the same warning about an unknown publisher, with the same way past it. A scene opens from the Scene menu, or by dropping a `.physk` file on the `.exe`.

The autosaved scene and the settings stay on the computer where it runs, in the same folder as for the installed program, not on the USB stick. Scenes that the user saves go wherever the user chooses, including the stick.

## Where the data is kept

The autosaved scene and the settings are kept in `%LOCALAPPDATA%\com.physketch.desktop`. Uninstalling does not remove them unless that option is chosen.

In `tauri.conf.json`, `identifier` and `useHttpsScheme` must never change, because they decide where the data is kept.

## Files

- `build.js` makes the app, copies it into `app`, sets the version and runs Tauri
- `src-tauri/tauri.conf.json` the window and installer settings
- `src-tauri/src/lib.rs` saving a scene through the Windows dialog, and opening `.physk` files
- `src-tauri/capabilities/default.json` what the page may ask from the system
- `src-tauri/nsis/Greek.nsh` the Greek messages of the installer

The save dialog comes from the `rfd` library rather than the Tauri `dialog` plugin, because that plugin replaces the confirmation dialogs of the page.
