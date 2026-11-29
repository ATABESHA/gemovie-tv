/*
 * Kinogo for Samsung TVs (Tizen 3.0 and newer, e.g. a 2017 UE55MU6225).
 *
 * The same screens as the Android app (kinogo/src/main/assets/index.html) run here; this file
 * does what the Android app's Java code does there:
 *   - window.KinogoApp: play / progress / forget / appVersion / checkUpdate / setLang / exit
 *   - the catalogue: the page asks for /api/<path>; that goes to Kinogo's API with its key
 *   - playback: the TV's own video player (Samsung AVPlay), which plays HLS and MP4 itself, so
 *     the old browser engine doesn't matter. Web-player servers are searched for a plain stream
 *     (ok.ru, or a .m3u8/.mp4 in the page); when a server doesn't work, the next one is tried.
 *   - the remote: key names the old engine doesn't give (ArrowLeft, Enter…), Back, exit
 *
 * Plain ES5: the 2017 engine doesn't know newer JavaScript.
 * tools/samsung/build-kinogo.js puts this file in front of the page's own script.
 */
(function () {
  'use strict';

  var API = 'https://geo.mevicer.ge/rest-api/v130/';
  var API_KEY = 'ttohdhqbu8dtxmd40om3jdy6';
  // The highest stream bitrate the TV is given (b/s). Kinogo's top 3456x1440 versions (~20-33 Mb/s)
  // are refused by a 2017 set as "not supported format"; their 2592x1080 ones (~17 Mb/s) play.
  var CAP_HIGH = 20000000, CAP_SAFE = 6000000;

  // ------------------------------------------------------------ old engine additions
  if (!('isConnected' in Node.prototype)) {
    Object.defineProperty(Node.prototype, 'isConnected', {
      get: function () { return document.documentElement.contains(this); }
    });
  }
  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = function (a, b) {
      if (a && typeof a === 'object') {
        if (a.top != null) this.scrollTop = a.top;
        if (a.left != null) this.scrollLeft = a.left;
      } else { this.scrollLeft = a; this.scrollTop = b; }
    };
  }
  if (!NodeList.prototype.forEach) NodeList.prototype.forEach = Array.prototype.forEach;
  if (!Element.prototype.closest) {
    Element.prototype.closest = function (sel) {
      for (var e = this; e && e.nodeType === 1; e = e.parentNode) if (e.matches ? e.matches(sel) : e.webkitMatchesSelector(sel)) return e;
      return null;
    };
  }
  // The page reads keys by name (e.key); the 2017 engine only gives numbers.
  var KEY_NAMES = { 13: 'Enter', 32: ' ', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 8: 'Backspace', 27: 'Escape' };
  var keyDesc = Object.getOwnPropertyDescriptor(KeyboardEvent.prototype, 'key');
  Object.defineProperty(KeyboardEvent.prototype, 'key', {
    configurable: true,
    get: function () {
      var k = keyDesc && keyDesc.get ? keyDesc.get.call(this) : undefined;
      if (k && k !== 'Unidentified') return k;
      var c = this.keyCode;
      if (KEY_NAMES[c]) return KEY_NAMES[c];
      if (c >= 48 && c <= 57) return String(c - 48);
      return k || '';
    }
  });

  // ------------------------------------------------------------ the catalogue
  // The page fetches /api/<path>; on Android the app answers that. Here it goes to the API.
  var realFetch = window.fetch;
  window.fetch = function (url, opt) {
    if (typeof url === 'string' && url.indexOf('/api/') === 0) {
      return realFetch(API + url.slice(5), { headers: { 'API-KEY': API_KEY }, credentials: 'omit' });
    }
    return realFetch.apply(window, arguments);
  };

  function getText(url) {
    return realFetch(url, { credentials: 'omit' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    });
  }

  // ------------------------------------------------------------ small helpers
  var lang = 'ka';
  function t(ka, en) { return lang === 'en' ? en : ka; }
  var toastEl = null, toastTimer = 0;
  function toast(text, ms) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;left:50%;bottom:56px;-webkit-transform:translateX(-50%);transform:translateX(-50%);' +
        'max-width:900px;padding:12px 24px;border-radius:12px;background:rgba(20,20,26,.94);color:#fff;font-size:19px;' +
        'z-index:2147483647;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.6);display:none';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.style.display = 'none'; }, ms || 3500);
  }
  function clock(ms) {
    var s = Math.max(0, Math.floor((ms || 0) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') + m : m) + ':' + (x < 10 ? '0' : '') + x;
  }
  function decodeHtml(s) {
    return s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }

  // ------------------------------------------------------------ saved positions
  // {key: {pos, dur, ts, meta}} as on Android (ms).
  var PKEY = 'kg_progress';
  function progressAll() {
    try { return JSON.parse(localStorage.getItem(PKEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function progressSet(key, v) {
    var all = progressAll();
    if (v) all[key] = v; else delete all[key];
    try { localStorage.setItem(PKEY, JSON.stringify(all)); } catch (e) {}
  }

  // ------------------------------------------------------------ calls from the page
  window.KinogoApp = {
    play: function (json) { setTimeout(function () { startSession(json); }, 0); },
    progress: function () { return JSON.stringify(progressAll()); },
    forget: function (key) { progressSet(key, null); },
    appVersion: function () {
      try { return tizen.application.getCurrentApplication().appInfo.version; } catch (e) { return ''; }
    },
    checkUpdate: function () {
      toast(t('ახალი ვერსია კომპიუტერიდან დგება.', 'New versions are installed from the PC.'), 5000);
    },
    setLang: function (l) { lang = l === 'en' ? 'en' : 'ka'; },
    exit: exitApp
  };
  function exitApp() {
    try { tizen.application.getCurrentApplication().exit(); } catch (e) { window.close(); }
  }

  // ------------------------------------------------------------ servers
  function isDirect(src) {
    var type = String(src.type || '').toLowerCase(), url = String(src.url || '').toLowerCase().split('?')[0];
    if (src.noSniff) return false;
    if (/^(hls|mp4|m3u8|mkv|dash|direct)$/.test(type)) return true;
    return /\.(m3u8|mp4|mkv|mpd)$/.test(url);
  }
  // Kinogo wraps web players as app.mevicer.ge/iframe.php?url=<player>.
  function unwrap(u) {
    var m = /^https?:\/\/[^\/]*mevicer\.ge\/[a-z]+\.php\?url=(.+)$/i.exec(u || '');
    if (!m) return u;
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }
  // A plain stream for a server: { url, live } or null.
  function resolve(src) {
    if (isDirect(src)) return Promise.resolve(src.url);
    var u = unwrap(src.url);
    if (!/^https?:/i.test(u)) return Promise.resolve(null);
    if (/ok\.ru\/videoembed\//i.test(u)) return okru(u);
    return getText(u).then(function (h) {
      var s = decodeHtml(h).replace(/\\\//g, '/').replace(/\\u0026/g, '&');
      var m = /https?:[^"'\s<>\\]+\.m3u8[^"'\s<>\\]*/i.exec(s) || /https?:[^"'\s<>\\]+\.mp4[^"'\s<>\\]*/i.exec(s);
      return m ? m[0] : null;
    }, function () { return null; });
  }
  // ok.ru keeps its versions in the player's data-options attribute.
  function okru(u) {
    return getText(u).then(function (h) {
      var m = /data-options="([^"]+)"/.exec(h);
      if (!m) return null;
      var o = JSON.parse(decodeHtml(m[1])), md = o.flashvars && o.flashvars.metadata;
      if (typeof md === 'string') md = JSON.parse(md);
      if (!md) return null;
      var order = ['full', 'quad', 'hd', 'sd', 'low', 'lowest', 'mobile'], best = null, bi = 99;
      (md.videos || []).forEach(function (v) {
        var i = order.indexOf(v.name);
        if (v.url && !v.disallowed && i >= 0 && i < bi) { bi = i; best = v.url; }
      });
      return best || md.hlsManifestUrl || md.ondemandHls || null;
    }).then(null, function () { return null; });
  }

  // ------------------------------------------------------------ the player
  // Samsung's player draws the video under the page: while it plays, the page is hidden and
  // see-through, and only the player's own bar shows.
  var P = null, layer = null, avp = null;
  function av() { return window.webapis && webapis.avplay; }

  function buildLayer() {
    if (layer) return;
    var st = document.createElement('style');
    st.textContent = 'html.kgp,html.kgp body{background:transparent!important}' +
      'html.kgp body>*{visibility:hidden}html.kgp body>#kgp{visibility:visible}' +
      '#kgp{position:fixed;left:0;top:0;width:1280px;height:720px;z-index:2147483600;display:none}' +
      '#kgp object{position:absolute;left:0;top:0;width:1280px;height:720px}' +
      '#kgp .bar{position:absolute;left:48px;right:48px;bottom:36px;padding:16px 22px;border-radius:14px;background:rgba(0,0,0,.72);color:#fff;font-size:20px;display:none}' +
      '#kgp .row{display:-webkit-box;display:-webkit-flex;display:flex;-webkit-align-items:center;align-items:center}' +
      '#kgp .ti{-webkit-flex:1;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:0 16px}' +
      '#kgp .line{height:6px;border-radius:3px;background:rgba(255,255,255,.3);margin-top:12px;overflow:hidden}' +
      '#kgp .line i{display:block;height:100%;width:0;background:#e50914}' +
      '#kgp .wait{position:absolute;left:50%;top:50%;margin:-22px 0 0 -22px;width:44px;height:44px;border-radius:50%;' +
      'border:4px solid rgba(255,255,255,.25);border-top-color:#fff;-webkit-animation:kgspin 1s linear infinite;animation:kgspin 1s linear infinite;display:none}' +
      '@-webkit-keyframes kgspin{to{-webkit-transform:rotate(360deg)}}@keyframes kgspin{to{transform:rotate(360deg)}}';
    document.head.appendChild(st);
    layer = document.createElement('div');
    layer.id = 'kgp';
    layer.innerHTML = '<object type="application/avplayer"></object><div class="wait"></div>' +
      '<div class="bar"><div class="row"><span class="st"></span><span class="ti"></span><span class="tm"></span></div><div class="line"><i></i></div></div>';
    document.body.appendChild(layer);
    avp = layer.querySelector('object');
  }
  function $p(sel) { return layer.querySelector(sel); }
  function waiting(on) { $p('.wait').style.display = on ? 'block' : 'none'; }

  var barTimer = 0;
  function showBar(stay) {
    if (!P) return;
    drawBar();
    $p('.bar').style.display = 'block';
    clearTimeout(barTimer);
    if (!stay) barTimer = setTimeout(function () { if (P && !P.paused) $p('.bar').style.display = 'none'; }, 4000);
  }
  function drawBar() {
    if (!P) return;
    var at = P.seekTo != null ? P.seekTo : now(), dur = P.dur || 0;
    $p('.st').textContent = P.seekTo != null ? (P.seekTo < now() ? '«' : '»') : P.paused ? '❚❚' : '▶';
    $p('.ti').textContent = P.s.title + (P.s.sub ? ' · ' + P.s.sub : '') + '  —  ' + (P.label || '');
    $p('.tm').textContent = P.live ? 'LIVE' : clock(at) + (dur ? ' / ' + clock(dur) : '');
    $p('.line i').style.width = (!P.live && dur ? Math.min(100, at / dur * 100) : 0) + '%';
  }
  function now() {
    try { return av().getCurrentTime(); } catch (e) { return 0; }
  }

  function startSession(json) {
    var s;
    try { s = JSON.parse(json); } catch (e) { toast(t('ვერ ირთვება', "Can't play this")); return; }
    if (!av()) { toast('Samsung player unavailable'); return; }
    buildLayer();
    document.documentElement.classList.add('kgp');
    layer.style.display = 'block';
    P = { s: s, index: s.index || 0, live: !!s.live, key: s.key || '', paused: false, seekTo: null, dur: 0,
      cap: CAP_HIGH, saveTimer: 0, tickTimer: 0 };
    tryServer();
  }

  function tryServer() {
    var me = P, src = me.s.sources && me.s.sources[me.index];
    if (!src) { toast(t('სერვერი ვერ მოიძებნა', 'No server works for this'), 5000); closePlayer(); return; }
    me.label = src.label || ('Server ' + (me.index + 1));
    waiting(true);
    showBar(true);
    resolve(src).then(function (url) {
      if (P !== me) return;
      if (!url) { nextServer(isDirect(src) ? t('ვერ იხსნება', "doesn't open") : t('ვებ-პლეერი არ მუშაობს ამ ტელევიზორზე', "web player doesn't work on this TV")); return; }
      openStream(url, src);
    });
  }
  function nextServer(why) {
    if (!P) return;
    var label = P.label;
    P.index++;
    P.cap = CAP_HIGH;
    var nx = P.s.sources && P.s.sources[P.index];
    toast(label + ': ' + why + (nx ? ' → ' + (nx.label || 'Server ' + (P.index + 1)) : ''), 4000);
    stopAv();
    tryServer();
  }

  function stopAv() {
    try { av().stop(); } catch (e) {}
    try { av().close(); } catch (e) {}
  }

  function openStream(url, src) {
    var me = P, p = av();
    stopAv();
    try {
      p.open(url);
      p.setDisplayRect(0, 0, 1920, 1080);
      if (/\.m3u8/i.test(url) || /hls/i.test(src.type)) {
        try { p.setStreamingProperty('ADAPTIVE_INFO', 'BITRATES=0~' + me.cap + '|STARTBITRATE=HIGHEST'); } catch (e) {}
      }
      var h = src.headers || {};
      if (h['User-Agent']) try { p.setStreamingProperty('USER_AGENT', h['User-Agent']); } catch (e) {}
      if (h.Cookie) try { p.setStreamingProperty('COOKIE', h.Cookie); } catch (e) {}
      p.setListener({
        onbufferingstart: function () { if (P === me) waiting(true); },
        onbufferingcomplete: function () { if (P === me) waiting(false); },
        oncurrentplaytime: function () { if (P === me && P.seekTo == null && $p('.bar').style.display === 'block') drawBar(); },
        onstreamcompleted: function () { if (P === me) finished(); },
        onerror: function (e) { if (P === me) failed(String(e)); }
      });
    } catch (e) { failed(String(e)); return; }
    p.prepareAsync(function () {
      if (P !== me) return;
      try { me.dur = p.getDuration() || 0; } catch (e) {}
      var start = me.s.start, done = function () {
        if (P !== me) return;
        try { p.play(); } catch (e) { failed(String(e)); return; }
        waiting(false);
        showBar();
      };
      if ((start == null || start < 0) && !me.live) start = savedPosition(me);
      if (start > 0 && !me.live) {
        toast('▶ ' + clock(start), 2500);
        try { p.seekTo(start, done, done); } catch (e) { done(); }
      } else done();
      clearInterval(me.saveTimer);
      me.saveTimer = setInterval(function () { save(me); }, 15000);
    }, function (e) { if (P === me) failed(String(e)); });
  }

  function failed(why) {
    if (!P) return;
    // The TV couldn't decode the top version: the same server again, at a lower quality.
    if (/NOT_SUPPORTED/.test(why) && P.cap > CAP_SAFE) {
      var at = now();
      P.cap = CAP_SAFE;
      if (at > 0) P.s.start = at;
      var src = P.s.sources[P.index];
      resolve(src).then(function (url) { if (url && P) openStream(url, src); else nextServer(why); });
      return;
    }
    nextServer(why.replace(/^PLAYER_ERROR_/, '').toLowerCase().replace(/_/g, ' '));
  }

  function savedPosition(me) {
    var o = progressAll()[me.key];
    if (!o) return 0;
    if (o.pos < 30000 || (o.dur > 0 && o.pos > o.dur - 120000)) return 0;
    return o.pos;
  }
  function save(me) {
    if (!me || me.live || !me.key) return;
    var pos = now(), dur = me.dur;
    if (!dur || pos < 30000) return;
    if (pos > dur * 0.95) { progressSet(me.key, null); return; }
    progressSet(me.key, { pos: pos, dur: dur, ts: Date.now(), meta: me.s.meta || null });
  }

  // Series: the next episode starts by itself (session.next, filled by the page).
  function finished() {
    var me = P;
    progressSet(me.key, null);
    var next = me.s.next || [];
    if (!next.length) { closePlayer(); return; }
    var n = next[0];
    var s = { key: n.key, title: me.s.title, sub: n.sub, meta: n.meta, sources: [n.source], index: 0, start: -1, next: next.slice(1) };
    toast('▶ ' + (n.sub || ''), 4000);
    stopAv();
    clearInterval(me.saveTimer);
    P = { s: s, index: 0, live: false, key: s.key, paused: false, seekTo: null, dur: 0, cap: CAP_HIGH, saveTimer: 0 };
    tryServer();
  }

  function closePlayer() {
    if (P) { save(P); clearInterval(P.saveTimer); clearTimeout(P.seekTimer); }
    P = null;
    stopAv();
    if (layer) { layer.style.display = 'none'; $p('.bar').style.display = 'none'; waiting(false); }
    document.documentElement.classList.remove('kgp');
    try { if (window.KG && KG.onResume) KG.onResume(); } catch (e) {}
  }

  // Holding Left/Right adds up; the jump happens when the key is let go for a moment.
  function seekBy(ms) {
    if (P.live) { showBar(); return; }
    var from = P.seekTo != null ? P.seekTo : now(), dur = P.dur || 0;
    P.seekTo = Math.max(0, dur ? Math.min(dur - 5000, from + ms) : from + ms);
    showBar(true);
    clearTimeout(P.seekTimer);
    var me = P;
    P.seekTimer = setTimeout(function () {
      if (P !== me || me.seekTo == null) return;
      var to = me.seekTo;
      me.seekTo = null;
      waiting(true);
      try { av().seekTo(to, function () { waiting(false); showBar(); }, function () { waiting(false); showBar(); }); } catch (e) { waiting(false); }
    }, 700);
  }
  function togglePause() {
    try {
      if (P.paused) { av().play(); P.paused = false; } else { av().pause(); P.paused = true; }
    } catch (e) {}
    showBar(P.paused);
  }
  function playerKey(cmd, repeat) {
    switch (cmd) {
      case 'ok': case 'playpause': if (!repeat) togglePause(); return;
      case 'play': if (P.paused) togglePause(); return;
      case 'pause': if (!P.paused) togglePause(); return;
      case 'left': seekBy(repeat > 8 ? -60000 : -10000); return;
      case 'right': seekBy(repeat > 8 ? 60000 : 10000); return;
      case 'rw': seekBy(-60000); return;
      case 'ff': seekBy(60000); return;
      case 'back': case 'stop': if (!repeat) closePlayer(); return;
      default: showBar();
    }
  }
  // The TV's Home key or another app: pause and save.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && P && !P.paused) { try { av().pause(); P.paused = true; } catch (e) {} save(P); }
  });

  // ------------------------------------------------------------ remote control
  var CMD = {
    37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok', 10009: 'back', 27: 'back',
    10252: 'playpause', 415: 'play', 19: 'pause', 413: 'stop', 417: 'ff', 412: 'rw', 457: 'info', 403: 'info'
  };
  var held = {};
  window.addEventListener('keyup', function (e) { held[e.keyCode] = 0; }, true);
  window.addEventListener('keydown', function (e) {
    var code = e.keyCode, cmd = CMD[code], repeat = held[code] || 0;
    held[code] = repeat + 1;
    // The movie player has the keys while it is open.
    if (P) {
      if (cmd) { e.preventDefault(); e.stopPropagation(); playerKey(cmd, repeat); }
      return;
    }
    var a = document.activeElement, typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA');
    if (typing && (code === 10009 || code === 65385)) {        // Back / Cancel on the TV keyboard
      e.preventDefault(); e.stopPropagation(); a.blur(); return;
    }
    if (typing && code === 65376) {                            // Done on the TV keyboard = Enter
      e.preventDefault(); e.stopPropagation();
      var en = document.createEvent('Event');
      en.initEvent('keydown', true, true);
      Object.defineProperty(en, 'key', { value: 'Enter' });
      Object.defineProperty(en, 'keyCode', { value: 13 });
      a.dispatchEvent(en);
      return;
    }
    if (code === 10009) {                                      // Back: the page first, then leave
      e.preventDefault(); e.stopPropagation();
      if (repeat) return;
      var used = false;
      try { used = window.KG && KG.back(); } catch (x) {}
      if (!used) exitApp();
    }
    // Arrows, OK, digits: the page's own key handling (with the names added above).
  }, true);

  function registerKeys() {
    if (!window.tizen || !tizen.tvinputdevice) return;
    ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind', 'Info', 'ColorF0Red']
      .forEach(function (k) { try { tizen.tvinputdevice.registerKey(k); } catch (e) {} });
  }

  // ------------------------------------------------------------ updates
  // A newer page on GitHub (samsung/kinogo/dist, rebuilt by GitHub whenever Kinogo changes) is
  // downloaded and kept; boot.js shows it from the next start. No PC needed.
  var REPO = 'https://raw.githubusercontent.com/ATABESHA/gemovie-tv/main/samsung/kinogo/dist/';
  var UKEY = 'kg_update';
  function myVersion() {
    var m = document.querySelector('meta[name="kg-version"]');
    return m ? m.getAttribute('content') : '0';
  }
  function newer(a, b) {
    var x = String(a).split('.'), y = String(b).split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var d = (+x[i] || 0) - (+y[i] || 0);
      if (d) return d > 0;
    }
    return false;
  }
  function readUpdate() { try { return JSON.parse(localStorage.getItem(UKEY) || 'null'); } catch (e) { return null; } }
  function checkUpdates(manual) {
    var running = myVersion();
    return getText(REPO + 'version.txt?t=' + Date.now()).then(function (v) {
      v = v.trim();
      var have = readUpdate();
      if (!newer(v, running) || (have && have.version === v)) {
        if (manual) toast(newer(v, running) ? t('განახლება უკვე ჩამოტვირთულია — გადატვირთეთ Kinogo.', 'The update is downloaded — restart Kinogo.')
          : t('ეს უახლესი ვერსიაა', 'This is the newest version') + ' (' + running + ')', 4000);
        return;
      }
      return getText(REPO + 'index.html?t=' + Date.now()).then(function (html) {
        var m = /<meta name="kg-version" content="([\d.]+)"/.exec(html);
        if (!m || m[1] !== v || html.indexOf('KinogoApp') < 0) return;   // not a complete page
        try {
          localStorage.setItem(UKEY, JSON.stringify({ version: v, html: html, ok: false, tries: 0 }));
          toast(t('Kinogo-ს ახალი ვერსია (' + v + ') ჩამოტვირთულია — ჩაირთვება შემდეგ გახსნაზე.',
            'New Kinogo version ' + v + ' downloaded — it starts next time you open the app.'), 6000);
        } catch (e) {}
      });
    }).then(null, function () { if (manual) toast(t('განახლების შემოწმება ვერ მოხერხდა', "Couldn't check for updates"), 4000); });
  }
  window.KinogoApp.checkUpdate = function () { checkUpdates(true); };
  window.KinogoApp.appVersion = myVersion;
  // Started properly (the home screen has titles): a downloaded update is good, keep using it.
  // Then look for a newer one.
  setTimeout(function () {
    var u = readUpdate();
    if (u && u.version === myVersion() && !u.ok && document.querySelector('.card')) {
      u.ok = true; u.tries = 0;
      try { localStorage.setItem(UKEY, JSON.stringify(u)); } catch (e) {}
    }
    checkUpdates(false);
  }, 10000);

  // ------------------------------------------------------------ start
  // The page is laid out for a 1280 px wide screen; fill the TV picture if the viewport isn't honoured.
  function fit() {
    var de = document.documentElement;
    de.style.zoom = '';
    var z = window.innerWidth / 1280;
    if (z > 1.05 || z < 0.95) de.style.zoom = z;
  }
  document.addEventListener('DOMContentLoaded', function () { registerKeys(); fit(); });
  window.addEventListener('resize', fit);
})();
