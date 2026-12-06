import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

let JSDOM = null;
try {
  const spec = process.env.BIPX_JSDOM || 'jsdom';
  ({ JSDOM } = await import(spec));
} catch (_) { JSDOM = null; }

const read = p => fs.readFileSync(new URL('../extension/src/' + p, import.meta.url), 'utf8');

test('content script mounts the panel, syncs config, relays captures and reattaches', { skip: JSDOM ? false : 'jsdom not installed' }, async () => {
  const dom = new JSDOM('<!doctype html><html><head></head><body><p>site</p></body></html>', {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'https://example.com/page',
  });
  const { window } = dom;
  window.confirm = () => true;
  window.alert = () => {};

  const store = {
    bipx_rules: [],
    bipx_blockRules: [],
    bipx_ignored: [],
    bipx_blocked: [],
    bipx_intercept: { on: false, holdReq: true, holdRes: true },
    bipx_settings: null,
    bipx_stats: { captured: 0, blocked: 0, patched: 0, held: 0 },
  };
  const sent = [];
  let onMessage = null;

  window.chrome = {
    storage: {
      local: {
        get(keys, cb) {
          let out = {};
          if (keys == null) out = Object.assign({}, store);
          else if (typeof keys === 'string') { if (keys in store) out[keys] = store[keys]; }
          else if (Array.isArray(keys)) keys.forEach(k => { if (k in store) out[k] = store[k]; });
          else Object.keys(keys).forEach(k => { out[k] = (k in store) ? store[k] : keys[k]; });
          setTimeout(() => cb(out), 0);
        },
        set(obj, cb) { Object.assign(store, obj); setTimeout(() => cb && cb(), 0); },
        remove(keys, cb) { setTimeout(() => cb && cb(), 0); },
        clear(cb) { Object.keys(store).forEach(k => { delete store[k]; }); setTimeout(() => cb && cb(), 0); },
      },
      onChanged: { addListener() {}, removeListener() {} },
    },
    runtime: {
      lastError: undefined,
      sendMessage(m, cb) {
        sent.push(m);
        if (m.type === 'history:list') return cb && cb({ items: [] });
        if (m.type === 'history:item') return cb && cb({ item: null });
        cb && cb && cb({});
      },
      onMessage: { addListener(fn) { onMessage = fn; } },
      openOptionsPage() {},
    },
    tabs: { sendMessage() {}, query(q, cb) { cb && cb([]); } },
  };

  const down = [];
  window.addEventListener('message', e => {
    if (e.data && e.data.__BIPX_CFG__) down.push(e.data.cfg);
  });

  window.eval(read('shared.js'));
  store.bipx_settings = window.BIPX.clone(window.BIPX.SETTINGS_DEFAULTS);
  window.eval(read('panel-css.js'));
  window.eval(read('panel.js'));
  window.eval(read('content.js'));

  const wait = ms => new Promise(r => setTimeout(r, ms));
  await wait(220);

  const host = window.document.getElementById('bipx-root');
  assert.ok(host, 'content mounted #bipx-root');
  assert.equal(host.parentNode, window.document.documentElement);
  assert.ok(host.shadowRoot && host.shadowRoot.querySelector('#hdr'), 'panel rendered');
  assert.ok(down.length > 0, 'config posted to the page hook');
  assert.equal(down[0].enabled, true);
  assert.ok(Array.isArray(down[0].rules));

  window.postMessage({
    __BIPX__: true,
    dir: 'up',
    payload: {
      kind: 'fetch', id: 'c1', method: 'POST', url: 'https://example.com/api',
      reqH: {}, reqB: 'a', resH: {}, resB: 'b', status: 200, stxt: 'OK',
      ts: new Date().toISOString(),
    },
  }, '*');
  await wait(100);
  assert.ok(sent.some(m => m.type === 'capture' && m.payload && m.payload.id === 'c1'));

  assert.equal(typeof onMessage, 'function');
  onMessage({
    type: 'bipx:capture',
    payload: {
      id: 'c1', kind: 'fetch', method: 'POST', url: 'https://example.com/api',
      status: 200, stxt: 'OK', ts: new Date().toISOString(),
      reqH: {}, reqB: 'a', resH: {}, resB: 'b',
      hasBody: true, hasResBody: true, size: 2, patched: false,
    },
  });
  await wait(220);
  assert.equal(host.shadowRoot.querySelectorAll('#list-send .row').length, 1);

  onMessage({ type: 'toggle-panel' });
  await wait(120);
  assert.equal(host.style.display, 'none', 'toggle hides');
  onMessage({ type: 'toggle-panel' });
  await wait(120);
  assert.notEqual(host.style.display, 'none', 'toggle shows');

  host.remove();
  await wait(1700);
  assert.equal(window.document.getElementById('bipx-root'), host);
  assert.equal(host.parentNode, window.document.documentElement, 'host reattached');

  try { window.close(); } catch (_) {}
});
