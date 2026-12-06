import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = fs.readFileSync(new URL('../extension/src/shared.js', import.meta.url), 'utf8');
const ctx = { self: null, console, URL };
ctx.self = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(SRC, ctx);
const BIPX = ctx.BIPX;

test('mergeState fills defaults and deep-merges settings', () => {
  const st = BIPX.mergeState({
    bipx_settings: { filterGet: true, theme: { accent: '#ff0000' }, panel: { x: 30 } },
    bipx_rules: [{ find: 'a' }],
    bipx_stats: { captured: 5 },
  });
  assert.equal(st.settings.filterGet, true);
  assert.equal(st.settings.theme.accent, '#ff0000');
  assert.equal(st.settings.theme.text, BIPX.THEME_DEFAULTS.text);
  assert.equal(st.settings.panel.x, 30);
  assert.equal(st.settings.panel.w, BIPX.SETTINGS_DEFAULTS.panel.w);
  assert.equal(st.rules.length, 1);
  assert.equal(st.stats.captured, 5);
});

test('hostMatches supports exact, wildcard and subdomains', () => {
  assert.equal(BIPX.hostMatches('example.com', 'example.com'), true);
  assert.equal(BIPX.hostMatches('example.com', 'api.example.com'), true);
  assert.equal(BIPX.hostMatches('*.example.com', 'a.b.example.com'), true);
  assert.equal(BIPX.hostMatches('*.example.com', 'example.com'), true);
  assert.equal(BIPX.hostMatches('example.com', 'notexample.com'), false);
  assert.equal(BIPX.hostMatches('*.example.com', 'example.org'), false);
  assert.equal(BIPX.hostMatches('a*.example.com', 'api.example.com'), true);
});

test('siteDisabled uses the host list', () => {
  const settings = { disabledSites: ['*.bank.com', 'example.org'] };
  assert.equal(BIPX.siteDisabled(settings, 'https://api.bank.com/x'), true);
  assert.equal(BIPX.siteDisabled(settings, 'https://example.org/x'), true);
  assert.equal(BIPX.siteDisabled(settings, 'https://example.com/x'), false);
});

test('isSend understands metadata hasBody and real bodies', () => {
  assert.equal(BIPX.isSend({ method: 'POST' }), true);
  assert.equal(BIPX.isSend({ method: 'GET', reqB: 'x' }), true);
  assert.equal(BIPX.isSend({ method: 'GET', reqB: '' }), false);
  assert.equal(BIPX.isSend({ method: 'GET', hasBody: true }), true);
  assert.equal(BIPX.isSend({ method: 'GET', hasBody: false }), false);
});

test('statusClass, bytes, trunc and pretty behave', () => {
  assert.equal(BIPX.statusClass(200), 'st-ok');
  assert.equal(BIPX.statusClass(302), 'st-warn');
  assert.equal(BIPX.statusClass(500), 'st-err');
  assert.equal(BIPX.statusClass('ERR'), 'st-err');
  assert.equal(BIPX.bytes(1024), '1.0 KB');
  assert.equal(BIPX.trunc('abcdef', 3), 'abc\n…[truncado]');
  assert.equal(BIPX.pretty('{"a":1}'), '{\n  "a": 1\n}');
});

test('toStorage maps all state keys', () => {
  const st = BIPX.defaultState();
  const out = BIPX.toStorage(st);
  Object.values(BIPX.KEYS).forEach(k => assert.ok(k in out, 'missing ' + k));
});
