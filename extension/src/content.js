/* BurpImpure X — content script (isolated world).
   - pushes rules/config to the MAIN-world hook
   - mounts the Shadow-DOM panel in the top frame
   - relays captures to the background and panel
   - keeps the panel alive across body swaps / DOM re-renders */
(function () {
  'use strict';

  if (window.__BIPX_CONTENT__) return;
  window.__BIPX_CONTENT__ = true;

  const BIPX = window.BIPX;
  if (!BIPX) return;

  const KEYS = BIPX.KEYS;
  const IS_TOP = (() => { try { return window.top === window.self; } catch (_) { return false; } })();

  let cfgState = null;
  let host = null;
  let panelFrame = Object.assign({}, BIPX.SETTINGS_DEFAULTS.panel);
  let booted = false;

  /* ── helpers ─────────────────────────────────────────────── */

  function sendMsg(msg) {
    try { chrome.runtime.sendMessage(msg); } catch (_) {}
  }

  function sendDown(msg) {
    try { window.postMessage(Object.assign({}, msg, { dir: 'down' }), '*'); } catch (_) {}
  }

  const sendBadge = BIPX.throttle(n => sendMsg({ type: 'badge', count: n }), 200);

  function postCfg(disabled) {
    if (!cfgState) return;
    const s = cfgState.settings;
    const off = disabled != null ? disabled : BIPX.siteDisabled(s, location.href);
    const cfg = {
      enabled: !off,
      capture: s.capture !== false,
      rules: cfgState.rules,
      blockRules: cfgState.blockRules,
      ignored: cfgState.ignored,
      blocked: cfgState.blocked,
      intercept: cfgState.intercept,
    };
    try { window.postMessage({ __BIPX_CFG__: true, dir: 'down', cfg }, '*'); } catch (_) {}
  }

  /* ── panel geometry (content owns the host element) ──────── */

  const persistPanel = BIPX.debounce(async () => {
    if (!cfgState) return;
    try {
      const st = await BIPX.loadConfig();
      st.settings.panel = Object.assign({}, st.settings.panel, panelFrame);
      await BIPX.saveState({ [KEYS.settings]: st.settings });
    } catch (_) {}
  }, 250);

  function applyHostStyle(frame) {
    if (!host) return frame;
    const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
    const vh = window.innerHeight || document.documentElement.clientHeight || 768;

    let w = Number(frame.w) || 520;
    let h = Number(frame.h) || 680;
    if (frame.min === 1) { w = Math.min(380, vw - 16); h = Math.min(320, vh - 16); }
    if (frame.min === 2) { w = 64; h = 64; }

    w = Math.max(220, Math.min(w, Math.max(220, vw - 8)));
    h = Math.max(160, Math.min(h, Math.max(160, vh - 8)));
    const x = Math.max(0, Math.min(Number(frame.x) || 0, Math.max(0, vw - w)));
    const y = Math.max(0, Math.min(Number(frame.y) || 0, Math.max(0, vh - h)));

    const applied = Object.assign({}, frame, { x, y });
    const st = host.style;
    const set = (k, v) => { try { st.setProperty(k, v, 'important'); } catch (_) {} };
    set('position', 'fixed');
    set('z-index', '2147483647');
    set('display', frame.hidden ? 'none' : 'block');
    set('left', x + 'px');
    set('top', y + 'px');
    set('width', w + 'px');
    set('height', h + 'px');
    set('margin', '0');
    set('padding', '0');
    set('border', '0');
    set('background', 'transparent');
    set('pointer-events', 'auto');
    set('visibility', 'visible');
    set('opacity', '1');
    set('transform', 'none');
    set('filter', 'none');
    set('box-shadow', 'none');
    set('overflow', 'visible');
    set('contain', 'layout style');
    set('isolation', 'isolate');
    set('border-radius', frame.min === 2 ? '16px' : '12px');
    try { host.setAttribute('data-min', String(frame.min || 0)); } catch (_) {}
    return applied;
  }

  function applyPanelFrame(frame, persist) {
    if (!IS_TOP) return frame;
    ensureHost();
    if (!host) return frame;
    const f = Object.assign({}, BIPX.SETTINGS_DEFAULTS.panel, panelFrame, frame || {});
    const applied = applyHostStyle(f);
    panelFrame = applied;
    if (persist) persistPanel();
    if (BIPX.Panel) BIPX.Panel.onFrame(applied);
    return applied;
  }

  /* ── mount / reattach ────────────────────────────────────── */

  function ensureHost() {
    if (!IS_TOP || !BIPX.Panel) return null;
    const de = document.documentElement;
    if (!de) return null;

    if (!host) {
      host = document.createElement('div');
      host.id = 'bipx-root';
      host.setAttribute('data-bipx', '1');
      let shadow;
      try { shadow = host.attachShadow({ mode: 'open' }); }
      catch (_) { return null; }

      BIPX.Panel.mount({
        host,
        shadow,
        setFrame: (f, persist) => applyPanelFrame(f, persist),
        sendDown,
        badge: n => sendBadge(n),
        openOptions: () => sendMsg({ type: 'open-options' }),
      });
      // Recover any items held before the panel mounted (e.g. content reload).
      setTimeout(() => sendDown({ __BIPX_RESYNC__: true }), 0);
    }

    if (host.parentNode !== de) {
      try { de.appendChild(host); } catch (_) {}
    }
    return host;
  }

  function reattach() {
    if (!IS_TOP) return;
    if (!host) { ensureHost(); return; }
    const de = document.documentElement;
    if (de && host.parentNode !== de) {
      try { de.appendChild(host); } catch (_) {}
      if (cfgState) applyPanelFrame(panelFrame, false);
    }
  }

  function whenDoc(fn, tries) {
    if (document.documentElement) { fn(); return; }
    if ((tries || 0) > 60) return;
    setTimeout(() => whenDoc(fn, (tries || 0) + 1), 50);
  }

  /* ── config ──────────────────────────────────────────────── */

  function applyConfig() {
    if (!cfgState) return;
    const disabled = BIPX.siteDisabled(cfgState.settings, location.href);
    postCfg(disabled);
    if (!IS_TOP) return;
    const mounted = ensureHost();
    if (!BIPX.Panel || !mounted) return;
    BIPX.Panel.onSiteState(disabled);
    const p = Object.assign({}, BIPX.SETTINGS_DEFAULTS.panel, cfgState.settings.panel);
    applyPanelFrame(p, false);
  }

  async function togglePanel(forceShow) {
    if (!cfgState) cfgState = await BIPX.loadConfig();
    const p = Object.assign({}, BIPX.SETTINGS_DEFAULTS.panel, cfgState.settings.panel);
    let show;
    if (forceShow === true) show = true;
    else if (forceShow === false) show = false;
    else show = !!p.hidden;
    p.hidden = !show;

    if (show && BIPX.siteDisabled(cfgState.settings, location.href)) {
      const h = location.hostname;
      cfgState.settings.disabledSites = (cfgState.settings.disabledSites || [])
        .filter(x => !BIPX.hostMatches(x, h));
      try { await BIPX.saveState({ [KEYS.settings]: cfgState.settings }); } catch (_) {}
    }

    cfgState.settings.panel = p;
    try { await BIPX.saveState({ [KEYS.settings]: cfgState.settings }); } catch (_) {}
    applyPanelFrame(p, false);
  }

  /* ── page-world hook messages ────────────────────────────── */

  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || d.__BIPX__ !== true || d.dir !== 'up') return;
    const p = d.payload;
    if (!p || typeof p !== 'object') return;

    if (p.kind === 'hello') { postCfg(); return; }
    if (p.kind === 'held-clear') {
      if (IS_TOP && BIPX.Panel) BIPX.Panel.onHeldClear();
      return;
    }
    if (p.kind === 'repeater-result') {
      if (IS_TOP && BIPX.Panel) BIPX.Panel.onRepeaterResult(p);
      return;
    }
    if (p.kind === 'fetch' || p.kind === 'xhr' || p.kind === 'repeater') {
      if (p.held) {
        if (IS_TOP && BIPX.Panel) BIPX.Panel.onHeld(p);
        return;
      }
      p.pageUrl = location.href;
      sendMsg({ type: 'capture', payload: p });
    }
  });

  /* ── background messages ─────────────────────────────────── */

  try {
    chrome.runtime.onMessage.addListener(msg => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'bipx:capture') {
        if (IS_TOP && BIPX.Panel) BIPX.Panel.onCapture(msg.payload);
        return;
      }
      if (msg.type === 'bipx:history-clear') {
        if (IS_TOP && BIPX.Panel) BIPX.Panel.onHistoryClear();
        return;
      }
      if (msg.type === 'bipx:history-delete') {
        if (IS_TOP && BIPX.Panel) BIPX.Panel.onHistoryDelete(msg.id);
        return;
      }
      if (msg.type === 'bipx:history-reset') {
        if (IS_TOP && BIPX.Panel) BIPX.Panel.onHistoryReset(msg.items);
        return;
      }
      if (msg.type === 'toggle-panel' || msg.type === 'show-panel') {
        if (IS_TOP) togglePanel(msg.type === 'show-panel' ? true : undefined);
      }
    });
  } catch (_) {}

  /* ── storage sync ────────────────────────────────────────── */

  BIPX.onStorageChanged(changes => {
    if (!changes) return;
    if (!BIPX.CONFIG_KEYS.some(k => changes[k])) return;
    BIPX.loadConfig().then(st => {
      cfgState = st;
      applyConfig();
    }).catch(() => {});
  });

  /* ── boot ────────────────────────────────────────────────── */

  async function boot() {
    if (booted) return;
    booted = true;
    try { cfgState = await BIPX.loadConfig(); } catch (_) { cfgState = BIPX.defaultState(); }
    applyConfig();

    // The page hook may start before/after us; retry the handshake a few times.
    [0, 120, 400, 900, 1800, 3200].forEach(ms => setTimeout(() => postCfg(), ms));

    if (IS_TOP) {
      whenDoc(() => { ensureHost(); applyConfig(); });

      try {
        const mo = new MutationObserver(() => {
          if (host && !host.isConnected) reattach();
        });
        mo.observe(document, { childList: true });
        if (document.documentElement) mo.observe(document.documentElement, { childList: true });
      } catch (_) {}

      setInterval(reattach, 1500);
      window.addEventListener('resize', () => {
        if (cfgState) applyPanelFrame(panelFrame, false);
      });
    }
  }

  boot();
})();
