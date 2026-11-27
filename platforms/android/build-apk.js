// Builds PhySketch Lab for Android: makes the single offline page of the app, copies it
// into www, updates the Android project and runs Gradle. Two files end up in dist, the
// .apk to install directly on a device and the .aab to upload to Google Play.
// Run it with: npm run build
const { execSync, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
// The tools are found from the environment. On the computer where the app is developed
// they are kept on E:, and those folders are used when they exist.
const local = (p) => (fs.existsSync(p) ? p : undefined);
const env = Object.assign({}, process.env, {
  // Capacitor 8 needs exactly Java 21.
  JAVA_HOME: process.env.PHYSKETCH_JAVA_HOME || local('E:\\Android\\jdk-21') || process.env.JAVA_HOME,
  ANDROID_HOME: process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || local('E:\\Android\\sdk'),
  GRADLE_USER_HOME: process.env.GRADLE_USER_HOME || local('E:\\Android\\gradle-home')
});
for (const k of ['JAVA_HOME', 'ANDROID_HOME']) {
  if (!env[k]) throw new Error(k + ' is not set. See the README for the tools the build needs.');
}
if (!env.GRADLE_USER_HOME) delete env.GRADLE_USER_HOME;
// The version comes from APP_VERSION in js/app.js, see ../app-version.js. The Android
// version code, which must only grow, is in ../version.json.
const { fileTag } = require('../app-version.js');
const run = (cmd, cwd) => execSync(cmd, { cwd: cwd || __dirname, env, stdio: 'inherit' });

fs.writeFileSync(path.join(__dirname, 'android', 'local.properties'),
  'sdk.dir=' + env.ANDROID_HOME.replace(/\\/g, '\\\\').replace(/:/g, '\\:') + '\n');

// The app becomes one file, with the engine, the font and the licences inside it.
execFileSync(process.platform === 'win32' ? 'python' : 'python3', [path.join(root, 'tools', 'build.py')], { stdio: 'inherit' });
const www = path.join(__dirname, 'www');
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });
fs.copyFileSync(path.join(root, 'Physketch.html'), path.join(www, 'index.html'));
console.log('Copied the app into www');

run('npx cap sync android');
run((process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew') + ' assembleRelease bundleRelease --console=plain', path.join(__dirname, 'android'));

const out = path.join(__dirname, 'android', 'app', 'build', 'outputs', 'apk', 'release');
const apk = fs.readdirSync(out).find(f => f.endsWith('.apk') && !f.includes('unsigned'));
if (!apk) throw new Error('No signed apk. Check that keystore.properties exists, see the README.');
// Older files are removed, so that dist holds only this version.
fs.rmSync(path.join(__dirname, 'dist'), { recursive: true, force: true });
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
const name = path.join(__dirname, 'dist', 'PhySketch-Lab-' + fileTag + '.apk');
fs.copyFileSync(path.join(out, apk), name);
console.log('Ready: ' + name);

// The bundle for Google Play, signed with the same key, which Play keeps as the upload key.
const aab = path.join(__dirname, 'android', 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab');
const aabName = path.join(__dirname, 'dist', 'PhySketch-Lab-' + fileTag + '.aab');
fs.copyFileSync(aab, aabName);
console.log('Ready: ' + aabName);
