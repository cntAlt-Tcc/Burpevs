/* BurpImpure X — panel styles. Injected into a ShadowRoot as a
   constructable stylesheet, so page CSS and CSP cannot touch it. */
(function (global) {
  'use strict';
  const BIPX = global.BIPX;
  if (!BIPX) return;

  BIPX.PANEL_CSS = String.raw`
:host {
  all: initial;
  --accent:#c8ff00; --dim:#7a9900; --bg:#080808; --sf:#0f0f0f; --ra:#161616;
  --bd:#1e1e1e; --bd2:#2a2a2a; --tx:#e2e2e2; --sub:#888; --danger:#ff3d3d;
  --warn:#ffaa00; --ok:#22cc66;
  --mono: ui-monospace, SFMono-Regular, "JetBrains Mono", Menlo, Consolas, "Liberation Mono", monospace;
  --radius: 12px;
  display:block; width:100%; height:100%; position:relative;
  font-family: var(--mono); color: var(--tx);
  pointer-events:auto; isolation:isolate;
  -webkit-font-smoothing: antialiased;
}
*, *::before, *::after { box-sizing:border-box; margin:0; padding:0; }
button, input, textarea, select { font:inherit; color:inherit; }
button { cursor:pointer; }
:host([data-min="2"]) { background:transparent; }

.wrap {
  position:relative; display:flex; flex-direction:column;
  width:100%; height:100%; min-width:0; min-height:0;
  background:var(--bg); border:1px solid var(--bd2); border-radius:var(--radius);
  overflow:hidden; box-shadow:0 18px 50px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.02) inset;
}
.wall { position:absolute; inset:0; background-size:cover; background-position:center; pointer-events:none; opacity:.1; z-index:0; }
.wrap > *:not(.wall) { position:relative; z-index:1; }

/* ── header ── */
.hdr {
  display:flex; align-items:center; gap:8px; padding:8px 10px;
  border-bottom:1px solid var(--bd); background:linear-gradient(180deg, var(--ra), var(--sf));
  cursor:grab; user-select:none; flex:0 0 auto;
}
.hdr:active { cursor:grabbing; }
.logo { width:22px; height:22px; flex:0 0 auto; display:grid; place-items:center; color:var(--accent); }
.logo svg { width:22px; height:22px; display:block; }
.title { font-size:12px; font-weight:700; letter-spacing:.4px; white-space:nowrap; }
.title b { color:var(--accent); font-weight:800; }
.hdr-badge {
  font-size:9px; line-height:1; padding:3px 6px; border-radius:999px;
  background:color-mix(in srgb, var(--accent) 16%, transparent); color:var(--accent);
  border:1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  font-variant-numeric:tabular-nums; min-width:20px; text-align:center;
}
.hdr-spacer { flex:1 1 auto; }
.hbtn {
  display:inline-flex; align-items:center; gap:4px; height:24px; padding:0 7px;
  background:var(--ra); border:1px solid var(--bd2); border-radius:7px;
  color:var(--sub); font-size:9.5px; line-height:1; white-space:nowrap;
}
.hbtn:hover { color:var(--tx); border-color:var(--dim); background:var(--sf); }
.hbtn svg { width:12px; height:12px; }
.hbtn.icon { padding:0; width:26px; justify-content:center; }
.hbtn.close:hover { color:var(--danger); border-color:var(--danger); }

/* ── tabs ── */
.tabs { display:flex; flex:0 0 auto; border-bottom:1px solid var(--bd); background:var(--sf); }
.tab {
  flex:1 1 0; min-width:0; display:flex; align-items:center; justify-content:center; gap:5px;
  height:34px; background:transparent; border:0; border-bottom:2px solid transparent;
  color:var(--sub); font-size:10px; letter-spacing:.2px; white-space:nowrap;
}
.tab:hover { color:var(--tx); }
.tab.on { color:var(--accent); border-bottom-color:var(--accent); background:color-mix(in srgb, var(--accent) 5%, transparent); }
.tab svg { width:13px; height:13px; flex:0 0 auto; }
.tab-count {
  font-size:8.5px; line-height:1; padding:2px 4px; border-radius:999px;
  background:var(--ra); border:1px solid var(--bd2); color:var(--sub);
  font-variant-numeric:tabular-nums; min-width:16px; text-align:center;
}
.tab.on .tab-count { color:var(--accent); border-color:color-mix(in srgb, var(--accent) 40%, transparent); }

/* ── body / pages ── */
.body { position:relative; flex:1 1 auto; min-height:0; display:flex; }
.page { display:none; flex-direction:column; width:100%; height:100%; min-height:0; }
.page.on { display:flex; }

.toolbar { display:flex; align-items:center; gap:6px; padding:6px 8px; border-bottom:1px solid var(--bd); background:var(--sf); flex:0 0 auto; }
.search {
  flex:1 1 auto; min-width:0; height:26px; padding:0 8px; background:var(--bg);
  border:1px solid var(--bd2); border-radius:7px; font-size:10px; outline:none;
}
.search:focus { border-color:var(--dim); }
.mini {
  height:26px; padding:0 8px; border-radius:7px; background:var(--ra);
  border:1px solid var(--bd2); color:var(--sub); font-size:9.5px; white-space:nowrap;
}
.mini:hover { color:var(--tx); border-color:var(--dim); }
.mini.on { color:var(--accent); border-color:color-mix(in srgb, var(--accent) 45%, transparent); }

.list { flex:1 1 auto; min-height:0; overflow:auto; overscroll-behavior:contain; }
.list::-webkit-scrollbar, .scroll::-webkit-scrollbar { width:9px; height:9px; }
.list::-webkit-scrollbar-thumb, .scroll::-webkit-scrollbar-thumb { background:var(--bd2); border-radius:9px; border:2px solid var(--bg); }
.list::-webkit-scrollbar-track, .scroll::-webkit-scrollbar-track { background:transparent; }

.row {
  display:flex; align-items:center; gap:7px; width:100%; padding:6px 9px;
  background:transparent; border:0; border-bottom:1px solid var(--bd);
  text-align:left; color:var(--tx); font-size:10px; line-height:1.25;
}
.row:hover { background:var(--ra); }
.row.sel { background:color-mix(in srgb, var(--accent) 7%, transparent); }
.row .m {
  flex:0 0 auto; font-size:8px; font-weight:700; letter-spacing:.3px; padding:2px 4px;
  border-radius:4px; min-width:34px; text-align:center; border:1px solid var(--bd2); color:var(--sub);
}
.m-get { color:#7fd4ff; border-color:#1d4658; background:#0b1b23; }
.m-post { color:#ffd479; border-color:#5a4413; background:#241c08; }
.m-put { color:#c9a6ff; border-color:#43305e; background:#1b1226; }
.m-del { color:#ff8a8a; border-color:#5a1f1f; background:#240c0c; }
.m-other { color:#9be3b1; border-color:#1e4a2d; background:#0b2014; }
.row .u { flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.row .u .host { color:var(--sub); }
.row .st { flex:0 0 auto; font-size:9px; font-variant-numeric:tabular-nums; }
.st-ok { color:var(--ok); } .st-warn { color:var(--warn); } .st-err { color:var(--danger); }
.row .t { flex:0 0 auto; color:var(--sub); font-size:8.5px; width:28px; text-align:right; font-variant-numeric:tabular-nums; }
.row .sz { flex:0 0 auto; color:var(--sub); font-size:8px; width:44px; text-align:right; font-variant-numeric:tabular-nums; }
.row .star { color:var(--accent); flex:0 0 auto; font-size:10px; }
.row .blk { color:var(--danger); flex:0 0 auto; font-size:10px; }
.empty { padding:26px 16px; text-align:center; color:var(--sub); font-size:10px; line-height:1.6; }
.empty b { color:var(--tx); }

/* ── intercept ── */
.icp { display:flex; flex-direction:column; min-height:0; height:100%; }
.icp-head { display:flex; align-items:center; gap:8px; padding:8px 10px; border-bottom:1px solid var(--bd); flex:0 0 auto; }
.icp-head .lbl { font-size:10px; color:var(--sub); }
.icp-head .lbl b { color:var(--tx); }
.icp-head .lbl .on { color:var(--accent); }
.icp-opts { display:flex; gap:10px; padding:6px 10px; border-bottom:1px solid var(--bd); background:var(--sf); flex-wrap:wrap; flex:0 0 auto; }
.icp-sub { display:flex; align-items:center; gap:6px; padding:0 8px; border-bottom:1px solid var(--bd); background:var(--sf); flex:0 0 auto; }
.icp-sub .subtab {
  height:28px; padding:0 10px; background:transparent; border:0; border-bottom:2px solid transparent;
  color:var(--sub); font-size:9.5px; display:flex; align-items:center; gap:5px;
}
.icp-sub .subtab.on { color:var(--accent); border-bottom-color:var(--accent); }
.icp-sub .grow { flex:1 1 auto; }
.held-list { flex:1 1 auto; min-height:80px; overflow:auto; }
.held-row {
  display:flex; align-items:center; gap:7px; padding:6px 9px; border-bottom:1px solid var(--bd);
  font-size:10px; flex-wrap:wrap;
}
.held-row .phase { font-size:8px; font-weight:700; padding:2px 4px; border-radius:4px; border:1px solid var(--bd2); }
.phase-req { color:#7fd4ff; border-color:#1d4658; }
.phase-res { color:#ffd479; border-color:#5a4413; }
.held-row .u { flex:1 1 120px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.held-row .acts { display:flex; gap:4px; flex:0 0 auto; }
.tiny {
  height:22px; padding:0 6px; border-radius:6px; background:var(--ra);
  border:1px solid var(--bd2); color:var(--sub); font-size:8.5px; white-space:nowrap;
}
.tiny:hover { color:var(--tx); border-color:var(--dim); }
.tiny.send:hover { color:var(--accent); border-color:var(--accent); }
.tiny.drop:hover { color:var(--danger); border-color:var(--danger); }

.section-label {
  display:flex; align-items:center; gap:6px; padding:7px 10px 5px; font-size:8.5px;
  letter-spacing:.7px; text-transform:uppercase; color:var(--sub); border-top:1px solid var(--bd);
  background:var(--bg); flex:0 0 auto;
}
.section-label .grow { flex:1 1 auto; }
.rules-list { max-height:36%; overflow:auto; flex:0 0 auto; }
.rule-row { display:flex; align-items:center; gap:6px; padding:5px 9px; border-bottom:1px solid var(--bd); font-size:9.5px; }
.rule-row .tag { font-size:7.5px; padding:1px 4px; border-radius:3px; border:1px solid var(--bd2); color:var(--sub); }
.rule-row .txt { flex:1 1 auto; min-width:0; overflow:hidden; }
.rule-row .txt .f { color:var(--tx); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.rule-row .txt .r { color:var(--sub); font-size:8.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.rule-row.off { opacity:.45; }
.rule-row .acts { display:flex; gap:2px; flex:0 0 auto; }

/* ── toggles ── */
.tog { position:relative; display:inline-flex; align-items:center; width:28px; height:16px; flex:0 0 auto; cursor:pointer; }
.tog input { position:absolute; inset:0; width:100%; height:100%; opacity:0; margin:0; cursor:pointer; z-index:2; }
.tog .sl { position:absolute; inset:0; background:var(--bd2); border-radius:999px; transition:background .15s; pointer-events:none; }
.tog .sl::after { content:""; position:absolute; top:2px; left:2px; width:12px; height:12px; border-radius:50%; background:var(--sub); transition:transform .15s, background .15s; }
.tog input:checked + .sl { background:color-mix(in srgb, var(--accent) 30%, var(--bd2)); }
.tog input:checked + .sl::after { transform:translateX(12px); background:var(--accent); }
.opt { display:flex; align-items:center; gap:6px; font-size:9px; color:var(--sub); white-space:nowrap; }
.opt b { color:var(--tx); font-weight:500; }

/* ── config ── */
.cfg { flex:1 1 auto; min-height:0; overflow:auto; padding:8px 10px 18px; }
.cfg-sec { border:1px solid var(--bd); border-radius:9px; background:var(--sf); margin-bottom:8px; overflow:hidden; }
.cfg-sec > h4 { font-size:8.5px; letter-spacing:.7px; text-transform:uppercase; color:var(--sub); padding:7px 9px; border-bottom:1px solid var(--bd); font-weight:600; }
.cfg-row { display:flex; align-items:center; gap:8px; padding:7px 9px; border-bottom:1px solid var(--bd); font-size:9.5px; }
.cfg-row:last-child { border-bottom:0; }
.cfg-row .grow { flex:1 1 auto; }
.cfg-row .hint { color:var(--sub); font-size:8.5px; line-height:1.45; }
.cfg-actions { display:flex; gap:5px; flex-wrap:wrap; padding:8px 9px; }
.btn {
  display:inline-flex; align-items:center; justify-content:center; gap:4px;
  height:26px; padding:0 9px; border-radius:7px; background:var(--ra);
  border:1px solid var(--bd2); color:var(--tx); font-size:9px; white-space:nowrap;
}
.btn:hover { border-color:var(--dim); }
.btn.primary { background:color-mix(in srgb, var(--accent) 14%, var(--ra)); border-color:color-mix(in srgb, var(--accent) 45%, transparent); color:var(--accent); }
.btn.primary:hover { background:color-mix(in srgb, var(--accent) 22%, var(--ra)); }
.btn.danger { color:var(--danger); border-color:color-mix(in srgb, var(--danger) 40%, transparent); }
.btn.danger:hover { background:color-mix(in srgb, var(--danger) 12%, var(--ra)); }
.btn svg { width:12px; height:12px; }
.slider-row { display:flex; align-items:center; gap:8px; padding:4px 9px 8px; }
.slider-row input[type=range] { flex:1 1 auto; accent-color:var(--accent); height:14px; }
.slider-row .val { width:44px; text-align:right; font-size:9px; color:var(--sub); font-variant-numeric:tabular-nums; }
.colors { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; padding:8px 9px; }
.color-item { display:flex; align-items:center; gap:5px; font-size:8.5px; color:var(--sub); }
.color-item input[type=color] { width:22px; height:20px; padding:0; border:1px solid var(--bd2); border-radius:5px; background:transparent; cursor:pointer; }
.cfg input[type=text], .cfg textarea, .modal input[type=text], .modal textarea, .modal select {
  width:100%; background:var(--bg); border:1px solid var(--bd2); border-radius:7px;
  padding:6px 8px; font-size:10px; outline:none;
}
.cfg input[type=text]:focus, .cfg textarea:focus, .modal input:focus, .modal textarea:focus { border-color:var(--dim); }
.cfg-stats { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; padding:8px 9px; }
.stat { border:1px solid var(--bd); border-radius:7px; padding:6px; text-align:center; background:var(--bg); }
.stat .n { font-size:15px; color:var(--accent); font-variant-numeric:tabular-nums; }
.stat .l { font-size:7.5px; color:var(--sub); text-transform:uppercase; letter-spacing:.5px; }

/* ── overlays ── */
.overlay {
  position:absolute; inset:0; display:none; flex-direction:column;
  background:var(--bg); z-index:5;
}
.overlay.on { display:flex; }
.ov-hdr { display:flex; align-items:center; gap:6px; padding:6px 8px; border-bottom:1px solid var(--bd); background:var(--sf); flex:0 0 auto; }
.ov-title { flex:1 1 auto; min-width:0; font-size:10px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ov-body { flex:1 1 auto; min-height:0; overflow:auto; padding:8px 10px 12px; }
.ov-actions { display:flex; gap:5px; padding:6px 8px; border-top:1px solid var(--bd); background:var(--sf); flex-wrap:wrap; flex:0 0 auto; }

.det-meta { display:grid; grid-template-columns:64px 1fr; gap:4px 8px; font-size:9.5px; padding:8px 9px; border:1px solid var(--bd); border-radius:8px; background:var(--sf); margin-bottom:8px; }
.det-meta .k { color:var(--sub); font-size:8.5px; text-transform:uppercase; letter-spacing:.4px; }
.det-meta .v { min-width:0; overflow-wrap:anywhere; }
.sec { margin-bottom:8px; border:1px solid var(--bd); border-radius:8px; overflow:hidden; background:var(--sf); }
.sec-h { display:flex; align-items:center; gap:6px; padding:5px 8px; border-bottom:1px solid var(--bd); background:var(--ra); }
.sec-h .t { flex:1 1 auto; font-size:8.5px; text-transform:uppercase; letter-spacing:.5px; color:var(--sub); }
.sec-h .copy { height:20px; padding:0 6px; font-size:8px; border-radius:5px; background:var(--bg); border:1px solid var(--bd2); color:var(--sub); }
.sec-h .copy:hover { color:var(--accent); border-color:var(--accent); }
.code {
  margin:0; padding:7px 9px; font-size:9px; line-height:1.5; white-space:pre-wrap;
  word-break:break-word; max-height:260px; overflow:auto; color:var(--tx);
  font-family:var(--mono); tab-size:2;
}
.code.empty-code { color:var(--sub); font-style:italic; }
.badge-patch { font-size:7.5px; color:var(--accent); border:1px solid color-mix(in srgb,var(--accent) 45%,transparent); padding:1px 4px; border-radius:3px; }
.badge-override { font-size:7.5px; color:var(--warn); border:1px solid color-mix(in srgb,var(--warn) 45%,transparent); padding:1px 4px; border-radius:3px; }

.fgroup { margin-bottom:7px; }
.flabel { font-size:8.5px; color:var(--sub); text-transform:uppercase; letter-spacing:.5px; margin-bottom:3px; }
.finput, .ftextarea {
  width:100%; background:var(--bg); border:1px solid var(--bd2); border-radius:7px;
  padding:6px 8px; font-size:9.5px; outline:none; font-family:var(--mono);
}
.ftextarea { min-height:70px; resize:vertical; line-height:1.45; }
.ftextarea.tall { min-height:120px; }
.finput:focus, .ftextarea:focus { border-color:var(--dim); }
.row2 { display:grid; grid-template-columns:90px 1fr; gap:6px; }
.preview {
  padding:7px 8px; background:var(--bg); border:1px solid var(--bd); border-radius:7px;
  font-size:8.5px; line-height:1.5; white-space:pre-wrap; word-break:break-word;
  max-height:110px; overflow:auto; color:var(--sub);
}
.rep-result { margin-top:7px; }

/* ── modals ── */
.modal-bg {
  position:absolute; inset:0; display:none; align-items:center; justify-content:center;
  background:rgba(0,0,0,.62); z-index:20; padding:12px;
}
.modal-bg.on { display:flex; }
.modal {
  width:100%; max-width:380px; max-height:100%; display:flex; flex-direction:column;
  background:var(--sf); border:1px solid var(--bd2); border-radius:12px;
  box-shadow:0 24px 70px rgba(0,0,0,.65); overflow:hidden;
}
.modal-h { padding:9px 11px; border-bottom:1px solid var(--bd); font-size:10px; font-weight:700; letter-spacing:.3px; }
.modal-b { padding:9px 11px; overflow:auto; min-height:0; }
.modal-f { display:flex; gap:6px; padding:8px 11px; border-top:1px solid var(--bd); justify-content:flex-end; }
.modal-f .btn { min-width:64px; }
.modes { display:grid; grid-template-columns:1fr 1fr; gap:5px; margin-bottom:8px; }
.mode-btn {
  text-align:left; padding:6px 7px; border-radius:7px; background:var(--bg);
  border:1px solid var(--bd2); color:var(--sub);
}
.mode-btn .mi { display:block; font-size:10px; color:var(--tx); }
.mode-btn .md { display:block; font-size:7.5px; margin-top:2px; line-height:1.3; }
.mode-btn.on { border-color:var(--accent); background:color-mix(in srgb,var(--accent) 7%,var(--bg)); }
.mode-btn.on .mi { color:var(--accent); }
.hint-box { font-size:8.5px; line-height:1.5; color:var(--sub); border:1px solid var(--bd); border-radius:7px; padding:6px 8px; background:var(--bg); margin-bottom:8px; }
.hint-box b { color:var(--tx); }
.opts-row { display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-top:4px; }
.mini-opt { display:flex; align-items:center; gap:4px; font-size:8.5px; color:var(--sub); }
.mini-opt input { accent-color:var(--accent); }

/* ── toasts ── */
.toasts { position:absolute; left:8px; right:8px; bottom:8px; display:flex; flex-direction:column; gap:5px; z-index:40; pointer-events:none; }
.toast {
  align-self:center; max-width:100%; padding:6px 10px; border-radius:8px;
  background:var(--ra); border:1px solid var(--bd2); color:var(--tx);
  font-size:9.5px; box-shadow:0 8px 24px rgba(0,0,0,.5); animation:tin .16s ease-out;
  overflow-wrap:anywhere;
}
.toast.ok { border-color:color-mix(in srgb,var(--ok) 55%,transparent); color:var(--ok); }
.toast.err { border-color:color-mix(in srgb,var(--danger) 55%,transparent); color:var(--danger); }
.toast.warn { border-color:color-mix(in srgb,var(--warn) 55%,transparent); color:var(--warn); }
@keyframes tin { from { opacity:0; transform:translateY(6px); } to { opacity:1; transform:none; } }

/* ── orb / pip ── */
.orb-view { position:absolute; inset:0; display:none; align-items:center; justify-content:center; }
.orb-btn {
  width:100%; height:100%; border-radius:16px; border:1px solid color-mix(in srgb,var(--accent) 45%,transparent);
  background:radial-gradient(circle at 30% 25%, color-mix(in srgb,var(--accent) 20%,var(--ra)), var(--bg) 70%);
  display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px;
  color:var(--accent); box-shadow:0 10px 30px rgba(0,0,0,.5); padding:0;
}
.orb-btn svg { width:26px; height:26px; }
.orb-btn .n { font-size:11px; font-weight:700; font-variant-numeric:tabular-nums; }
.wrap.min2 .hdr, .wrap.min2 .tabs, .wrap.min2 .body { display:none; }
.wrap.min2 { border:0; background:transparent; box-shadow:none; overflow:visible; }
.wrap.min2 .orb-view { display:flex; }
.wrap.min2 .wall { display:none; }

.wrap.min1 .tabs, .wrap.min1 .body { display:none; }
.pip { display:none; flex-direction:column; min-height:0; flex:1 1 auto; }
.wrap.min1 .pip { display:flex; }
.pip-list { flex:1 1 auto; min-height:0; overflow:auto; }
.pip .hdr { cursor:default; }

.hidden { display:none !important; }
.mono { font-family:var(--mono); }
.muted { color:var(--sub); }
.warn { color:var(--warn); }
.danger { color:var(--danger); }
.ok { color:var(--ok); }
.accent { color:var(--accent); }
.grow { flex:1 1 auto; }
.nowrap { white-space:nowrap; }
.trunc { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }


/* ── substitution rules panel (Receive tab) ── */
#rules-panel { flex:0 0 auto; border-top:1px solid var(--bd); background:var(--sf); max-height:46%; display:flex; flex-direction:column; min-height:0; }
.rules-header { display:flex; align-items:center; gap:6px; padding:6px 9px; cursor:pointer; user-select:none; flex:0 0 auto; }
.rules-title { font-size:9px; letter-spacing:.4px; text-transform:uppercase; color:var(--sub); white-space:nowrap; }
.rules-badge { font-size:8px; color:var(--accent); border:1px solid color-mix(in srgb,var(--accent) 35%,transparent); border-radius:999px; padding:1px 5px; white-space:nowrap; }
.rules-chevron { font-size:13px; color:var(--sub); line-height:1; width:14px; text-align:center; }
.rules-body { display:none; overflow:auto; min-height:0; border-top:1px solid var(--bd); }
.rules-body.open { display:block; }
#rules-body-inner { padding-bottom:2px; }
.tiny svg { width:11px; height:11px; display:block; }

/* ── site disabled banner ── */
.banner {
  display:flex; align-items:center; gap:8px; padding:6px 9px; flex:0 0 auto;
  background:color-mix(in srgb,var(--warn) 12%,var(--ra));
  border-bottom:1px solid color-mix(in srgb,var(--warn) 35%,transparent);
  color:var(--warn); font-size:8.5px; line-height:1.4;
}

/* ── resize handle ── */
.resize {
  position:absolute; right:1px; bottom:1px; width:15px; height:15px;
  cursor:nwse-resize; z-index:35; touch-action:none;
}
.resize::after {
  content:""; position:absolute; right:3px; bottom:3px; width:7px; height:7px;
  border-right:1px solid var(--dim); border-bottom:1px solid var(--dim);
  box-shadow:2px 2px 0 -1px var(--dim); opacity:.7;
}
.wrap.min1 .resize, .wrap.min2 .resize { display:none; }

@media (max-width: 430px) {
  .hdr { gap:5px; padding:6px 8px; }
  .title { font-size:10.5px; }
  .hbtn { padding:0 5px; font-size:8.5px; }
  .hbtn .lbl { display:none; }
  .row .sz { display:none; }
  .row .t { width:22px; }
  .colors { grid-template-columns:repeat(2,1fr); }
  .row2 { grid-template-columns:1fr; }
}
`;
})(typeof self !== 'undefined' ? self : this);
