import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

let JSDOM = null;
try {
  const spec = process.env.BIPX_JSDOM || 'jsdom';
  ({ JSDOM } = await import(spec));
} catch (_) { JSDOM = null; }

const read = p => fs.readFileSync(new URL('../extension/src/' + p, import.meta.url), 'utf8');
const shared = read('shared.js');
const optionsHtml = read('options.html');
const optionsJs = read('options.js');
const popupHtml = read('popup.html');
const popupJs = read('popup.js');

const wait = ms => new Promise(r => setTimeout(r, ms));

function makeChrome(store, tabs) {
  return {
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
        if (m.type === 'history:list') return cb({ items: store.__hist || [] });
        if (m.type === 'history:item') return cb({ item: store.__item || null });
        if (m.type === 'history:all') return cb({ items: store.__hist || [] });
        cb && cb({});
      },
      openOptionsPage() {},
    },
    tabs: {
      query(q, cb) { const r = tabs || []; if (cb) cb(r); return Promise.resolve(r); },
      create() { return Promise.resolve(); },
      sendMessage(t, m, o, cb) { if (cb) cb(); return Promise.resolve(); },
    },
  };
}

function baseStore() {
  return {
    bipx_rules: [],
    bipx_blockRules: [],
    bipx_ignored: [],
    bipx_blocked: [],
    bipx_intercept: { on: false, holdReq: true, holdRes: true },
    bipx_settings: null,
    bipx_stats: { captured: 0, blocked: 0, patched: 0, held: 0 },
  };
}

test('options page renders, saves a rule and shows history detail', { skip: JSDOM ? false : 'jsdom not installed' }, async () => {
  const dom = new JSDOM(optionsHtml, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.com/' });
  const { window } = dom;
  window.alert = () => {};
  window.confirm = () => true;

  const store = baseStore();
  store.bipx_stats = { captured: 4, blocked: 1, patched: 2, held: 0 };
  store.__hist = [{ id: 'h1', kind: 'fetch', method: 'POST', url: 'https://x.test/api', status: 200, stxt: 'OK', ts: new Date().toISOString(), dur: 4, size: 10, hasBody: true, hasResBody: true, patched: true }];
  store.__item = { id: 'h1', kind: 'fetch', method: 'POST', url: 'https://x.test/api', status: 200, stxt: 'OK', ts: new Date().toISOString(), reqH: {}, reqB: 'a', resH: {}, resB: '{"ok":true}', size: 10 };
  window.chrome = makeChrome(store);

  window.eval(shared);
  store.bipx_settings = window.BIPX.clone(window.BIPX.SETTINGS_DEFAULTS);
  window.eval(optionsJs);
  await wait(120);

  const $ = id => window.document.getElementById(id);
  assert.ok($('tab-general') && $('tab-rules') && $('tab-history'));
  assert.equal($('st-captured').textContent, '4');
  assert.equal(window.document.querySelectorAll('#history-body tr').length, 1);
  assert.equal($('in-max').value, '300');

  $('btn-add-rule').click();
  assert.ok($('m-rule').classList.contains('on'));
  $('f-url').value = '/api';
  $('f-find').value = 'a';
  $('f-replace').value = 'b';
  $('f-save').click();
  assert.equal(store.bipx_rules.length, 1);
  assert.equal(store.bipx_rules[0].find, 'a');

  [...window.document.querySelectorAll('.nav')].find(b => b.dataset.tab === 'history').click();
  assert.ok($('tab-history').classList.contains('on'));

  window.document.querySelector('#history-body .acts button').click();
  await wait(40);
  assert.ok($('m-detail').classList.contains('on'));
  assert.ok($('d-body').textContent.includes('"ok": true'));

  try { window.close(); } catch (_) {}
});

test('popup reads state and can disable the current site', { skip: JSDOM ? false : 'jsdom not installed' }, async () => {
  const dom = new JSDOM(popupHtml, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.com/' });
  const { window } = dom;
  window.alert = () => {};
  window.confirm = () => true;

  const store = baseStore();
  store.bipx_intercept = { on: true, holdReq: true, holdRes: false };
  store.bipx_stats = { captured: 2, blocked: 0, patched: 1, held: 0 };
  window.chrome = makeChrome(store, [{ id: 1, url: 'https://example.com/page' }]);

  window.eval(shared);
  store.bipx_settings = window.BIPX.clone(window.BIPX.SETTINGS_DEFAULTS);
  window.eval(popupJs);
  await wait(120);

  const $ = id => window.document.getElementById(id);
  assert.equal($('site-host').textContent, 'example.com');
  assert.equal($('icp-on').checked, true);
  assert.equal($('hold-res').checked, false);
  assert.equal($('st-captured').textContent, '2');

  const st = $('site-tog');
  st.checked = false;
  st.dispatchEvent(new window.Event('change', { bubbles: true }));
  await wait(40);
  assert.ok((store.bipx_settings.disabledSites || []).includes('example.com'));

  try { window.close(); } catch (_) {}
});
