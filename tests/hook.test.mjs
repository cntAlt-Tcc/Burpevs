import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const HOOK_SRC = fs.readFileSync(new URL('../extension/src/page-hook.js', import.meta.url), 'utf8');

function makeXHRClass() {
class FakeXHR {
  constructor() {
    this.readyState = 0;
    this._status = 0;
    this._statusText = '';
    this._responseText = '';
    this._response = null;
    this.responseType = '';
    this.withCredentials = false;
    this.timeout = 0;
    this._reqHeaders = {};
    this._resHeaders = {};
    this._listeners = {};
    this._sent = false;
    this._sentBody = undefined;
  }
  open(method, url) {
    this.readyState = 1;
    this._method = method;
    this._url = url;
  }
  setRequestHeader(k, v) { this._reqHeaders[String(k).toLowerCase()] = String(v); }
  getAllResponseHeaders() {
    return Object.keys(this._resHeaders).map(k => k + ': ' + this._resHeaders[k]).join('\r\n');
  }
  addEventListener(type, fn) { (this._listeners[type] || (this._listeners[type] = [])).push(fn); }
  abort() { this._emit('abort'); }
  send(body) {
    this._sent = true;
    this._sentBody = body;
    this.readyState = 4;
    this._status = 200;
    this._statusText = 'OK';
    this._responseText = JSON.stringify({ success: false, nested: { success: false } });
    this._response = JSON.parse(this._responseText);
    this._resHeaders['content-type'] = 'application/json';
    this._emit('load');
  }
  _emit(type) { (this._listeners[type] || []).forEach(fn => fn.call(this)); }
}
Object.defineProperty(FakeXHR.prototype, 'responseText', { configurable: true, get() { return this._responseText; } });
Object.defineProperty(FakeXHR.prototype, 'response', { configurable: true, get() { return this.responseType === 'json' ? this._response : this._responseText; } });
Object.defineProperty(FakeXHR.prototype, 'status', { configurable: true, get() { return this._status; } });
Object.defineProperty(FakeXHR.prototype, 'statusText', { configurable: true, get() { return this._statusText; } });
return FakeXHR;
}

function makeEnv() {
  const listeners = [];
  const captures = [];
  const calls = [];
  const context = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    URL,
    URLSearchParams,
    Headers,
    Response,
    Request,
    FormData,
    Blob,
    File,
    TextDecoder,
    TextEncoder,
    ReadableStream,
    ArrayBuffer,
    Uint8Array,
    performance,
    top: null,
    self: null,
  };

  context.window = context;
  context.self = context;
  context.globalThis = context;
  context.top = context;
  context.location = { href: 'https://example.com/page' };
  context.addEventListener = (type, fn) => { if (type === 'message') listeners.push(fn); };
  context.removeEventListener = () => {};
  context.postMessage = data => {
    if (data && data.dir === 'up' && data.payload) captures.push(data.payload);
    for (const fn of listeners.slice()) {
      try { fn({ data, origin: 'https://example.com' }); } catch (_) {}
    }
  };
  context.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);
    calls.push({ url, init: init || {} });
    const body = JSON.stringify({ success: false, nested: { success: false }, n: 1 });
    return Promise.resolve(new Response(body, {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json', 'x-server': 'yes' },
    }));
  };
  context.XMLHttpRequest = makeXHRClass();

  vm.createContext(context);
  vm.runInContext(HOOK_SRC, context, { filename: 'page-hook.js' });

  function sendDown(msg) {
    context.postMessage(Object.assign({ dir: 'down' }, msg));
  }
  function setCfg(cfg) {
    sendDown({
      __BIPX_CFG__: true,
      cfg: Object.assign({
        enabled: true,
        capture: true,
        rules: [],
        blockRules: [],
        ignored: [],
        blocked: [],
        intercept: { on: false, holdReq: true, holdRes: true },
      }, cfg),
    });
  }
  return { context, captures, calls, sendDown, setCfg };
}

async function waitFor(fn, ms = 1500) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const v = fn();
    if (v) return v;
    await new Promise(r => setTimeout(r, 5));
  }
  throw new Error('waitFor timeout');
}

function rule(over) {
  return Object.assign({
    enabled: true, mode: 'text', url: '', find: '', replace: '',
    phase: 'response', applyGet: true, applyPost: true, deepSearch: false,
  }, over);
}

