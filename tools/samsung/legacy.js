/*
 * Shared by the Samsung builds (MyMovie: build.js, Kinogo: build-kinogo.js).
 * Samsung TVs from 2017 (Tizen 3.0) have an old browser engine (WebKit 538: no CSS variables,
 * no flex gap, no grid, no let/const/class/async), so:
 *   legacyCss(css)          rewrites the newer styling into what that engine understands
 *   checkCss(css)           stops the build if anything newer is left
 *   checkScript(html, from) stops the build if the page's own script uses newer JavaScript
 *   addDebug(html, at, ip)  test builds: the reporter (samsung/debug.js) before index `at`
 */
'use strict';

const GEORGIAN_FONT = '@font-face{font-family:"Noto Sans Georgian";src:url(fonts/NotoSansGeorgian.woff2) format("woff2");' +
  'unicode-range:U+10A0-10FF,U+1C90-1CBF,U+2D00-2D2F}';

function legacyCss(css) {
  // CSS variables -> values
  const vars = {};
  const root = /:root\{([^}]*)\}/.exec(css);
  if (root) root[1].split(';').forEach((d) => {
    const m = /^\s*(--[\w-]+)\s*:\s*(.+?)\s*$/.exec(d);
    if (m) vars[m[1]] = m[2];
  });
  css = css.replace(/:root\{[^}]*\}\n?/, '');
  css = css.replace(/var\((--[\w-]+)\)/g, (all, name) => {
    if (!(name in vars)) throw new Error('unknown CSS variable ' + name);
    return vars[name];
  });

  // inset -> four sides
  css = css.replace(/\binset:([^;}]+)/g, (all, v) => {
    const p = v.trim().split(/\s+/);
    const [t, r = t, b = t, l = r] = p;
    return `top:${t};right:${r};bottom:${b};left:${l}`;
  });

  // ::placeholder -> also the old -webkit- name
  css = css.replace(/([^{}]+)::placeholder\{([^}]*)\}/g, (all, sel, body) =>
    `${all}\n${sel.trim()}::-webkit-input-placeholder{${body}}`);

  // grid and gap -> margins (the extra rules go first, so the page's own margins win)
  const extra = [];
  // Containers that wrap, by their last class/id (".peditor .prow" is a ".prow", which wraps).
  const wraps = new Set();
  css.replace(/(?<=^|\})\s*([^{}@]+)\{([^{}]*)\}/g, (all, sel, body) => {
    if (/flex-wrap:wrap/.test(body)) sel.split(',').forEach((s) => wraps.add(s.replace(/\/\*[\s\S]*?\*\//g, '').trim().split(/\s+/).pop()));
    return all;
  });
  css = css.replace(/(?<=^|\})(\s*)([^{}@]+)\{([^{}]*)\}/g, (all, ws, sel, body) => {
    if (!/(^|;)\s*gap:/.test(body) && !/display:grid/.test(body)) return all;
    // A comment in front of the rule belongs to the page, not to the selector.
    const selector = sel.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (wraps.has(selector.split(/\s+/).pop()) && !/flex-wrap/.test(body)) body += ';flex-wrap:wrap';
    const g = /(?:^|;)\s*gap:\s*([^;]+)/.exec(body);
    const parts = g ? g[1].trim().split(/\s+/) : ['0'];
    const rowGap = parts[0], colGap = parts[1] || parts[0];
    let b = body.replace(/(^|;)\s*gap:[^;]*/, '$1').replace(/^;/, '');
    if (/display:grid/.test(body)) {
      const cols = /grid-template-columns:\s*repeat\((\d+),\s*(\d+)px\)/.exec(body);
      if (!cols) throw new Error('unsupported grid in ' + selector);
      const n = +cols[1], w = +cols[2], gp = parseInt(colGap, 10);
      b = b.replace(/display:grid/, 'display:flex;flex-wrap:wrap')
        .replace(/grid-template-columns:[^;]*;?/, '')
        .replace(/justify-content:center;?/, '');
      b += `;width:${n * w + (n - 1) * gp}px;margin-left:auto;margin-right:auto`;
      extra.push(`${selector}>*{width:${w}px;margin:0 ${colGap} ${rowGap} 0}`,
        `${selector}>:nth-child(${n}n){margin-right:0}`);
    } else if (/flex-direction:column/.test(body)) {
      extra.push(`${selector}>*+*{margin-top:${rowGap}}`);
    } else if (/flex-wrap:wrap/.test(body)) {
      if (/justify-content:center/.test(body)) {
        extra.push(`${selector}>*{margin:0 ${parseFloat(colGap) / 2}px ${rowGap}}`);
      } else {
        extra.push(`${selector}>*{margin:0 ${colGap} ${rowGap} 0}`);
      }
    } else {
      extra.push(`${selector}>*+*{margin-left:${colGap}}`);
    }
    return `${ws}${sel}{${b}}`;
  });

  css = '\n' + GEORGIAN_FONT + '\n/* flex gap for the 2017 engine (made by tools/samsung/legacy.js) */\n' +
    extra.join('\n') + '\n' + css;
  checkCss(css);
  return { css, gapRules: extra.length };
}

function checkCss(css) {
  const left = [/var\(--/, /(^|[;{\s])gap:/, /\binset:/, /display:grid/, /\b(clamp|min|max)\(/, /\benv\(/, /aspect-ratio/]
    .filter((re) => re.test(css));
  if (left.length) throw new Error('styles still use: ' + left.join(', '));
}

// Text in quotes and // comments is ignored.
function checkScript(html, from) {
  const code = html.slice(from).replace(/'[^'\n]*'|"[^"\n]*"/g, "''").replace(/(^|[^:\\])\/\/.*$/gm, '$1');
  for (const re of [/=>/, /\blet\s/, /\bconst\s/, /`/, /\?\./, /\?\?/, /\basync\s/, /\bawait\s/, /\bclass\s+[A-Z]/]) {
    const k = code.search(re);
    if (k >= 0) throw new Error('page script uses newer JavaScript (' + re + ') near: ' + JSON.stringify(code.slice(Math.max(0, k - 80), k + 40)));
  }
}

// `--debug <pc-ip>:<port>` on the command line: the test reporter, else nothing.
function debugTags() {
  const at = process.argv.indexOf('--debug');
  const host = at > 0 ? 'http://' + process.argv[at + 1] : '';
  return { host, tags: host ? '<script>window.__DEBUG__=' + JSON.stringify(host) + ';</script><script src="debug.js"></script>\n' : '' };
}

module.exports = { legacyCss, checkCss, checkScript, debugTags };
