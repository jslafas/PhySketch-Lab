# PhySketch Lab for Linux

The PhySketch Lab program for Linux, built with Tauri. It runs in its own window with WebKitGTK, without a browser and without an internet connection. It comes in two forms.

- The `.deb` package installs on Ubuntu, Linux Mint, Debian and systems based on them. It adds the app to the applications menu and links `.physk` files to it.
- The `.AppImage` needs no installation. It is one file that runs on almost any Linux, which suits computers without administrator rights.

## Building

The program is built inside Docker with Ubuntu 22.04, so it can also be built from Windows or macOS. Ubuntu 22.04 is older on purpose. A program built there also runs on newer systems, while the opposite is not true.

You need Node.js, Python and a running Docker.

```bash
npm run build
```

The first build takes several minutes, because it downloads Ubuntu and compiles all of Tauri. Later builds are much shorter, because intermediate files stay in the Docker volumes `physketch-linux-target` and `physketch-linux-cargo`. The packages end up in `dist`, and older ones are removed. The version is read from `APP_VERSION` in `js/app.js`.

## Installing

With the `.deb`, a double click opens the software centre. From a terminal:

```bash
sudo apt install ./physketch-lab_0.2-alpha_amd64.deb
```

With the `.AppImage`, make the file executable from Properties, Permissions, Allow executing file as program, and open it with a double click. From a terminal:

```bash
chmod +x PhySketch-Lab-0.2-alpha-x86_64.AppImage
./PhySketch-Lab-0.2-alpha-x86_64.AppImage
```

## Where the data is kept

The autosaved scene and the settings are kept in `~/.local/share/com.physketch.desktop`. The `identifier` in `tauri.conf.json` must never change.

## Files

- `build.js` makes the app, copies it into `app`, sets the version and runs Docker
- `docker/Dockerfile` Ubuntu 22.04 with what Tauri needs
- `docker/build-inside.sh` the steps that run inside Docker
- `src-tauri/src/lib.rs` saving a scene through the GTK dialog, and opening `.physk` files

Here the save dialog comes from the Tauri `dialog` plugin, used only from Rust, because it handles the GTK thread correctly. The page does not use the browser confirmation dialogs, so the plugin changes nothing in its behaviour.
