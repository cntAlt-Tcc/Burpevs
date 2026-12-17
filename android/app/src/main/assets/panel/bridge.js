/* Android bridge: exposes the chrome.* subset used by the panel and
   forwards decisions/repeater calls to the native proxy. */
(function () {
  'use strict';

  const host = document.getElementById('host');
  const shadow = host.attachShadow({ mode: 'open' });
  host.style.setProperty('--radius', '0px');

  function parse(s) {
    try { return JSON.parse(s); } catch (_) { return null; }
  }

  const listeners = [];

  window.chrome = window.chrome || {};
  chrome.storage = chrome.storage || {};
  chrome.storage.local = {
    get(keys, cb) {
      let raw = 'null';
      try {
        raw = Android.storageGet(JSON.stringify(keys === undefined ? null : keys));
      } catch (_) {}
      cb && cb(parse(raw) || {});
    },
    set(obj, cb) {
      try { Android.storageSet(JSON.stringify(obj || {})); } catch (_) {}
      cb && cb();
    },
    remove(keys, cb) {
      try { Android.storageRemove(JSON.stringify(keys)); } catch (_) {}
      cb && cb();
    },
    clear(cb) {
      try { Android.storageClear(); } catch (_) {}
      cb && cb();
    }
  };
  chrome.storage.onChanged = {
    addListener(fn) {
      if (typeof fn === 'function') listeners.push(fn);
    },
    removeListener(fn) {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    }
  };
  window.__bipxStorageChanged = function (json) {
    const changes = parse(json) || {};
    listeners.slice().forEach(fn => {
      try { fn(changes, 'local'); } catch (_) {}
    });
  };

  chrome.runtime = {
    lastError: undefined,
    sendMessage(msg, cb) {
      let out = null;
      try {
        switch (msg && msg.type) {
          case 'history:list': out = parse(Android.historyList(msg.limit || 500)); break;
          case 'history:item': out = parse(Android.historyItem(msg.id)); break;
          case 'history:all': out = parse(Android.historyAll()); break;
          case 'history:delete': Android.historyDelete(msg.id); out = {}; break;
          case 'history:clear': Android.historyClear(); out = {}; break;
          case 'history:import': Android.historyImport(JSON.stringify(msg.items || [])); out = {}; break;
          case 'badge': Android.setBadge(msg.count || 0); out = {}; break;
          case 'open-options': Android.openOptions(); out = {}; break;
          default: out = {};
        }
      } catch (_) {
        out = null;
      }
      cb && cb(out);
    }
  };

  BIPX.Panel.mount({
    host,
    shadow,
    setFrame(frame) {
      return Object.assign({}, frame, {
        x: 0,
        y: 0,
        w: window.innerWidth,
        h: window.innerHeight,
        min: 0,
        hidden: false
      });
    },
    sendDown(msg) {
      try { Android.sendDown(JSON.stringify(msg)); } catch (_) {}
    },
    badge(n) {
      try { Android.setBadge(n); } catch (_) {}
    },
    openOptions() {
      try { Android.openOptions(); } catch (_) {}
    }
  });

  function hide(sel) {
    const el = shadow.querySelector(sel);
    if (el) el.style.display = 'none';
  }

  hide('.orb-view');
  hide('.pip');
  hide('.resize');
  hide('#banner');
  hide('#site-hint');
  shadow.querySelectorAll('.hbtn').forEach(btn => {
    const act = btn.getAttribute('data-act');
    if (act === 'pip' || act === 'orb' || act === 'close' || act === 'opts') {
      btn.style.display = 'none';
    }
  });
  const site = shadow.querySelector('#tog-site');
  if (site) {
    const row = site.closest('.cfg-row');
    if (row) row.style.display = 'none';
  }

  function installMitmToggle() {
    const page = shadow.querySelector('#pg-cfg');
    if (!page) return;
    const cfg = page.querySelector('.cfg');
    if (!cfg) return;
    const row = document.createElement('div');
    row.className = 'cfg-row';
    row.innerHTML = '<span class="grow">MITM HTTPS (desligue se apps quebrarem)</span>' +
      '<label class="tog"><input type="checkbox" id="bipx-mitm-https"><span class="sl"></span></label>';
    const anchor = page.querySelector('#tog-site')?.closest('.cfg-row');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(row, anchor);
    else cfg.appendChild(row);
    const cb = row.querySelector('#bipx-mitm-https');
    const key = BIPX.KEYS.settings;
    chrome.storage.local.get([key], raw => {
      const s = (raw && raw[key]) || {};
      cb.checked = s.mitmHttps === true;
    });
    cb.addEventListener('change', () => {
      chrome.storage.local.get([key], raw => {
        const s = (raw && raw[key]) || {};
        s.mitmHttps = !!cb.checked;
        chrome.storage.local.set({ [key]: s }, () => {
          try { Android.toast('MITM HTTPS ' + (cb.checked ? 'ligado' : 'desligado')); } catch (_) {}
        });
      });
    });
  }
  installMitmToggle();

  function installDiagnostics() {
    const page = shadow.querySelector('#pg-cfg');
    if (!page) return;
    const cfg = page.querySelector('.cfg');
    if (!cfg) return;
    const row = document.createElement('div');
    row.className = 'cfg-row';
    row.innerHTML = '<span class="grow">Diagnóstico (VPN/proxy/CA)</span>' +
      '<button type="button" class="btn" id="bipx-diag-copy">Copiar</button>' +
      '<button type="button" class="btn" id="bipx-diag">Ver</button>';
    const anchor = page.querySelector('#tog-site')?.closest('.cfg-row');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(row, anchor);
    else cfg.appendChild(row);
    const btn = row.querySelector('#bipx-diag');
    if (btn) btn.addEventListener('click', () => {
      try { alert(Android.diagnostics()); }
      catch (e) { alert(String(e)); }
    });
    const copy = row.querySelector('#bipx-diag-copy');
    if (copy) copy.addEventListener('click', () => {
      try { Android.copy(Android.diagnostics()); alert('Diagnóstico copiado.'); }
      catch (e) { alert(String(e)); }
    });
  }
  installDiagnostics();

  function installCaSave() {
    const page = shadow.querySelector('#pg-cfg');
    if (!page) return;
    const cfg = page.querySelector('.cfg');
    if (!cfg) return;
    const row = document.createElement('div');
    row.className = 'cfg-row';
    row.innerHTML = '<span class="grow">Certificado CA (instalação manual)</span>' +
      '<button type="button" class="btn" id="bipx-save-ca">Salvar</button>';
    const anchor = page.querySelector('#tog-site')?.closest('.cfg-row');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(row, anchor);
    else cfg.appendChild(row);
    const btn = row.querySelector('#bipx-save-ca');
    if (btn) btn.addEventListener('click', () => {
      try { Android.saveCa(); }
      catch (e) { alert(String(e)); }
    });
  }
  installCaSave();

  try { Android.sendDown(JSON.stringify({ __BIPX_RESYNC__: true })); } catch (_) {}

  window.addEventListener('resize', () => {
    try {
      BIPX.Panel.onFrame({
        x: 0,
        y: 0,
        w: window.innerWidth,
        h: window.innerHeight,
        min: 0,
        hidden: false
      });
    } catch (_) {}
  });

  window.__bipxOnCapture = function (json) {
    const v = parse(json);
    if (v) BIPX.Panel.onCapture(v);
  };
  window.__bipxOnHeld = function (json) {
    const v = parse(json);
    if (v) BIPX.Panel.onHeld(v);
  };
  window.__bipxOnHeldClear = function (id) {
    BIPX.Panel.onHeldClear(id);
  };
  window.__bipxOnHistoryReset = function (json) {
    BIPX.Panel.onHistoryReset(parse(json) || []);
  };
  window.__bipxOnHistoryDelete = function (id) {
    BIPX.Panel.onHistoryDelete(id);
  };
  window.__bipxOnHistoryClear = function () {
    BIPX.Panel.onHistoryClear();
  };
  window.__bipxOnRepeaterResult = function (json) {
    const v = parse(json);
    if (v) BIPX.Panel.onRepeaterResult(v);
  };
  window.__bipxOnSiteState = function (v) {
    BIPX.Panel.onSiteState(!!v);
  };
  window.__bipxOnFrame = function (json) {
    const v = parse(json);
    if (v) BIPX.Panel.onFrame(v);
  };
  window.__bipxNativeReady = function () {};
})();