test('captures a basic fetch request/response and late body', async () => {
  const env = makeEnv();
  env.setCfg({});
  const res = await env.context.fetch('https://example.com/api?x=1', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test': '1' },
    body: '{"hello":1}',
  });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), JSON.stringify({ success: false, nested: { success: false }, n: 1 }));

  const cap = env.captures.find(c => c.kind === 'fetch' && c.id && !c.held);
  assert.ok(cap, 'capture emitted');
  assert.equal(cap.method, 'POST');
  assert.equal(cap.url, 'https://example.com/api?x=1');
  assert.equal(cap.reqB, '{"hello":1}');
  assert.equal(cap.reqH['x-test'], '1');
  assert.equal(cap.status, 200);

  const update = await waitFor(() => env.captures.find(c => c.kind === 'fetch' && c.update && c.resB));
  assert.match(update.resB, /"success":false/);
});

test('text substitution rewrites the response the site receives', async () => {
  const env = makeEnv();
  env.setCfg({ rules: [rule({ find: '"success":false', replace: '"success":true' })] });
  const res = await env.context.fetch('https://example.com/api');
  const text = await res.text();
  assert.match(text, /"success":true/);
  const cap = env.captures.find(c => c.kind === 'fetch' && c.resB && !c.update);
  assert.ok(cap);
  assert.equal(cap.patched, true);
});

test('var rule replaces nested keys with deep search', async () => {
  const env = makeEnv();
  env.setCfg({ rules: [rule({ mode: 'var', find: 'success', replace: 'true', deepSearch: true })] });
  const res = await env.context.fetch('https://example.com/api');
  const parsed = JSON.parse(await res.text());
  assert.equal(parsed.success, true);
  assert.equal(parsed.nested.success, true);
});

test('regex rule rewrites text', async () => {
  const env = makeEnv();
  env.setCfg({ rules: [rule({ mode: 'regex', find: '"n"\\s*:\\s*1', replace: '"n": 99' })] });
  const res = await env.context.fetch('https://example.com/api');
  const parsed = JSON.parse(await res.text());
  assert.equal(parsed.n, 99);
});

test('status-code rule changes the status the site sees', async () => {
  const env = makeEnv();
  env.setCfg({ rules: [rule({ mode: 'code', url: '/api', replace: '418' })] });
  const res = await env.context.fetch('https://example.com/api');
  assert.equal(res.status, 418);
  const cap = env.captures.find(c => c.kind === 'fetch' && !c.update);
  assert.equal(cap.status, 200);
  assert.equal(cap.overrideStatus, 418);
});

test('request-phase rule rewrites the outgoing body', async () => {
  const env = makeEnv();
  env.setCfg({ rules: [rule({ phase: 'request', find: 'old', replace: 'new' })] });
  await env.context.fetch('https://example.com/api', { method: 'POST', body: 'old' });
  const call = env.calls.find(c => c.url === 'https://example.com/api');
  assert.equal(call.init.body, 'new');
  const cap = env.captures.find(c => c.kind === 'fetch' && c.reqB === 'new' && !c.update);
  assert.ok(cap);
  assert.equal(cap.patched, true);
});

test('hold request: edit then forward, response is auto-forwarded', async () => {
  const env = makeEnv();
  env.setCfg({ intercept: { on: true, holdReq: true, holdRes: true } });
  const p = env.context.fetch('https://example.com/api', {
    method: 'POST',
    headers: { 'x-old': '1' },
    body: 'original',
  });
  const held = await waitFor(() => env.captures.find(c => c.held && c.phase === 'request'));
  env.sendDown({
    __BIPX_DECISION__: true,
    id: held.id,
    drop: false,
    req: { method: 'POST', headers: { 'x-new': '2' }, body: 'edited' },
  });
  const res = await p;
  assert.equal(res.status, 200);
  const call = env.calls.find(c => c.url === 'https://example.com/api');
  assert.equal(call.init.body, 'edited');
  assert.equal(call.init.headers['x-new'], '2');
  assert.equal(env.captures.filter(c => c.held && c.phase === 'response').length, 0, 'auto-forward skips response hold');
});

test('drop request rejects the fetch', async () => {
  const env = makeEnv();
  env.setCfg({ intercept: { on: true, holdReq: true, holdRes: false } });
  const p = env.context.fetch('https://example.com/api');
  const held = await waitFor(() => env.captures.find(c => c.held && c.phase === 'request'));
  env.sendDown({ __BIPX_DECISION__: true, id: held.id, drop: true });
  await assert.rejects(p, /Failed to fetch/);
  assert.ok(env.captures.find(c => c.kind === 'fetch' && c.blocked));
});

