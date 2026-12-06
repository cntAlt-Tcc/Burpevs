/* BurpImpure X — service worker.
   Owns the persistent history (one storage entry per item + an index),
   broadcasts captures to the originating tab, manages the badge,
   context menus and the keyboard command. */
importScripts('shared.js');

const BIPX = self.BIPX;
const KEYS = BIPX.KEYS;

const INDEX_KEY = 'bipx_hist_index';
const ITEM_PREFIX = 'bipx_h_';

let histCache = [];
let maxHistory = 300;
let stats = { captured: 0, blocked: 0, patched: 0, held: 0 };
let initPromise = null;

/* ── promise wrappers ────────────────────────────────────── */

function get(keys) {
  return new Promise(resolve => {
    try { chrome.storage.local.get(keys, v => resolve(v || {})); }
    catch (_) { resolve({}); }
  });
}
function set(obj) {
  return new Promise(resolve => {
    try { chrome.storage.local.set(obj, () => resolve()); }
    catch (_) { resolve(); }
  });
}
function remove(keys) {
  return new Promise(resolve => {
    if (!keys || !keys.length) return resolve();
    try { chrome.storage.local.remove(keys, () => resolve()); }
    catch (_) { resolve(); }
  });
}
function itemKey(id) { return ITEM_PREFIX + id; }

function clampMax(n) {
  n = Number(n) || 300;
  return Math.max(1, Math.min(n, BIPX.MAX_HISTORY_HARD));
}

const saveStats = BIPX.debounce(() => {
  BIPX.saveState({ [KEYS.stats]: stats }).catch(() => {});
}, 800);

/* ── normalization / persistence ─────────────────────────── */

function truncBody(v) {
  if (v == null) return null;
  return BIPX.trunc(typeof v === 'string' ? v : String(v), BIPX.MAX_STORED_BODY, '\n…[truncado ao salvar]');
}

function normalize(item, sender) {
  const o = Object.assign({}, item || {});
  o.id = o.id || BIPX.uid('h');
  o.kind = o.kind || 'fetch';
  o.method = String(o.method || 'GET').toUpperCase();
  o.url = String(o.url || '');
  o.reqH = (o.reqH && typeof o.reqH === 'object') ? o.reqH : {};
  o.resH = (o.resH && typeof o.resH === 'object') ? o.resH : {};
  o.reqB = truncBody(o.reqB);
  o.resB = truncBody(o.resB);
  o.status = o.status == null ? null : o.status;
  o.stxt = o.stxt || '';
  o.ts = o.ts || new Date().toISOString();
  o.dur = o.dur == null ? null : Number(o.dur);
  o.patched = !!o.patched;
  o.blocked = !!o.blocked;
  o.overrideStatus = o.overrideStatus || null;
  o.pageUrl = o.pageUrl || (sender && sender.tab && sender.tab.url) || '';
  o.size = (o.reqB ? String(o.reqB).length : 0) + (o.resB ? String(o.resB).length : 0);
  o.hasBody = o.reqB != null && String(o.reqB).trim() !== '';
  o.hasResBody = o.resB != null && String(o.resB).trim() !== '';
  delete o.held;
  delete o.phase;
  delete o.update;
  return o;
}

function meta(item) {
  return {
    id: item.id,
    kind: item.kind,
    method: item.method,
    url: item.url,
    status: item.status,
    stxt: item.stxt,
    ts: item.ts,
    dur: item.dur,
    patched: item.patched,
    blocked: item.blocked,
    overrideStatus: item.overrideStatus,
    pageUrl: item.pageUrl,
    size: item.size,
    hasBody: item.hasBody,
    hasResBody: item.hasResBody,
  };
}

async function persistAll() {
  const writes = { [INDEX_KEY]: histCache.map(x => x.id) };
  histCache.forEach(x => { writes[itemKey(x.id)] = x; });
  await set(writes);
}

