/* BurpImpure X — shared constants and helpers.
   Loaded by the background worker, content scripts, panel, popup and options. */
(function (global) {
  'use strict';

  const BIPX = global.BIPX || {};

  BIPX.VERSION = '1.0.0';
  BIPX.NAME = 'BurpImpure X';

  BIPX.KEYS = {
    rules: 'bipx_rules',
    blockRules: 'bipx_blockRules',
    ignored: 'bipx_ignored',
    blocked: 'bipx_blocked',
    intercept: 'bipx_intercept',
    settings: 'bipx_settings',
    history: 'bipx_history',
    stats: 'bipx_stats',
  };

  BIPX.THEME_DEFAULTS = {
    accent: '#c8ff00',
    dim: '#7a9900',
    bg: '#080808',
    surface: '#0f0f0f',
    raised: '#161616',
    border: '#1e1e1e',
    border2: '#2a2a2a',
    text: '#e2e2e2',
    sub: '#888888',
    danger: '#ff3d3d',
    warn: '#ffaa00',
    ok: '#22cc66',
  };

  BIPX.SETTINGS_DEFAULTS = {
    filterGet: false,
    capture: true,
    maxHistory: 300,
    theme: Object.assign({}, BIPX.THEME_DEFAULTS),
    panel: { x: 14, y: 14, w: 520, h: 680, min: 0, hidden: false },
    wallpaper: { url: '', opacity: 0.1, brightness: 1.0 },
    disabledSites: [],
    autoOpen: false,
  };

  BIPX.INTERCEPT_DEFAULTS = { on: false, holdReq: true, holdRes: true };

  BIPX.STATUS_TEXT = {
    100: 'Continue', 101: 'Switching Protocols', 102: 'Processing', 103: 'Early Hints',
    200: 'OK', 201: 'Created', 202: 'Accepted', 203: 'Non-Authoritative Information',
    204: 'No Content', 205: 'Reset Content', 206: 'Partial Content', 207: 'Multi-Status',
    208: 'Already Reported', 226: 'IM Used',
    300: 'Multiple Choices', 301: 'Moved Permanently', 302: 'Found', 303: 'See Other',
    304: 'Not Modified', 305: 'Use Proxy', 307: 'Temporary Redirect', 308: 'Permanent Redirect',
    400: 'Bad Request', 401: 'Unauthorized', 402: 'Payment Required', 403: 'Forbidden',
    404: 'Not Found', 405: 'Method Not Allowed', 406: 'Not Acceptable',
    407: 'Proxy Authentication Required', 408: 'Request Timeout', 409: 'Conflict',
    410: 'Gone', 411: 'Length Required', 412: 'Precondition Failed', 413: 'Payload Too Large',
    414: 'URI Too Long', 415: 'Unsupported Media Type', 416: 'Range Not Satisfiable',
    417: 'Expectation Failed', 418: "I'm a teapot", 421: 'Misdirected Request',
    422: 'Unprocessable Entity', 423: 'Locked', 424: 'Failed Dependency', 425: 'Too Early',
    426: 'Upgrade Required', 428: 'Precondition Required', 429: 'Too Many Requests',
    431: 'Request Header Fields Too Large', 451: 'Unavailable For Legal Reasons',
    500: 'Internal Server Error', 501: 'Not Implemented', 502: 'Bad Gateway',
    503: 'Service Unavailable', 504: 'Gateway Timeout', 505: 'HTTP Version Not Supported',
    506: 'Variant Also Negotiates', 507: 'Insufficient Storage', 508: 'Loop Detected',
    510: 'Not Extended', 511: 'Network Authentication Required',
  };

  BIPX.MAX_STORED_BODY = 32 * 1024;
  BIPX.MAX_VIEW_BODY = 400 * 1024;
  BIPX.MAX_HISTORY_HARD = 2000;

  let seq = 0;
  BIPX.uid = function (prefix) {
    seq = (seq + 1) % 1e6;
    return (prefix || '') + Math.random().toString(36).slice(2, 9) + seq.toString(36);
  };

  BIPX.clone = function (v) {
    try { return JSON.parse(JSON.stringify(v)); } catch (_) { return v; }
  };

  BIPX.defaultState = function () {
    return {
      rules: [],
      blockRules: [],
      ignored: [],
      blocked: [],
      intercept: BIPX.clone(BIPX.INTERCEPT_DEFAULTS),
      settings: BIPX.clone(BIPX.SETTINGS_DEFAULTS),
      history: [],
      stats: { captured: 0, blocked: 0, patched: 0, held: 0 },
    };
  };

  BIPX.mergeState = function (raw) {
    const d = BIPX.defaultState();
    if (!raw || typeof raw !== 'object') return d;
    d.rules = Array.isArray(raw[BIPX.KEYS.rules]) ? raw[BIPX.KEYS.rules] : [];
    d.blockRules = Array.isArray(raw[BIPX.KEYS.blockRules]) ? raw[BIPX.KEYS.blockRules] : [];
    d.ignored = Array.isArray(raw[BIPX.KEYS.ignored]) ? raw[BIPX.KEYS.ignored] : [];
    d.blocked = Array.isArray(raw[BIPX.KEYS.blocked]) ? raw[BIPX.KEYS.blocked] : [];
    d.history = Array.isArray(raw[BIPX.KEYS.history]) ? raw[BIPX.KEYS.history] : [];
    if (raw[BIPX.KEYS.intercept] && typeof raw[BIPX.KEYS.intercept] === 'object') {
      d.intercept = Object.assign(d.intercept, raw[BIPX.KEYS.intercept]);
    }
    if (raw[BIPX.KEYS.settings] && typeof raw[BIPX.KEYS.settings] === 'object') {
      const s = raw[BIPX.KEYS.settings];
      d.settings = Object.assign(d.settings, s);
      d.settings.theme = Object.assign({}, BIPX.THEME_DEFAULTS, s.theme || {});
      d.settings.panel = Object.assign({}, BIPX.SETTINGS_DEFAULTS.panel, s.panel || {});
      d.settings.wallpaper = Object.assign({}, BIPX.SETTINGS_DEFAULTS.wallpaper, s.wallpaper || {});
      if (!Array.isArray(d.settings.disabledSites)) d.settings.disabledSites = [];
    }
    if (raw[BIPX.KEYS.stats] && typeof raw[BIPX.KEYS.stats] === 'object') {
      d.stats = Object.assign(d.stats, raw[BIPX.KEYS.stats]);
    }
    return d;
  };

  BIPX.toStorage = function (state) {
    return {
      [BIPX.KEYS.rules]: state.rules,
      [BIPX.KEYS.blockRules]: state.blockRules,
      [BIPX.KEYS.ignored]: state.ignored,
      [BIPX.KEYS.blocked]: state.blocked,
      [BIPX.KEYS.intercept]: state.intercept,
      [BIPX.KEYS.settings]: state.settings,
      [BIPX.KEYS.history]: state.history,
      [BIPX.KEYS.stats]: state.stats,
    };
  };

  BIPX.CONFIG_KEYS = [
    BIPX.KEYS.rules, BIPX.KEYS.blockRules, BIPX.KEYS.ignored,
    BIPX.KEYS.blocked, BIPX.KEYS.intercept, BIPX.KEYS.settings,
  ];

  BIPX.loadConfig = function () {
    return new Promise(resolve => {
      try {
        if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
          return resolve(BIPX.defaultState());
        }
        chrome.storage.local.get(BIPX.CONFIG_KEYS, raw => resolve(BIPX.mergeState(raw)));
      } catch (_) { resolve(BIPX.defaultState()); }
    });
  };

  BIPX.loadState = function () {
    return new Promise(resolve => {
      try {
        if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
          return resolve(BIPX.defaultState());
        }
        chrome.storage.local.get(null, raw => resolve(BIPX.mergeState(raw)));
      } catch (_) { resolve(BIPX.defaultState()); }
    });
  };

  BIPX.saveState = function (patch) {
    return new Promise(resolve => {
      try {
        if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return resolve();
        chrome.storage.local.set(patch, () => resolve());
      } catch (_) { resolve(); }
    });
  };

  BIPX.onStorageChanged = function (fn) {
    try {
      if (typeof chrome === 'undefined' || !chrome.storage) return () => {};
      const handler = (changes, area) => { if (area === 'local') fn(changes); };
      chrome.storage.onChanged.addListener(handler);
      return () => { try { chrome.storage.onChanged.removeListener(handler); } catch (_) {} };
    } catch (_) { return () => {}; }
  };

  BIPX.fmtUrl = function (u, base) {
    try { return new URL(u, base || (typeof location !== 'undefined' ? location.href : undefined)).href; }
    catch (_) { return String(u || ''); }
  };

  BIPX.shortUrl = function (u, max) {
    const s = String(u || '');
    const n = max || 72;
    if (s.length <= n) return s;
    return s.slice(0, Math.max(8, n - 18)) + '…' + s.slice(-12);
  };

  BIPX.getHdr = function (h, name) {
    if (!h) return '';
    const k = String(name).toLowerCase();
    for (const key of Object.keys(h)) if (key.toLowerCase() === k) return h[key];
    return '';
  };

  BIPX.trunc = function (s, n, marker) {
    if (s == null) return s;
    const str = typeof s === 'string' ? s : String(s);
    if (str.length <= n) return str;
    return str.slice(0, n) + (marker || '\n…[truncado]');
  };

  BIPX.tryJson = function (s) {
    try { return JSON.parse(s); } catch (_) { return null; }
  };

  BIPX.pretty = function (s) {
    const p = BIPX.tryJson(s);
    if (p == null) return typeof s === 'string' ? s : JSON.stringify(s, null, 2);
    try { return JSON.stringify(p, null, 2); } catch (_) { return String(s); }
  };

  BIPX.relTime = function (ts) {
    const t = new Date(ts).getTime();
    if (!isFinite(t)) return '';
    const d = Date.now() - t;
    if (d < 1000) return 'agora';
    if (d < 60000) return Math.floor(d / 1000) + 's';
    if (d < 3600000) return Math.floor(d / 60000) + 'm';
    if (d < 86400000) return Math.floor(d / 3600000) + 'h';
    return Math.floor(d / 86400000) + 'd';
  };

  BIPX.bytes = function (n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  };

  BIPX.statusClass = function (s) {
    const n = Number(s);
    if (!isFinite(n) || n <= 0) return 'st-err';
    if (n < 300) return 'st-ok';
    if (n < 400) return 'st-warn';
    if (n < 500) return 'st-warn';
    return 'st-err';
  };

  BIPX.isSend = function (r) {
    if (!r) return false;
    if (r.hasBody != null) return r.method !== 'GET' || !!r.hasBody;
    return r.method !== 'GET' || (r.reqB != null && String(r.reqB).trim() !== '');
  };

  BIPX.methodClass = function (m) {
    const s = String(m || 'GET').toUpperCase();
    if (s === 'GET' || s === 'HEAD') return 'm-get';
    if (s === 'POST') return 'm-post';
    if (s === 'PUT' || s === 'PATCH') return 'm-put';
    if (s === 'DELETE') return 'm-del';
    return 'm-other';
  };

  BIPX.hostOf = function (url) {
    try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ''; }
  };

  BIPX.hostMatches = function (pattern, host) {
    pattern = String(pattern || '').trim().toLowerCase();
    host = String(host || '').toLowerCase();
    if (!pattern || !host) return false;
    if (pattern.startsWith('*.')) {
      const base = pattern.slice(2);
      return host === base || host.endsWith('.' + base);
    }
    if (pattern.includes('*')) {
      const re = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      return re.test(host);
    }
    return host === pattern || host.endsWith('.' + pattern);
  };

  BIPX.siteDisabled = function (settings, url) {
    if (!settings || !Array.isArray(settings.disabledSites)) return false;
    const host = BIPX.hostOf(url);
    return settings.disabledSites.some(p => BIPX.hostMatches(p, host));
  };

  BIPX.debounce = function (fn, ms) {
    let t = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(self, args), ms);
    };
  };

  BIPX.throttle = function (fn, ms) {
    let last = 0, t = null, lastArgs = null;
    return function () {
      lastArgs = arguments;
      const now = Date.now();
      if (now - last >= ms) { last = now; fn.apply(this, lastArgs); }
      else if (!t) {
        t = setTimeout(() => { t = null; last = Date.now(); fn.apply(this, lastArgs); }, ms - (now - last));
      }
    };
  };

  global.BIPX = BIPX;
})(typeof self !== 'undefined' ? self : this);
