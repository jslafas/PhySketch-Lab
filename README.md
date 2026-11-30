# PhySketch Lab

![PhySketch Lab](platforms/android/play-store/feature-graphic-en.png)

A sheet of paper and a box of crayons. Everything children draw gains weight, falls, rolls, bumps and floats according to the laws of physics. There are no levels, scores or goals. Children build the ramp, the ball and the obstacle themselves, so every outcome follows from their own choices.

PhySketch Lab is made for pupils from preschool to 6th grade, ages 4 to 12, and for their teachers. It follows the Greek national curricula for preschool, environmental studies and primary science. The app is in Greek and English.

## Download

PhySketch Lab runs in any browser, and also as a program for **Windows**, **Linux** and **Android** that works offline. All files are on the [latest release](../../releases/latest) page.

| Platform | File | How to install |
|---|---|---|
| **Web browser** | Nothing to download | Open https://jslafas.sites.sch.gr/physketch/ on a computer, tablet or interactive whiteboard. |
| **Windows 10 and 11** | `PhySketch-Lab-Setup-0.3-alpha.exe` | Run the installer. It needs no administrator rights. If Windows warns about an unknown publisher, choose More info and then Run anyway. |
| | `PhySketch-Lab-0.3-alpha-portable.exe` | Portable. Open it with a double click, without installing, for example from a USB stick. |
| **Linux** | `physketch-lab_0.3-alpha_amd64.deb` | For Ubuntu 22.04 and newer, Linux Mint 21 and newer, and Debian 12. Open it with the software centre, or run `sudo apt install ./physketch-lab_0.3-alpha_amd64.deb`. |
| | `PhySketch-Lab-0.3-alpha-x86_64.AppImage` | Portable, for almost any Linux. Make it executable with `chmod +x` and open it. |
| **Android 7 and newer** | `PhySketch-Lab-0.3-alpha.apk` | For phones and tablets. Open the file on the device and allow installing from this source. |

The programs need no account and no internet connection, ask for no permissions on Android, and save scenes as `.physk` files that open on every platform. A Google Play version is on its way.

| | |
|---|---|
| ![Materials falling](site-media/gifs/materials-falling.gif) | ![Float or sink](site-media/gifs/float-or-sink.gif) |
| ![Forces on a ramp](site-media/gifs/forces-on-a-ramp.gif) | ![Energy of a pendulum](site-media/gifs/pendulum-energy.gif) |

## Features

- The colour of the crayon sets the material: wood, stone, ice, rubber, iron, aluminium, copper, cork, glass, paper, plasticine or a custom one.
- Water, sea water, oil and honey fill containers, and bodies float or sink.
- Pins, ropes, springs, spring scales, pulleys and gears join bodies together.
- Forces appear as arrows, and there are a stopwatch, a thermometer, paths, velocity arrows and energy bars.
- Gravity, air, wind, the speed of time and the ground can change, and one tap brings back the real world.
- With the Prediction tool children draw what they think will happen before they press Start, and the trails show prediction and outcome side by side.
- Twin world copies the scene as world B. Children change one thing in B and both worlds run together, so the control of variables becomes visible.
- Each body has its own density, so the relation between mass and volume shows. A balance with two pans and a scale with a reading measure mass.
- For 5th and 6th grade, a switch turns energy losses off and the world becomes ideal, with constant mechanical energy.
- A guided tour and a tutorial for each grade, and a shelf of ready experiments.
- Three levels, for preschool with 1st and 2nd grade, for 3rd and 4th grade, and for 5th and 6th grade. The words and the visible tools change, the physics does not.
- Scenes are saved as `.physk` files or shared as links.
- It works offline, with no account and no ads, and sends nothing anywhere.

## Development

The app is plain HTML, CSS and JavaScript, with no framework and no compile step. Physics comes from the [Rapier](https://rapier.rs) engine, kept in `vendor` together with the Comfortaa font.

To run it locally with Python 3:

```bash
python tools/serve.py 8765
```

and open http://localhost:8765 in a browser. The server tells the browser not to cache files, so a reload always brings the latest code.

To make a single file that opens with a double click and works without a server:

```bash
python tools/build.py
```

This writes `Physketch.html`, and `dist/physketch.zip` for uploading to a web server.

The programs for Windows, Linux and Android are built from the same code, as described in [platforms/README.md](platforms/README.md).

| Folder | Contents |
|---|---|
| `index.html`, `js`, `css` | The app |
| `vendor` | The physics engine and the font, with their licences |
| `tools` | Single-file build, local server, icon and presentation media |
| `platforms` | Programs for Windows, Linux and Android, and the Google Play material |
| `docs` | The design document, the physics checks and the simplifications made in the numbers, in Greek |
| `site-media` | Screenshots, animations and banners for presentations |

Comments in the source code and the documents in `docs` are in Greek, the main language of the project.

## Licence

Copyright © 2026 Ioannis-Stylianos Lafazanis.

PhySketch Lab is free software: you can redistribute it and modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License or, at your option, any later version. It is distributed in the hope that it will be useful, but without any warranty. See [LICENSE](LICENSE) for the full text.

The Rapier engine and the Comfortaa font keep their own licences, the Apache License 2.0 and the SIL Open Font License 1.1, listed in [THIRD_PARTY.md](THIRD_PARTY.md). Both are compatible with the GPL.

## Author and citation

Ioannis-Stylianos (Stelios) Lafazanis.

To cite PhySketch Lab in APA 7 style:

> Lafazanis, I.-S. (2026). *PhySketch Lab* (Version 0.3 alpha) [Computer software]. GitHub. https://github.com/jslafas/PhySketch-Lab

The same reference is in [CITATION.cff](CITATION.cff), behind the Cite this repository button on GitHub, and in the About panel of the app, with a Copy button.

The website of the app is at https://jslafas.sites.sch.gr/physketch/.
