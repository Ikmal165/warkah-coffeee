// BM / EN switch shared by every page.
//   WBL.init(defaultLang)  -> picks the language: ?lang= > the guest's saved choice > event default > 'ms'
//   WBL.pick(v)            -> v may be a string, an array, or {ms, en}; returns the current language's version
//   WBL.toggle(el)         -> draws the BM | EN buttons into el
//   WBL.onChange(fn)       -> fn(lang) runs when the guest switches
(function () {
  var KEY = 'wb.lang', lang = 'ms', cbs = [], boxes = [];
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };
  var ok = function (l) { return l === 'ms' || l === 'en'; };

  function init(def) {
    var q = new URLSearchParams(location.search).get('lang');
    var s = ok(q) ? q : store.get(KEY);
    lang = ok(s) ? s : ok(def) ? def : 'ms';
    document.documentElement.lang = lang;
    return lang;
  }
  function set(l) {
    if (!ok(l) || l === lang) return;
    lang = l; store.set(KEY, l);
    document.documentElement.lang = l;
    sync();
    cbs.forEach(function (f) { f(l); });
  }
  function pick(v) {
    if (v == null) return '';
    if (typeof v === 'string' || Array.isArray(v)) return v;
    return v[lang] != null ? v[lang] : v.ms != null ? v.ms : v.en != null ? v.en : '';
  }
  function sync() {
    boxes.forEach(function (b) {
      b.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.l === lang)); });
    });
  }
  function toggle(el) {
    if (!document.getElementById('wbl-css')) {
      var st = document.createElement('style'); st.id = 'wbl-css';
      st.textContent =
        '.langtoggle{display:inline-flex;border:1px solid currentColor;border-radius:99px;overflow:hidden;background:rgba(255,255,255,.55)}' +
        '.langtoggle button{appearance:none;border:0;background:transparent;color:inherit;font:500 13px/1 system-ui,sans-serif;letter-spacing:.06em;padding:9px 13px;min-width:44px;cursor:pointer}' +
        '.langtoggle button[aria-pressed=true]{background:currentColor}' +
        '.langtoggle button[aria-pressed=true] span{color:#fff;mix-blend-mode:normal}';
      document.head.appendChild(st);
    }
    el.classList.add('langtoggle');
    el.innerHTML = '<button type="button" data-l="ms"><span>BM</span></button><button type="button" data-l="en"><span>EN</span></button>';
    el.onclick = function (e) { var b = e.target.closest && e.target.closest('button'); if (b) set(b.dataset.l); };
    boxes.push(el); sync();
  }
  window.WBL = { init: init, set: set, pick: pick, toggle: toggle, lang: function () { return lang; }, onChange: function (f) { cbs.push(f); } };
})();
