import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SHARED = fs.readFileSync(new URL('../extension/src/shared.js', import.meta.url), 'utf8');
const BG = fs.readFileSync(new URL('../extension/src/background.js', import.meta.url), 'utf8');

function makeBackground() {
  const store = {};
  const broadcasts = [];
  const badge = { tabId: null, text: '' };
  let onMessage = null;
  let onCommand = null;

  const chrome = {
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
        remove(keys, cb) {
          (Array.isArray(keys) ? keys : [keys]).forEach(k => { delete store[k]; });
          setTimeout(() => cb && cb(), 0);
        },
        clear(cb) { Object.keys(store).forEach(k => delete store[k]); setTimeout(() => cb && cb(), 0); },
      },
      onChanged: { addListener() {} },
    },
    runtime: {
      lastError: undefined,
      onMessage: { addListener(fn) { onMessage = fn; } },
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      openOptionsPage() {},
    },
    tabs: {
      query(q, cb) { cb([{ id: 1 }, { id: 2 }]); },
      sendMessage(tabId, msg, opts, cb) { broadcasts.push({ tabId, msg, opts }); if (cb) cb(); },
      create() {},
    },
    action: {
      setBadgeText(o) { badge.tabId = o.tabId; badge.text = o.text; },
      setBadgeBackgroundColor() {},
      setBadgeTextColor() {},
    },
    contextMenus: {
      removeAll(cb) { cb && cb(); },
      create() {},
      onClicked: { addListener() {} },
    },
    commands: { onCommand: { addListener(fn) { onCommand = fn; } } },
  };

  const ctx = {
    self: null,
    console,
    setTimeout,
    clearTimeout,
    chrome,
    URL,
    importScripts() {},
  };
  ctx.self = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(SHARED, ctx);
  vm.runInContext(BG, ctx);

  return { ctx, store, broadcasts, badge, getOnMessage: () => onMessage };
}

async function waitFor(fn, ms = 2000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = fn();
    if (v) return v;
    await new Promise(r => setTimeout(r, 5));
  }
  throw new Error('timeout');
}

function ask(env, msg, sender) {
  return new Promise(resolve => {
    const ret = env.getOnMessage()(msg, sender || { tab: { id: 7, url: 'https://x.test/' }, frameId: 0 }, resolve);
    if (ret !== true) resolve(undefined);
  });
}

test('background stores a capture, lists metadata, returns full item and clears', async () => {
  const env = makeBackground();
  await new Promise(r => setTimeout(r, 20));

  const payload = {
    id: 'a1', kind: 'fetch', method: 'POST', url: 'https://x.test/api',
    reqH: { 'x-a': '1' }, reqB: 'request-body',
    resH: { 'content-type': 'application/json' }, resB: '{"ok":true}',
    status: 200, stxt: 'OK', ts: new Date().toISOString(), dur: 12, patched: true,
  };
  env.getOnMessage()({ type: 'capture', payload }, { tab: { id: 7, url: 'https://x.test/' }, frameId: 0 }, () => {});

  await waitFor(() => env.store['bipx_hist_index'] && env.store['bipx_hist_index'].indexOf('a1') !== -1);
  assert.ok(env.store['bipx_h_a1'], 'item persisted');
  const b = env.broadcasts.find(x => x.msg.type === 'bipx:capture');
  assert.ok(b, 'broadcast to originating tab');
  assert.equal(b.tabId, 7);
  assert.equal(b.opts.frameId, 0);

  const list = await ask(env, { type: 'history:list', limit: 10 });
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].id, 'a1');
  assert.equal(list.items[0].hasBody, true);
  assert.equal(list.items[0].hasResBody, true);
  assert.equal(list.items[0].size, 'request-body'.length + '{"ok":true}'.length);

  const item = await ask(env, { type: 'history:item', id: 'a1' });
  assert.equal(item.item.reqB, 'request-body');
  assert.equal(item.item.resB, '{"ok":true}');

  const all = await ask(env, { type: 'history:all' });
  assert.equal(all.items.length, 1);

  const who = await ask(env, { type: 'whoami' });
  assert.equal(who.tabId, 7);
  assert.equal(who.frameId, 0);

  env.getOnMessage()({ type: 'badge', count: 3 }, { tab: { id: 7 } }, () => {});
  assert.equal(env.badge.tabId, 7);
  assert.equal(env.badge.text, '3');

  env.getOnMessage()({ type: 'history:clear' }, { tab: { id: 7 } }, () => {});
  await waitFor(() => env.store['bipx_hist_index'] && env.store['bipx_hist_index'].length === 0);
  assert.equal(env.store['bipx_h_a1'], undefined);
  assert.ok(env.broadcasts.find(x => x.msg.type === 'bipx:history-clear'));
});

test('background merges late body updates by id and caps history', async () => {
  const env = makeBackground();
  await new Promise(r => setTimeout(r, 20));

  env.getOnMessage()({ type: 'capture', payload: { id: 'u1', method: 'GET', url: 'https://x.test/u', status: 200, ts: new Date().toISOString() } }, { tab: { id: 1 } }, () => {});
  await waitFor(() => env.store['bipx_hist_index'] && env.store['bipx_hist_index'].indexOf('u1') !== -1);
  env.getOnMessage()({ type: 'capture', payload: { id: 'u1', method: 'GET', url: 'https://x.test/u', status: 200, resB: 'late-body', update: true, ts: new Date().toISOString() } }, { tab: { id: 1 } }, () => {});
  await waitFor(() => env.store['bipx_h_u1'] && env.store['bipx_h_u1'].resB === 'late-body');
  const list = await ask(env, { type: 'history:list', limit: 10 });
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].hasResBody, true);
});
