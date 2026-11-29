#!/usr/bin/env node
/*
 * Builds the Samsung TV version of Kinogo from the Android app's screens
 * (kinogo/src/main/assets/index.html) plus samsung/kinogo/kinogo-tizen.js.
 * The newer styling is rewritten for 2017 Samsung TVs by tools/samsung/legacy.js.
 *
 * Output
 *   samsung/kinogo/build/   the app to package and install (boot.html starts it)
 *   samsung/kinogo/dist/    the same page as one file + version.txt, for updates: the app on the
 *                           TV checks GitHub for a newer version.txt, downloads index.html and
 *                           uses it from its next start (samsung/kinogo/boot.js). GitHub rebuilds
 *                           this folder whenever Kinogo changes (.github/workflows/samsung-kinogo.yml).
 *
 * Run:   node tools/samsung/build-kinogo.js [--debug <pc-ip>:<port>]
 *        (a --debug build adds the test reporter and doesn't touch dist/)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { legacyCss, checkScript, debugTags } = require('./legacy');

const ROOT = path.join(__dirname, '..', '..');
const ASSETS = path.join(ROOT, 'kinogo', 'src', 'main', 'assets');
const SRC = path.join(ROOT, 'samsung', 'kinogo');
const OUT = path.join(SRC, 'build');
const DIST = path.join(SRC, 'dist');

// Version: the number of commits that changed Kinogo or its Samsung parts (not dist/ itself),
// so it only grows when the app really changes.
let count = '0';
try {
  count = execSync('git rev-list --count HEAD -- kinogo samsung/kinogo ":(exclude)samsung/kinogo/dist" ' +
    'tools/samsung/legacy.js tools/samsung/build-kinogo.js', { cwd: ROOT }).toString().trim();
} catch (e) {}
const version = '1.0.' + count;

let html = fs.readFileSync(path.join(ASSETS, 'index.html'), 'utf8');

// ------------------------------------------------------------------ styles
const sStart = html.indexOf('<style>') + '<style>'.length;
const sEnd = html.indexOf('</style>');
const conv = legacyCss(html.slice(sStart, sEnd));
html = html.slice(0, sStart) + conv.css + html.slice(sEnd);

// ------------------------------------------------------------------ one self-contained page
// Pictures go inside the page, so a downloaded update needs nothing else (the font stays in the app).
html = html.replace(/src="logo\.jpg"/g, 'src="data:image/jpeg;base64,' +
  fs.readFileSync(path.join(ASSETS, 'logo.jpg')).toString('base64') + '"');
html = html.replace('<head>', '<head>\n<meta name="kg-version" content="' + version + '">');

// samsung/kinogo/kinogo-tizen.js runs first: window.KinogoApp, the catalogue, the player, keys, updates.
const scriptAt = html.indexOf('<script>', html.indexOf('<body>'));
if (scriptAt < 0) throw new Error('page script not found');
checkScript(html, scriptAt);   // the page's own script: nothing newer than the 2017 engine knows
const tizenJs = fs.readFileSync(path.join(SRC, 'kinogo-tizen.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const page = (tags) => html.slice(0, scriptAt) + tags + '<script>\n' + tizenJs + '\n</script>\n' + html.slice(scriptAt);
const dbg = debugTags();
const appPage = page(dbg.tags);

// ------------------------------------------------------------------ the app
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'fonts'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), appPage);
fs.copyFileSync(path.join(SRC, 'boot.html'), path.join(OUT, 'boot.html'));
fs.copyFileSync(path.join(SRC, 'boot.js'), path.join(OUT, 'boot.js'));
if (dbg.host) fs.copyFileSync(path.join(ROOT, 'samsung', 'debug.js'), path.join(OUT, 'debug.js'));
fs.copyFileSync(path.join(SRC, 'icon.png'), path.join(OUT, 'icon.png'));
fs.copyFileSync(path.join(ROOT, 'samsung', 'fonts', 'NotoSansGeorgian.woff2'), path.join(OUT, 'fonts', 'NotoSansGeorgian.woff2'));
fs.writeFileSync(path.join(OUT, 'config.xml'),
  fs.readFileSync(path.join(SRC, 'config.xml'), 'utf8').split('__VERSION__').join(version));

// ------------------------------------------------------------------ the update for GitHub
if (!dbg.host) {
  fs.mkdirSync(DIST, { recursive: true });
  fs.writeFileSync(path.join(DIST, 'index.html'), page(''));
  fs.writeFileSync(path.join(DIST, 'version.txt'), version + '\n');
}

console.log('Built samsung/kinogo/build' + (dbg.host ? '' : ' and dist') + ' (version ' + version +
  (dbg.host ? ', TEST build reporting to ' + dbg.host : '') + ', ' + Math.round(appPage.length / 1024) + ' KB page, ' +
  conv.gapRules + ' gap rules)');