function ensureInit() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const raw = await get(null);
      const st = BIPX.mergeState(raw);
      maxHistory = clampMax(st.settings.maxHistory);
      stats = Object.assign({ captured: 0, blocked: 0, patched: 0, held: 0 }, st.stats || {});

      let index = Array.isArray(raw[INDEX_KEY]) ? raw[INDEX_KEY] : null;
      if (!index) {
        const legacy = raw[KEYS.history];
        if (Array.isArray(legacy) && legacy.length) {
          histCache = legacy.map(x => normalize(x)).slice(0, maxHistory);
          await persistAll();
          await remove([KEYS.history]);
        } else {
          histCache = [];
          await set({ [INDEX_KEY]: [] });
        }
        return;
      }

      const keys = index.slice(0, maxHistory).map(itemKey);
      const rawItems = keys.length ? await get(keys) : {};
      histCache = index.map(id => rawItems[itemKey(id)]).filter(Boolean).map(x => normalize(x));
      if (histCache.length > maxHistory) histCache = histCache.slice(0, maxHistory);
    } catch (_) {
      histCache = [];
    }
  })();
  return initPromise;
}

async function addCapture(payload, sender) {
  if (!payload || !payload.id) return;
  await ensureInit();

  const item = normalize(payload, sender);
  const i = histCache.findIndex(x => x.id === item.id);
  const isNew = i < 0;
  if (isNew) {
    histCache.unshift(item);
  } else {
    const raw = payload || {};
    const merged = Object.assign({}, histCache[i]);
    for (const k of Object.keys(raw)) {
      if (raw[k] !== undefined && k !== 'update' && k !== 'held' && k !== 'phase') merged[k] = item[k];
    }
    histCache[i] = normalize(merged, sender);
  }

  const dropped = [];
  while (histCache.length > maxHistory) dropped.push(histCache.pop());

  const current = histCache.find(x => x.id === item.id) || item;
  await set({ [itemKey(item.id)]: current, [INDEX_KEY]: histCache.map(x => x.id) });
  if (dropped.length) await remove(dropped.map(x => itemKey(x.id)));

  if (isNew) {
    stats.captured = (stats.captured || 0) + 1;
    if (current.blocked) stats.blocked = (stats.blocked || 0) + 1;
    if (current.patched) stats.patched = (stats.patched || 0) + 1;
    saveStats();
  }

  const tabId = sender && sender.tab && sender.tab.id;
  if (tabId != null) {
    try {
      chrome.tabs.sendMessage(tabId, { type: 'bipx:capture', payload: current }, { frameId: 0 }, () => void chrome.runtime.lastError);
    } catch (_) {}
  }
}

async function clearHistory() {
  await ensureInit();
  const keys = histCache.map(x => itemKey(x.id));
  histCache = [];
  await remove(keys);
  await set({ [INDEX_KEY]: [] });
  broadcastAll({ type: 'bipx:history-clear' });
}

async function resetAll() {
  await ensureInit();
  const keys = histCache.map(x => itemKey(x.id));
  histCache = [];
  stats = { captured: 0, blocked: 0, patched: 0, held: 0 };
  maxHistory = 300;
  await remove(keys);
  await new Promise(r => { try { chrome.storage.local.clear(() => r()); } catch (_) { r(); } });
  await set({
    [KEYS.rules]: [],
    [KEYS.blockRules]: [],
    [KEYS.ignored]: [],
    [KEYS.blocked]: [],
    [KEYS.intercept]: BIPX.clone(BIPX.INTERCEPT_DEFAULTS),
    [KEYS.settings]: BIPX.clone(BIPX.SETTINGS_DEFAULTS),
    [KEYS.stats]: stats,
    [INDEX_KEY]: [],
  });
  broadcastAll({ type: 'bipx:history-clear' });
  broadcastAll({ type: 'bipx:history-reset', items: [] });
}

