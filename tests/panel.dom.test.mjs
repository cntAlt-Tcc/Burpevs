import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

let JSDOM = null;
try {
  const spec = process.env.BIPX_JSDOM || 'jsdom';
  ({ JSDOM } = await import(spec));
} catch (_) { JSDOM = null; }

const shared = fs.readFileSync(new URL('../extension/src/shared.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../extension/src/panel-css.js', import.meta.url), 'utf8');
const panel = fs.readFileSync(new URL('../extension/src/panel.js', import.meta.url), 'utf8');

test('panel mounts in Shadow DOM and the main interactions work', { skip: JSDOM ? false : 'jsdom not installed (npm i -D jsdom)' }, async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="host"></div></body></html>', {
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
    bipx_stats: { captured: 3, blocked: 1, patched: 2, held: 0 },
  };
  let fullItem = null;

  window.chrome = {
    storage: {
      local: {
        get(keys, cb) {
          let out = {};
          if (keys == null) out = Object.assign({}, store);
          else if (typeof keys === 'string') { if (keys in store) out[keys] = store[keys]; }
          else if (Array.isArray(keys)) keys.forEach(k => { if (k in store) out[k] = store[k]; });
          else Object.keys(keys).forEach(k => { out[k] = (k in store) ? store[k] : keys[k]; });
          cb(out);
        },
        set(obj, cb) { Object.assign(store, obj); cb && cb(); },
        remove(keys, cb) { (Array.isArray(keys) ? keys : [keys]).forEach(k => { delete store[k]; }); cb && cb(); },
      },
      onChanged: { addListener() {}, removeListener() {} },
    },
    runtime: {
      lastError: undefined,
      sendMessage(msg, cb) {
        if (msg.type === 'history:list') return cb({ items: [] });
        if (msg.type === 'history:item') return cb({ item: fullItem });
        if (msg.type === 'history:all') return cb({ items: [] });
        cb && cb({});
      },
    },
  };

  window.eval(shared);
  store.bipx_settings = window.BIPX.clone(window.BIPX.SETTINGS_DEFAULTS);
  window.eval(css);
  window.eval(panel);

  const host = window.document.getElementById('host');
  const shadow = host.attachShadow({ mode: 'open' });
  const sent = [];
  let frame = { x: 14, y: 14, w: 520, h: 680, min: 0, hidden: false };

  window.BIPX.Panel.mount({
    host,
    shadow,
    setFrame(f) { frame = Object.assign({}, frame, f); window.BIPX.Panel.onFrame(frame); return frame; },
    sendDown(m) { sent.push(m); },
    badge() {},
    openOptions() {},
  });

  const wait = ms => new Promise(r => setTimeout(r, ms));
  await wait(80);

  const q = sel => shadow.querySelector(sel);
  const click = el => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, composed: true }));

  assert.ok(q('#hdr'), 'header rendered');
  assert.equal(shadow.querySelectorAll('.tab').length, 4);
  assert.ok(q('#pg-send') && q('#pg-recv') && q('#pg-icp') && q('#pg-cfg'));
  assert.ok(q('#rules-panel'));
  assert.equal(q('#st-captured').textContent, '3');

  click(q('[data-tab="recv"]'));
  assert.ok(q('#pg-recv').classList.contains('on'));
  click(q('[data-tab="cfg"]'));
  assert.ok(q('#pg-cfg').classList.contains('on'));

  click(q('#tog-capture'));
  assert.equal(store.bipx_settings.capture, false, 'capture setting persisted');

  click(q('[data-tab="recv"]'));
  click(q('#rules-add'));
  assert.ok(q('#m-rule').classList.contains('on'), 'rule modal opens');
  q('#mr-url').value = '/api';
  q('#mr-find').value = '"ok":false';
  q('#mr-replace').value = '"ok":true';
  click(q('#mr-save'));
  assert.equal(store.bipx_rules.length, 1);
  assert.equal(store.bipx_rules[0].find, '"ok":false');
  assert.ok(!q('#m-rule').classList.contains('on'));

  const item = {
    id: 'i1', kind: 'fetch', method: 'POST', url: 'https://example.com/api',
    status: 200, stxt: 'OK', ts: new Date().toISOString(), dur: 5,
    reqH: { 'x-a': '1' }, reqB: 'req-body',
    resH: { 'content-type': 'application/json' }, resB: '{"ok":true}',
    patched: true, size: 8,
  };
  fullItem = item;
  window.BIPX.Panel.onCapture(item);
  await wait(30);
  const rows = shadow.querySelectorAll('#list-send .row');
  assert.equal(rows.length, 1);
  click(rows[0]);
  await wait(30);
  assert.ok(q('#ov-det').classList.contains('on'));
  assert.ok(q('#det-body').textContent.includes('req-body'));
  assert.ok(q('#det-body').textContent.includes('"ok": true'));
  click(q('#det-back'));

  window.BIPX.Panel.onHeld({
    id: 'h1', phase: 'request', kind: 'fetch', method: 'POST',
    url: 'https://example.com/api', reqH: {}, reqB: 'x', status: null,
    ts: new Date().toISOString(),
  });
  click(q('[data-tab="icp"]'));
  assert.equal(shadow.querySelectorAll('#held-list .held-row').length, 1);
  const flowBtn = [...shadow.querySelectorAll('#held-list .tiny')].find(b => b.textContent === 'Soltar');
  click(flowBtn);
  assert.ok(sent.some(m => m.__BIPX_DECISION__ && m.id === 'h1' && m.drop === false));
  assert.equal(shadow.querySelectorAll('#held-list .held-row').length, 0);

  click(q('[data-tab="send"]'));
  click(shadow.querySelectorAll('#list-send .row')[0]);
  await wait(20);
  click(q('#det-rep'));
  assert.ok(q('#ov-rep').classList.contains('on'));
  assert.equal(q('#rp-url').value, 'https://example.com/api');
  click(q('#rp-send'));
  assert.ok(sent.some(m => m.__BIPX_REPEATER__));

  click(q('[data-act="orb"]'));
  assert.equal(frame.min, 2);
  assert.ok(q('#wrap').classList.contains('min2'));
  click(q('#orb-btn'));
  assert.equal(frame.min, 0);

  try { window.close(); } catch (_) {}
});
