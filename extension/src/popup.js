(function () {
  'use strict';
  const BIPX = window.BIPX;
  const KEYS = BIPX.KEYS;

  let tab = null;
  let host = '';

  const $ = id => document.getElementById(id);

  function toast(msg, type) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast on ' + (type || '');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.className = 'toast ' + (type || ''); }, 2400);
  }

  function send(msg, cb) {
    try {
      chrome.runtime.sendMessage(msg, res => {
        const err = chrome.runtime.lastError;
        cb && cb(err ? null : res);
      });
    } catch (_) { cb && cb(null); }
  }

  async function saveSettings(patch) {
    const st = await BIPX.loadConfig();
    st.settings = Object.assign({}, st.settings, patch);
    await BIPX.saveState({ [KEYS.settings]: st.settings });
  }

  async function saveIntercept(patch) {
    const st = await BIPX.loadConfig();
    st.intercept = Object.assign({}, st.intercept, patch);
    await BIPX.saveState({ [KEYS.intercept]: st.intercept });
  }

  async function setSite(enabled) {
    if (!host) return;
    const st = await BIPX.loadConfig();
    let list = (st.settings.disabledSites || []).slice();
    if (enabled) list = list.filter(p => !BIPX.hostMatches(p, host));
    else if (!list.some(p => BIPX.hostMatches(p, host))) list.push(host);
    st.settings.disabledSites = list;
    await BIPX.saveState({ [KEYS.settings]: st.settings });
    $('site-pill').textContent = enabled ? 'on' : 'off';
    $('site-pill').style.color = enabled ? 'var(--accent)' : 'var(--danger)';
    toast(enabled ? 'Site ativado' : 'Site desativado', enabled ? 'ok' : 'err');
  }

  function openPanel() {
    if (!tab || tab.id == null) return;
    try {
      chrome.tabs.sendMessage(tab.id, { type: 'show-panel' }, { frameId: 0 }, () => {
        const err = chrome.runtime.lastError;
        if (err) {
          toast('Recarregue a página (o content script ainda não está nela).', 'err');
        } else {
          toast('Painel aberto', 'ok');
          setTimeout(() => { try { window.close(); } catch (_) {} }, 350);
        }
      });
    } catch (_) {
      toast('Recarregue a página e tente de novo', 'err');
    }
  }

  async function init() {
    $('version').textContent = 'v' + BIPX.VERSION;

    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      tab = tabs && tabs[0];
    } catch (_) {}

    const url = (tab && tab.url) || '';
    const supported = /^(https?|file):/i.test(url);
    try { host = new URL(url).hostname; } catch (_) { host = ''; }

    const st = await BIPX.loadConfig();
    const disabled = host ? BIPX.siteDisabled(st.settings, url) : true;

    $('site-host').textContent = host || url || '—';
    $('site-pill').textContent = disabled ? 'off' : 'on';
    $('site-pill').style.color = disabled ? 'var(--danger)' : 'var(--accent)';
    $('site-tog').checked = !disabled && supported;
    $('site-tog').disabled = !supported || !host;
    $('open').disabled = !supported;

    $('icp-on').checked = !!st.intercept.on;
    $('hold-req').checked = st.intercept.holdReq !== false;
    $('hold-res').checked = st.intercept.holdRes !== false;
    $('capture').checked = st.settings.capture !== false;
    $('filter-get').checked = !!st.settings.filterGet;

    chrome.storage.local.get([KEYS.stats], raw => {
      const s = (raw && raw[KEYS.stats]) || {};
      $('st-captured').textContent = String(s.captured || 0);
      $('st-blocked').textContent = String(s.blocked || 0);
      $('st-patched').textContent = String(s.patched || 0);
    });

    $('site-tog').addEventListener('change', e => setSite(e.target.checked));
    $('icp-on').addEventListener('change', e => saveIntercept({ on: e.target.checked }));
    $('hold-req').addEventListener('change', e => saveIntercept({ holdReq: e.target.checked }));
    $('hold-res').addEventListener('change', e => saveIntercept({ holdRes: e.target.checked }));
    $('capture').addEventListener('change', e => saveSettings({ capture: e.target.checked }));
    $('filter-get').addEventListener('change', e => saveSettings({ filterGet: e.target.checked }));
    $('open').addEventListener('click', openPanel);
    $('opts').addEventListener('click', () => {
      try { chrome.runtime.openOptionsPage(); } catch (_) {}
      setTimeout(() => { try { window.close(); } catch (_) {} }, 250);
    });
    $('clear').addEventListener('click', () => {
      if (!confirm('Limpar todo o histórico capturado?')) return;
      send({ type: 'history:clear' }, () => toast('Histórico limpo', 'ok'));
    });
  }

  init();
})();
