// Builds the Linux program of PhySketch Lab: makes the single offline page of the app,
// copies it into app, sets the version and runs Tauri inside a Docker container with
// Ubuntu 22.04. The packages, a .deb and an .AppImage, end up in dist.
// Docker must be running. It works the same from Windows, macOS or Linux.
// Run it with: npm run build
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const dst = path.join(__dirname, 'app');
const confPath = path.join(__dirname, 'src-tauri', 'tauri.conf.json');
const IMAGE = 'physketch-linux-builder';

// The version comes from APP_VERSION in js/app.js, see ../app-version.js.
const { semver: version, fileTag } = require('../app-version.js');
const run = (cmd, args) => execFileSync(cmd, args, { cwd: __dirname, stdio: 'inherit' });

run(process.platform === 'win32' ? 'python' : 'python3', [path.join(root, 'tools', 'build.py')]);
fs.rmSync(dst, { recursive: true, force: true });
fs.mkdirSync(dst, { recursive: true });
fs.copyFileSync(path.join(root, 'Physketch.html'), path.join(dst, 'index.html'));
console.log('Copied the app into app');

const conf = JSON.parse(fs.readFileSync(confPath, 'utf8'));
if (conf.version !== version) {
  conf.version = version;
  fs.writeFileSync(confPath, JSON.stringify(conf, null, 2) + '\n');
}

// Older packages are removed, so that dist holds only this version.
fs.rmSync(path.join(__dirname, 'dist'), { recursive: true, force: true });
run('docker', ['build', '-t', IMAGE, path.join(__dirname, 'docker')]);
// The compiled files and the downloaded crates stay in Docker volumes, so the next
// build takes a minute or two instead of many.
run('docker', ['run', '--rm',
  '-v', __dirname + ':/src',
  '-v', 'physketch-linux-target:/src/src-tauri/target',
  '-v', 'physketch-linux-cargo:/opt/cargo/registry',
  IMAGE, 'sh', '/src/docker/build-inside.sh', version, fileTag]);
console.log('Ready: ' + path.join(__dirname, 'dist'));
