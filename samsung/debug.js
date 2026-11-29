/*
 * Test builds only (node tools/samsung/build.js --debug <pc-ip>:8765): reports what happens
 * in the app to tools/samsung/debug-server.js on a PC, and runs checks the PC sends.
 * Samsung's own debugger isn't available on every TV (a 2017 UE55MU6225 refuses it).
 * Plain ES5 for the 2017 engine.
 */
(function () {
  var H = window.__DEBUG__;
  if (!H) return;
  function send(path, s) {
    try { var x = new XMLHttpRequest(); x.open('POST', H + path, true); x.send(String(s)); } catch (e) {}
  }
  function str(v) {
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  }
  ['log', 'info', 'warn', 'error'].forEach(function (k) {
    var orig = console[k];
    console[k] = function () {
      send('/log', k + ': ' + Array.prototype.map.call(arguments, str).join(' '));
      if (orig) return orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function (e) {
    send('/log', 'ERROR ' + e.message + ' @ ' + (e.filename || '') + ':' + e.lineno);
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    send('/log', 'REJECTED ' + str(e.reason && (e.reason.stack || e.reason.message) || e.reason));
  });
  // Messages from the site's player frame (its events), without the every-second time ticks.
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (d && d.event === 'time') return;
    send('/log', 'MESSAGE from ' + (e.origin || '?') + ': ' + str(d).slice(0, 400));
  });
  send('/log', 'START ' + navigator.userAgent + ' | ' + innerWidth + 'x' + innerHeight + ' dpr ' + devicePixelRatio);
  (function poll() {
    var x = new XMLHttpRequest();
    x.open('GET', H + '/cmd', true);
    x.onload = function () {
      var c = x.responseText;
      if (c) {
        try {
          var r = (0, eval)(c);
          if (r && typeof r.then === 'function') {
            r.then(function (v) { send('/result', str(v)); }, function (er) { send('/result', 'ERR ' + er); });
          } else send('/result', str(r));
        } catch (er) { send('/result', 'ERR ' + er); }
      }
      setTimeout(poll, 700);
    };
    x.onerror = function () { setTimeout(poll, 3000); };
    x.send();
  })();
})();
