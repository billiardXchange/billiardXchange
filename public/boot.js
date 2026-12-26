// During an update, the page can arrive a few seconds before the files it needs. If one fails to load, wait and try again, up to 4 times a minute.
addEventListener('error', function (e) {
  var u = e.target && (e.target.src || e.target.href) || '';
  if (u.indexOf(location.origin + '/assets/') !== 0 || !/\.(js|css)$/.test(u)) return;
  try {
    var now = Date.now(), t = JSON.parse(sessionStorage.getItem('reloads') || '[]').filter(function (x) { return now - x < 60000; });
    if (t.length >= 4) return;
    t.push(now); sessionStorage.setItem('reloads', JSON.stringify(t)); setTimeout(function () { location.reload(); }, 1500 * t.length);
  } catch (x) { /* storage is off, so do not risk reloading forever */ }
}, true);
