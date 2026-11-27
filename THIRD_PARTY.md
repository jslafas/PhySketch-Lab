# Third-party software

PhySketch Lab includes or uses the following software. Each keeps its own licence.

## Included in this repository

| Component | Where | Licence |
|---|---|---|
| [Rapier](https://rapier.rs) 2D physics engine, package `@dimforge/rapier2d-compat` 0.14.0, by Dimforge | `vendor/rapier2d-compat-0.14.0.es.js` | Apache License 2.0, `vendor/licenses/rapier-Apache-2.0.txt` |
| [Comfortaa](https://github.com/alexeiva/comfortaa) font, by Johan Aakerlund and Alexei Vanyashin | `vendor/fonts` | SIL Open Font License 1.1, `vendor/licenses/comfortaa-OFL.txt` |
| Gradle Wrapper | `platforms/android/android/gradle/wrapper` | Apache License 2.0 |

The single-file build `Physketch.html` and every program built from this repository contain Rapier and Comfortaa, and show both licence texts in the About panel.

## Used to build the programs

These are downloaded by npm, Cargo or Gradle during a build and are not stored in the repository.

| Component | Used for | Licence |
|---|---|---|
| [Tauri](https://tauri.app) and its plugins | Windows and Linux programs | MIT or Apache License 2.0 |
| [rfd](https://github.com/PolyMeilex/rfd) | Save dialog on Windows | MIT |
| [Capacitor](https://capacitorjs.com) and the Filesystem and Share plugins | Android app | MIT |
| AndroidX libraries | Android app | Apache License 2.0 |
