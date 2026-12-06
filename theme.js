/* Dark / light mode for every LS Portal page. Loaded in <head> so the page never flashes the wrong theme.
   The choice is remembered on this device only. */
(function () {
  var KEY = 'ls-theme', root = document.documentElement;
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function current() { var s = saved(); if (s === 'dark' || s === 'light') return s; return window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; }
  function apply() { var t = current(); root.setAttribute('data-theme', t); var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', t === 'light' ? '#f4f6fb' : '#0b0d13'); }
  window.LS_THEME = {
    get: current,
    toggle: function () { var t = current() === 'dark' ? 'light' : 'dark'; try { localStorage.setItem(KEY, t); } catch (e) { /* private mode */ } apply(); document.dispatchEvent(new Event('ls-theme')); return t; },
    button: function () {
      var b = document.createElement('button'); b.className = 'themebtn'; b.type = 'button'; b.title = 'Switch dark / light mode'; b.setAttribute('aria-label', 'Switch dark or light mode');
      var draw = function () { b.innerHTML = current() === 'dark' ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M20.5 14.2A8.5 8.5 0 019.8 3.5a8.5 8.5 0 1010.7 10.7z"/></svg>'; };
      draw(); b.onclick = function () { window.LS_THEME.toggle(); }; document.addEventListener('ls-theme', draw); return b;
    }
  };
  apply();
})();
