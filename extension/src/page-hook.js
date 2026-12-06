/* BurpImpure X — page-world hook (MAIN world, document_start).
   Patches fetch/XHR, applies substitution rules, enforces hold/drop
   interception and serves the Repeater. Talks to the isolated-world content
   script through window.postMessage. No chrome.* APIs here. */
(function () {
  'use strict';

  if (window.__BIPX_HOOK__) return;
  window.__BIPX_HOOK__ = true;

  const IS_TOP = (() => { try { return window.top === window.self; } catch (_) { return false; } })();
  const MAX_PATCH_BODY = 512 * 1024;
  const MAX_CAPTURE_BODY = 256 * 1024;
  const DECISION_TIMEOUT = 60000;
  const TEXT_CT = /(json|text|xml|javascript|urlencoded|graphql|html|xhtml|css|yaml|csv)/i;

  const CFG = {
    enabled: true,
    capture: true,
    rules: [],
    blockRules: [],
    ignored: [],
    blocked: [],
    intercept: { on: false, holdReq: true, holdRes: true },
  };

  let cfgSeen = false;
  const pending = new Map();      // id -> { resolve, timer }
  const heldReplay = new Map();   // "id:phase" -> payload
  const autoFwd = new Set();      // ids whose response must not be held

  function now() {
    try { return performance.now(); } catch (_) { return Date.now(); }
  }
  function elapsed(t0) {
    try { return Math.max(0, Math.round(performance.now() - t0)); } catch (_) { return 0; }
  }
  function uid(prefix) {
    return (prefix || '') + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }
  function abs(u) {
    try { return new URL(u, location.href).href; } catch (_) { return String(u || ''); }
  }

  function postUp(payload, force) {
    if (!force && !CFG.enabled) return;
    try { window.postMessage({ __BIPX__: true, dir: 'up', payload }, '*'); } catch (_) {}
  }

  function capture(p) {
    if (!CFG.enabled || CFG.capture === false) return;
    if (p && p.url && isIgnoredUrl(p.url)) return;
    postUp(p);
  }

  function held(p) {
    const key = p.id + ':' + p.phase;
    heldReplay.set(key, p);
    postUp(p);
  }

  function replayHeld() {
    heldReplay.forEach(p => postUp(p));
  }

  function clearHeld() {
    heldReplay.clear();
    postUp({ kind: 'held-clear' }, true);
  }

  function resolveDecision(d) {
    heldReplay.delete(d.id + ':request');
    heldReplay.delete(d.id + ':response');
    const entry = pending.get(d.id);
    if (entry) entry.resolve(d);
    if (!d.drop) {
      autoFwd.add(d.id);
      if (autoFwd.size > 800) {
        try { autoFwd.delete(autoFwd.values().next().value); } catch (_) {}
      }
    }
  }

  function flushPending() {
    pending.forEach(entry => {
      try { clearTimeout(entry.timer); } catch (_) {}
      entry.resolve({ drop: false, auto: true });
    });
    pending.clear();
    autoFwd.clear();
    clearHeld();
  }

  function applyCfg(next) {
    if (!next || typeof next !== 'object') return;
    CFG.enabled = next.enabled !== false;
    CFG.capture = next.capture !== false;
    CFG.rules = Array.isArray(next.rules) ? next.rules : [];
    CFG.blockRules = Array.isArray(next.blockRules) ? next.blockRules : [];
    CFG.ignored = Array.isArray(next.ignored) ? next.ignored : [];
    CFG.blocked = Array.isArray(next.blocked) ? next.blocked : [];
    if (next.intercept && typeof next.intercept === 'object') {
      CFG.intercept.on = !!next.intercept.on;
      CFG.intercept.holdReq = next.intercept.holdReq !== false;
      CFG.intercept.holdRes = next.intercept.holdRes !== false;
    }
    cfgSeen = true;
    if (!CFG.enabled || !CFG.intercept.on) flushPending();
  }

  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || typeof d !== 'object' || d.dir !== 'down') return;
    if (d.__BIPX_CFG__) { applyCfg(d.cfg); return; }
    if (d.__BIPX_DECISION__ && d.id != null) { resolveDecision(d); return; }
    if (d.__BIPX_REPEATER__) { runRepeater(d); return; }
    if (d.__BIPX_RESYNC__) { replayHeld(); return; }
  });

  /* ── URL / rule helpers ─────────────────────────────────── */

  function isBlockedUrl(u) {
    const a = abs(u);
    return CFG.blocked.indexOf(a) !== -1;
  }
  function isIgnoredUrl(u) {
    const a = abs(u);
    return CFG.ignored.indexOf(a) !== -1;
  }
  function methodAllowed(rule, method) {
    return method === 'GET' ? rule.applyGet !== false : rule.applyPost !== false;
  }
  function ruleUrlMatch(rule, url) {
    if (!rule.url) return true;
    try { return abs(url).indexOf(rule.url) !== -1; } catch (_) { return true; }
  }
  function matchBlock(url, method, phase) {
    if (!CFG.enabled || !CFG.intercept.on || !IS_TOP) return null;
    const M = String(method || 'GET').toUpperCase();
    for (const r of CFG.blockRules) {
      if (!r || r.enabled === false) continue;
      if (r.phase && r.phase !== phase) continue;
      if (r.method && r.method !== 'ANY' && r.method !== M) continue;
      if (r.url && abs(url).indexOf(r.url) === -1) continue;
      return r;
    }
    return null;
  }
  function shouldHold(phase) {
    if (!CFG.enabled || !CFG.intercept.on || !IS_TOP) return false;
    return phase === 'response' ? CFG.intercept.holdRes : CFG.intercept.holdReq;
  }
  function isAutoFwd(id) { return autoFwd.has(id); }

  function matchingRules(method, phase, url) {
    if (!CFG.rules.length) return [];
    const isGet = method === 'GET';
    return CFG.rules.filter(r => {
      if (!r || r.enabled === false || !r.find) return false;
      const ph = r.phase || 'response';
      if (phase === 'request' && ph !== 'request' && ph !== 'both') return false;
      if (phase === 'response' && ph === 'request') return false;
      if (r.mode === 'code' && phase !== 'response') return false;
      if (!methodAllowed(r, isGet ? 'GET' : 'POST')) return false;
      if (!ruleUrlMatch(r, url)) return false;
      return true;
    });
  }

  function applyVarRule(text, key, newVal, deep) {
    try {
      const obj = JSON.parse(text);
      const changed = replaceKey(obj, key, newVal, deep, { v: false });
      return changed ? JSON.stringify(obj) : text;
    } catch (_) {
      try {
        const escaped = String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp('("' + escaped + '"\\s*:\\s*)("(?:[^"\\\\]|\\\\.)*"|true|false|null|-?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?|\\[.*?\\]|\\{.*?\\})', 'g');
        return text.replace(re, (_, prefix) => prefix + JSON.stringify(newVal));
      } catch (_) { return text; }
    }
  }

  function replaceKey(obj, key, newVal, deep, found) {
    if (obj === null || typeof obj !== 'object') return found.v;
    if (Array.isArray(obj)) {
      for (const item of obj) replaceKey(item, key, newVal, deep, found);
      return found.v;
    }
    for (const k of Object.keys(obj)) {
      if (k === key) {
        const orig = obj[k];
        if (typeof orig === 'number') {
          const n = Number(newVal);
          obj[k] = Number.isFinite(n) ? n : newVal;
        } else if (typeof orig === 'boolean') {
          obj[k] = newVal === true || newVal === 'true';
        } else if (orig === null && (newVal === 'null' || newVal === null)) {
          obj[k] = null;
        } else {
          obj[k] = newVal;
        }
        found.v = true;
        if (!deep) return found.v;
      }
      if (deep && obj[k] !== null && typeof obj[k] === 'object') {
        replaceKey(obj[k], key, newVal, deep, found);
      }
    }
    return found.v;
  }

  function applyRules(text, method, phase, url) {
    if (typeof text !== 'string' || !text) return { text, changed: false };
    const rules = matchingRules(method, phase, url);
    if (!rules.length) return { text, changed: false };
    let out = text;
    for (const r of rules) {
      if (r.mode === 'code') continue;
      let next = out;
      try {
        if (r.mode === 'var') next = applyVarRule(out, r.find, r.replace, !!r.deepSearch);
        else if (r.mode === 'regex') next = out.replace(new RegExp(r.find, 'g'), r.replace);
        else next = out.split(r.find).join(r.replace);
      } catch (_) { next = out; }
      if (next !== out) out = next;
    }
    return { text: out, changed: out !== text };
  }

  function codeOverrideFor(url, method) {
    if (!CFG.enabled) return null;
    for (const r of CFG.rules) {
      if (!r || r.enabled === false || r.mode !== 'code') continue;
      if ((r.phase || 'response') === 'request') continue;
      if (!methodAllowed(r, String(method || 'GET').toUpperCase())) continue;
      if (!ruleUrlMatch(r, url)) continue;
      const n = parseInt(String(r.replace).trim(), 10);
      if (Number.isFinite(n) && n >= 200 && n <= 599) return n;
    }
    return null;
  }

  /* ── Body helpers ───────────────────────────────────────── */

  function h2o(h) {
    const o = {};
    try {
      if (!h) return o;
      if (typeof Headers !== 'undefined' && h instanceof Headers) {
        h.forEach((v, k) => { o[k.toLowerCase()] = v; });
        return o;
      }
      if (Array.isArray(h)) {
        h.forEach(pair => { if (pair && pair.length >= 2) o[String(pair[0]).toLowerCase()] = String(pair[1]); });
        return o;
      }
      if (typeof h === 'object') {
        Object.keys(h).forEach(k => { o[k.toLowerCase()] = String(h[k]); });
      }
    } catch (_) {}
    return o;
  }

  function isEditableBody(b) {
    return b == null || typeof b === 'string' || (typeof URLSearchParams !== 'undefined' && b instanceof URLSearchParams);
  }

  function bodyToTextSync(b) {
    try {
      if (b == null) return null;
      if (typeof b === 'string') return b;
      if (typeof URLSearchParams !== 'undefined' && b instanceof URLSearchParams) return b.toString();
      if (typeof FormData !== 'undefined' && b instanceof FormData) {
        const o = {};
        for (const [k, v] of b.entries()) o[k] = (typeof File !== 'undefined' && v instanceof File) ? '[File:' + v.name + ']' : v;
        return JSON.stringify(o);
      }
      if (typeof Blob !== 'undefined' && b instanceof Blob) return '[Blob ' + b.size + 'B]';
      if (typeof ArrayBuffer !== 'undefined' && b instanceof ArrayBuffer) return '[ArrayBuffer ' + b.byteLength + 'B]';
      if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView && ArrayBuffer.isView(b)) return '[TypedArray ' + b.byteLength + 'B]';
      if (typeof b === 'object') return JSON.stringify(b);
      return String(b);
    } catch (_) { return '[body n/a]'; }
  }

  async function bodyToText(b) {
    try {
      if (b == null) return null;
      if (typeof b === 'string') return b;
      if (typeof URLSearchParams !== 'undefined' && b instanceof URLSearchParams) return b.toString();
      if (typeof FormData !== 'undefined' && b instanceof FormData) {
        const o = {};
        for (const [k, v] of b.entries()) o[k] = (typeof File !== 'undefined' && v instanceof File) ? '[File:' + v.name + ']' : v;
        return JSON.stringify(o);
      }
      if (typeof Blob !== 'undefined' && b instanceof Blob) return await b.text();
      if (typeof Request !== 'undefined' && b instanceof Request) {
        try { return await b.clone().text(); } catch (_) { return '[body n/a]'; }
      }
      if (typeof ReadableStream !== 'undefined' && b instanceof ReadableStream) return '[ReadableStream]';
      if (typeof ArrayBuffer !== 'undefined' && b instanceof ArrayBuffer) return '[ArrayBuffer ' + b.byteLength + 'B]';
      if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView && ArrayBuffer.isView(b)) return '[TypedArray ' + b.byteLength + 'B]';
      if (typeof b === 'object') return JSON.stringify(b);
      return String(b);
    } catch (_) { return '[body n/a]'; }
  }

  function isTextual(ct) { return !ct || TEXT_CT.test(ct); }
  function isStream(ct) { return /event-stream/i.test(ct || ''); }

  function clip(s) {
    if (s == null) return null;
    const str = typeof s === 'string' ? s : String(s);
    return str.length > MAX_CAPTURE_BODY ? str.slice(0, MAX_CAPTURE_BODY) + '\n…[corpo truncado na captura]' : str;
  }

  async function readCapped(res) {
    try {
      const reader = res.body && res.body.getReader ? res.body.getReader() : null;
      if (!reader) return await res.text();
      const chunks = [];
      let size = 0;
      while (true) {
        const r = await reader.read();
        if (r.done) break;
        chunks.push(r.value);
        size += r.value.byteLength;
        if (size >= MAX_PATCH_BODY) { try { reader.cancel(); } catch (_) {} break; }
      }
      const buf = new Uint8Array(size);
      let off = 0;
      for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
      return new TextDecoder('utf-8', { fatal: false }).decode(buf);
    } catch (_) { return null; }
  }

  function safeClone(res) {
    try { return res.clone(); } catch (_) { return null; }
  }

  function emptyResponse(res) {
    try { return new Response(null, { status: res.status, statusText: res.statusText, headers: res.headers }); }
    catch (_) {
      try { return new Response(null, { status: 200, headers: res.headers }); }
      catch (_) { return new Response(null); }
    }
  }

  function rebuildResponse(body, status, res) {
    const payload = body === undefined ? res.body : body;
    try {
      return new Response(payload, { status, statusText: statusTextFor(status) || res.statusText, headers: res.headers });
    } catch (_) {
      try { return new Response(payload, { status, headers: res.headers }); }
      catch (_) { return res; }
    }
  }

  function statusTextFor(code) {
    const map = {
      200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 206: 'Partial Content',
      301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified', 307: 'Temporary Redirect', 308: 'Permanent Redirect',
      400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed',
      409: 'Conflict', 410: 'Gone', 422: 'Unprocessable Entity', 429: 'Too Many Requests',
      500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
    };
    return map[code] || '';
  }

  function waitDecision(id) {
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        pending.delete(id);
        autoFwd.add(id);
        resolve({ drop: false, auto: true });
      }, DECISION_TIMEOUT);
      pending.set(id, {
        timer,
        resolve(d) { try { clearTimeout(timer); } catch (_) {} pending.delete(id); resolve(d); },
      });
    });
  }

  function captureBase(id, kind, method, url, reqH, reqB) {
    return {
      kind,
      id,
      method: String(method || 'GET').toUpperCase(),
      url: abs(url),
      reqH: reqH || {},
      reqB: reqB == null ? null : clip(reqB),
      resH: {},
      resB: null,
      status: null,
      stxt: '',
      ts: new Date().toISOString(),
      dur: null,
      patched: false,
    };
  }

  /* ── Repeater ───────────────────────────────────────────── */

  const originalFetch = (typeof window.fetch === 'function') ? window.fetch : null;

  async function runRepeater(msg) {
    const id = msg.id;
    const method = String(msg.method || 'GET').toUpperCase();
    let url = msg.url || '';
    const headers = (msg.headers && typeof msg.headers === 'object') ? msg.headers : {};
    let body = msg.body;
    if (method === 'GET' || method === 'HEAD') body = undefined;
    const t0 = now();
    if (!originalFetch) {
      postUp({ kind: 'repeater-result', id, ok: false, error: 'fetch indisponível' });
      return;
    }
    try {
      url = abs(url);
      const res = await originalFetch.call(window, url, {
        method,
        headers,
        body,
        credentials: 'include',
      });
      const resH = h2o(res.headers);
      const ct = resH['content-type'] || '';
      let text = null;
      if (isTextual(ct) && !isStream(ct)) {
        const c = safeClone(res);
        if (c) { try { text = await c.text(); } catch (_) {} }
      }
      postUp({ kind: 'repeater-result', id, ok: true, status: res.status, statusText: res.statusText, headers: resH, body: text, dur: elapsed(t0) });
      capture(Object.assign(captureBase(uid('rep'), 'repeater', method, url, headers, bodyToTextSync(body)), {
        resH,
        resB: clip(text),
        status: res.status,
        stxt: res.statusText,
        dur: elapsed(t0),
        fromRepeater: true,
      }));
    } catch (err) {
      const message = String((err && err.message) || err);
      postUp({ kind: 'repeater-result', id, ok: false, error: message, dur: elapsed(t0) });
      capture(Object.assign(captureBase(uid('rep'), 'repeater', method, url, headers, bodyToTextSync(body)), {
        status: 'ERR',
        stxt: message,
        dur: elapsed(t0),
        fromRepeater: true,
      }));
    }
  }

  /* ── fetch ──────────────────────────────────────────────── */

  if (originalFetch) {
    window.fetch = async function (input, init) {
      if (!CFG.enabled) return originalFetch.apply(this, arguments);

      const id = uid('f');
      const t0 = now();
      let url = '';
      let method = 'GET';
      let reqH = {};
      let reqB = null;
      let reqEditable = false;

      try {
        if (typeof Request !== 'undefined' && input instanceof Request) {
          url = input.url;
          method = (input.method || 'GET').toUpperCase();
          reqH = h2o(input.headers);
          const c = safeClone(input);
          if (c) reqB = await bodyToText(c);
          if (init && init.headers) reqH = Object.assign({}, reqH, h2o(init.headers));
          if (init && 'body' in init) { reqB = await bodyToText(init.body); reqEditable = isEditableBody(init.body); }
        } else {
          url = typeof input === 'string' ? input : ((input && input.url) || String(input));
          method = ((init && init.method) || 'GET').toUpperCase();
          reqH = h2o(init && init.headers);
          reqB = await bodyToText(init && init.body);
          reqEditable = isEditableBody(init && init.body);
        }
      } catch (_) {}

      const absUrl = abs(url);
      const meta = captureBase(id, 'fetch', method, absUrl, reqH, reqB);
      let edit = null;
      let reqPatched = false;

      if (isBlockedUrl(url)) {
        capture(Object.assign({}, meta, { status: 'ERR', stxt: 'Blocked', blocked: true, dur: elapsed(t0) }));
        throw new TypeError('Failed to fetch');
      }

      if (matchBlock(url, method, 'request')) {
        capture(Object.assign({}, meta, { status: 'ERR', stxt: 'Dropped', blocked: true, dur: elapsed(t0) }));
        throw new TypeError('Failed to fetch');
      }

      if (reqEditable && typeof reqB === 'string' && reqB) {
        const rr = applyRules(reqB, method, 'request', url);
        if (rr.changed) { reqB = rr.text; reqPatched = true; edit = { body: reqB }; }
      }

      if (shouldHold('request')) {
        const decision = waitDecision(id);
        held(Object.assign({}, meta, {
          reqB: clip(reqB),
          held: true,
          phase: 'request',
          patched: reqPatched,
        }));
        const dec = await decision;
        if (dec.drop) {
          capture(Object.assign({}, meta, { reqB: clip(reqB), status: 'ERR', stxt: 'Dropped', blocked: true, dur: elapsed(t0) }));
          throw new TypeError('Failed to fetch');
        }
        if (dec.req && typeof dec.req === 'object') edit = dec.req;
      }

      let res;
      try {
        if (edit) {
          const init2 = (init && typeof init === 'object') ? Object.assign({}, init) : {};
          if (typeof Request !== 'undefined' && input instanceof Request && !init) {
            for (const k of ['credentials', 'mode', 'cache', 'redirect', 'referrer', 'referrerPolicy', 'integrity', 'keepalive']) {
              if (input[k] != null) init2[k] = input[k];
            }
          }
          if (edit.url) url = edit.url;
          if (edit.method) method = String(edit.method).toUpperCase();
          if (edit.headers && typeof edit.headers === 'object') reqH = edit.headers;
          if ('body' in edit) reqB = edit.body;
          init2.method = method;
          init2.headers = reqH;
          if (method === 'GET' || method === 'HEAD') delete init2.body;
          else init2.body = reqB;
          res = await originalFetch.call(this, url, init2);
        } else {
          res = await originalFetch.apply(this, arguments);
        }
      } catch (err) {
        capture(Object.assign({}, meta, {
          reqB: clip(reqB),
          reqH,
          status: 'ERR',
          stxt: String((err && err.message) || err),
          dur: elapsed(t0),
          patched: reqPatched,
        }));
        throw err;
      }

      const resH = h2o(res.headers);
      const ct = resH['content-type'] || '';
      const textual = isTextual(ct);
      const stream = isStream(ct);
      const canText = textual && !stream;
      const status = res.status;
      const stxt = res.statusText;
      const code = codeOverrideFor(url, method);
      const outMeta = Object.assign({}, meta, {
        method,
        url: abs(url),
        reqB: clip(reqB),
        reqH,
        resH,
        status,
        stxt,
        dur: elapsed(t0),
        patched: reqPatched,
        overrideStatus: code || null,
      });

      const blkRes = matchBlock(url, method, 'response');
      if (blkRes) {
        let body = null;
        if (canText) { const c = safeClone(res); if (c) { try { body = await c.text(); } catch (_) {} } }
        capture(Object.assign({}, outMeta, { resB: clip(body), status: 'ERR', stxt: 'Dropped', blocked: true }));
        return emptyResponse(res);
      }

      if (shouldHold('response') && !isAutoFwd(id)) {
        let body = null;
        if (canText) { const c = safeClone(res); if (c) { try { body = await c.text(); } catch (_) {} } }
        const decision = waitDecision(id);
        held(Object.assign({}, outMeta, { resB: clip(body), held: true, phase: 'response' }));
        const dec = await decision;
        if (dec.drop) {
          capture(Object.assign({}, outMeta, { resB: clip(body), status: 'ERR', stxt: 'Dropped', blocked: true }));
          return emptyResponse(res);
        }
        if (dec.resBody != null && canText) {
          const edited = String(dec.resBody);
          capture(Object.assign({}, outMeta, { resB: clip(edited), patched: true }));
          return rebuildResponse(edited, code || status, res);
        }
        if (canText && body != null) {
          const rr = applyRules(body, method, 'response', url);
          capture(Object.assign({}, outMeta, { resB: clip(rr.text), patched: reqPatched || rr.changed }));
          if (rr.changed || code) return rebuildResponse(rr.text, code || status, res);
          return res;
        }
        capture(Object.assign({}, outMeta, { resB: null }));
        return code ? rebuildResponse(undefined, code, res) : res;
      }

      if (canText && (code || matchingRules(method, 'response', url).length)) {
        let raw = null;
        const c = safeClone(res);
        if (c) { try { raw = await c.text(); } catch (_) {} }
        if (raw != null) {
          const rr = applyRules(raw, method, 'response', url);
          capture(Object.assign({}, outMeta, { resB: clip(rr.text), patched: reqPatched || rr.changed || !!code }));
          if (rr.changed || code) return rebuildResponse(rr.text, code || status, res);
          return res;
        }
      }

      capture(Object.assign({}, outMeta, { resB: null, patched: reqPatched }));
      if (canText) {
        const c = safeClone(res);
        if (c) readCapped(c).then(text => {
          if (text != null) capture(Object.assign({}, outMeta, { resB: clip(text), patched: reqPatched, update: true }));
        }).catch(() => {});
      }
      if (code) return rebuildResponse(undefined, code, res);
      return res;
    };
  }

  /* ── XMLHttpRequest ─────────────────────────────────────── */

  const XHR = window.XMLHttpRequest;
  if (XHR && XHR.prototype) {
    const oOpen = XHR.prototype.open;
    const oSend = XHR.prototype.send;
    const oSetHeader = XHR.prototype.setRequestHeader;
    const protoText = Object.getOwnPropertyDescriptor(XHR.prototype, 'responseText');
    const protoResp = Object.getOwnPropertyDescriptor(XHR.prototype, 'response');
    const protoStatus = Object.getOwnPropertyDescriptor(XHR.prototype, 'status');
    const protoStatusText = Object.getOwnPropertyDescriptor(XHR.prototype, 'statusText');

    XHR.prototype.open = function (m, u) {
      this.__bipx = {
        id: uid('x'),
        method: String(m || 'GET').toUpperCase(),
        url: u,
        requestHeaders: {},
        requestPayload: null,
        overrideBody: null,
      };
      return oOpen.apply(this, arguments);
    };

    XHR.prototype.setRequestHeader = function (k, v) {
      try { if (this.__bipx) this.__bipx.requestHeaders[String(k).toLowerCase()] = String(v); } catch (_) {}
      return oSetHeader.apply(this, arguments);
    };

    function xhrRawText(x) {
      try { return protoText && protoText.get ? protoText.get.call(x) : ''; } catch (_) { return ''; }
    }

    function xhrEffectiveText(x) {
      const raw = xhrRawText(x);
      if (typeof raw !== 'string') return raw;
      if (x.__bipxOverride != null) return x.__bipxOverride;
      const b = x.__bipx;
      if (!b) return raw;
      const rules = matchingRules(b.method, 'response', b.url);
      if (!rules.length) return raw;
      if (x.__bipxPatchedRaw === raw) return x.__bipxPatchedText;
      try { x.__bipxPatchedText = applyRules(raw, b.method, 'response', b.url).text; }
      catch (_) { x.__bipxPatchedText = raw; }
      x.__bipxPatchedRaw = raw;
      return x.__bipxPatchedText;
    }

    if (protoText && protoText.get) {
      Object.defineProperty(XHR.prototype, 'responseText', {
        configurable: true,
        get() {
          try {
            if (this.readyState !== 4) return protoText.get.call(this);
            return xhrEffectiveText(this);
          } catch (_) { try { return protoText.get.call(this); } catch (__) { return ''; } }
        },
      });
    }

    if (protoResp && protoResp.get) {
      Object.defineProperty(XHR.prototype, 'response', {
        configurable: true,
        get() {
          try {
            const rt = this.responseType;
            if (this.readyState === 4 && (rt === '' || rt === 'text')) return xhrEffectiveText(this);
            if (this.readyState === 4 && rt === 'json' && this.__bipx) {
              const rules = matchingRules(this.__bipx.method, 'response', this.__bipx.url);
              if (rules.length || this.__bipxOverride != null) {
                const t = xhrEffectiveText(this);
                if (typeof t === 'string') return JSON.parse(t);
              }
            }
          } catch (_) {}
          return protoResp.get.call(this);
        },
      });
    }

    if (protoStatus && protoStatus.get) {
      Object.defineProperty(XHR.prototype, 'status', {
        configurable: true,
        get() {
          try {
            if (this.readyState === 4 && this.__bipx) {
              const c = codeOverrideFor(this.__bipx.url, this.__bipx.method);
              if (c) return c;
            }
          } catch (_) {}
          return protoStatus.get.call(this);
        },
      });
    }

    if (protoStatusText && protoStatusText.get) {
      Object.defineProperty(XHR.prototype, 'statusText', {
        configurable: true,
        get() {
          try {
            if (this.readyState === 4 && this.__bipx) {
              const c = codeOverrideFor(this.__bipx.url, this.__bipx.method);
              if (c) return statusTextFor(c) || protoStatusText.get.call(this);
            }
          } catch (_) {}
          return protoStatusText.get.call(this);
        },
      });
    }

    XHR.prototype.send = function (body) {
      const x = this;
      const b = x.__bipx;
      if (!b || !CFG.enabled) return oSend.apply(this, arguments);

      b.requestPayload = body;
      const id = b.id;
      const method0 = b.method;
      const url0 = b.url;
      const t0 = now();
      let emitted = false;
      let sendBody = body;
      let reqPatched = false;

      if (isEditableBody(body) && typeof body === 'string' && body) {
        const rr = applyRules(body, method0, 'request', url0);
        if (rr.changed) { sendBody = rr.text; reqPatched = true; }
      }

      function resHeaders() {
        const o = {};
        try {
          (x.getAllResponseHeaders() || '').split(/\r?\n/).forEach(line => {
            const i = line.indexOf(':');
            if (i > -1) {
              const k = line.slice(0, i).trim().toLowerCase();
              if (k) o[k] = line.slice(i + 1).trim();
            }
          });
        } catch (_) {}
        return o;
      }

      function resBody() {
        try {
          const rt = x.responseType;
          if (rt === '' || rt === 'text') {
            const t = xhrEffectiveText(x);
            return typeof t === 'string' ? clip(t) : null;
          }
          if (rt === 'json') {
            const t = xhrEffectiveText(x);
            if (typeof t === 'string' && t) { try { return clip(JSON.stringify(JSON.parse(t), null, 2)); } catch (_) {} }
            return x.response != null ? clip(JSON.stringify(x.response, null, 2)) : null;
          }
          if (rt === 'arraybuffer') return x.response ? '[ArrayBuffer ' + x.response.byteLength + 'B]' : null;
          if (rt === 'blob') return x.response ? '[Blob ' + x.response.size + 'B]' : null;
          if (rt === 'document') return '[Document]';
        } catch (_) {}
        return null;
      }

      function realStatus() {
        try { return protoStatus && protoStatus.get ? protoStatus.get.call(x) : x.status; } catch (_) { return x.status; }
      }
      function realStatusText() {
        try { return protoStatusText && protoStatusText.get ? protoStatusText.get.call(x) : x.statusText; } catch (_) { return x.statusText; }
      }

      function emit(phase, extra) {
        if (emitted) return;
        emitted = true;
        const status = phase === 'error' ? 'ERR' : realStatus();
        const stxt = phase === 'error' ? (extra && extra.stxt) || 'Net Error' : (realStatusText() || '');
        const code = codeOverrideFor(b.url, b.method);
        let resPatched = !!(x.__bipxOverride != null);
        try {
          const raw = xhrRawText(x);
          if (typeof raw === 'string' && xhrEffectiveText(x) !== raw) resPatched = true;
        } catch (_) {}
        const payload = Object.assign({}, captureBase(id, 'xhr', b.method, b.url, b.requestHeaders, bodyToTextSync(reqPatched ? sendBody : b.requestPayload)), {
          resH: resHeaders(),
          resB: resBody(),
          status,
          stxt,
          dur: elapsed(t0),
          patched: reqPatched || resPatched,
          overrideStatus: code || null,
        }, extra || {});
        payload.status = status;
        payload.stxt = stxt;
        capture(payload);
      }

      function dropNow(label) {
        emit('error', { status: 'ERR', stxt: label || 'Dropped', blocked: true });
        setTimeout(() => { try { x.abort(); } catch (_) {} }, 0);
      }

      if (isBlockedUrl(url0)) { dropNow('Blocked'); return; }
      if (matchBlock(url0, method0, 'request')) { dropNow('Dropped'); return; }

      const blkRes = matchBlock(url0, method0, 'response');
      if (blkRes) {
        x.addEventListener('load', () => dropNow('Dropped'), { once: true });
        x.addEventListener('error', () => emit('error'), { once: true });
        x.addEventListener('abort', () => emit('error'), { once: true });
        return oSend.call(this, sendBody);
      }

      x.addEventListener('load', () => {
        if (shouldHold('response') && !isAutoFwd(id)) {
          const decision = waitDecision(id);
          held(Object.assign({}, captureBase(id, 'xhr', b.method, b.url, b.requestHeaders, bodyToTextSync(reqPatched ? sendBody : b.requestPayload)), {
            resH: resHeaders(),
            resB: resBody(),
            status: realStatus(),
            stxt: realStatusText() || '',
            held: true,
            phase: 'response',
            patched: reqPatched,
          }));
          decision.then(dec => {
            if (dec.drop) { dropNow('Dropped'); return; }
            if (dec.resBody != null) {
              x.__bipxOverride = String(dec.resBody);
              x.__bipxPatchedRaw = null;
            }
            emit('done');
          });
        } else {
          emit('done');
        }
      }, { once: true });
      x.addEventListener('error', () => emit('error'), { once: true });
      x.addEventListener('abort', () => emit('error'), { once: true });

      if (shouldHold('request')) {
        const decision = waitDecision(id);
        held(Object.assign({}, captureBase(id, 'xhr', b.method, b.url, b.requestHeaders, bodyToTextSync(body)), {
          held: true,
          phase: 'request',
          patched: reqPatched,
        }));
        decision.then(dec => {
          if (dec.drop) { dropNow('Dropped'); return; }
          let m2 = method0;
          let u2 = url0;
          let h2 = b.requestHeaders;
          let bd = sendBody;
          if (dec.req && typeof dec.req === 'object') {
            if (dec.req.method) m2 = String(dec.req.method).toUpperCase();
            if (dec.req.url) u2 = dec.req.url;
            if (dec.req.headers && typeof dec.req.headers === 'object') h2 = dec.req.headers;
            if ('body' in dec.req) bd = dec.req.body;
            if (dec.req.method || dec.req.url || dec.req.headers) {
              const rt = x.responseType;
              let wc = false, to = 0;
              try { wc = x.withCredentials; to = x.timeout; } catch (_) {}
              try {
                oOpen.call(x, m2, u2);
                try { x.responseType = rt; } catch (_) {}
                try { x.withCredentials = wc; x.timeout = to; } catch (_) {}
                for (const k of Object.keys(h2)) { try { oSetHeader.call(x, k, h2[k]); } catch (_) {} }
              } catch (_) {}
            }
            b.method = m2;
            b.url = u2;
            b.requestHeaders = h2;
            sendBody = bd;
            reqPatched = true;
          }
          try { oSend.call(x, (m2 === 'GET' || m2 === 'HEAD') ? undefined : sendBody); }
          catch (err) { emit('error', { stxt: String((err && err.message) || err) }); }
        });
        return;
      }

      return oSend.call(this, sendBody);
    };
  }

  /* Tell the content script we are alive so it can push the config. */
  postUp({ kind: 'hello', top: IS_TOP }, true);

  // If config never arrives, keep defaults (no enforcement) but still capture.
  setTimeout(() => {
    if (!cfgSeen) postUp({ kind: 'hello', top: IS_TOP }, true);
  }, 1000);
})();