async function deleteHistory(id) {
  await ensureInit();
  const i = histCache.findIndex(x => x.id === id);
  if (i < 0) return;
  histCache.splice(i, 1);
  await remove([itemKey(id)]);
  await set({ [INDEX_KEY]: histCache.map(x => x.id) });
  broadcastAll({ type: 'bipx:history-delete', id });
}

async function importHistory(items) {
  await ensureInit();
  if (!Array.isArray(items)) return;
  const oldIndex = (await get(INDEX_KEY))[INDEX_KEY] || [];
  const byId = new Map();
  histCache.forEach(x => byId.set(x.id, x));
  items.forEach(x => {
    const n = normalize(x);
    byId.set(n.id, n);
  });
  histCache = Array.from(byId.values())
    .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())
    .slice(0, maxHistory);
  await persistAll();
  const removed = oldIndex.filter(id => !byId.has(id) || !histCache.some(x => x.id === id)).map(itemKey);
  if (removed.length) await remove(removed);
  broadcastAll({ type: 'bipx:history-reset', items: histCache.map(meta) });
}

function broadcastAll(msg) {
  try {
    chrome.tabs.query({}, tabs => {
      (tabs || []).forEach(t => {
        try {
          chrome.tabs.sendMessage(t.id, msg, { frameId: 0 }, () => void chrome.runtime.lastError);
        } catch (_) {}
      });
    });
  } catch (_) {}
}

/* ── badge / defaults / menus ────────────────────────────── */

function setBadge(sender, count) {
  const tabId = sender && sender.tab && sender.tab.id;
  if (tabId == null) return;
  const n = Math.max(0, Math.min(9999, Number(count) || 0));
  try { chrome.action.setBadgeBackgroundColor({ color: '#c8ff00' }); } catch (_) {}
  try { chrome.action.setBadgeTextColor({ color: '#080808' }); } catch (_) {}
  try {
    chrome.action.setBadgeText({ tabId, text: n ? (n > 99 ? '99+' : String(n)) : '' });
  } catch (_) {}
}

async function ensureDefaults() {
  const raw = await get(null);
  const patch = {};
  if (!Array.isArray(raw[KEYS.rules])) patch[KEYS.rules] = [];
  if (!Array.isArray(raw[KEYS.blockRules])) patch[KEYS.blockRules] = [];
  if (!Array.isArray(raw[KEYS.ignored])) patch[KEYS.ignored] = [];
  if (!Array.isArray(raw[KEYS.blocked])) patch[KEYS.blocked] = [];
  if (!raw[KEYS.settings]) patch[KEYS.settings] = BIPX.clone(BIPX.SETTINGS_DEFAULTS);
  if (!raw[KEYS.intercept]) patch[KEYS.intercept] = BIPX.clone(BIPX.INTERCEPT_DEFAULTS);
  if (!raw[KEYS.stats]) patch[KEYS.stats] = { captured: 0, blocked: 0, patched: 0, held: 0 };
  if (!Array.isArray(raw[INDEX_KEY])) patch[INDEX_KEY] = [];
  if (Object.keys(patch).length) await set(patch);
}

function setupMenus() {
  try {
    chrome.contextMenus.removeAll(() => {
      try {
        chrome.contextMenus.create({ id: 'bipx-open', title: 'Abrir painel BurpImpure X', contexts: ['page', 'frame'] });
        chrome.contextMenus.create({ id: 'bipx-site', title: 'Ativar/desativar BurpImpure X neste site', contexts: ['page', 'frame'] });
        chrome.contextMenus.create({ id: 'bipx-block-link', title: 'Bloquear URL do link', contexts: ['link'] });
      } catch (_) {}
    });
  } catch (_) {}
}

async function toggleSite(url) {
  let host = '';
  try { host = new URL(url).hostname; } catch (_) { return; }
  const st = await BIPX.loadConfig();
  let list = (st.settings.disabledSites || []).slice();
  if (list.some(p => BIPX.hostMatches(p, host))) list = list.filter(p => !BIPX.hostMatches(p, host));
  else list.push(host);
  st.settings.disabledSites = list;
  await BIPX.saveState({ [KEYS.settings]: st.settings });
}

