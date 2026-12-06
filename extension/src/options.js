(function () {
  'use strict';
  const BIPX = window.BIPX;
  const KEYS = BIPX.KEYS;

  let state = null;
  let history = [];
  let hQuery = '';
  let ruleEdit = null;
  let blockEdit = null;
  let ruleMode = 'text';

  const $ = id => document.getElementById(id);
  const $$ = sel => Array.prototype.slice.call(document.querySelectorAll(sel));

  /* ── helpers ─────────────────────────────────────────────── */

  function toast(msg, type) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast on ' + (type || '');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.className = 'toast ' + (type || ''); }, 2600);
  }

  function sendMsg(msg, cb) {
    try {
      chrome.runtime.sendMessage(msg, res => {
        const err = chrome.runtime.lastError;
        cb && cb(err ? null : res);
      });
    } catch (_) { cb && cb(null); }
  }

  function download(name, text, mime) {
    try {
      const blob = new Blob([text], { type: (mime || 'application/json') + ';charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { try { a.remove(); URL.revokeObjectURL(url); } catch (_) {} }, 1500);
    } catch (_) { toast('Falha ao exportar', 'err'); }
  }

  function copy(text, label) {
    const s = text == null ? '' : String(text);
    const done = () => toast((label ? label + ' ' : '') + 'copiado', 'ok');
    try {
      navigator.clipboard.writeText(s).then(done).catch(() => fallbackCopy(s, done));
      return;
    } catch (_) {}
    fallbackCopy(s, done);
  }

  function fallbackCopy(s, done) {
    try {
      const ta = document.createElement('textarea');
      ta.value = s;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      if (ok) done(); else toast('Não foi possível copiar', 'err');
    } catch (_) { toast('Não foi possível copiar', 'err'); }
  }

  function td(text, cls) {
    const c = document.createElement('td');
    if (cls) c.className = cls;
    if (text != null) c.textContent = String(text);
    return c;
  }

  function empty(text) {
    const d = document.createElement('div');
    d.className = 'empty';
    d.textContent = text;
    return d;
  }

  function toggle(checked, onChange) {
    const l = document.createElement('label');
    l.className = 'tog';
    const i = document.createElement('input');
    i.type = 'checkbox';
    i.checked = !!checked;
    const s = document.createElement('span');
    s.className = 'sl';
    l.appendChild(i);
    l.appendChild(s);
    i.addEventListener('change', () => onChange(i.checked));
    return l;
  }

  function smallBtn(label, title, fn, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn icon ' + (cls || '');
    b.title = title || '';
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }

  function saveSettings(patch) {
    state.settings = Object.assign({}, state.settings, patch);
    BIPX.saveState({ [KEYS.settings]: state.settings });
  }
  function saveRules() { BIPX.saveState({ [KEYS.rules]: state.rules }); }
  function saveBlocks() { BIPX.saveState({ [KEYS.blockRules]: state.blockRules }); }

  function applyThemeVars() {
    const t = state.settings.theme;
    const map = {
      '--accent': t.accent, '--dim': t.dim, '--bg': t.bg, '--sf': t.surface,
      '--ra': t.raised, '--bd': t.border, '--bd2': t.border2, '--tx': t.text,
      '--sub': t.sub, '--danger': t.danger, '--warn': t.warn, '--ok': t.ok,
    };
    Object.keys(map).forEach(k => { try { document.documentElement.style.setProperty(k, map[k]); } catch (_) {} });
  }

  /* ── general ─────────────────────────────────────────────── */

  function renderGeneral() {
    const s = state.settings;
    $('tog-capture').checked = s.capture !== false;
    $('tog-filter').checked = !!s.filterGet;
    $('in-max').value = String(s.maxHistory || 300);
    $('wp-url').value = (s.wallpaper && s.wallpaper.url) || '';
    $('wp-op').value = String((s.wallpaper && s.wallpaper.opacity) != null ? s.wallpaper.opacity : 0.1);
    $('wp-br').value = String((s.wallpaper && s.wallpaper.brightness) != null ? s.wallpaper.brightness : 1);
    $('wp-op-v').textContent = Number($('wp-op').value).toFixed(2);
    $('wp-br-v').textContent = Number($('wp-br').value).toFixed(2);
    renderSites();
    renderTheme();
  }

  function renderSites() {
    const box = $('sites-list');
    box.textContent = '';
    const list = state.settings.disabledSites || [];
    if (!list.length) {
      const c = document.createElement('span');
      c.className = 'chip empty';
      c.textContent = 'nenhum site desativado';
      box.appendChild(c);
      return;
    }
    list.forEach(p => {
      const c = document.createElement('span');
      c.className = 'chip';
      const s = document.createElement('span');
      s.textContent = p;
      const b = document.createElement('button');
      b.type = 'button';
      b.title = 'Remover';
      b.textContent = '✕';
      b.addEventListener('click', () => {
        state.settings.disabledSites = list.filter(x => x !== p);
        saveSettings({ disabledSites: state.settings.disabledSites });
        renderSites();
      });
      c.appendChild(s);
      c.appendChild(b);
      box.appendChild(c);
    });
  }

  function renderTheme() {
    const box = $('theme-grid');
    box.textContent = '';
    const theme = state.settings.theme;
    const labels = {
      accent: 'Accent', dim: 'Accent dim', bg: 'Fundo', surface: 'Surface',
      raised: 'Raised', border: 'Border', border2: 'Border 2', text: 'Texto', sub: 'Muted',
    };
    const save = BIPX.debounce(() => {
      BIPX.saveState({ [KEYS.settings]: state.settings });
      applyThemeVars();
    }, 250);
    Object.keys(labels).forEach(k => {
      const item = document.createElement('label');
      item.className = 'color-item';
      const span = document.createElement('span');
      span.textContent = labels[k];
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.value = theme[k] || '#000000';
      inp.addEventListener('input', e => {
        state.settings.theme = Object.assign({}, state.settings.theme, { [k]: e.target.value });
        save();
      });
      item.appendChild(span);
      item.appendChild(inp);
      box.appendChild(item);
    });
  }

  function renderStats() {
    chrome.storage.local.get([KEYS.stats], raw => {
      const s = (raw && raw[KEYS.stats]) || {};
      $('st-captured').textContent = String(s.captured || 0);
      $('st-blocked').textContent = String(s.blocked || 0);
      $('st-patched').textContent = String(s.patched || 0);
    });
  }

  /* ── rules table ─────────────────────────────────────────── */

  const MODE_LABEL = { text: 'Aa texto', var: '{} JSON', regex: '.* regex', code: '# status' };

  function renderRules() {
    const body = $('rules-body');
    body.textContent = '';
    $('rules-empty').style.display = state.rules.length ? 'none' : 'block';
    state.rules.forEach((r, idx) => {
      const tr = document.createElement('tr');
      const c0 = document.createElement('td');
      c0.appendChild(toggle(r.enabled !== false, v => { r.enabled = v; saveRules(); }));
      tr.appendChild(c0);
      tr.appendChild(td(MODE_LABEL[r.mode] || r.mode));
      tr.appendChild(td(r.url || '*', 'url'));
      tr.appendChild(td(r.mode === 'code' ? '—' : (r.find || ''), 'url'));
      tr.appendChild(td(r.mode === 'code' ? ('→ ' + r.replace) : (r.replace || ''), 'url'));
      tr.appendChild(td(r.phase || 'response'));
      tr.appendChild(td((r.applyGet !== false ? 'GET' : '') + (r.applyPost !== false ? ' POST' : '') + (r.deepSearch ? ' DEEP' : '')));
      const acts = document.createElement('td');
      const wrap = document.createElement('div');
      wrap.className = 'acts';
      wrap.appendChild(smallBtn('↑', 'Subir', () => {
        if (idx === 0) return;
        const t = state.rules[idx]; state.rules[idx] = state.rules[idx - 1]; state.rules[idx - 1] = t;
        saveRules(); renderRules();
      }));
      wrap.appendChild(smallBtn('↓', 'Descer', () => {
        if (idx >= state.rules.length - 1) return;
        const t = state.rules[idx]; state.rules[idx] = state.rules[idx + 1]; state.rules[idx + 1] = t;
        saveRules(); renderRules();
      }));
      wrap.appendChild(smallBtn('✎', 'Editar', () => openRuleModal(idx)));
      wrap.appendChild(smallBtn('✕', 'Excluir', () => {
        if (!confirm('Excluir esta condição?')) return;
        state.rules.splice(idx, 1); saveRules(); renderRules();
      }, 'danger'));
      acts.appendChild(wrap);
      tr.appendChild(acts);
      body.appendChild(tr);
    });
  }

  function syncRuleMode(mode) {
    ruleMode = mode;
    const findWrap = $('f-find-wrap');
    const phaseWrap = $('f-phase-wrap');
    const fl = $('f-find-label');
    const rl = $('f-replace-label');
    const fi = $('f-find');
    const ri = $('f-replace');
    const hint = $('f-hint');
    findWrap.style.display = mode === 'code' ? 'none' : 'block';
    phaseWrap.style.display = mode === 'code' ? 'none' : 'block';
    $('f-deep').disabled = mode !== 'var';
    $('f-deep-wrap').style.opacity = mode === 'var' ? '1' : '.4';
    if (mode === 'var') {
      fl.textContent = 'Nome da chave JSON'; fi.placeholder = 'success';
      rl.textContent = 'Novo valor'; ri.placeholder = 'true';
      hint.innerHTML = 'Substitui o <b>valor</b> da chave preservando o JSON. Deep search percorre arrays/objetos aninhados.';
    } else if (mode === 'regex') {
      fl.textContent = 'Expressão regular'; fi.placeholder = '"token"\\s*:\\s*"[^"]+"';
      rl.textContent = 'Substituir por'; ri.placeholder = '"token": "novo"';
      hint.innerHTML = 'Regex global. Use <b>$1</b>, <b>$2</b>… para grupos.';
    } else if (mode === 'code') {
      rl.textContent = 'Novo status (200–599)'; ri.placeholder = '200';
      hint.innerHTML = 'Troca o <b>código HTTP</b> que o site vê. O campo URL limita quais respostas.';
    } else {
      fl.textContent = 'Find (texto exato)'; fi.placeholder = '"success": false';
      rl.textContent = 'Substituir por'; ri.placeholder = '"success": true';
      hint.innerHTML = 'Substitui todas as ocorrências do texto literal.';
    }
  }

  function openRuleModal(idx) {
    const isEdit = typeof idx === 'number';
    const r = isEdit ? state.rules[idx] : {
      mode: 'text', url: '', find: '', replace: '', phase: 'response',
      applyGet: true, applyPost: true, deepSearch: false, enabled: true,
    };
    ruleEdit = isEdit ? idx : null;
    $('f-title').textContent = isEdit ? 'Editar condição' : 'Nova condição';
    $('f-mode').value = r.mode || 'text';
    $('f-url').value = r.url || '';
    $('f-find').value = r.find || '';
    $('f-replace').value = r.replace || '';
    $('f-phase').value = r.phase || 'response';
    $('f-get').checked = r.applyGet !== false;
    $('f-post').checked = r.applyPost !== false;
    $('f-deep').checked = !!r.deepSearch;
    syncRuleMode(r.mode || 'text');
    showModal('m-rule');
  }

  function saveRule() {
    const mode = ruleMode;
    const url = $('f-url').value.trim();
    const find = $('f-find').value;
    const replace = $('f-replace').value;
    const phase = $('f-phase').value;
    if (mode === 'code') {
      const n = parseInt(replace.trim(), 10);
      if (!Number.isFinite(n) || n < 200 || n > 599) { toast('Status inválido (200–599)', 'err'); return; }
    } else if (!find) {
      toast('O campo Find não pode ser vazio', 'err');
      return;
    }
    const rule = {
      mode, url, find: mode === 'code' ? '' : find, replace,
      phase: mode === 'code' ? 'response' : phase,
      applyGet: $('f-get').checked,
      applyPost: $('f-post').checked,
      deepSearch: mode === 'var' ? $('f-deep').checked : false,
      enabled: true,
    };
    if (ruleEdit != null) {
      rule.enabled = state.rules[ruleEdit].enabled !== false;
      rule.id = state.rules[ruleEdit].id;
      state.rules[ruleEdit] = rule;
    } else {
      rule.id = BIPX.uid('r');
      state.rules.push(rule);
    }
    saveRules();
    renderRules();
    hideModal('m-rule');
    toast(ruleEdit != null ? 'Condição atualizada' : 'Condição adicionada', 'ok');
    ruleEdit = null;
  }

  /* ── block rules ─────────────────────────────────────────── */

  function renderBlocks() {
    const body = $('blocks-body');
    body.textContent = '';
    $('blocks-empty').style.display = state.blockRules.length ? 'none' : 'block';
    state.blockRules.forEach((r, idx) => {
      const tr = document.createElement('tr');
      const c0 = document.createElement('td');
      c0.appendChild(toggle(r.enabled !== false, v => { r.enabled = v; saveBlocks(); }));
      tr.appendChild(c0);
      tr.appendChild(td(r.url || '*', 'url'));
      tr.appendChild(td(r.method || 'ANY'));
      tr.appendChild(td(r.phase || 'request'));
      const acts = document.createElement('td');
      const wrap = document.createElement('div');
      wrap.className = 'acts';
      wrap.appendChild(smallBtn('✎', 'Editar', () => openBlockModal(idx)));
      wrap.appendChild(smallBtn('✕', 'Excluir', () => {
        if (!confirm('Excluir esta regra?')) return;
        state.blockRules.splice(idx, 1); saveBlocks(); renderBlocks();
      }, 'danger'));
      acts.appendChild(wrap);
      tr.appendChild(acts);
      body.appendChild(tr);
    });
  }

  function openBlockModal(idx) {
    const isEdit = typeof idx === 'number';
    const r = isEdit ? state.blockRules[idx] : { url: '', method: 'ANY', phase: 'request' };
    blockEdit = isEdit ? idx : null;
    $('b-title').textContent = isEdit ? 'Editar regra de bloqueio' : 'Nova regra de bloqueio';
    $('b-url').value = r.url || '';
    $('b-method').value = r.method || 'ANY';
    $('b-phase').value = r.phase || 'request';
    showModal('m-block');
  }

  function saveBlock() {
    const rule = {
      url: $('b-url').value.trim(),
      method: $('b-method').value,
      phase: $('b-phase').value,
      enabled: true,
    };
    if (blockEdit != null) {
      rule.enabled = state.blockRules[blockEdit].enabled !== false;
      rule.id = state.blockRules[blockEdit].id;
      state.blockRules[blockEdit] = rule;
    } else {
      rule.id = BIPX.uid('b');
      state.blockRules.push(rule);
    }
    saveBlocks();
    renderBlocks();
    hideModal('m-block');
    toast(blockEdit != null ? 'Regra atualizada' : 'Regra adicionada', 'ok');
    blockEdit = null;
  }

  /* ── URL lists ───────────────────────────────────────────── */

  function renderUrlList(boxId, arr, kind) {
    const box = $(boxId);
    box.textContent = '';
    if (!arr.length) {
      const c = document.createElement('span');
      c.className = 'chip empty';
      c.textContent = 'vazio';
      box.appendChild(c);
      return;
    }
    arr.forEach(u => {
      const c = document.createElement('span');
      c.className = 'chip';
      const s = document.createElement('span');
      s.textContent = u;
      s.title = u;
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = '✕';
      b.title = 'Remover';
      b.addEventListener('click', () => {
        state[kind] = state[kind].filter(x => x !== u);
        BIPX.saveState({ [KEYS[kind]]: state[kind] });
        renderUrls();
      });
      c.appendChild(s);
      c.appendChild(b);
      box.appendChild(c);
    });
  }

  function renderUrls() {
    renderUrlList('ignored-list', state.ignored, 'ignored');
    renderUrlList('blocked-list', state.blocked, 'blocked');
  }

  function addUrl(inputId, kind) {
    const v = $(inputId).value.trim();
    if (!v) return;
    if (state[kind].indexOf(v) === -1) state[kind].push(v);
    BIPX.saveState({ [KEYS[kind]]: state[kind] });
    $(inputId).value = '';
    renderUrls();
    toast('Adicionado', 'ok');
  }

  /* ── history ─────────────────────────────────────────────── */

  function loadAllHistory() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get(['bipx_hist_index'], raw => {
          const idx = (raw && raw.bipx_hist_index) || [];
          const keys = idx.map(id => 'bipx_h_' + id);
          if (!keys.length) return resolve([]);
          chrome.storage.local.get(keys, items => {
            resolve(idx.map(id => items && items['bipx_h_' + id]).filter(Boolean));
          });
        });
      } catch (_) { resolve([]); }
    });
  }

  function loadHistory() {
    sendMsg({ type: 'history:list', limit: 2000 }, res => {
      history = (res && Array.isArray(res.items)) ? res.items : [];
      renderHistory();
    });
  }

  function renderHistory() {
    const body = $('history-body');
    body.textContent = '';
    const q = hQuery.toLowerCase();
    const items = history.filter(it => {
      if (!q) return true;
      return (it.method + ' ' + it.url + ' ' + it.status + ' ' + (it.stxt || '')).toLowerCase().indexOf(q) !== -1;
    });
    $('h-count').textContent = String(history.length);
    $('history-empty').style.display = items.length ? 'none' : 'block';
    $('history-empty').textContent = history.length ? 'Nenhum resultado para o filtro.' : 'Nenhuma captura ainda.';
    items.slice(0, 600).forEach(it => {
      const tr = document.createElement('tr');
      const cM = document.createElement('td');
      const m = document.createElement('span');
      m.className = 'm ' + BIPX.methodClass(it.method);
      m.textContent = it.method;
      cM.appendChild(m);
      tr.appendChild(cM);
      const cS = td(it.status == null ? '—' : it.status, 'mono ' + BIPX.statusClass(it.status));
      tr.appendChild(cS);
      const cU = td(it.url, 'url');
      cU.title = it.url;
      tr.appendChild(cU);
      tr.appendChild(td(new Date(it.ts).toLocaleString(), 'mono'));
      tr.appendChild(td(it.dur != null ? it.dur + 'ms' : '—', 'mono'));
      tr.appendChild(td(BIPX.bytes(it.size || 0), 'mono'));
      const acts = document.createElement('td');
      const wrap = document.createElement('div');
      wrap.className = 'acts';
      wrap.appendChild(smallBtn('👁', 'Ver detalhe', () => openDetail(it)));
      wrap.appendChild(smallBtn('✕', 'Excluir', () => {
        sendMsg({ type: 'history:delete', id: it.id }, () => {
          history = history.filter(x => x.id !== it.id);
          renderHistory();
        });
      }, 'danger'));
      acts.appendChild(wrap);
      tr.appendChild(acts);
      body.appendChild(tr);
    });
  }

  function openDetail(item) {
    showModal('m-detail');
    $('d-title').textContent = item.method + ' ' + item.url;
    const box = $('d-body');
    box.textContent = '';
    box.appendChild(empty('Carregando…'));
    sendMsg({ type: 'history:item', id: item.id }, res => {
      const full = res && res.item;
      if (!full) { box.textContent = ''; box.appendChild(empty('Item não encontrado.')); return; }
      renderDetail(full, box);
    });
  }

  function addMeta(grid, k, v) {
    const a = document.createElement('span');
    a.className = 'k';
    a.textContent = k;
    const b = document.createElement('span');
    b.className = 'v';
    b.textContent = v;
    grid.appendChild(a);
    grid.appendChild(b);
  }

  function bodyView(v) {
    if (v == null) return '';
    let s;
    if (typeof v === 'string') s = v;
    else { try { s = JSON.stringify(v, null, 2); } catch (_) { s = String(v); } }
    const j = BIPX.tryJson(s);
    if (j != null && typeof j === 'object') { try { s = JSON.stringify(j, null, 2); } catch (_) {} }
    if (s.length > BIPX.MAX_VIEW_BODY) s = s.slice(0, BIPX.MAX_VIEW_BODY) + '\n…[omitido]';
    return s;
  }

  function renderDetail(r, box) {
    box.textContent = '';
    const meta = document.createElement('div');
    meta.className = 'det-meta';
    addMeta(meta, 'URL', r.url || '');
    addMeta(meta, 'Método', r.method || '');
    addMeta(meta, 'Status', (r.status == null ? '—' : r.status) + ' ' + (r.stxt || ''));
    addMeta(meta, 'Tipo', r.kind || '');
    addMeta(meta, 'Quando', r.ts ? new Date(r.ts).toLocaleString() : '—');
    if (r.dur != null) addMeta(meta, 'Duração', r.dur + ' ms');
    addMeta(meta, 'Tamanho', BIPX.bytes(r.size || 0));
    if (r.overrideStatus) addMeta(meta, 'Status real', r.status + ' (site vê ' + r.overrideStatus + ')');
    if (r.blocked) addMeta(meta, 'Bloqueado', 'sim');
    box.appendChild(meta);

    const secs = [
      ['Request headers', JSON.stringify(r.reqH || {}, null, 2)],
      ['Request body', bodyView(r.reqB)],
      ['Response headers', JSON.stringify(r.resH || {}, null, 2)],
      ['Response body', bodyView(r.resB)],
    ];
    secs.forEach(([title, text]) => {
      const sec = document.createElement('div');
      sec.className = 'sec';
      const h = document.createElement('h4');
      h.textContent = title;
      if (r.patched && title === 'Response body') {
        const b = document.createElement('span');
        b.className = 'badge-patch';
        b.textContent = '★ PATCHED';
        h.appendChild(b);
      }
      const c = document.createElement('button');
      c.type = 'button';
      c.className = 'copy';
      c.textContent = 'Copiar';
      c.addEventListener('click', () => copy(text, title));
      h.appendChild(c);
      const pre = document.createElement('pre');
      pre.textContent = text || '(vazio)';
      sec.appendChild(h);
      sec.appendChild(pre);
      box.appendChild(sec);
    });
  }

  function toHar(items) {
    return {
      log: {
        version: '1.2',
        creator: { name: 'BurpImpure X', version: BIPX.VERSION },
        entries: items.map(it => {
          const reqHeaders = Object.keys(it.reqH || {}).map(k => ({ name: k, value: String(it.reqH[k]) }));
          const resHeaders = Object.keys(it.resH || {}).map(k => ({ name: k, value: String(it.resH[k]) }));
          let queryString = [];
          try { queryString = Array.from(new URL(it.url).searchParams).map(([name, value]) => ({ name, value })); } catch (_) {}
          const reqBody = it.reqB == null ? null : String(it.reqB);
          const resBody = it.resB == null ? null : String(it.resB);
          const mime = BIPX.getHdr(it.resH, 'content-type') || 'application/octet-stream';
          return {
            startedDateTime: it.ts,
            time: it.dur || 0,
            request: {
              method: it.method,
              url: it.url,
              httpVersion: 'HTTP/1.1',
              cookies: [],
              headers: reqHeaders,
              queryString,
              postData: reqBody != null ? { mimeType: BIPX.getHdr(it.reqH, 'content-type') || 'text/plain', text: reqBody } : undefined,
              headersSize: -1,
              bodySize: reqBody != null ? reqBody.length : 0,
            },
            response: {
              status: Number(it.status) || 0,
              statusText: it.stxt || '',
              httpVersion: 'HTTP/1.1',
              cookies: [],
              headers: resHeaders,
              content: { size: resBody != null ? resBody.length : 0, mimeType: mime, text: resBody == null ? '' : resBody },
              redirectURL: '',
              headersSize: -1,
              bodySize: resBody != null ? resBody.length : 0,
            },
            cache: {},
            timings: { send: 0, wait: it.dur || 0, receive: 0 },
            _bipx: { kind: it.kind, patched: it.patched, blocked: it.blocked, pageUrl: it.pageUrl },
          };
        }),
      },
    };
  }

  function fromHar(har) {
    if (!har || !har.log || !Array.isArray(har.log.entries)) return null;
    return har.log.entries.map(e => {
      const req = e.request || {};
      const res = e.response || {};
      const reqH = {}, resH = {};
      (req.headers || []).forEach(h => { if (h && h.name) reqH[String(h.name).toLowerCase()] = h.value; });
      (res.headers || []).forEach(h => { if (h && h.name) resH[String(h.name).toLowerCase()] = h.value; });
      return {
        id: BIPX.uid('h'),
        kind: (e._bipx && e._bipx.kind) || 'har',
        method: req.method || 'GET',
        url: req.url || '',
        reqH,
        resH,
        reqB: req.postData ? req.postData.text : null,
        resB: res.content ? res.content.text : null,
        status: res.status || null,
        stxt: res.statusText || '',
        ts: e.startedDateTime || new Date().toISOString(),
        dur: e.time || null,
        patched: !!(e._bipx && e._bipx.patched),
        blocked: !!(e._bipx && e._bipx.blocked),
        pageUrl: (e._bipx && e._bipx.pageUrl) || '',
      };
    });
  }

  /* ── modal helpers ───────────────────────────────────────── */

  function showModal(id) { const m = $(id); if (m) m.classList.add('on'); }
  function hideModal(id) { const m = $(id); if (m) m.classList.remove('on'); }

  /* ── wiring ──────────────────────────────────────────────── */

  function wire() {
    $$('.nav').forEach(b => b.addEventListener('click', () => {
      const tab = b.dataset.tab;
      $$('.nav').forEach(x => x.classList.toggle('on', x === b));
      $$('.tab').forEach(s => s.classList.toggle('on', s.id === 'tab-' + tab));
    }));

    $('tog-capture').addEventListener('change', e => saveSettings({ capture: e.target.checked }));
    $('tog-filter').addEventListener('change', e => saveSettings({ filterGet: e.target.checked }));
    $('btn-save-max').addEventListener('click', () => {
      const n = Math.max(20, Math.min(2000, parseInt($('in-max').value, 10) || 300));
      $('in-max').value = String(n);
      saveSettings({ maxHistory: n });
      toast('Limite salvo: ' + n, 'ok');
    });

    $('btn-add-site').addEventListener('click', () => {
      const v = $('in-site').value.trim();
      if (!v) return;
      const list = (state.settings.disabledSites || []).slice();
      if (!list.some(p => p === v)) list.push(v);
      state.settings.disabledSites = list;
      saveSettings({ disabledSites: list });
      $('in-site').value = '';
      renderSites();
      toast('Site adicionado', 'ok');
    });

    $('btn-theme-reset').addEventListener('click', () => {
      state.settings.theme = BIPX.clone(BIPX.THEME_DEFAULTS);
      saveSettings({ theme: state.settings.theme });
      applyThemeVars();
      renderTheme();
      toast('Tema restaurado', 'ok');
    });

    $('wp-url').addEventListener('change', e => {
      saveSettings({ wallpaper: Object.assign({}, state.settings.wallpaper, { url: e.target.value.trim() }) });
    });
    $('wp-op').addEventListener('input', e => {
      $('wp-op-v').textContent = Number(e.target.value).toFixed(2);
      saveSettings({ wallpaper: Object.assign({}, state.settings.wallpaper, { opacity: Number(e.target.value) }) });
    });
    $('wp-br').addEventListener('input', e => {
      $('wp-br-v').textContent = Number(e.target.value).toFixed(2);
      saveSettings({ wallpaper: Object.assign({}, state.settings.wallpaper, { brightness: Number(e.target.value) }) });
    });

    $('btn-add-rule').addEventListener('click', () => openRuleModal());
    $('f-mode').addEventListener('change', e => syncRuleMode(e.target.value));
    $('f-cancel').addEventListener('click', () => hideModal('m-rule'));
    $('f-save').addEventListener('click', saveRule);

    $('btn-export-rules').addEventListener('click', () => {
      download('burpimpure-x-rules.json', JSON.stringify(state.rules, null, 2));
      toast('Regras exportadas', 'ok');
    });
    $('btn-import-rules').addEventListener('click', () => $('file-rules').click());
    $('file-rules').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        try {
          const data = JSON.parse(String(fr.result));
          const arr = Array.isArray(data) ? data : (data && Array.isArray(data.rules) ? data.rules : null);
          if (!arr) throw new Error('esperado array de regras');
          let n = 0;
          arr.forEach(r => {
            if (!r || typeof r !== 'object') return;
            const mode = ['text', 'var', 'regex', 'code'].indexOf(r.mode) !== -1 ? r.mode : 'text';
            state.rules.push({
              id: r.id || BIPX.uid('r'),
              enabled: r.enabled !== false,
              mode,
              url: String(r.url || ''),
              find: String(r.find || ''),
              replace: r.replace == null ? '' : String(r.replace),
              phase: ['response', 'request', 'both'].indexOf(r.phase) !== -1 ? r.phase : 'response',
              applyGet: r.applyGet !== false,
              applyPost: r.applyPost !== false,
              deepSearch: !!r.deepSearch,
            });
            n++;
          });
          saveRules();
          renderRules();
          toast(n + ' regra(s) importada(s)', 'ok');
        } catch (err) { toast('Importação falhou: ' + err.message, 'err'); }
      };
      fr.readAsText(f);
      e.target.value = '';
    });

    $('btn-add-block').addEventListener('click', () => openBlockModal());
    $('b-cancel').addEventListener('click', () => hideModal('m-block'));
    $('b-save').addEventListener('click', saveBlock);
    $('btn-export-blocks').addEventListener('click', () => {
      download('burpimpure-x-blocks.json', JSON.stringify(state.blockRules, null, 2));
      toast('Bloqueios exportados', 'ok');
    });
    $('btn-import-blocks').addEventListener('click', () => $('file-blocks').click());
    $('file-blocks').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        try {
          const data = JSON.parse(String(fr.result));
          const arr = Array.isArray(data) ? data : (data && Array.isArray(data.blockRules) ? data.blockRules : null);
          if (!arr) throw new Error('esperado array de regras');
          let n = 0;
          arr.forEach(r => {
            if (!r || typeof r !== 'object') return;
            state.blockRules.push({
              id: r.id || BIPX.uid('b'),
              enabled: r.enabled !== false,
              url: String(r.url || ''),
              method: r.method || 'ANY',
              phase: r.phase === 'response' ? 'response' : 'request',
            });
            n++;
          });
          saveBlocks();
          renderBlocks();
          toast(n + ' regra(s) importada(s)', 'ok');
        } catch (err) { toast('Importação falhou: ' + err.message, 'err'); }
      };
      fr.readAsText(f);
      e.target.value = '';
    });

    $('btn-add-ignored').addEventListener('click', () => addUrl('in-ignored', 'ignored'));
    $('btn-add-blocked').addEventListener('click', () => addUrl('in-blocked', 'blocked'));

    $('btn-h-refresh').addEventListener('click', loadHistory);
    $('h-search').addEventListener('input', e => { hQuery = e.target.value; renderHistory(); });
    $('btn-h-export').addEventListener('click', async () => {
      const items = await loadAllHistory();
      if (!items.length) { toast('Nada para exportar', 'warn'); return; }
      download('burpimpure-x-history.json', JSON.stringify(items, null, 2));
      toast('Histórico exportado', 'ok');
    });
    $('btn-h-har').addEventListener('click', async () => {
      const items = await loadAllHistory();
      if (!items.length) { toast('Nada para exportar', 'warn'); return; }
      download('burpimpure-x.har', JSON.stringify(toHar(items), null, 2), 'application/json');
      toast('HAR exportado', 'ok');
    });
    $('btn-h-import').addEventListener('click', () => $('file-h').click());
    $('file-h').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        try {
          const data = JSON.parse(String(fr.result));
          const items = Array.isArray(data) ? data : (fromHar(data) || (data && Array.isArray(data.items) ? data.items : null));
          if (!items) throw new Error('formato não reconhecido');
          sendMsg({ type: 'history:import', items }, () => {
            toast(items.length + ' item(ns) importado(s)', 'ok');
            setTimeout(loadHistory, 400);
          });
        } catch (err) { toast('Importação falhou: ' + err.message, 'err'); }
      };
      fr.readAsText(f);
      e.target.value = '';
    });
    $('btn-h-clear').addEventListener('click', () => {
      if (!confirm('Limpar todo o histórico?')) return;
      sendMsg({ type: 'history:clear' }, () => {
        history = [];
        renderHistory();
        toast('Histórico limpo', 'ok');
      });
    });

    $('btn-data-export').addEventListener('click', () => {
      const data = {
        app: 'BurpImpure X',
        version: BIPX.VERSION,
        exportedAt: new Date().toISOString(),
        rules: state.rules,
        blockRules: state.blockRules,
        ignored: state.ignored,
        blocked: state.blocked,
        settings: state.settings,
        intercept: state.intercept,
      };
      download('burpimpure-x-config.json', JSON.stringify(data, null, 2));
      toast('Configuração exportada', 'ok');
    });
    $('btn-data-import').addEventListener('click', () => $('file-data').click());
    $('file-data').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = async () => {
        try {
          const d = JSON.parse(String(fr.result));
          if (!d || typeof d !== 'object') throw new Error('JSON inválido');
          const patch = {};
          if (Array.isArray(d.rules)) patch[KEYS.rules] = d.rules;
          if (Array.isArray(d.blockRules)) patch[KEYS.blockRules] = d.blockRules;
          if (Array.isArray(d.ignored)) patch[KEYS.ignored] = d.ignored;
          if (Array.isArray(d.blocked)) patch[KEYS.blocked] = d.blocked;
          if (d.settings && typeof d.settings === 'object') patch[KEYS.settings] = Object.assign({}, BIPX.SETTINGS_DEFAULTS, d.settings);
          if (d.intercept && typeof d.intercept === 'object') patch[KEYS.intercept] = Object.assign({}, BIPX.INTERCEPT_DEFAULTS, d.intercept);
          await BIPX.saveState(patch);
          toast('Configuração importada', 'ok');
          setTimeout(() => location.reload(), 600);
        } catch (err) { toast('Importação falhou: ' + err.message, 'err'); }
      };
      fr.readAsText(f);
      e.target.value = '';
    });

    $('btn-reset-stats').addEventListener('click', () => {
      if (!confirm('Zerar as estatísticas?')) return;
      sendMsg({ type: 'stats:reset' }, () => {
        setTimeout(renderStats, 150);
        toast('Estatísticas zeradas', 'ok');
      });
    });
    $('btn-reset').addEventListener('click', () => {
      if (!confirm('Resetar TUDO (configurações + histórico)? Esta ação não pode ser desfeita.')) return;
      sendMsg({ type: 'reset-all' }, () => {
        toast('Tudo resetado', 'ok');
        setTimeout(() => location.reload(), 700);
      });
    });

    $('d-close').addEventListener('click', () => hideModal('m-detail'));
    $$('.modal-bg').forEach(bg => bg.addEventListener('click', e => { if (e.target === bg) bg.classList.remove('on'); }));

    $('btn-shortcuts').addEventListener('click', () => {
      try { chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }); }
      catch (_) { toast('Abra chrome://extensions/shortcuts', 'warn'); }
    });
    $('btn-test').addEventListener('click', () => {
      alert(
        'Como usar o BurpImpure X:\n\n' +
        '1. Abra qualquer site e use Alt+Shift+B (ou o popup) para mostrar o painel.\n' +
        '2. Send/Receive mostram as requisições capturadas. Clique numa linha para ver headers/corpos.\n' +
        '3. Intercept: ligue a interceptação e escolha segurar envio e/ou recepção. Cada item fica na fila para Editar / Soltar / Bloquear.\n' +
        '4. Receive → Condições de substituição: reescreva texto, chave JSON, regex ou o status HTTP.\n' +
        '5. Repeater: reenvie uma requisição editada (usa cookies/origem da página).\n' +
        '6. Config: tema, papel de parede, pausar captura, limpar/exportar histórico e desativar neste site.\n\n' +
        'Tudo é persistido no armazenamento da extensão e compartilhado entre sites.'
      );
    });

    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const m = document.querySelector('.modal-bg.on');
      if (m) m.classList.remove('on');
    });
  }

  /* ── init ────────────────────────────────────────────────── */

  async function init() {
    $('version').textContent = 'v' + BIPX.VERSION + ' — interceptor fetch/XHR estilo Burp Suite';
    state = await BIPX.loadConfig();
    applyThemeVars();
    renderGeneral();
    renderRules();
    renderBlocks();
    renderUrls();
    renderStats();
    loadHistory();
    wire();
  }

  init();
})();
