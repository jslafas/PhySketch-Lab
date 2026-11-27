# The machine that builds the Linux program. Ubuntu 22.04 is older on purpose: a
# program built here runs on Ubuntu 22.04 and 24.04, Linux Mint 21 and 22, Debian 12
# and anything newer, while one built on a newer system would not start on the older ones.
FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential ca-certificates curl wget file xz-utils patchelf pkg-config \
      libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev \
      libssl-dev libxdo-dev xdg-utils desktop-file-utils \
    && rm -rf /var/lib/apt/lists/*

# Rust.
ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo PATH=/opt/cargo/bin:/opt/node/bin:$PATH
RUN curl -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable

# Node.js and the Tauri command line.
RUN mkdir -p /opt/node \
    && curl -sSL https://nodejs.org/dist/v22.21.1/node-v22.21.1-linux-x64.tar.xz | tar -xJ -C /opt/node --strip-components=1 \
    && npm install -g @tauri-apps/cli@2.12.4

# The AppImage tools are AppImages themselves, and inside Docker they run unpacked.
ENV APPIMAGE_EXTRACT_AND_RUN=1 NO_STRIP=true
WORKDIR /src
