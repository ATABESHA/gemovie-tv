#!/usr/bin/env node
/*
 * Builds the Samsung TV app (Tizen web app) into samsung/build/ from the same screens the
 * Android TV app uses (app/src/main/assets/tvui.html) plus samsung/tizen.js.
 *
 * Samsung TVs from 2017 (Tizen 3.0) have a browser engine of about Chrome 47, so the
 * screens' newer styling is rewritten here into what that engine understands:
 *   - CSS variables      -> their values
 *   - inset: X           -> top/right/bottom/left
 *   - flex gap           -> margins on the items
 *   - grid (PIN keypad)  -> wrapping flex
 *   - ::placeholder      -> also ::-webkit-input-placeholder
 *   - the phone/tablet part of the styles is left out (a TV never uses it)
 * The build stops if anything newer is left, so a future change can't silently break it.
 *
 * Run:   node tools/samsung/build.js
 * Then:  package and install with Tizen Studio's CLI (see samsung/README.md).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { legacyCss, checkScript, debugTags } = require('./legacy');

const ROOT = path.join(__dirname, '..', '..');
const ASSETS = path.join(ROOT, 'app', 'src', 'main', 'assets');
const SRC = path.join(ROOT, 'samsung');
const OUT = path.join(SRC, 'build');

const read = (f) => fs.readFileSync(path.join(ASSETS, f), 'utf8');
const dataUri = (f, mime) => 'data:' + mime + ';base64,' + fs.readFileSync(path.join(ASSETS, f)).toString('base64');

let html = read('tvui.html')
  .split('__LOGO__').join(dataUri('logo.png', 'image/png'))
  .split('__AV_PARENTS__').join(dataUri('av_parents.jpg', 'image/jpeg'))
  .split('__AV_SON__').join(dataUri('av_son.jpg', 'image/jpeg'))
  .split('__MODE__').join('tv')
  .split('__VIEWPORT__').join('width=1280');

// ------------------------------------------------------------------ styles
const sStart = html.indexOf('<style>') + '<style>'.length;
const sEnd = html.indexOf('</style>');
let css = html.slice(sStart, sEnd);

// The phone/tablet part (html.touch …) is not needed on a TV.
const touchAt = css.indexOf('/* ================= phones and tablets');
if (touchAt < 0) throw new Error('phone/tablet styles marker not found in tvui.html');
css = css.slice(0, touchAt);

// The newer styling -> what the 2017 engine understands (shared with the Kinogo build).
const conv = legacyCss(css);
css = conv.css;

html = html.slice(0, sStart) + css + html.slice(sEnd);

// ------------------------------------------------------------------ script
// samsung/tizen.js runs first: it sets up window.TVApp, the remote and the player.
const scriptAt = html.indexOf('<script>', html.indexOf('<body>'));
if (scriptAt < 0) throw new Error('screens script not found');
// Test build: `--debug <pc-ip>:<port>` adds samsung/debug.js, which reports to
// tools/samsung/debug-server.js on that PC.
const dbg = debugTags();
const DEBUG = dbg.host;
html = html.slice(0, scriptAt) + dbg.tags + '<script src="tizen.js"></script>\n' + html.slice(scriptAt);

// The same check for the screens' script: nothing newer than the 2017 engine knows.
checkScript(html, scriptAt);

// ------------------------------------------------------------------ files
let count = '0';
try { count = execSync('git rev-list --count HEAD', { cwd: ROOT }).toString().trim(); } catch (e) {}
const version = '1.0.' + count;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'fonts'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.copyFileSync(path.join(SRC, 'tizen.js'), path.join(OUT, 'tizen.js'));
if (DEBUG) fs.copyFileSync(path.join(SRC, 'debug.js'), path.join(OUT, 'debug.js'));
fs.copyFileSync(path.join(SRC, 'icon.png'), path.join(OUT, 'icon.png'));
fs.copyFileSync(path.join(SRC, 'fonts', 'NotoSansGeorgian.woff2'), path.join(OUT, 'fonts', 'NotoSansGeorgian.woff2'));
fs.writeFileSync(path.join(OUT, 'config.xml'),
  fs.readFileSync(path.join(SRC, 'config.xml'), 'utf8').split('__VERSION__').join(version));

console.log('Built samsung/build (version ' + version + (DEBUG ? ', TEST build reporting to ' + DEBUG : '') + ', ' + Math.round(html.length / 1024) + ' KB page, ' +
  conv.gapRules + ' gap rules)');
