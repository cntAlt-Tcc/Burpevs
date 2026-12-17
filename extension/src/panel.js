/* BurpImpure X — panel UI. Runs in the isolated world, rendered inside an
   open ShadowRoot so page CSS, pointer-events and capture-phase listeners
   cannot break it. All dynamic values go through textContent. */
(function (global) {
  'use strict';

  const BIPX = global.BIPX;
  if (!BIPX || BIPX.Panel) return;
  const P = {};
  BIPX.Panel = P;

  const KEYS = BIPX.KEYS;
  const MAX_LIST = 500;

  const ICONS = {
    logo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4 20-7z"/></svg>',
    recv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 12H2M15 5l7 7-7 7"/></svg>',
    block: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
    del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    pip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/></svg>',
    orb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    dl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
    ul: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 21V9M7 14l5-5 5 5M4 3h16"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>',
  };

  const S = {
    mounted: false,
    host: null,
    shadow: null,
    opts: null,
    state: null,
    history: [],
    held: [],
    stats: { captured: 0, blocked: 0, patched: 0, held: 0 },
    frame: { x: 14, y: 14, w: 520, h: 680, min: 0, hidden: false },
    tab: 'send',
    heldView: 'send',
    q: { send: '', recv: '' },
    cur: null,
    detailOpen: false,
    repId: null,
    repItem: null,
    icpEdit: null,
    ruleEdit: null,
    ruleMode: 'text',
    blockEdit: null,
    siteDisabled: false,
    dragging: null,
    resizing: null,
    lastRender: 0,
    selfWrite: 0,
  };

  function q(sel, root) {
    const r = root || S.shadow;
    return r ? r.querySelector(sel) : null;
  }
  function qa(sel, root) {
    const r = root || S.shadow;
    return r ? Array.prototype.slice.call(r.querySelectorAll(sel)) : [];
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);
    return e;
  }
  function bindToggle(input, handler) {
    if (!input) return;
    const cb = input.matches && input.matches('input') ? input : input.querySelector('input');
    if (!cb) return;
    bipOn(cb, 'click', () => {
      // The checkbox is toggled by the pre-click activation, before this
      // listener runs, even if the page stops propagation on document.
      handler(cb.checked);
    });
  }

  function evTarget(e) {
    try {
      if (e && e.composedPath) {
        const p = e.composedPath();
        if (p && p.length) return p[0];
      }
    } catch (_) {}
    return e ? e.target : null;
  }

  function icon(name) {
    const t = document.createElement('template');
    t.innerHTML = ICONS[name] || '';
    return t.content.firstChild || document.createElement('span');
  }
  function iconBtn(cls, name, title, onClick) {
    const b = el('button', cls);
    b.type = 'button';
    b.title = title || '';
    b.appendChild(icon(name));
    if (onClick) bipOn(b, 'click', onClick);
    return b;
  }

  /* ── event delegation (page capture listeners cannot swallow it) ── */
  const H = new WeakMap();
  const EVTS = ['click', 'dblclick', 'input', 'change', 'keydown', 'paste', 'pointerdown'];

  function bipOn(node, type, fn) {
    if (!node) return;
    let m = H.get(node);
    if (!m) { m = {}; H.set(node, m); }
    (m[type] || (m[type] = [])).push(fn);
  }

  function applyKeyFallback(e, target) {
    const tag = target && target.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key;
    if (key !== 'Backspace' && key !== 'Delete' && key !== 'Enter' && key.length !== 1) return;
    const before = target.value;
    const s = target.selectionStart;
    const en = target.selectionEnd;
    setTimeout(() => {
      if (!target.isConnected || target.value !== before) return;
      try {
        if (key === 'Enter') {
          if (tag === 'TEXTAREA') { target.setRangeText('\n', s, en, 'end'); }
          else return;
        } else if (key === 'Backspace') {
          if (s === en && s > 0) target.setRangeText('', s - 1, en, 'end');
          else target.setRangeText('', s, en, 'end');
        } else if (key === 'Delete') {
          if (s === en) target.setRangeText('', s, s + 1, 'end');
          else target.setRangeText('', s, en, 'end');
        } else {
          target.setRangeText(key, s, en, 'end');
        }
        target.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      } catch (_) {}
    }, 0);
  }

  function dispatch(e) {
    let path;
    try { path = e.composedPath ? e.composedPath() : []; } catch (_) { path = []; }
    if (!path || !path.length) return;
    const target = path[0];
    if (e.type === 'pointerdown' && target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      try { target.focus(); } catch (_) {}
    }
    if (e.type === 'keydown') applyKeyFallback(e, target);
    if (e.type === 'paste' && target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      try {
        const text = (e.clipboardData || global.clipboardData) ? (e.clipboardData || global.clipboardData).getData('text') : '';
        if (text != null) {
          e.preventDefault();
          const s = target.selectionStart, en = target.selectionEnd;
          target.setRangeText(text, s, en, 'end');
          target.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        }
      } catch (_) {}
    }
    for (const node of path) {
      const m = H.get(node);
      if (!m) continue;
      const fns = m[e.type];
      if (!fns) continue;
      for (const fn of fns) {
        try { fn.call(node, e); } catch (err) { try { console.error('[BurpImpure X]', err); } catch (_) {} }
        if (e.cancelBubble) return;
      }
    }
  }

  function installDelegation() {
    EVTS.forEach(t => {
      try { global.addEventListener(t, dispatch, { capture: true, passive: false }); } catch (_) {}
    });
  }

  /* ── shell ───────────────────────────────────────────────── */

  function shellHTML() {
    return `
<div class="wall" id="wall"></div>
<div class="wrap" id="wrap">
  <div class="hdr" id="hdr">
    <span class="logo">${ICONS.logo}</span>
    <span class="title">BurpImpure <b>X</b></span>
    <span class="hdr-badge" id="badge">0</span>
    <span class="hdr-spacer"></span>
    <button type="button" class="hbtn" data-act="pip" title="PiP">${ICONS.pip}<span class="lbl">PiP</span></button>
    <button type="button" class="hbtn" data-act="orb" title="Minimizar para orb">${ICONS.orb}<span class="lbl">Orb</span></button>
    <button type="button" class="hbtn icon" data-act="opts" title="Opções completas">${ICONS.gear}</button>
    <button type="button" class="hbtn icon close" data-act="close" title="Fechar painel">${ICONS.close}</button>
  </div>

  <div class="banner hidden" id="banner">Extensão desativada neste site. <button type="button" class="tiny send" id="banner-enable">Ativar</button></div>

  <div class="tabs" id="tabs">
    <button type="button" class="tab on" data-tab="send">${ICONS.send}<span>Send</span><span class="tab-count" id="tc-send">0</span></button>
    <button type="button" class="tab" data-tab="recv">${ICONS.recv}<span>Receive</span><span class="tab-count" id="tc-recv">0</span></button>
    <button type="button" class="tab" data-tab="icp">${ICONS.block}<span>Intercept</span><span class="tab-count" id="tc-icp">0</span></button>
    <button type="button" class="tab" data-tab="cfg">${ICONS.gear}<span>Config</span></button>
  </div>

  <div class="body">
    <section class="page on" id="pg-send">
      <div class="toolbar">
        <input class="search" id="q-send" placeholder="Filtrar URL, método, status…" autocomplete="off" spellcheck="false">
        <button type="button" class="mini" id="fget-send">GET limpos</button>
      </div>
      <div class="list" id="list-send"></div>
    </section>

    <section class="page" id="pg-recv">
      <div class="toolbar">
        <input class="search" id="q-recv" placeholder="Filtrar URL, método, status…" autocomplete="off" spellcheck="false">
        <button type="button" class="mini" id="fget-recv">GET limpos</button>
      </div>
      <div class="list" id="list-recv"></div>
      <div id="rules-panel">
        <div class="rules-header" id="rules-toggle">
          <span class="rules-title">Condições de substituição</span>
          <span class="rules-badge" id="rules-badge">0</span>
          <span class="grow"></span>
          <button type="button" class="tiny" id="rules-add">＋ Nova</button>
          <span class="rules-chevron" id="rules-chevron">›</span>
        </div>
        <div class="rules-body" id="rules-body"><div id="rules-body-inner"></div></div>
      </div>
    </section>

    <section class="page" id="pg-icp">
      <div class="icp">
        <div class="icp-head">
          <label class="tog" title="Liga/desliga toda a interceptação"><input type="checkbox" id="icp-on"><span class="sl"></span></label>
          <span class="lbl">Interceptar <b id="icp-state">off</b></span>
          <span class="grow"></span>
          <button type="button" class="btn primary" id="icp-flow-all">${ICONS.play} Fluir tudo</button>
        </div>
        <div class="icp-opts">
          <label class="opt"><span class="tog"><input type="checkbox" id="icp-hold-req"><span class="sl"></span></span><b>Segurar envio</b></label>
          <label class="opt"><span class="tog"><input type="checkbox" id="icp-hold-res"><span class="sl"></span></span><b>Segurar recepção</b></label>
        </div>
        <div class="icp-sub">
          <button type="button" class="subtab on" data-icpv="send">Send <span class="tab-count" id="icp-tc-send">0</span></button>
          <button type="button" class="subtab" data-icpv="get">Get <span class="tab-count" id="icp-tc-get">0</span></button>
          <span class="grow"></span>
          <button type="button" class="mini" id="icp-flow-vis">Fluir esta aba</button>
        </div>
        <div class="held-list" id="held-list"></div>
        <div class="section-label"><span class="grow">Bloqueio automático (regras)</span><button type="button" class="tiny send" id="icp-add">＋ Nova</button></div>
        <div class="rules-list" id="icp-rules"></div>
      </div>
    </section>

    <section class="page" id="pg-cfg">
      <div class="cfg" id="cfg-scroll">
        <div class="cfg-sec">
          <h4>Estatísticas</h4>
          <div class="cfg-stats">
            <div class="stat"><div class="n" id="st-captured">0</div><div class="l">capturados</div></div>
            <div class="stat"><div class="n" id="st-blocked">0</div><div class="l">bloqueados</div></div>
            <div class="stat"><div class="n" id="st-patched">0</div><div class="l">reescritos</div></div>
          </div>
        </div>

        <div class="cfg-sec">
          <h4>Captura</h4>
          <div class="cfg-row"><span class="grow">Pausar captura (não grava histórico)</span><label class="tog"><input type="checkbox" id="tog-capture"><span class="sl"></span></label></div>
          <div class="cfg-row"><span class="grow">Esconder GETs limpos (2xx sem corpo)</span><label class="tog"><input type="checkbox" id="tog-get"><span class="sl"></span></label></div>
          <div class="cfg-row"><span class="grow">Ativo neste site</span><label class="tog"><input type="checkbox" id="tog-site"><span class="sl"></span></label></div>
          <div class="cfg-row"><span class="hint" id="site-hint"></span></div>
        </div>

        <div class="cfg-sec">
          <h4>Histórico</h4>
          <div class="cfg-actions">
            <button type="button" class="btn danger" id="btn-clr">${ICONS.del} Limpar tudo</button>
            <button type="button" class="btn" id="btn-export">${ICONS.dl} Exportar JSON</button>
            <button type="button" class="btn" id="btn-import">${ICONS.ul} Importar</button>
            <input type="file" id="file-import" accept="application/json,.json,.har" class="hidden">
          </div>
          <div class="cfg-row"><span class="hint">O histórico é compartilhado entre sites e sobrevive a reloads (armazenamento da extensão).</span></div>
        </div>

        <div class="cfg-sec">
          <h4>Painel</h4>
          <div class="cfg-row"><span class="grow">Largura</span><span class="hint" id="lw">520px</span></div>
          <div class="slider-row"><input type="range" id="sl-w" min="300" max="1100" step="10"><span class="val" id="lw2">520</span></div>
          <div class="cfg-row"><span class="grow">Altura</span><span class="hint" id="lh">680px</span></div>
          <div class="slider-row"><input type="range" id="sl-h" min="260" max="1100" step="10"><span class="val" id="lh2">680</span></div>
          <div class="cfg-actions"><button type="button" class="btn" id="btn-reset-pos">Restaurar posição/tamanho</button></div>
        </div>

        <div class="cfg-sec">
          <h4>Cores</h4>
          <div class="colors" id="colors"></div>
          <div class="cfg-actions"><button type="button" class="btn" id="btn-reset-theme">Padrões</button></div>
        </div>

        <div class="cfg-sec">
          <h4>Papel de parede</h4>
          <div class="cfg-row"><div class="fgroup" style="margin:0;width:100%"><div class="flabel">URL da imagem</div><input type="text" id="wp-url" placeholder="https://exemplo.com/fundo.jpg"></div></div>
          <div class="cfg-row"><span class="grow">Opacidade</span><span class="hint" id="l-op">0.10</span></div>
          <div class="slider-row"><input type="range" id="sl-op" min="0" max="1" step="0.01"><span class="val" id="l-op2">0.10</span></div>
          <div class="cfg-row"><span class="grow">Brilho</span><span class="hint" id="l-br">1.00</span></div>
          <div class="slider-row"><input type="range" id="sl-br" min="0.2" max="2" step="0.01"><span class="val" id="l-br2">1.00</span></div>
        </div>

        <div class="cfg-sec">
          <h4>Sobre</h4>
          <div class="cfg-row"><span class="hint">BurpImpure X v${BIPX.VERSION} — interceptor fetch/XHR estilo Burp Suite. Atalho: Alt+Shift+B.</span></div>
          <div class="cfg-actions"><button type="button" class="btn primary" id="btn-opts">${ICONS.gear} Abrir opções completas</button></div>
        </div>
      </div>
    </section>
  </div>

  <div class="overlay" id="ov-det">
    <div class="ov-hdr">
      <button type="button" class="tiny" id="det-back">← Voltar</button>
      <span class="ov-title" id="det-title">Detalhe</span>
    </div>
    <div class="ov-body" id="det-body"></div>
    <div class="ov-actions">
      <button type="button" class="btn primary" id="det-rep">${ICONS.send} Repeater</button>
      <button type="button" class="btn" id="det-curl">cURL</button>
      <button type="button" class="btn" id="det-ign">Ignorar</button>
      <button type="button" class="btn danger" id="det-blk">${ICONS.block} Bloquear</button>
    </div>
  </div>

  <div class="overlay" id="ov-rep">
    <div class="ov-hdr">
      <button type="button" class="tiny" id="rep-back">← Voltar</button>
      <span class="ov-title">Repeater</span>
    </div>
    <div class="ov-body">
      <div class="row2">
        <div class="fgroup"><div class="flabel">Método</div><input class="finput" id="rp-method" autocomplete="off" spellcheck="false"></div>
        <div class="fgroup"><div class="flabel">URL</div><input class="finput" id="rp-url" autocomplete="off" spellcheck="false"></div>
      </div>
      <div class="fgroup"><div class="flabel">Headers (JSON)</div><textarea class="ftextarea" id="rp-headers" spellcheck="false"></textarea></div>
      <div class="fgroup"><div class="flabel">Body</div><textarea class="ftextarea tall" id="rp-body" spellcheck="false"></textarea></div>
      <div class="fgroup"><div class="flabel">Preview</div><div class="preview" id="rp-prev"></div></div>
      <div class="fgroup rep-result"><div class="flabel">Resposta</div><div class="preview" id="rp-result">—</div></div>
    </div>
    <div class="ov-actions">
      <button type="button" class="btn primary" id="rp-send">${ICONS.send} Enviar</button>
      <button type="button" class="btn" id="rp-copy">${ICONS.copy} Copiar resposta</button>
    </div>
  </div>

  <div class="overlay" id="ov-icp">
    <div class="ov-hdr">
      <button type="button" class="tiny" id="ie-back">← Voltar</button>
      <span class="ov-title">Editar interceptado</span>
      <span class="badge-override" id="ie-phase">REQ</span>
    </div>
    <div class="ov-body">
      <div class="det-meta" id="ie-meta"></div>
      <div id="ie-req">
        <div class="row2">
          <div class="fgroup"><div class="flabel">Método</div><input class="finput" id="ie-method" autocomplete="off" spellcheck="false"></div>
          <div class="fgroup"><div class="flabel">URL</div><input class="finput" id="ie-url" autocomplete="off" spellcheck="false"></div>
        </div>
        <div class="fgroup"><div class="flabel">Headers (JSON)</div><textarea class="ftextarea" id="ie-headers" spellcheck="false"></textarea></div>
        <div class="fgroup"><div class="flabel">Body</div><textarea class="ftextarea tall" id="ie-body" spellcheck="false"></textarea></div>
      </div>
      <div id="ie-res" class="hidden">
        <div class="fgroup"><div class="flabel">Status code (vazio = manter)</div><input class="finput" id="ie-rstatus" type="number" min="100" max="599" autocomplete="off"></div>
        <div class="fgroup"><div class="flabel">Response body (edite antes de soltar)</div><textarea class="ftextarea tall" id="ie-rbody" spellcheck="false"></textarea></div>
      </div>
    </div>
    <div class="ov-actions">
      <button type="button" class="btn primary" id="ie-flow">${ICONS.play} Soltar (deixar ir)</button>
      <button type="button" class="btn danger" id="ie-drop">${ICONS.block} Bloquear</button>
    </div>
  </div>

  <div class="modal-bg" id="m-rule">
    <div class="modal">
      <div class="modal-h" id="mr-title">Nova condição</div>
      <div class="modal-b">
        <div class="modes">
          <button type="button" class="mode-btn on" data-mode="text"><span class="mi">Aa</span><span class="md">Texto literal</span></button>
          <button type="button" class="mode-btn" data-mode="var"><span class="mi">{}</span><span class="md">Chave JSON</span></button>
          <button type="button" class="mode-btn" data-mode="regex"><span class="mi">.*</span><span class="md">Regex</span></button>
          <button type="button" class="mode-btn" data-mode="code"><span class="mi">#</span><span class="md">Status HTTP</span></button>
        </div>
        <div class="fgroup"><div class="flabel" id="mr-url-label">URL contém (vazio = todas)</div><input class="finput" id="mr-url" placeholder="/api/" autocomplete="off" spellcheck="false"></div>
        <div class="fgroup" id="mr-find-wrap"><div class="flabel" id="mr-find-label">Find</div><input class="finput" id="mr-find" autocomplete="off" spellcheck="false"></div>
        <div class="fgroup"><div class="flabel" id="mr-replace-label">Replace</div><input class="finput" id="mr-replace" autocomplete="off" spellcheck="false"></div>
        <div class="fgroup" id="mr-phase-wrap"><div class="flabel">Fase</div>
          <select class="finput" id="mr-phase">
            <option value="response">Resposta</option>
            <option value="request">Requisição</option>
            <option value="both">Ambas</option>
          </select>
        </div>
        <div class="opts-row">
          <label class="mini-opt"><input type="checkbox" id="mr-get" checked> GET</label>
          <label class="mini-opt"><input type="checkbox" id="mr-post" checked> POST</label>
          <label class="mini-opt" id="mr-deep-wrap"><input type="checkbox" id="mr-deep"> Deep search</label>
        </div>
        <div class="hint-box" id="mr-hint"></div>
      </div>
      <div class="modal-f"><button type="button" class="btn" id="mr-cancel">Cancelar</button><button type="button" class="btn primary" id="mr-save">Salvar</button></div>
    </div>
  </div>

  <div class="modal-bg" id="m-block">
    <div class="modal">
      <div class="modal-h" id="mb-title">Nova regra de bloqueio</div>
      <div class="modal-b">
        <div class="fgroup"><div class="flabel">URL contém (vazio = todas)</div><input class="finput" id="mb-url" placeholder="/api/" autocomplete="off" spellcheck="false"></div>
        <div class="row2">
          <div class="fgroup"><div class="flabel">Método</div>
            <select class="finput" id="mb-method"><option value="ANY">Qualquer</option><option>GET</option><option>POST</option><option>PUT</option><option>PATCH</option><option>DELETE</option></select>
          </div>
          <div class="fgroup"><div class="flabel">Fase</div>
            <select class="finput" id="mb-phase"><option value="request">Request (não enviar)</option><option value="response">Response (não receber)</option></select>
          </div>
        </div>
        <div class="hint-box">A regra <b>bloqueia automaticamente</b>, sem pedir decisão. Para segurar e editar, use a interceptação acima.</div>
      </div>
      <div class="modal-f"><button type="button" class="btn" id="mb-cancel">Cancelar</button><button type="button" class="btn primary" id="mb-save">Salvar</button></div>
    </div>
  </div>

  <div class="toasts" id="toasts"></div>

  <div class="orb-view">
    <button type="button" class="orb-btn" id="orb-btn" title="Abrir BurpImpure X">
      ${ICONS.logo}<span class="n" id="orb-n">0</span>
    </button>
  </div>

  <div class="pip">
    <div class="pip-list" id="pip-list"></div>
  </div>
</div>`;
  }

  P.mount = function (opts) {
    if (S.mounted) return;
    S.mounted = true;
    S.opts = opts || {};
    S.host = opts.host;
    S.shadow = opts.shadow;

    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(BIPX.PANEL_CSS);
      S.shadow.adoptedStyleSheets = [sheet];
    } catch (_) {
      const st = document.createElement('style');
      st.textContent = BIPX.PANEL_CSS;
      S.shadow.appendChild(st);
    }

    S.shadow.innerHTML = shellHTML();
    installDelegation();
    wire();
    reloadConfig();
    loadStats();
    requestHistory();
    BIPX.onStorageChanged(onStorage);
    setInterval(tickTimes, 30000);
  };

  /* ── config / storage ────────────────────────────────────── */

  function onStorage(changes) {
    if (!changes) return;
    if (Date.now() - (S.selfWrite || 0) < 400) {
      if (changes[KEYS.stats]) loadStats();
      return;
    }
    if (changes[KEYS.settings] || changes[KEYS.rules] || changes[KEYS.blockRules] ||
        changes[KEYS.ignored] || changes[KEYS.blocked] || changes[KEYS.intercept]) {
      reloadConfig();
    }
    if (changes[KEYS.stats]) loadStats();
  }

  async function reloadConfig() {
    const st = await BIPX.loadConfig();
    S.state = st;
    S.siteDisabled = BIPX.siteDisabled(st.settings, location.href);
    applyTheme(st.settings.theme);
    applyWallpaper(st.settings.wallpaper);
    syncCfgUI();
    renderRules();
    renderBlockRules();
    renderHeld();
    renderAllLists();
    updateBadge();
  }

  function applyTheme(t) {
    if (!S.host || !t) return;
    const vars = {
      '--accent': t.accent, '--dim': t.dim, '--bg': t.bg, '--sf': t.surface,
      '--ra': t.raised, '--bd': t.border, '--bd2': t.border2, '--tx': t.text,
      '--sub': t.sub, '--danger': t.danger, '--warn': t.warn, '--ok': t.ok,
    };
    Object.keys(vars).forEach(k => {
      try { if (vars[k]) S.host.style.setProperty(k, vars[k]); } catch (_) {}
    });
  }

  function applyWallpaper(w) {
    const wall = q('#wall');
    if (!wall) return;
    if (w && w.url) {
      wall.style.backgroundImage = 'url("' + String(w.url).replace(/"/g, '%22') + '")';
      wall.style.opacity = String(w.opacity == null ? 0.1 : w.opacity);
      wall.style.filter = 'brightness(' + String(w.brightness == null ? 1 : w.brightness) + ')';
    } else {
      wall.style.backgroundImage = 'none';
      wall.style.opacity = '0';
    }
  }

  function patchSettings(patch) {
    if (!S.state) return;
    S.selfWrite = Date.now();
    S.state.settings = Object.assign({}, S.state.settings, patch);
    BIPX.saveState({ [KEYS.settings]: S.state.settings });
  }

  function saveKey(key, value) {
    if (S.state) S.state[key] = value;
    S.selfWrite = Date.now();
    BIPX.saveState({ [key]: value });
  }

  function loadStats() {
    try {
      chrome.storage.local.get([KEYS.stats], raw => {
        const s = (raw && raw[KEYS.stats]) || {};
        S.stats = Object.assign({ captured: 0, blocked: 0, patched: 0, held: 0 }, s);
        renderStats();
      });
    } catch (_) {}
  }

  function renderStats() {
    const c = q('#st-captured'), b = q('#st-blocked'), p = q('#st-patched');
    if (c) c.textContent = String(S.stats.captured || 0);
    if (b) b.textContent = String(S.stats.blocked || 0);
    if (p) p.textContent = String(S.stats.patched || 0);
  }

  function sendMsg(msg, cb) {
    try {
      chrome.runtime.sendMessage(msg, res => {
        const err = chrome.runtime.lastError;
        if (err) { cb && cb(null); return; }
        cb && cb(res);
      });
    } catch (_) { cb && cb(null); }
  }

  function requestHistory() {
    sendMsg({ type: 'history:list', limit: MAX_LIST }, res => {
      if (!res || !Array.isArray(res.items)) return;
      S.history = res.items;
      renderAllLists();
      updateBadge();
    });
  }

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

  function getHistoryItem(id) {
    return new Promise(resolve => {
      sendMsg({ type: 'history:item', id }, res => resolve(res && res.item ? res.item : null));
    });
  }

  function download(name, text) {
    try {
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      (document.body || document.documentElement).appendChild(a);
      a.click();
      setTimeout(() => { try { a.remove(); URL.revokeObjectURL(url); } catch (_) {} }, 1500);
    } catch (_) { toast('Falha ao exportar', 'err'); }
  }

  function copy(text, label) {
    const s = text == null ? '' : String(text);
    const done = () => toast((label ? label + ' ' : '') + 'copiado', 'ok');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(s).then(done).catch(() => fallbackCopy(s, done));
        return;
      }
    } catch (_) {}
    fallbackCopy(s, done);
  }

  function fallbackCopy(s, done) {
    try {
      const ta = el('textarea');
      ta.value = s;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      S.shadow.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      if (ok) done(); else toast('Não foi possível copiar', 'err');
    } catch (_) { toast('Não foi possível copiar', 'err'); }
  }

  function toast(msg, type) {
    const box = q('#toasts');
    if (!box) return;
    const t = el('div', 'toast ' + (type || ''), msg);
    box.appendChild(t);
    setTimeout(() => { try { t.remove(); } catch (_) {} }, 2600);
  }

  /* ── filtering / lists ───────────────────────────────────── */

  function hiddenByState(r) {
    if (!r) return true;
    if (!S.state) return false;
    if (S.state.ignored.indexOf(r.url) !== -1) return true;
    if (S.state.blocked.indexOf(r.url) !== -1) return true;
    return false;
  }

  function matches(r, query) {
    if (hiddenByState(r)) return false;
    if (S.state && S.state.settings.filterGet && r.method === 'GET' && Number(r.status) >= 200 && Number(r.status) < 300) {
      const hasRes = r.hasResBody != null ? !!r.hasResBody : (r.resB != null && String(r.resB).trim() !== '');
      if (!hasRes) return false;
    }
    if (query) {
      const hay = (String(r.method || '') + ' ' + String(r.url || '') + ' ' + String(r.status == null ? '' : r.status) + ' ' + String(r.stxt || '')).toLowerCase();
      if (hay.indexOf(query.toLowerCase()) === -1) return false;
    }
    return true;
  }

  function listFor(kind, query) {
    return S.history.filter(r => (kind === 'send' ? BIPX.isSend(r) : !BIPX.isSend(r)) && matches(r, query));
  }

  function sizeOf(r) {
    let n = 0;
    if (r.reqB != null) n += String(r.reqB).length;
    if (r.resB != null) n += String(r.resB).length;
    if (!n && r.size) n = Number(r.size) || 0;
    return n;
  }

  function pathOf(url) {
    try {
      const u = new URL(url);
      return u.pathname + u.search + u.hash;
    } catch (_) { return String(url || ''); }
  }

  function renderRow(r, pip) {
    const row = el('button', 'row');
    row.type = 'button';
    row.title = r.method + ' ' + r.url;
    const m = el('span', 'm ' + BIPX.methodClass(r.method), String(r.method || 'GET').slice(0, 4));
    const u = el('span', 'u');
    const host = BIPX.hostOf(r.url);
    if (host) u.appendChild(el('span', 'host', host + ' '));
    u.appendChild(document.createTextNode(pathOf(r.url)));
    const st = el('span', 'st ' + BIPX.statusClass(r.status), r.status == null ? '…' : String(r.status));
    const t = el('span', 't', BIPX.relTime(r.ts));
    const sz = el('span', 'sz', BIPX.bytes(sizeOf(r)));
    row.appendChild(m);
    row.appendChild(u);
    if (r.patched) row.appendChild(el('span', 'star', '★'));
    if (r.blocked) row.appendChild(el('span', 'blk', '⊘'));
    row.appendChild(st);
    row.appendChild(t);
    if (!pip) row.appendChild(sz);
    bipOn(row, 'click', () => {
      if (pip) setMin(0);
      openDetail(r);
    });
    return row;
  }

  function emptyBox(html) {
    const d = el('div', 'empty');
    d.innerHTML = html;
    return d;
  }

  function renderListInto(container, kind) {
    if (!container) return;
    const keepTop = container.scrollTop;
    clear(container);
    const items = listFor(kind, S.q[kind]);
    if (!items.length) {
      container.appendChild(emptyBox(kind === 'send'
        ? '<b>Nenhum envio capturado.</b><br>Requisições POST/PUT/PATCH/DELETE e GETs com corpo aparecem aqui.'
        : '<b>Nenhuma recepção capturada.</b><br>Respostas de fetch/XHR aparecem aqui.'));
      return;
    }
    const frag = document.createDocumentFragment();
    items.forEach(r => frag.appendChild(renderRow(r)));
    container.appendChild(frag);
    container.scrollTop = keepTop;
  }

  function renderAllLists() {
    renderListInto(q('#list-send'), 'send');
    renderListInto(q('#list-recv'), 'recv');
    renderPip();
  }

  const renderThrottled = BIPX.throttle(() => {
    renderAllLists();
    updateBadge();
  }, 120);

  function updateBadge() {
    const vis = S.history.filter(r => !hiddenByState(r));
    const n = vis.length;
    const b = q('#badge'); if (b) b.textContent = String(n);
    const o = q('#orb-n'); if (o) o.textContent = String(n);
    const ts = q('#tc-send'); if (ts) ts.textContent = String(vis.filter(BIPX.isSend).length);
    const tr = q('#tc-recv'); if (tr) tr.textContent = String(vis.filter(r => !BIPX.isSend(r)).length);
    const ti = q('#tc-icp'); if (ti) ti.textContent = String(S.held.length);
    if (S.opts && S.opts.badge) S.opts.badge(n);
  }

  function renderPip() {
    const box = q('#pip-list');
    if (!box) return;
    clear(box);
    const items = S.history.filter(r => !hiddenByState(r)).slice(0, 12);
    if (!items.length) { box.appendChild(emptyBox('<b>Sem tráfego.</b>')); return; }
    items.forEach(r => box.appendChild(renderRow(r, true)));
  }

  function tickTimes() {
    if (!S.mounted) return;
    renderListInto(q('#list-send'), 'send');
    renderListInto(q('#list-recv'), 'recv');
  }


  /* ── detail ──────────────────────────────────────────────── */

  function bodyView(v) {
    if (v == null) return '';
    let s;
    if (typeof v === 'string') s = v;
    else { try { s = JSON.stringify(v, null, 2); } catch (_) { s = String(v); } }
    const j = BIPX.tryJson(s);
    if (j != null && typeof j === 'object') { try { s = JSON.stringify(j, null, 2); } catch (_) {} }
    if (s.length > BIPX.MAX_VIEW_BODY) s = s.slice(0, BIPX.MAX_VIEW_BODY) + '\n…[' + (s.length - BIPX.MAX_VIEW_BODY) + ' caracteres omitidos]';
    return s;
  }

  function addMeta(grid, k, v, cls) {
    grid.appendChild(el('span', 'k', k));
    grid.appendChild(el('span', 'v' + (cls ? ' ' + cls : ''), v));
  }

  function section(title, text, copyable, badges) {
    const sec = el('div', 'sec');
    const head = el('div', 'sec-h');
    head.appendChild(el('span', 't', title));
    (badges || []).forEach(b => head.appendChild(el('span', b.cls, b.text)));
    if (copyable) {
      const c = el('button', 'copy', '⧉ Copiar');
      c.type = 'button';
      bipOn(c, 'click', () => copy(text, title));
      head.appendChild(c);
    }
    const pre = el('pre', 'code' + (text ? '' : ' empty-code'), text || '(vazio)');
    sec.appendChild(head);
    sec.appendChild(pre);
    return sec;
  }

  async function openDetail(r) {
    if (!r) return;
    S.cur = r;
    S.detailOpen = true;
    showOverlay('det');
    const title = q('#det-title');
    if (title) title.textContent = String(r.method || '') + ' ' + String(r.url || '');
    const body = q('#det-body');
    if (body) { clear(body); body.appendChild(el('div', 'empty', 'Carregando…')); }
    if (r.reqB == null && r.resB == null) {
      const full = await getHistoryItem(r.id);
      if (full) {
        Object.assign(r, full);
        const i = S.history.findIndex(x => x.id === r.id);
        if (i >= 0) S.history[i] = r;
      }
    }
    if (S.cur === r) renderDetail(r);
  }

  function renderDetail(r) {
    const body = q('#det-body');
    if (!body || !r) return;
    clear(body);
    const meta = el('div', 'det-meta');
    addMeta(meta, 'URL', r.url || '');
    addMeta(meta, 'Método', String(r.method || 'GET'));
    addMeta(meta, 'Status', (r.status == null ? '—' : String(r.status)) + ' ' + String(r.stxt || ''), BIPX.statusClass(r.status));
    addMeta(meta, 'Tipo', r.kind === 'xhr' ? 'XHR' : r.kind === 'fetch' ? 'Fetch' : String(r.kind || '—'));
    addMeta(meta, 'Quando', r.ts ? new Date(r.ts).toLocaleString() : '—');
    if (r.dur != null) addMeta(meta, 'Duração', r.dur + ' ms');
    addMeta(meta, 'Tamanho', BIPX.bytes(sizeOf(r)));
    if (r.overrideStatus) addMeta(meta, 'Status real', String(r.status) + ' (site vê ' + r.overrideStatus + ')', 'warn');
    if (r.blocked) addMeta(meta, 'Bloqueado', 'sim', 'danger');
    body.appendChild(meta);

    const reqH = JSON.stringify(r.reqH || {}, null, 2);
    const resH = JSON.stringify(r.resH || {}, null, 2);
    const badges = r.patched ? [{ cls: 'badge-patch', text: '★ PATCHED' }] : [];
    body.appendChild(section('Request headers', reqH, true));
    body.appendChild(section('Request body', bodyView(r.reqB), true));
    body.appendChild(section('Response headers', resH, true));
    body.appendChild(section('Response body', bodyView(r.resB), true, badges));
  }

  function curlFor(r) {
    const parts = ['curl -X ' + String(r.method || 'GET').toUpperCase(), "'" + String(r.url || '').replace(/'/g, "'\\''") + "'"];
    const h = r.reqH || {};
    Object.keys(h).forEach(k => {
      parts.push("-H '" + (k + ': ' + h[k]).replace(/'/g, "'\\''") + "'");
    });
    if (r.reqB != null && String(r.reqB) !== '') {
      parts.push("--data-raw '" + String(r.reqB).replace(/'/g, "'\\''") + "'");
    }
    return parts.join(' \\\n  ');
  }

  function setMin(n) {
    const f = Object.assign({}, S.frame, { min: n });
    S.frame = S.opts.setFrame(f, true) || f;
    applyMinClass();
  }

  function hidePanel() {
    const f = Object.assign({}, S.frame, { hidden: true });
    S.frame = S.opts.setFrame(f, true) || f;
  }

  function applyMinClass() {
    const wrap = q('#wrap');
    if (!wrap) return;
    wrap.classList.toggle('min1', S.frame.min === 1);
    wrap.classList.toggle('min2', S.frame.min === 2);
    if (S.host) S.host.setAttribute('data-min', String(S.frame.min || 0));
    if (S.frame.min === 2) renderPip();
  }

  /* ── held / intercept ────────────────────────────────────── */

  function renderHeld() {
    const list = q('#held-list');
    if (!list) return;
    clear(list);
    const send = S.held.filter(h => h.phase === 'request').length;
    const get = S.held.filter(h => h.phase === 'response').length;
    const a = q('#icp-tc-send'); if (a) a.textContent = String(send);
    const b = q('#icp-tc-get'); if (b) b.textContent = String(get);
    const view = S.held.filter(h => (S.heldView === 'send' ? h.phase === 'request' : h.phase === 'response'));
    if (!view.length) {
      list.appendChild(emptyBox('<b>Nada segurado.</b><br>Ligue a interceptação e ative "Segurar envio/recepção".'));
      return;
    }
    view.forEach(h => {
      const row = el('div', 'held-row');
      row.appendChild(el('span', 'phase ' + (h.phase === 'request' ? 'phase-req' : 'phase-res'), h.phase === 'request' ? 'REQ' : 'RES'));
      row.appendChild(el('span', 'm ' + BIPX.methodClass(h.method), String(h.method || '').slice(0, 4)));
      row.appendChild(el('span', 'u', BIPX.shortUrl(h.url, 70)));
      const acts = el('span', 'acts');
      const ed = el('button', 'tiny', 'Editar'); ed.type = 'button';
      bipOn(ed, 'click', () => openIcpEditor(h));
      const fl = el('button', 'tiny send', 'Soltar'); fl.type = 'button';
      bipOn(fl, 'click', () => decide(h, { drop: false }));
      const dr = el('button', 'tiny drop', 'Bloquear'); dr.type = 'button';
      bipOn(dr, 'click', () => decide(h, { drop: true }));
      acts.appendChild(ed); acts.appendChild(fl); acts.appendChild(dr);
      row.appendChild(acts);
      list.appendChild(row);
    });
  }

  function decide(h, dec) {
    S.held = S.held.filter(x => !(x.id === h.id && x.phase === h.phase));
    if (S.icpEdit && S.icpEdit.id === h.id && S.icpEdit.phase === h.phase) closeIcpEditor();
    S.opts.sendDown(Object.assign({ __BIPX_DECISION__: true, id: h.id }, dec));
    renderHeld();
    updateBadge();
  }

  function flowAll() {
    if (!S.held.length) { toast('Nada para fluir', 'warn'); return; }
    const items = S.held.slice();
    S.held = [];
    items.forEach(h => S.opts.sendDown({ __BIPX_DECISION__: true, id: h.id, drop: false }));
    renderHeld(); updateBadge();
    toast(items.length + ' item(ns) liberado(s)', 'ok');
  }

  function flowVisible() {
    const phase = S.heldView === 'send' ? 'request' : 'response';
    const items = S.held.filter(h => h.phase === phase);
    if (!items.length) { toast('Nada nesta aba', 'warn'); return; }
    S.held = S.held.filter(h => h.phase !== phase);
    items.forEach(h => S.opts.sendDown({ __BIPX_DECISION__: true, id: h.id, drop: false }));
    renderHeld(); updateBadge();
    toast(items.length + ' item(ns) liberado(s)', 'ok');
  }

  function openIcpEditor(h) {
    S.icpEdit = h;
    const meta = q('#ie-meta');
    if (meta) {
      clear(meta);
      addMeta(meta, 'Método', h.method || '');
      addMeta(meta, 'URL', h.url || '');
      addMeta(meta, 'Tipo', h.kind || '');
    }
    const phase = q('#ie-phase');
    if (phase) phase.textContent = h.phase === 'request' ? 'REQUEST' : 'RESPONSE';
    const isReq = h.phase === 'request';
    q('#ie-req').classList.toggle('hidden', !isReq);
    q('#ie-res').classList.toggle('hidden', isReq);
    if (isReq) {
      q('#ie-method').value = h.method || 'GET';
      q('#ie-url').value = h.url || '';
      q('#ie-headers').value = JSON.stringify(h.reqH || {}, null, 2);
      q('#ie-body').value = h.reqB == null ? '' : String(h.reqB);
    } else {
      q('#ie-rstatus').value = h.overrideStatus != null ? String(h.overrideStatus) : (h.status != null ? String(h.status) : '');
      q('#ie-rbody').value = h.resB == null ? '' : String(h.resB);
    }
    showOverlay('icp');
  }

  function closeIcpEditor() {
    S.icpEdit = null;
    hideOverlay('icp');
  }

  function flowIcpEditor() {
    const h = S.icpEdit;
    if (!h) return;
    if (h.phase === 'request') {
      let headers;
      try { headers = JSON.parse(q('#ie-headers').value || '{}'); }
      catch (_) { toast('Headers: JSON inválido', 'err'); return; }
      const req = {
        method: String(q('#ie-method').value || 'GET').toUpperCase(),
        url: q('#ie-url').value,
        headers,
      };
      const original = h.reqB == null ? '' : String(h.reqB);
      const body = q('#ie-body').value;
      if (body !== original) req.body = body;
      decide(h, { drop: false, req });
    } else {
      const dec = { drop: false };
      const original = h.resB == null ? '' : String(h.resB);
      const body = q('#ie-rbody').value;
      if (body !== original) dec.resBody = body;
      const st = parseInt(q('#ie-rstatus').value, 10);
      if (Number.isFinite(st) && st >= 100 && st <= 599 && st !== h.status) dec.resStatus = st;
      decide(h, dec);
    }
  }


  /* ── substitution rules ──────────────────────────────────── */

  function modeTag(m) {
    return m === 'var' ? '{}' : m === 'regex' ? '.*' : m === 'code' ? '#' : 'Aa';
  }

  function ruleFlags(r) {
    const f = [];
    f.push(r.phase === 'request' ? 'REQ' : r.phase === 'both' ? 'REQ+RES' : 'RES');
    if (r.applyGet !== false) f.push('GET');
    if (r.applyPost !== false) f.push('POST');
    if (r.mode === 'var' && r.deepSearch) f.push('DEEP');
    if (r.url) f.push('URL:' + BIPX.shortUrl(r.url, 18));
    return f.join(' · ');
  }

  function renderRules() {
    const body = q('#rules-body-inner');
    const badge = q('#rules-badge');
    if (!body || !S.state) return;
    const rules = S.state.rules;
    const active = rules.filter(r => r.enabled !== false).length;
    if (badge) badge.textContent = active ? (active + ' ativa(s)') : (rules.length + ' regra(s)');
    clear(body);
    if (!rules.length) {
      body.appendChild(el('div', 'empty', 'Nenhuma condição. Adicione uma para reescrever respostas.'));
      return;
    }
    rules.forEach((r, idx) => {
      const row = el('div', 'rule-row' + (r.enabled === false ? ' off' : ''));
      row.appendChild(el('span', 'tag', modeTag(r.mode)));
      const txt = el('div', 'txt');
      txt.appendChild(el('div', 'f', r.mode === 'code' ? ('URL: ' + (r.url || '*')) : (r.find || '(vazio)')));
      txt.appendChild(el('div', 'r', (r.mode === 'code' ? '→ status ' : '→ ') + (r.replace == null ? '' : r.replace)));
      txt.appendChild(el('div', 'r', ruleFlags(r)));
      row.appendChild(txt);
      const tog = el('label', 'tog');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = r.enabled !== false;
      tog.appendChild(cb);
      tog.appendChild(el('span', 'sl'));
      bindToggle(cb, checked => {
        r.enabled = checked;
        saveKey(KEYS.rules, S.state.rules);
        renderRules();
      });
      row.appendChild(tog);
      const acts = el('span', 'acts');
      acts.appendChild(iconBtn('tiny', 'up', 'Subir', () => moveRule(idx, -1)));
      acts.appendChild(iconBtn('tiny', 'down', 'Descer', () => moveRule(idx, 1)));
      acts.appendChild(iconBtn('tiny', 'edit', 'Editar', () => openRuleModal(idx)));
      acts.appendChild(iconBtn('tiny drop', 'del', 'Excluir', () => {
        if (!confirm('Excluir esta condição?')) return;
        S.state.rules.splice(idx, 1);
        saveKey(KEYS.rules, S.state.rules);
        renderRules();
      }));
      row.appendChild(acts);
      body.appendChild(row);
    });
  }

  function moveRule(idx, dir) {
    const a = S.state.rules;
    const j = idx + dir;
    if (j < 0 || j >= a.length) return;
    const t = a[idx]; a[idx] = a[j]; a[j] = t;
    saveKey(KEYS.rules, a);
    renderRules();
  }

  function openRuleModal(idx) {
    if (!S.state) return;
    const isEdit = typeof idx === 'number';
    const r = isEdit ? S.state.rules[idx] : {
      mode: 'text', url: '', find: '', replace: '', phase: 'response',
      applyGet: true, applyPost: true, deepSearch: false, enabled: true,
    };
    S.ruleEdit = isEdit ? idx : null;
    S.ruleMode = r.mode || 'text';
    const title = q('#mr-title');
    if (title) title.textContent = isEdit ? 'Editar condição' : 'Nova condição';
    q('#mr-url').value = r.url || '';
    q('#mr-find').value = r.find || '';
    q('#mr-replace').value = r.replace || '';
    q('#mr-get').checked = r.applyGet !== false;
    q('#mr-post').checked = r.applyPost !== false;
    q('#mr-deep').checked = !!r.deepSearch;
    q('#mr-phase').value = r.phase || 'response';
    syncRuleMode(S.ruleMode);
    showModal('m-rule');
  }

  function syncRuleMode(mode) {
    S.ruleMode = mode;
    qa('.mode-btn').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    const findWrap = q('#mr-find-wrap');
    const phaseWrap = q('#mr-phase-wrap');
    const deepWrap = q('#mr-deep-wrap');
    const fl = q('#mr-find-label');
    const rl = q('#mr-replace-label');
    const fi = q('#mr-find');
    const ri = q('#mr-replace');
    const hint = q('#mr-hint');
    const urlLabel = q('#mr-url-label');
    findWrap.classList.toggle('hidden', mode === 'code');
    phaseWrap.classList.toggle('hidden', mode === 'code');
    deepWrap.style.opacity = mode === 'var' ? '1' : '.35';
    q('#mr-deep').disabled = mode !== 'var';
    urlLabel.textContent = mode === 'code' ? 'URL contém (vazio = todas as respostas)' : 'URL contém (vazio = todas)';
    if (mode === 'var') {
      fl.textContent = 'Nome da chave JSON';
      fi.placeholder = 'success';
      rl.textContent = 'Novo valor';
      ri.placeholder = 'true';
      hint.innerHTML = 'Substitui o <b>valor</b> da chave, preservando o resto do JSON. <b>Deep search</b> percorre objetos/arrays aninhados.';
    } else if (mode === 'regex') {
      fl.textContent = 'Expressão regular';
      fi.placeholder = '"token"\\s*:\\s*"[^"]+"';
      rl.textContent = 'Substituir por';
      ri.placeholder = '"token": "novo"';
      hint.innerHTML = 'Regex global (<b>/g</b>). Use <b>$1</b>, <b>$2</b>… para grupos de captura.';
    } else if (mode === 'code') {
      rl.textContent = 'Novo status (200–599)';
      ri.placeholder = '200';
      hint.innerHTML = 'Troca o <b>código HTTP</b> que o site vê (o corpo não muda). Use o campo URL para limitar.';
    } else {
      fl.textContent = 'Find (texto exato)';
      fi.placeholder = '"success": false';
      rl.textContent = 'Substituir por';
      ri.placeholder = '"success": true';
      hint.innerHTML = 'Substitui todas as ocorrências do texto literal.';
    }
  }

  function saveRule() {
    const mode = S.ruleMode;
    const url = q('#mr-url').value.trim();
    const find = q('#mr-find').value;
    const replace = q('#mr-replace').value;
    const phase = q('#mr-phase').value;
    const applyGet = q('#mr-get').checked;
    const applyPost = q('#mr-post').checked;
    const deepSearch = q('#mr-deep').checked;
    if (mode === 'code') {
      const n = parseInt(replace.trim(), 10);
      if (!Number.isFinite(n) || n < 200 || n > 599) { toast('Status inválido (200–599)', 'err'); return; }
    } else if (!find) {
      toast('O campo Find não pode ser vazio', 'err');
      return;
    }
    const rule = {
      mode,
      url,
      find: mode === 'code' ? '' : find,
      replace,
      phase: mode === 'code' ? 'response' : phase,
      applyGet,
      applyPost,
      deepSearch: mode === 'var' ? deepSearch : false,
      enabled: true,
    };
    if (S.ruleEdit != null) {
      rule.enabled = S.state.rules[S.ruleEdit].enabled !== false;
      rule.id = S.state.rules[S.ruleEdit].id;
      S.state.rules[S.ruleEdit] = rule;
    } else {
      rule.id = BIPX.uid('r');
      S.state.rules.push(rule);
    }
    saveKey(KEYS.rules, S.state.rules);
    renderRules();
    hideModal('m-rule');
    toast(S.ruleEdit != null ? 'Condição atualizada' : 'Condição adicionada', 'ok');
    S.ruleEdit = null;
  }

  /* ── automatic block rules ───────────────────────────────── */

  function renderBlockRules() {
    const box = q('#icp-rules');
    if (!box || !S.state) return;
    clear(box);
    const rules = S.state.blockRules;
    if (!rules.length) {
      box.appendChild(el('div', 'empty', 'Nenhuma regra de bloqueio automático.'));
      return;
    }
    rules.forEach((r, idx) => {
      const row = el('div', 'rule-row' + (r.enabled === false ? ' off' : ''));
      row.appendChild(el('span', 'tag', 'BLK'));
      const txt = el('div', 'txt');
      txt.appendChild(el('div', 'f', (r.url || '*') + ' · ' + (r.method || 'ANY') + ' · ' + (r.phase || 'request')));
      row.appendChild(txt);
      const tog = el('label', 'tog');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = r.enabled !== false;
      tog.appendChild(cb);
      tog.appendChild(el('span', 'sl'));
      bindToggle(cb, checked => {
        r.enabled = checked;
        saveKey(KEYS.blockRules, rules);
        renderBlockRules();
      });
      row.appendChild(tog);
      const acts = el('span', 'acts');
      acts.appendChild(iconBtn('tiny', 'edit', 'Editar', () => openBlockModal(idx)));
      acts.appendChild(iconBtn('tiny drop', 'del', 'Excluir', () => {
        if (!confirm('Excluir esta regra?')) return;
        rules.splice(idx, 1);
        saveKey(KEYS.blockRules, rules);
        renderBlockRules();
      }));
      row.appendChild(acts);
      box.appendChild(row);
    });
  }

  function openBlockModal(idx) {
    if (!S.state) return;
    const isEdit = typeof idx === 'number';
    const r = isEdit ? S.state.blockRules[idx] : { url: '', method: 'ANY', phase: 'request', enabled: true };
    S.blockEdit = isEdit ? idx : null;
    q('#mb-title').textContent = isEdit ? 'Editar regra de bloqueio' : 'Nova regra de bloqueio';
    q('#mb-url').value = r.url || '';
    q('#mb-method').value = r.method || 'ANY';
    q('#mb-phase').value = r.phase || 'request';
    showModal('m-block');
  }

  function saveBlock() {
    const rule = {
      url: q('#mb-url').value.trim(),
      method: q('#mb-method').value,
      phase: q('#mb-phase').value,
      enabled: true,
    };
    if (S.blockEdit != null) {
      rule.enabled = S.state.blockRules[S.blockEdit].enabled !== false;
      rule.id = S.state.blockRules[S.blockEdit].id;
      S.state.blockRules[S.blockEdit] = rule;
    } else {
      rule.id = BIPX.uid('b');
      S.state.blockRules.push(rule);
    }
    saveKey(KEYS.blockRules, S.state.blockRules);
    renderBlockRules();
    hideModal('m-block');
    toast(S.blockEdit != null ? 'Regra atualizada' : 'Regra adicionada', 'ok');
    S.blockEdit = null;
  }

  /* ── repeater ────────────────────────────────────────────── */

  function openRep(r) {
    if (!r) return;
    S.repItem = r;
    S.repId = BIPX.uid('rep');
    q('#rp-method').value = r.method || 'GET';
    q('#rp-url').value = r.url || '';
    q('#rp-headers').value = JSON.stringify(r.reqH || {}, null, 2);
    q('#rp-body').value = r.reqB == null ? '' : (typeof r.reqB === 'string' ? r.reqB : JSON.stringify(r.reqB, null, 2));
    q('#rp-result').textContent = '—';
    updateRepPreview();
    showOverlay('rep');
  }

  function updateRepPreview() {
    const box = q('#rp-prev');
    if (!box) return;
    box.textContent = (q('#rp-method').value || '') + ' ' + (q('#rp-url').value || '') +
      '\n\nHeaders:\n' + (q('#rp-headers').value || '{}') +
      '\n\nBody:\n' + (q('#rp-body').value || '[vazio]');
  }

  function sendRep() {
    let headers;
    try { headers = JSON.parse(q('#rp-headers').value || '{}'); }
    catch (_) { toast('Headers: JSON inválido', 'err'); return; }
    const method = String(q('#rp-method').value || 'GET').toUpperCase();
    const url = q('#rp-url').value.trim();
    if (!url) { toast('URL vazia', 'err'); return; }
    q('#rp-result').textContent = 'Enviando…';
    S.opts.sendDown({
      __BIPX_REPEATER__: true,
      id: S.repId,
      method,
      url,
      headers,
      body: q('#rp-body').value,
    });
  }

  /* ── overlay / modal helpers ─────────────────────────────── */

  function showOverlay(name) {
    qa('.overlay').forEach(o => o.classList.toggle('on', o.id === 'ov-' + name));
  }

  function hideOverlay(name) {
    const o = q('#ov-' + name);
    if (o) o.classList.remove('on');
    if (name === 'det') { S.detailOpen = false; S.cur = null; }
  }

  function showModal(id) {
    const m = q('#' + id);
    if (m) m.classList.add('on');
  }

  function hideModal(id) {
    const m = q('#' + id);
    if (m) m.classList.remove('on');
  }


  /* ── config UI ───────────────────────────────────────────── */

  function syncSizeUI() {
    const w = Math.round(S.frame.w);
    const h = Math.round(S.frame.h);
    const lw = q('#lw'), lh = q('#lh');
    if (lw) lw.textContent = w + 'px';
    if (lh) lh.textContent = h + 'px';
    const sw = q('#sl-w'), sh = q('#sl-h');
    if (sw) sw.value = String(w);
    if (sh) sh.value = String(h);
    const lw2 = q('#lw2'), lh2 = q('#lh2');
    if (lw2) lw2.textContent = String(w);
    if (lh2) lh2.textContent = String(h);
  }

  function updateSliderLabels() {
    const op = q('#sl-op'), br = q('#sl-br');
    if (op) {
      const v = Number(op.value).toFixed(2);
      const a = q('#l-op'), b = q('#l-op2');
      if (a) a.textContent = v;
      if (b) b.textContent = v;
    }
    if (br) {
      const v = Number(br.value).toFixed(2);
      const a = q('#l-br'), b = q('#l-br2');
      if (a) a.textContent = v;
      if (b) b.textContent = v;
    }
  }

  function renderColors() {
    const box = q('#colors');
    if (!box || !S.state) return;
    if (box.querySelector('input:focus')) return;
    clear(box);
    const theme = S.state.settings.theme;
    const labels = {
      accent: 'Accent', dim: 'Accent dim', bg: 'Fundo', surface: 'Surface',
      raised: 'Raised', border: 'Border', border2: 'Border 2', text: 'Texto', sub: 'Muted',
    };
    Object.keys(labels).forEach(k => {
      const item = el('label', 'color-item');
      item.appendChild(el('span', '', labels[k]));
      const inp = el('input');
      inp.type = 'color';
      inp.value = theme[k] || '#000000';
      bipOn(inp, 'input', e => {
        const t = Object.assign({}, S.state.settings.theme, { [k]: evTarget(e).value });
        S.state.settings.theme = t;
        patchSettings({ theme: t });
        applyTheme(t);
      });
      item.appendChild(inp);
      box.appendChild(item);
    });
  }

  function syncCfgUI() {
    if (!S.state) return;
    const s = S.state.settings;
    const cap = q('#tog-capture'); if (cap) cap.checked = s.capture !== false;
    const fg = q('#tog-get'); if (fg) fg.checked = !!s.filterGet;
    qa('#fget-send, #fget-recv').forEach(b => b.classList.toggle('on', !!s.filterGet));
    const site = q('#tog-site'); if (site) site.checked = !S.siteDisabled;
    const hint = q('#site-hint');
    if (hint) hint.textContent = S.siteDisabled
      ? 'Desativada neste site — o hook não captura nem intercepta.'
      : 'Captura e interceptação ativas neste site.';
    syncSizeUI();
    renderColors();
    const wp = q('#wp-url');
    if (wp) wp.value = (s.wallpaper && s.wallpaper.url) || '';
    const op = q('#sl-op');
    if (op) op.value = String((s.wallpaper && s.wallpaper.opacity) != null ? s.wallpaper.opacity : 0.1);
    const br = q('#sl-br');
    if (br) br.value = String((s.wallpaper && s.wallpaper.brightness) != null ? s.wallpaper.brightness : 1);
    updateSliderLabels();
    const icp = S.state.intercept;
    const on = q('#icp-on'); if (on) on.checked = !!icp.on;
    const hr = q('#icp-hold-req'); if (hr) hr.checked = icp.holdReq !== false;
    const hs = q('#icp-hold-res'); if (hs) hs.checked = icp.holdRes !== false;
    const st = q('#icp-state'); if (st) st.textContent = icp.on ? 'on' : 'off';
  }

  function setSiteEnabled(enabled) {
    if (!S.state) return;
    const host = location.hostname;
    let list = (S.state.settings.disabledSites || []).slice();
    if (enabled) list = list.filter(p => !BIPX.hostMatches(p, host));
    else if (!list.some(p => BIPX.hostMatches(p, host))) list.push(host);
    patchSettings({ disabledSites: list });
    S.siteDisabled = !enabled;
    const t = q('#tog-site'); if (t) t.checked = enabled;
    const hint = q('#site-hint');
    if (hint) hint.textContent = enabled
      ? 'Captura e interceptação ativas neste site.'
      : 'Desativada neste site — o hook não captura nem intercepta.';
    toast(enabled ? 'Site ativado' : 'Site desativado', enabled ? 'ok' : 'warn');
  }

  function ignoreUrl(url) {
    if (!url || !S.state) return;
    if (S.state.ignored.indexOf(url) === -1) {
      S.state.ignored.push(url);
      saveKey(KEYS.ignored, S.state.ignored);
    }
    renderAllLists();
    updateBadge();
    toast('URL marcada como ignorada', 'ok');
  }

  function blockUrl(url) {
    if (!url || !S.state) return;
    if (!confirm('Bloquear todas as requisições para:\n' + url + '?')) return;
    if (S.state.blocked.indexOf(url) === -1) {
      S.state.blocked.push(url);
      saveKey(KEYS.blocked, S.state.blocked);
    }
    renderAllLists();
    updateBadge();
    toast('URL bloqueada', 'warn');
  }

  /* ── wiring ──────────────────────────────────────────────── */

  function wire() {
    qa('[data-act]').forEach(b => bipOn(b, 'click', () => {
      const a = b.dataset.act;
      if (a === 'pip') setMin(1);
      else if (a === 'orb') setMin(2);
      else if (a === 'opts') S.opts.openOptions();
      else if (a === 'close') hidePanel();
    }));

    qa('.tab').forEach(t => bipOn(t, 'click', () => {
      const name = t.dataset.tab;
      S.tab = name;
      qa('.tab').forEach(x => x.classList.toggle('on', x.dataset.tab === name));
      qa('.page').forEach(p => p.classList.toggle('on', p.id === 'pg-' + name));
    }));

    const qs = q('#q-send');
    if (qs) bipOn(qs, 'input', e => { S.q.send = evTarget(e).value; renderListInto(q('#list-send'), 'send'); });
    const qr = q('#q-recv');
    if (qr) bipOn(qr, 'input', e => { S.q.recv = evTarget(e).value; renderListInto(q('#list-recv'), 'recv'); });

    qa('#fget-send, #fget-recv').forEach(b => bipOn(b, 'click', () => {
      if (!S.state) return;
      const v = !S.state.settings.filterGet;
      patchSettings({ filterGet: v });
      qa('#fget-send, #fget-recv').forEach(x => x.classList.toggle('on', v));
      const tg = q('#tog-get'); if (tg) tg.checked = v;
      renderAllLists();
      updateBadge();
    }));

    const ion = q('#icp-on');
    if (ion) bindToggle(ion, checked => {
      if (!S.state) return;
      const icp = Object.assign({}, S.state.intercept, { on: checked });
      S.state.intercept = icp;
      saveKey(KEYS.intercept, icp);
      syncCfgUI();
      toast('Interceptação ' + (icp.on ? 'ligada' : 'desligada'), icp.on ? 'ok' : 'warn');
    });
    const hr = q('#icp-hold-req');
    if (hr) bindToggle(hr, checked => {
      if (!S.state) return;
      const icp = Object.assign({}, S.state.intercept, { holdReq: checked });
      S.state.intercept = icp;
      saveKey(KEYS.intercept, icp);
    });
    const hs = q('#icp-hold-res');
    if (hs) bindToggle(hs, checked => {
      if (!S.state) return;
      const icp = Object.assign({}, S.state.intercept, { holdRes: checked });
      S.state.intercept = icp;
      saveKey(KEYS.intercept, icp);
    });

    qa('.subtab').forEach(b => bipOn(b, 'click', () => {
      S.heldView = b.dataset.icpv;
      qa('.subtab').forEach(x => x.classList.toggle('on', x === b));
      renderHeld();
    }));

    const fa = q('#icp-flow-all'); if (fa) bipOn(fa, 'click', flowAll);
    const fv = q('#icp-flow-vis'); if (fv) bipOn(fv, 'click', flowVisible);

    const rt = q('#rules-toggle');
    if (rt) bipOn(rt, 'click', e => {
      if (evTarget(e).closest('#rules-add')) return;
      const body = q('#rules-body');
      if (!body) return;
      body.classList.toggle('open');
      const ch = q('#rules-chevron');
      if (ch) ch.textContent = body.classList.contains('open') ? '⌄' : '›';
    });
    const ra = q('#rules-add'); if (ra) bipOn(ra, 'click', () => openRuleModal());
    const ia = q('#icp-add'); if (ia) bipOn(ia, 'click', () => openBlockModal());

    const cap = q('#tog-capture');
    if (cap) bindToggle(cap, checked => {
      patchSettings({ capture: checked });
      toast(checked ? 'Captura ativa' : 'Captura pausada', checked ? 'ok' : 'warn');
    });
    const tg = q('#tog-get');
    if (tg) bindToggle(tg, checked => {
      patchSettings({ filterGet: checked });
      qa('#fget-send, #fget-recv').forEach(x => x.classList.toggle('on', checked));
      renderAllLists();
      updateBadge();
    });
    const ts = q('#tog-site');
    if (ts) bindToggle(ts, checked => setSiteEnabled(checked));
    const be = q('#banner-enable');
    if (be) bipOn(be, 'click', () => setSiteEnabled(true));

    const clr = q('#btn-clr');
    if (clr) bipOn(clr, 'click', () => {
      if (!confirm('Limpar todo o histórico capturado?')) return;
      sendMsg({ type: 'history:clear' }, () => toast('Histórico limpo', 'ok'));
    });
    const exp = q('#btn-export');
    if (exp) bipOn(exp, 'click', async () => {
      const items = await loadAllHistory();
      if (!items.length) { toast('Nada para exportar', 'warn'); return; }
      download('burpimpure-x-history.json', JSON.stringify(items, null, 2));
      toast('Exportado', 'ok');
    });
    const imp = q('#btn-import');
    const file = q('#file-import');
    if (imp && file) {
      bipOn(imp, 'click', () => file.click());
      bipOn(file, 'change', e => {
        const f = evTarget(e).files && evTarget(e).files[0];
        if (!f) return;
        const fr = new FileReader();
        fr.onload = () => {
          try {
            const arr = JSON.parse(String(fr.result));
            if (!Array.isArray(arr)) throw new Error('formato inválido');
            sendMsg({ type: 'history:import', items: arr }, () => toast('Histórico importado', 'ok'));
          } catch (err) { toast('Importação falhou: ' + err.message, 'err'); }
        };
        fr.readAsText(f);
        evTarget(e).value = '';
      });
    }
    const opts = q('#btn-opts');
    if (opts) bipOn(opts, 'click', () => S.opts.openOptions());

    const sw = q('#sl-w');
    if (sw) {
      bipOn(sw, 'input', e => {
        S.frame = S.opts.setFrame(Object.assign({}, S.frame, { w: Number(evTarget(e).value) }), false) || S.frame;
        syncSizeUI();
      });
      bipOn(sw, 'change', () => { S.opts.setFrame(S.frame, true); });
    }
    const sh = q('#sl-h');
    if (sh) {
      bipOn(sh, 'input', e => {
        S.frame = S.opts.setFrame(Object.assign({}, S.frame, { h: Number(evTarget(e).value) }), false) || S.frame;
        syncSizeUI();
      });
      bipOn(sh, 'change', () => { S.opts.setFrame(S.frame, true); });
    }
    const rp = q('#btn-reset-pos');
    if (rp) bipOn(rp, 'click', () => {
      S.frame = S.opts.setFrame({ x: 14, y: 14, w: 520, h: 680, min: 0, hidden: false }, true) || S.frame;
      applyMinClass();
      syncSizeUI();
    });
    const rth = q('#btn-reset-theme');
    if (rth) bipOn(rth, 'click', () => {
      const t = Object.assign({}, BIPX.THEME_DEFAULTS);
      S.state.settings.theme = t;
      patchSettings({ theme: t });
      applyTheme(t);
      renderColors();
      toast('Tema restaurado', 'ok');
    });

    const wp = q('#wp-url');
    if (wp) bipOn(wp, 'change', e => {
      const w = Object.assign({}, S.state.settings.wallpaper, { url: evTarget(e).value.trim() });
      S.state.settings.wallpaper = w;
      patchSettings({ wallpaper: w });
      applyWallpaper(w);
    });
    const sop = q('#sl-op');
    if (sop) {
      bipOn(sop, 'input', e => {
        const w = Object.assign({}, S.state.settings.wallpaper, { opacity: Number(evTarget(e).value) });
        S.state.settings.wallpaper = w;
        applyWallpaper(w);
        updateSliderLabels();
      });
      bipOn(sop, 'change', () => patchSettings({ wallpaper: S.state.settings.wallpaper }));
    }
    const sbr = q('#sl-br');
    if (sbr) {
      bipOn(sbr, 'input', e => {
        const w = Object.assign({}, S.state.settings.wallpaper, { brightness: Number(evTarget(e).value) });
        S.state.settings.wallpaper = w;
        applyWallpaper(w);
        updateSliderLabels();
      });
      bipOn(sbr, 'change', () => patchSettings({ wallpaper: S.state.settings.wallpaper }));
    }

    const db = q('#det-back'); if (db) bipOn(db, 'click', () => hideOverlay('det'));
    const dr = q('#det-rep'); if (dr) bipOn(dr, 'click', () => { if (S.cur) openRep(S.cur); });
    const dc = q('#det-curl'); if (dc) bipOn(dc, 'click', () => { if (S.cur) copy(curlFor(S.cur), 'cURL'); });
    const di = q('#det-ign'); if (di) bipOn(di, 'click', () => { if (S.cur) ignoreUrl(S.cur.url); });
    const dk = q('#det-blk'); if (dk) bipOn(dk, 'click', () => { if (S.cur) blockUrl(S.cur.url); });

    const rb = q('#rep-back'); if (rb) bipOn(rb, 'click', () => hideOverlay('rep'));
    const rs = q('#rp-send'); if (rs) bipOn(rs, 'click', sendRep);
    const rc = q('#rp-copy'); if (rc) bipOn(rc, 'click', () => copy(q('#rp-result').textContent, 'Resposta'));
    ['#rp-method', '#rp-url', '#rp-headers', '#rp-body'].forEach(sel => {
      const e = q(sel);
      if (e) bipOn(e, 'input', updateRepPreview);
    });

    const ib = q('#ie-back'); if (ib) bipOn(ib, 'click', closeIcpEditor);
    const ifl = q('#ie-flow'); if (ifl) bipOn(ifl, 'click', flowIcpEditor);
    const idr = q('#ie-drop'); if (idr) bipOn(idr, 'click', () => {
      const h = S.icpEdit;
      if (h) { decide(h, { drop: true }); closeIcpEditor(); }
    });

    qa('.mode-btn').forEach(b => bipOn(b, 'click', () => syncRuleMode(b.dataset.mode)));
    const mc = q('#mr-cancel'); if (mc) bipOn(mc, 'click', () => hideModal('m-rule'));
    const ms = q('#mr-save'); if (ms) bipOn(ms, 'click', saveRule);
    const bc = q('#mb-cancel'); if (bc) bipOn(bc, 'click', () => hideModal('m-block'));
    const bs = q('#mb-save'); if (bs) bipOn(bs, 'click', saveBlock);
    qa('.modal-bg').forEach(bg => bipOn(bg, 'click', e => { if (evTarget(e) === bg) bg.classList.remove('on'); }));

    const orb = q('#orb-btn');
    if (orb) bipOn(orb, 'click', () => setMin(0));

    const rz = el('div', 'resize');
    rz.id = 'resize';
    const wrap = q('#wrap');
    if (wrap) wrap.appendChild(rz);
    bipOn(rz, 'pointerdown', e => {
      if (S.frame.min !== 0) return;
      S.resizing = { sx: e.clientX, sy: e.clientY, w: S.frame.w, h: S.frame.h };
      e.preventDefault();
    });

    const hdr = q('#hdr');
    if (hdr) bipOn(hdr, 'pointerdown', e => {
      if (evTarget(e).closest('button')) return;
      if (S.frame.min === 2) return;
      S.dragging = { sx: e.clientX, sy: e.clientY, x: S.frame.x, y: S.frame.y };
      e.preventDefault();
    });

    global.addEventListener('pointermove', e => {
      if (S.dragging) {
        const d = S.dragging;
        const f = Object.assign({}, S.frame, { x: d.x + (e.clientX - d.sx), y: d.y + (e.clientY - d.sy) });
        S.frame = S.opts.setFrame(f, false) || f;
      }
      if (S.resizing) {
        const r = S.resizing;
        const f = Object.assign({}, S.frame, {
          w: Math.max(260, r.w + (e.clientX - r.sx)),
          h: Math.max(200, r.h + (e.clientY - r.sy)),
        });
        S.frame = S.opts.setFrame(f, false) || f;
        syncSizeUI();
      }
    }, true);

    global.addEventListener('pointerup', () => {
      if (S.dragging || S.resizing) S.opts.setFrame(S.frame, true);
      S.dragging = null;
      S.resizing = null;
    }, true);
  }

  /* ── public API used by content.js ───────────────────────── */

  P.onFrame = function (frame) {
    if (!S.mounted) return;
    S.frame = Object.assign({}, S.frame, frame || {});
    applyMinClass();
    syncSizeUI();
  };

  P.onSiteState = function (disabled) {
    if (!S.mounted) return;
    S.siteDisabled = !!disabled;
    const banner = q('#banner');
    if (banner) banner.classList.toggle('hidden', !disabled);
    const t = q('#tog-site');
    if (t) t.checked = !disabled;
    const hint = q('#site-hint');
    if (hint) hint.textContent = disabled
      ? 'Desativada neste site — o hook não captura nem intercepta.'
      : 'Captura e interceptação ativas neste site.';
  };

  P.onCapture = function (item) {
    if (!S.mounted) return;
    if (!item || !item.id) return;
    const i = S.history.findIndex(x => x.id === item.id);
    if (i >= 0) S.history[i] = Object.assign({}, S.history[i], item);
    else S.history.unshift(item);
    if (S.history.length > MAX_LIST) S.history.length = MAX_LIST;
    renderThrottled();
    if (S.detailOpen && S.cur && S.cur.id === item.id) {
      const wasMissing = S.cur.resB == null;
      Object.assign(S.cur, item);
      if (wasMissing && item.resB != null) renderDetail(S.cur);
    }
  };

  P.onHeld = function (item) {
    if (!S.mounted) return;
    if (!item || !item.id) return;
    const i = S.held.findIndex(x => x.id === item.id && x.phase === item.phase);
    if (i >= 0) S.held[i] = Object.assign({}, S.held[i], item);
    else S.held.unshift(item);
    renderHeld();
    updateBadge();
  };

  P.onHeldClear = function (id) {
    if (!S.mounted) return;
    if (id) S.held = S.held.filter(h => h.id !== id);
    else S.held = [];
    renderHeld();
    updateBadge();
  };

  P.onRepeaterResult = function (r) {
    if (!S.mounted) return;
    if (!r || r.id !== S.repId) return;
    const box = q('#rp-result');
    if (!box) return;
    if (!r.ok) {
      box.textContent = 'ERRO: ' + (r.error || 'falha');
      toast('Repeater: ' + (r.error || 'falha'), 'err');
      return;
    }
    const h = Object.keys(r.headers || {}).map(k => k + ': ' + r.headers[k]).join('\n');
    box.textContent = 'HTTP ' + r.status + ' ' + (r.statusText || '') +
      (r.dur != null ? ' · ' + r.dur + 'ms' : '') + '\n\n' + h + '\n\n' +
      (r.body == null ? '[sem corpo]' : r.body);
    toast('Repeater: ' + r.status + ' ' + (r.statusText || ''), Number(r.status) < 400 ? 'ok' : 'err');
  };

  P.onHistoryClear = function () {
    if (!S.mounted) return;
    S.history = [];
    renderAllLists();
    updateBadge();
  };

  P.onHistoryDelete = function (id) {
    if (!S.mounted) return;
    S.history = S.history.filter(x => x.id !== id);
    renderAllLists();
    updateBadge();
  };

  P.onHistoryReset = function (items) {
    if (!S.mounted) return;
    S.history = Array.isArray(items) ? items : [];
    renderAllLists();
    updateBadge();
  };

  /* ── escape closes the topmost layer ─────────────────────── */

  global.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const modal = qa('.modal-bg.on')[0];
    if (modal) { modal.classList.remove('on'); return; }
    const ov = qa('.overlay.on')[0];
    if (ov) {
      ov.classList.remove('on');
      if (ov.id === 'ov-det') { S.detailOpen = false; S.cur = null; }
    }
  }, true);
})(typeof self !== 'undefined' ? self : this);

