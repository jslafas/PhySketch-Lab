// The version of the app comes from APP_VERSION in js/app.js, so that it is kept in one
// place for the web page and the three platforms. Only the user changes it.
//   label    as the app shows it, for example 0.2 alpha
//   semver   for Tauri, for example 0.2.0-alpha
//   fileTag  for the names of the files in dist, for example 0.2-alpha
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
const m = /const APP_VERSION = '([^']+)';/.exec(src);
if (!m) throw new Error('APP_VERSION was not found in js/app.js');
const label = m[1].trim();
const parts = /^(\d+(?:\.\d+)*)\s*(.*)$/.exec(label);
if (!parts) throw new Error('APP_VERSION must start with a number, for example 0.2 alpha');
const nums = parts[1].split('.');
while (nums.length < 3) nums.push('0');
const tag = parts[2].trim().replace(/\s+/g, '.');
const semver = nums.join('.') + (tag ? '-' + tag : '');
const fileTag = label.replace(/\s+/g, '-');

module.exports = { label, semver, fileTag };