test('hold response: edit body before the site sees it', async () => {
  const env = makeEnv();
  env.setCfg({ intercept: { on: true, holdReq: false, holdRes: true } });
  const p = env.context.fetch('https://example.com/api');
  const held = await waitFor(() => env.captures.find(c => c.held && c.phase === 'response'));
  env.sendDown({ __BIPX_DECISION__: true, id: held.id, drop: false, resBody: 'edited-body' });
  const res = await p;
  assert.equal(await res.text(), 'edited-body');
  assert.ok(env.captures.find(c => c.kind === 'fetch' && c.resB === 'edited-body'));
});

test('automatic block rule drops the request', async () => {
  const env = makeEnv();
  env.setCfg({
    intercept: { on: true, holdReq: false, holdRes: false },
    blockRules: [{ url: '/blocked', method: 'ANY', phase: 'request', enabled: true }],
  });
  await assert.rejects(env.context.fetch('https://example.com/blocked'), /Failed to fetch/);
  assert.ok(env.captures.find(c => c.kind === 'fetch' && c.blocked));
});

test('ignored URL is not captured but still works', async () => {
  const env = makeEnv();
  env.setCfg({ ignored: ['https://example.com/quiet'] });
  const res = await env.context.fetch('https://example.com/quiet');
  assert.equal(res.status, 200);
  assert.equal(env.captures.filter(c => c.url === 'https://example.com/quiet').length, 0);
});

test('paused capture does not emit history captures', async () => {
  const env = makeEnv();
  env.setCfg({ capture: false });
  await env.context.fetch('https://example.com/api');
  assert.equal(env.captures.filter(c => c.kind === 'fetch').length, 0);
});

test('repeater sends the request and returns status/headers/body', async () => {
  const env = makeEnv();
  env.setCfg({});
  env.sendDown({
    __BIPX_REPEATER__: true,
    id: 'r1',
    method: 'POST',
    url: 'https://example.com/rep',
    headers: { 'x-rep': '1' },
    body: 'ping',
  });
  const result = await waitFor(() => env.captures.find(c => c.kind === 'repeater-result'));
  assert.equal(result.ok, true);
  assert.equal(result.status, 200);
  assert.equal(result.headers['x-server'], 'yes');
  const call = env.calls.find(c => c.url === 'https://example.com/rep');
  assert.equal(call.init.body, 'ping');
  assert.equal(call.init.headers['x-rep'], '1');
  assert.ok(env.captures.find(c => c.kind === 'repeater'));
});

test('XHR: capture, response substitution and status override', async () => {
  const env = makeEnv();
  env.setCfg({ rules: [rule({ find: '"success":false', replace: '"success":true' })] });
  const xhr = new env.context.XMLHttpRequest();
  xhr.open('GET', '/api');
  xhr.send();
  assert.match(xhr.responseText, /"success":true/);
  const cap = env.captures.find(c => c.kind === 'xhr' && c.id && !c.held);
  assert.ok(cap);
  assert.equal(cap.status, 200);
  assert.match(cap.resB, /"success":true/);
  assert.equal(cap.patched, true);

  env.setCfg({ rules: [rule({ mode: 'code', url: '/api', replace: '503' })] });
  const x2 = new env.context.XMLHttpRequest();
  x2.open('GET', '/api');
  x2.send();
  assert.equal(x2.status, 503);
  assert.equal(x2.statusText, 'Service Unavailable');
});

test('XHR: hold request defers send until edited', async () => {
  const env = makeEnv();
  env.setCfg({ intercept: { on: true, holdReq: true, holdRes: false } });
  const xhr = new env.context.XMLHttpRequest();
  xhr.open('POST', '/api');
  xhr.send('original');
  assert.equal(xhr._sent, false, 'send deferred');
  const held = await waitFor(() => env.captures.find(c => c.held && c.phase === 'request'));
  env.sendDown({
    __BIPX_DECISION__: true,
    id: held.id,
    drop: false,
    req: { method: 'POST', headers: { 'x-edit': '1' }, body: 'edited' },
  });
  await waitFor(() => xhr._sent);
  assert.equal(xhr._sentBody, 'edited');
});
