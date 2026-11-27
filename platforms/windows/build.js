// Builds the Windows program of PhySketch Lab: makes the single offline page of the app,
// copies it into app, sets the version and runs Tauri. Two files end up in dist, the
// installer and the portable program, one .exe that runs without installing.
// Run it with: npm run build
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const dst = path.join(__dirname, 'app');
const confPath = path.join(__dirname, 'src-tauri', 'tauri.conf.json');

// The version comes from APP_VERSION in js/app.js, see ../app-version.js.
const { semver: version, fileTag } = require('../app-version.js');

// The app becomes one file, with the engine, the font and the licences inside it.
execFileSync(process.platform === 'win32' ? 'python' : 'python3', [path.join(root, 'tools', 'build.py')], { stdio: 'inherit' });
fs.rmSync(dst, { recursive: true, force: true });
fs.mkdirSync(dst, { recursive: true });
fs.copyFileSync(path.join(root, 'Physketch.html'), path.join(dst, 'index.html'));
console.log('Copied the app into app');

const conf = JSON.parse(fs.readFileSync(confPath, 'utf8'));
if (conf.version !== version) {
  conf.version = version;
  fs.writeFileSync(confPath, JSON.stringify(conf, null, 2) + '\n');
}

const cli = path.join(__dirname, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
execFileSync(process.execPath, [cli, 'build', '--bundles', 'nsis'], { cwd: __dirname, stdio: 'inherit' });

const bundle = path.join(__dirname, 'src-tauri', 'target', 'release', 'bundle', 'nsis');
const built = fs.readdirSync(bundle).find(f => f.endsWith('.exe') && f.includes('_' + version + '_'));
// Older files are removed, so that dist holds only this version.
const dist = path.join(__dirname, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
const out = path.join(dist, 'PhySketch-Lab-Setup-' + fileTag + '.exe');
fs.copyFileSync(path.join(bundle, built), out);
console.log('Ready: ' + out);

// The portable program is the program itself, with the page inside it. It needs only
// WebView2, which Windows 10 and 11 already have.
const portable = path.join(dist, 'PhySketch-Lab-' + fileTag + '-portable.exe');
fs.copyFileSync(path.join(__dirname, 'src-tauri', 'target', 'release', 'physketch.exe'), portable);
console.log('Ready: ' + portable);