async function blockUrl(url) {
  if (!url) return;
  const st = await BIPX.loadConfig();
  if (st.blocked.indexOf(url) === -1) {
    st.blocked.push(url);
    await BIPX.saveState({ [KEYS.blocked]: st.blocked });
  }
}

/* ── lifecycle ───────────────────────────────────────────── */

chrome.runtime.onInstalled.addListener(() => {
  ensureDefaults().catch(() => {});
  setupMenus();
});
chrome.runtime.onStartup.addListener(() => { ensureInit().catch(() => {}); });

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[KEYS.settings] && changes[KEYS.settings].newValue) {
    const s = changes[KEYS.settings].newValue;
    if (s && s.maxHistory) maxHistory = clampMax(s.maxHistory);
  }
  if (changes[KEYS.stats] && changes[KEYS.stats].newValue) {
    stats = Object.assign({ captured: 0, blocked: 0, patched: 0, held: 0 }, changes[KEYS.stats].newValue);
  }
  if (changes[INDEX_KEY] && changes[INDEX_KEY].newValue === undefined) {
    histCache = [];
    initPromise = null;
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!info) return;
  if (info.menuItemId === 'bipx-open') {
    if (!tab || tab.id == null) return;
    try {
      chrome.tabs.sendMessage(tab.id, { type: 'show-panel' }, { frameId: 0 }, () => void chrome.runtime.lastError);
    } catch (_) {}
  } else if (info.menuItemId === 'bipx-site') {
    toggleSite(info.pageUrl || (tab && tab.url) || '');
  } else if (info.menuItemId === 'bipx-block-link') {
    blockUrl(info.linkUrl || '');
  }
});

chrome.commands.onCommand.addListener(command => {
  if (command !== 'toggle-panel') return;
  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    const t = tabs && tabs[0];
    if (!t || t.id == null) return;
    try {
      chrome.tabs.sendMessage(t.id, { type: 'toggle-panel' }, { frameId: 0 }, () => void chrome.runtime.lastError);
    } catch (_) {}
  });
});

/* ── messages ────────────────────────────────────────────── */

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  switch (msg.type) {
    case 'capture':
      addCapture(msg.payload, sender).catch(() => {});
      return;

    case 'badge':
      setBadge(sender, msg.count);
      return;

    case 'open-options':
      try { chrome.runtime.openOptionsPage(); } catch (_) {}
      return;

    case 'whoami':
      sendResponse({ tabId: sender.tab && sender.tab.id, frameId: sender.frameId });
      return;

    case 'history:list':
      ensureInit().then(() => {
        const limit = Math.max(1, Math.min(Number(msg.limit) || maxHistory, BIPX.MAX_HISTORY_HARD));
        sendResponse({ items: histCache.slice(0, limit).map(meta) });
      }).catch(() => sendResponse({ items: [] }));
      return true;

    case 'history:item':
      ensureInit().then(() => {
        const item = histCache.find(x => x.id === msg.id) || null;
        sendResponse({ item });
      }).catch(() => sendResponse({ item: null }));
      return true;

    case 'history:all':
      ensureInit().then(() => sendResponse({ items: histCache.slice() }))
        .catch(() => sendResponse({ items: [] }));
      return true;

    case 'history:clear':
      clearHistory().catch(() => {});
      return;

    case 'history:delete':
      deleteHistory(msg.id).catch(() => {});
      return;

    case 'history:import':
      importHistory(msg.items).catch(() => {});
      return;

    case 'stats:reset':
      stats = { captured: 0, blocked: 0, patched: 0, held: 0 };
      BIPX.saveState({ [KEYS.stats]: stats }).catch(() => {});
      return;

    case 'reset-all':
      resetAll().catch(() => {});
      return;
  }
});

ensureInit().catch(() => {});
