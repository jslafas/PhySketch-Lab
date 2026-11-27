#!/bin/sh
# Runs inside the container: builds the program and copies the packages to dist.
# The first argument is the version for Tauri, the second the one for the file names.
set -e
cd /src
tauri build --bundles deb,appimage
VERSION="$1"
TAG="$2"
mkdir -p dist
cp src-tauri/target/release/bundle/deb/*_"$VERSION"_amd64.deb dist/physketch-lab_"$TAG"_amd64.deb
cp src-tauri/target/release/bundle/appimage/*_"$VERSION"_amd64.AppImage dist/PhySketch-Lab-"$TAG"-x86_64.AppImage
chmod 755 dist/PhySketch-Lab-"$TAG"-x86_64.AppImage
ls -l dist
