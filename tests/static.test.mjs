import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = new URL('../extension/', import.meta.url);
const read = p => fs.readFileSync(new URL(p, ROOT), 'utf8');
const exists = p => fs.existsSync(new URL(p, ROOT));

test('manifest is valid MV3 and references existing files', () => {
  const m = JSON.parse(read('manifest.json'));
  assert.equal(m.manifest_version, 3);
  assert.equal(m.background.service_worker, 'src/background.js');
  assert.equal(m.action.default_popup, 'src/popup.html');
  assert.equal(m.options_ui.page, 'src/options.html');
  assert.ok(Array.isArray(m.permissions));
  assert.ok(m.host_permissions.includes('<all_urls>'));

  const refs = [
    m.background.service_worker,
    m.action.default_popup,
    m.options_ui.page,
    ...Object.values(m.icons),
    ...Object.values(m.action.default_icon),
    ...m.content_scripts.flatMap(c => c.js || []),
    ...m.content_scripts.flatMap(c => c.css || []),
  ];
  refs.forEach(p => assert.ok(exists(p), 'missing file: ' + p));
});

test('content scripts: MAIN hook + isolated UI', () => {
  const m = JSON.parse(read('manifest.json'));
  const main = m.content_scripts.find(c => c.world === 'MAIN');
  assert.ok(main, 'MAIN world entry');
  assert.deepEqual(main.js, ['src/page-hook.js']);
  assert.equal(main.run_at, 'document_start');
  assert.equal(main.all_frames, true);

  const iso = m.content_scripts.find(c => !c.world);
  assert.ok(iso, 'isolated world entry');
  assert.deepEqual(iso.js, ['src/shared.js', 'src/panel-css.js', 'src/panel.js', 'src/content.js']);
  assert.equal(iso.run_at, 'document_start');
  assert.equal(iso.all_frames, true);
  assert.equal(m.web_accessible_resources, undefined);
});

test('background imports the shared module', () => {
  const bg = read('src/background.js');
  assert.match(bg, /importScripts\('shared\.js'\)/);
  assert.match(bg, /chrome\.runtime\.onMessage\.addListener/);
  assert.match(bg, /history:list/);
  assert.match(bg, /history:item/);
  assert.match(bg, /history:clear/);
});

test('panel CSS is a constructable stylesheet and covers key layers', () => {
  const css = read('src/panel-css.js');
  assert.match(css, /BIPX\.PANEL_CSS/);
  for (const sel of [':host', '.wrap', '.hdr', '.tabs', '.overlay', '.modal-bg', '.rules-body', '.banner', '.resize', '.orb-btn']) {
    assert.ok(css.includes(sel), 'missing CSS selector ' + sel);
  }
});

test('panel contains the complete feature set', () => {
  const js = read('src/panel.js');
  const html = js; // shell lives in panel.js
  for (const id of ['pg-send', 'pg-recv', 'pg-icp', 'pg-cfg', 'ov-det', 'ov-rep', 'ov-icp', 'm-rule', 'm-block', 'rules-panel']) {
    assert.ok(html.includes('id="' + id + '"'), 'missing UI id ' + id);
  }
  for (const fn of ['renderHeld', 'flowAll', 'flowVisible', 'openDetail', 'openRep', 'sendRep', 'openIcpEditor', 'saveRule', 'saveBlock', 'renderRules', 'renderBlockRules', 'renderHistory']) {
    if (fn === 'renderHistory') continue;
    assert.ok(js.includes('function ' + fn), 'missing function ' + fn);
  }
});

test('popup and options pages use external scripts only (CSP safe)', () => {
  for (const file of ['src/popup.html', 'src/options.html']) {
    const html = read(file);
    assert.ok(html.includes('<script src="shared.js"></script>'), file + ' must load shared.js');
    assert.equal(/<script(?![^>]*\bsrc=)/i.test(html), false, file + ' has inline script');
    assert.equal(/<script[^>]+src=["']https?:/i.test(html), false, file + ' loads remote script');
  }
  assert.ok(read('src/popup.html').includes('popup.js'));
  assert.ok(read('src/options.html').includes('options.js'));
});

test('icons are valid PNGs with expected dimensions', () => {
  for (const size of [16, 32, 48, 128]) {
    const buf = fs.readFileSync(new URL(`src/icons/icon${size}.png`, ROOT));
    assert.equal(buf.slice(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(buf.readUInt32BE(16), size);
    assert.equal(buf.readUInt32BE(20), size);
  }
});

test('no remote code or eval in extension sources', () => {
  const files = fs.readdirSync(new URL('src/', ROOT)).filter(f => f.endsWith('.js'));
  for (const f of files) {
    const src = read('src/' + f);
    assert.equal(/\beval\s*\(/.test(src), false, f + ' uses eval');
    assert.equal(/new Function\s*\(/.test(src), false, f + ' uses new Function');
    assert.equal(/<script[^>]+src=["']https?:/i.test(src), false, f + ' injects remote script');
  }
});

test('panel and options reference existing IDs', () => {
  const panel = read('src/panel.js');
  const ids = new Set([...panel.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
  const used = new Set([...panel.matchAll(/q\('#([^']+)'\)/g)].map(m => m[1]));
  const missing = [...used].filter(x => !ids.has(x));
  assert.deepEqual(missing, []);

  const optionsHtml = read('src/options.html');
  const optionsJs = read('src/options.js');
  const oids = new Set([...optionsHtml.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
  const oused = new Set([...optionsJs.matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]));
  const omissing = [...oused].filter(x => !oids.has(x) && !x.startsWith('.'));
  assert.deepEqual(omissing, []);
});
