/*
 * Kinogo's start on Samsung TVs: shows the newest version of the app page the TV has.
 *   - index.html in the app (what was installed from the PC), or
 *   - an update downloaded earlier from GitHub (kept in localStorage 'kg_update' by kinogo-tizen.js)
 * A downloaded update that didn't start properly twice in a row is set aside, and the app's own
 * page is used, so a broken update can't lock the TV out.
 * Plain ES5 for the 2017 engine.
 */
(function () {
  'use strict';
  function version(html) {
    var m = /<meta name="kg-version" content="([\d.]+)"/.exec(html || '');
    return m ? m[1] : '0';
  }
  function newer(a, b) {             // is version a newer than b?
    var x = a.split('.'), y = b.split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var d = (+x[i] || 0) - (+y[i] || 0);
      if (d) return d > 0;
    }
    return false;
  }
  var own = '';
  try {
    var x = new XMLHttpRequest();
    x.open('GET', 'index.html', false);
    x.send();
    own = x.responseText;
  } catch (e) {}

  var page = own, upd = null;
  try { upd = JSON.parse(localStorage.getItem('kg_update') || 'null'); } catch (e) {}
  if (upd && upd.html && newer(version(upd.html), version(own)) && (upd.ok || (upd.tries || 0) < 2)) {
    page = upd.html;
    // kinogo-tizen.js marks it ok once the app has started properly.
    if (!upd.ok) {
      upd.tries = (upd.tries || 0) + 1;
      try { localStorage.setItem('kg_update', JSON.stringify(upd)); } catch (e) {}
    }
  } else if (upd && !newer(version(upd.html), version(own))) {
    // The installed app is as new or newer (installed from the PC): drop the old download.
    try { localStorage.removeItem('kg_update'); } catch (e) {}
  }
  // The app's own page: just open it. A downloaded update: write it in once this page has loaded.
  if (!page || page === own) { location.replace('index.html'); return; }
  window.addEventListener('load', function () {
    document.open();
    document.write(page);
    document.close();
  });
})();
