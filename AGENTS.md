# AGENTS.md

## Workflow preferences

- **Always open a PR when work is done.** After finishing a task that changes
  files, commit on a feature branch, push, and open a pull request against
  `main` — do not wait to be asked. (Explicit user instruction.)

## Repository

- Single-file Tampermonkey/Greasemonkey userscript: `user.js` (BurpImpure v7).
- XHR/Fetch interceptor with a Burp-Suite-style UI.
- No build step, no tests infrastructure in-repo. Validate changes with
  `node --check user.js` and, for the injected page-world hook, runtime tests
  against mocked browser globals.

## Architecture notes

- Two worlds: Tampermonkey sandbox (UI/state) and page world (the hook injected
  via an inline `<script>`), bridged with `postMessage` using `BRIDGE` and
  `ORIGIN`.
- Response rules are applied in the page world before the body is returned to
  the site.
- The userscript runs in **all frames** (`@allFrames true`). Only the top frame
  builds the UI (`IS_TOP`); subframes keep the hook, apply rules, and forward
  captured requests to the top frame via `postMessage` (with a `fwd` flag to
  avoid loops).
- `user.js` is **idempotent**: a guard (`window.__BIP7_LOADED__` plus a
  `documentElement.dataset.bip7` marker) makes a second execution on the same
  page a no-op, so the UI/interceptor are never duplicated.
- Request history (`S.reqs`) is **persisted** in `GM` storage under `HK`
  (`bip_hist_v7`), capped at `PERSIST_MAX` items with bodies truncated to
  `PERSIST_BODY` chars. It is restored by `loadHistory()` at boot, so the list
  survives reloads **and** navigating to another site (Tampermonkey storage is
  per-script, shared across all matched domains).
  - Persistence is **top-frame only** (`IS_TOP`) to avoid write races between
    frames, and it is **synchronous** (`persistHistoryNow`).
  - `saveHistory()` debounces (400ms) but writes **immediately** when the tab is
    hidden (`document.visibilityState === 'hidden'`), because background tabs
    throttle/drop timers.
  - `flushHistory()` is wired to `pagehide`, `beforeunload` and
    `visibilitychange` in `boot()`, so leaving the page / closing the browser
    never loses the last captures.
  - An **empty** list never overwrites the stored history; only an explicit
    Clear (`persistHistoryNow(true)`) writes an empty list.

## Interception (segurar → editar → soltar)

- The **Intercept** tab has two distinct mechanisms:
  1. **Segurar tudo** (hold): with the master toggle on, **every** request is
     paused — before being sent (`request` phase) or before being returned to
     the page (`response` phase). Two sub-toggles, `S.icpHoldReq` /
     `S.icpHoldRes` (persisted under `ICK + '_holdreq'` / `'_holdres'`), pick
     which phase is held. Each held item lands in the queue where the user can
     **Soltar** (forward), **Bloquear** (drop) or **Editar** it.
  2. **Bloqueio automático** (rules): `S.icp` (persisted under `ICK` =
     `bip_icp_v7`) is a list of `{ url, method, phase, enabled }` that **block
     automatically** (never send/receive), no user decision. `url` is a
     substring match (empty = all), `method` is `ANY`/`GET`/..., `phase` is
     `request`/`response`. Rules have **no `action`** field anymore; legacy
     rules with `action:'hold'` are dropped by `loadIcp()` on migration.
- The Intercept tab has **Send/Get sub-tabs** filtering the queue by **phase**
  (`S.heldView`): Send = requests (`request` phase), Get = responses
  (`response` phase). Each has a live count. Buttons: **Fluir tudo** (whole
  queue), **Fluir esta aba** (visible sub-tab only).
- **One click per transaction** (`__autoFwd`): releasing a request also
  forwards its matching response, so flowing an item (or *Fluir tudo*) does not
  require a second click to release the response that comes back. The hook adds
  the id to `__autoFwd` when a non-drop decision arrives and skips `shouldHold`
  for it. This is why the XHR response-hold decision is evaluated at `load`
  time, not at `send` time.
- **Editing**: the queue's *Editar* opens `#ov-icp` (`openIcpEditor`). For a
  request it exposes method/URL/headers(JSON)/body; for a response, the body.
  *Soltar (deixar ir)* sends the edits back with the decision.
- Enforcement lives in the **page world** hook. `matchBlock(url, method, phase)`
  returns the matching block rule; `shouldHold(phase)` decides whether to pause
  everything. Only the **top frame** enforces interception (`IS_TOP`).
- Decision protocol: the hook posts `{held:true, phase, id, ...}` and awaits a
  decision; the UI replies `{__BIP_DECISION__, id, drop, req?, resBody?}`.
  Pending decisions are tracked in a `Map` (`waitDecision`).
  - fetch request: awaits before sending; `req` edits are re-applied on a
    rebuilt call (original `init` is preserved when there is no edit); Drop
    rejects with `TypeError('Failed to fetch')`.
  - fetch response: awaits before returning; `resBody` returns an edited
    `Response`; Drop returns an empty `Response`.
  - XHR request: `send` is deferred until Forward; `req` edits are re-applied
    (headers via `setRequestHeader`, body via `args[0]`, URL/method via a fresh
    `open`); Drop calls `abort()`.
  - XHR response: the `load` emit is deferred until the decision; `resBody`
    is reflected in the emitted capture; Drop aborts.
- Held items are shown in the queue (`renderHeld`); `S.icpEdit` tracks the item
  open in the editor. Turning the master off forwards everything still held so
  the site never stays stuck.

## UI stacking (painel por baixo do site)

- The UI is appended to `document.documentElement` (not `body`) so it survives
  sites that swap/re-render the whole `<body>`.
- `#bip`, `#bip-orb` and the modals use `z-index:2147483647!important` /
  `...648!important`.
- `watchUI()` runs a `MutationObserver` + a 1.5s interval: if the UI is
  removed it is re-appended (`reattachUI`), and `ensureTop()` bumps the panel's
  `z-index` above any site overlay that paints higher.
- **Pointer events**: sites often set `pointer-events:none` on `<html>`/`<body>`
  (while loading, or with a modal/cookie banner open). Because the panel is a
  child of `<html>`, it *inherited* that value, so real clicks hit-tested
  "through" the UI — the panel rendered but every click was dead. `#bip`,
  `#bip-orb`, `#rule-modal-bg` and `#icp-modal-bg` therefore set
  `pointer-events:auto!important` to stay clickable regardless of the host page.
  (A programmatic `.click()` bypasses hit-testing, so it does **not** reproduce
  this — validate pointer-events fixes with a real click / `elementFromPoint`.)

## Event delegation (sites that swallow clicks in the capture phase)

- Anti-adblock / "shortlink" / devtools-detection scripts commonly register a
  `click` listener on `document` in the **capture phase** and call
  `stopPropagation()`. That halts the event before it reaches our bubble-phase
  element listeners, so the panel renders but **no click works** (looked like
  "can't edit on certain sites" — the `Editar` button never opened the editor).
- Fix: all UI interaction handlers go through `bipOn(el, type, fn)`, which
  records them in a `WeakMap` (`__bipH`). A **single** `window` listener per
  event type (`bipDispatch`, registered with `{capture:true}`) fires **before**
  any `document` capture listener (window precedes document in the capture
  chain) and replays the event to the recorded handlers via `composedPath()`.
  Handlers still run in bubble order (target → root); `stopPropagation` inside
  a handler is honored via `e.cancelBubble`.
- Window-level drag listeners (`pointermove`/`pointerup` for panel/orb) are also
  registered `{capture:true}` for the same reason.
- Reproduce with a `click` listener on `document` that calls `stopPropagation()`
  in the **capture** phase; a plain bubble-phase listener does **not** reproduce
  it. `element.click()` and real clicks both go through capture, so both are
  blocked — this is unlike the pointer-events bug above, where only a real click
  reproduces it.
- Keep the delegation list (`BIP_EVTYPES`) to discrete events; do **not** add
  high-frequency `pointermove`/`mousemove` (perf).

## Layout / CSS reset

- The global reset uses `:where(#bip,#bip *){margin:0;padding:0}` so it has
  **zero specificity** and never overrides the paddings/margins declared by the
  component classes. A plain `#bip *{padding:0}` (id specificity) beats every
  class and collapses the whole layout — that was the root cause of the
  "espremido" (cramped) look. `box-sizing:border-box` stays on `#bip,#bip *`.

## Loader (`loader.user.js`)

- Runs the remote `user.js` in its **own** userscript scope. Consequences:
  - The loader header must `@grant` **every** `GM_*` API that `user.js` uses
    (currently `GM_addStyle`, `GM_setClipboard`, `GM_getValue`, `GM_setValue`,
    plus a superset for future-proofing). Missing grants show up as
    `ReferenceError: GM_addStyle is not defined` inside the `user.js`.
  - Tampermonkey exposes granted `GM_*` as **lexical bindings in the userscript
    scope, not as globals on `window`**. So the remote code must be run with
    **direct `eval(code)`**, never indirect `(0, eval)(code)` — the indirect
    form evaluates in the global scope and the `GM_*` names are undefined
    there. This was the root cause of a loader bug (PR #3 fixed the grants,
    PR #4 fixed the eval form).
  - Validate with a test that runs the real `user.js` in a scope exposing
    `GM_*` only as function parameters (mirrors the TM sandbox): indirect eval
    reproduces the error, direct eval runs clean.

## CSP (`script-src 'self' 'nonce-…'`)

Sites with a strict CSP and **no `unsafe-eval`** break the loader's
`eval(code)` (`EvalError: … violates the following Content Security Policy
directive … 'unsafe-eval' is not an allowed source of script`). Two layers
handle this:

- **Loader fallback**: when `run()` catches a CSP/eval error, it calls
  `injectPage(code)`, which appends the `user.js` source as an inline
  `<script>` in the **page world**. It copies the page's CSP nonce (read from
  any `script[nonce]`, else the `<head>` HTML) so the script passes. Because the
  loader runs at `document-start` (before the `<head>` is parsed), `injectPage`
  polls up to ~1.2s for a nonce to appear, then injects without one as a last
  resort. It also bails out if `window.__BIP7_LOADED__` is already set.
- **`user.js` fallbacks** (page world has no `GM_*`): `gmGetValue`/`gmSetValue`
  fall back to `localStorage` (`bip:` prefix); `gmAddStyle` appends a `<style>`
  with the page nonce; `gmSetClipboard` uses `navigator.clipboard`. The
  `PAGE_NONCE` is also copied onto the injected page-world hook `<script>` so
  the XHR/fetch interceptor keeps working under strict CSP.

Trade-off: in the CSP path, storage is per-origin (`localStorage`) instead of
shared across sites (GM storage). Since the user.js is idempotent, the top
frame ends up with a single instance and there is no duplicate UI.
  - Validate with a test that runs the real `user.js` in a scope exposing
    `GM_*` only as function parameters (mirrors the TM sandbox): indirect eval
    reproduces the error, direct eval runs clean.

## Roblox port (`burp.lua`)

`burp.lua` is a **faithful port of `user.js` to a Roblox executor script** —
same Burp-Suite-style model (capture, substitution rules, automatic blocking,
and hold → edit → release interception), rebuilt on Roblox Instances.

- **Executor-agnostic compat layer** at the top detects what is available and
  degrades gracefully: the HTTP function (`request`/`http_request`/`syn.request`
  /`http.request`/`fluxus`/`krnl`/`game.HttpRequest`), clipboard
  (`setclipboard`/`toclipboard`), hooking (`hookfunction`/`replaceclosure`,
  `getrawmetatable`/`setreadonly`), file IO (`writefile`/`readfile`/…), and
  task scheduling (`task.spawn`/`delay`/`defer`, else the executor's `spawn`).
- **HTTP core** is `Intercept.perform(method, url, headers, body, kind)`. It
  runs the same pipeline as the userscript: block-list → automatic block rules
  (request phase) → hold-request → send → automatic block rules (response
  phase) → hold-response → substitution rules. It returns
  `status, statusText, headers, body, blocked` and emits captures via
  `Intercept.onCapture` / `Intercept.onHeld`.
- **Hook installation** (`installHooks`) wraps `game:HttpGet`/`HttpPost`,
  `HttpService:RequestAsync`/`GetAsync`/`PostAsync`, and the executor's global
  `request`/`http_request` so calls made by the game flow through `perform`.
  Every wrap is `pcall`-guarded; a blocked call raises an error the hook
  surfaces to the caller.
- **Hold flow** uses a coroutine: `shouldHold(phase)` calls `waitDecision(id)`,
  which yields (`waitFn`) until `Intercept.decide(id, dec)` lands. Same
  `__autoFwd` semantics as the userscript — releasing a request auto-forwards
  its matching response (no second click).
- **UI** is a `ScreenGui` in `CoreGui` (or `gethui()`), built from Instances
  (`UI.build`): header + orb, Send/Receive/Intercept/Config tabs, detail view,
  repeater, intercept editor, config (theme/filter/history), and the
  substitution-rules panel docked to the bottom of the Receive tab. A
  `RunService.Heartbeat` watchdog re-parents the GUI if something detaches it.
- **Persistence** mirrors the userscript: JSON files under a
  `BurpImpure/` folder via the executor's file IO (`fsGet`/`fsSet`), for theme,
  position, orb position, rules, block rules, intercept toggles, and history
  (capped at `MAX_REQ`, bodies truncated). Without file IO everything still
  runs, just without persistence.
- **JSON** is a dependency-free encoder/decoder (`JSON.encode`/`JSON.decode`).
  The encoder **sorts object keys** because Lua tables don't preserve insertion
  order — keeps output deterministic and stable.

### Validating burp.lua without a Roblox client

There is no Lua interpreter in-repo. Validate in two layers:

1. **Syntax**: `python3 -c "from luaparser import ast; ast.parse(open('burp.lua').read())"`
   (`pip install luaparser`). Prints nothing on success.
2. **Runtime**: `pip install lupa` gives a real Lua 5.x runtime. `dofile` the
   script over **strict** Roblox-API stubs (not permissive ones):
   - property setters for `BackgroundColor3`/`TextColor3`/`Color`/… **reject
     strings** (only `Color3`), mirroring the client error
     `invalid value for BackgroundColor3: expected Color3`;
   - only `TextButton`/`ImageButton` expose `MouseButton1Click`, only `TextBox`
     exposes `FocusLost`, so a `Frame:Connect` fails loudly;
   - `AbsoluteContentSize`/`AbsoluteSize` return a `Vector2` with `.X`/`.Y`;
   - a `request` stub that dispatches on the URL (the script captures the
     executor's `request` once at load, so reassigning it later is a no-op).
   Cover: full UI build (`UI.build`/`UI.buildModals`/`renderList`/`renderHeld`/
   `selectTab`), the rules engine (case + var, valid and invalid JSON), block/
   hold/auto-forward, the HTTP hooks, and modal re-open idempotence.
   All checks pass this way. Note `mkToggle` returns a state table with a
   `.frame` (set `.frame.Position`, not `.Position`) and a `.set(on)` method.

### Integration pitfalls fixed after the first port

The first version loaded fine under permissive stubs but broke on a real
executor. Root causes and fixes (all covered by the strict-stub tests):

- **Colors were hex strings.** `S.theme` holds `'#rrggbb'` strings, but
  `BackgroundColor3`/`TextColor3`/`Color` need `Color3`. `new()` now coerces
  any of those props from `#rrggbb` to `Color3` automatically, and the ~13
  direct `inst.XxxColor3 = …` assignments (toggle, tabs, badges, `selectOption`)
  are wrapped in `hex()`.
- **`Parent` was dropped.** `text`/`button`/`box` built the Instance but only
  set `Parent` when the caller passed it in props, so `box(gui, {…})` (root,
  header, tabs) rendered detached. The helpers now pass the first argument as
  the default `Parent`; `new()` applies it when props don't set one.
- **`corner(strip, 2)` on a nil local** in `UI.makeRow` (the strip Frame was
  never assigned).
- **`toggle.MouseButton1Click` on a Frame** in `buildRulesPanel` (Frames have no
  click event); the chevron is now a `TextButton` and the add button is a
  sibling.
- **`HttpService` recursion.** `doHttp`'s fallback called
  `HttpService:RequestAsync`, which `installHooks` had replaced with a wrapper
  that calls `perform` → `doHttp` → … forever. The original `RequestAsync` is
  captured before hooks are installed and used by the fallback.
- **`game:HttpGet`/`HttpPost` arg index.** A colon call passes `game` as `a[1]`,
  so the URL is `a[2]`; the mapper now detects that (`a[1] == game`).
- **Modal listeners accumulated.** `openRuleModal`/`openIcpModal` connected
  their option-button handlers on every open; they are now connected once in
  `buildModals`, and the open functions only set state + sync. The `scope`
  (GET/POST) and `deep` toggles got their missing callbacks.
- **`applyVarRule` fallback used JS-style regex** (`|`, `(?:…)`), which Lua
  patterns don't support. Replaced with a small scanner (`jsonValueEnd`) that
  finds `"key":` and replaces the following JSON value, matching `user.js`'s
  global-replace fallback.
- **`waitDecision` could hang forever** (a request never released). It now
  times out after `DECISION_TIMEOUT` (60s) and auto-forwards.

Note: the response is *not* held when the request was already released
(`autoFwd`), which is the intended one-click-per-transaction behavior ported
from `user.js` (`isAutoFwd`), not a bug.

### Responsive layout (mobile)

The userscript's panel was a **fixed 520×680**; on a phone that overflows the
screen, and because the substitution-rules panel is **anchored to the bottom**
of the Receive tab, it fell *off-screen* — making it impossible to add rules
(the reported "can't add rules for what is received"). The rules engine itself
was fine: response-body substitution was verified working. The fix is purely
layout:

- **Panel size from the viewport.** `rootDims()` clamps 520×680 to
  `viewport − 2*SCREEN_MARGIN` (min 260×220). `UI.setMin(0)` re-derives and
  `clampPos()` keeps the panel on-screen. `SCREEN_MARGIN = 12`.
- **Modal width from the viewport.** `modalWidth()` clamps 420 to
  `viewport − 2*SCREEN_MARGIN`; the auto-height `fit()` never exceeds the
  screen. In compact mode the action buttons (Cancelar/Salvar) **stack full
  width** so "Salvar" is always reachable — that was the real blocker.
- **Adaptive scale.** `isCompact()` (`viewport < 640`) and `uiScale()`
  (`< 420 → 0.85`, `< 640 → 0.92`). `fs(px)` scales font sizes; `btnH()` gives
  a taller (32 vs 26) touch target on mobile. Every fixed `TextSize` goes
  through `fs()`.
- **Flexible chrome.** Tabs use `1/#tabs` width (not fixed 96); header buttons
  are larger and inset on mobile; list rows shrink the method/status/time
  columns so the URL doesn't collide; the rules panel body is a
  `ScrollingFrame` capped to the viewport height.
- **Rotation.** A `Camera:GetPropertyChangedSignal('ViewportSize')` listener
  (pcall-guarded, camera looked up dynamically) re-runs `UI.setMin`, so turning
  the phone re-lays-out the panel.

Validated with strict stubs across real device sizes (320×568 … 1920×1080):
panel and both modals fit, the Salvar button is reachable, and the
add-rule flow works on a 390×420 screen.

### Modal "does nothing" and old-log freeze

Two follow-up bugs, both traced to assumptions that only hold with a real
client:

- **"Tapping add rule does nothing / no form appears."** Root cause: `mkModal`
  returns **four** values (`bg, modal, refs, titleLbl`) but `buildModals`
  captured only **three** — so `UI.ruleModalTitle` held the modal **Frame**
  instead of its title `TextLabel`. `openRuleModal` then ran
  `UI.ruleModalTitle.Text = …`, which on a real client raises
  `Text is not a valid member of Frame`. That error fired **before**
  `UI.ruleModalBg.Visible = true`, so the modal never appeared and the whole
  handler aborted — exactly the reported "nothing happens". Fix: capture the
  fourth return value (`local rbg, _, rrefs, rtitle = mkModal(…)`) for both the
  rule and block modals. **This was the real bug; the sizing issue below was a
  second, independent defect.**
- **Modal too short.** `mkModal` sized itself with `inner.AbsoluteContentSize`
  inside a `defer`red `fit()`. In a real Roblox client `AbsoluteContentSize`
  reads **0** synchronously (layout has not run yet), so the modal was left at
  ~24px tall. Fix: the modal body is a `ScrollingFrame` and the height is
  computed **deterministically** by summing each field's height (`contentH`),
  gaps and padding, clamped to the viewport. `fit()` is called from
  `openRuleModal`/`openIcpModal` and exposed as `refs.__fit`. The dead `defer`
  helper was removed.
- **"Opening an old log freezes."** `showDetail` dropped the whole body into a
  `TextLabel` with `TextWrapped` + `AutomaticSize.Y`. A large body — an old log
  saved *before* truncation existed, or minified JSON (a single unbreakable
  "word") — makes the text layout engine stall. Two guards: `clipBody`/
  `clipText` cap what is **rendered** (`VIEW_BODY_MAX = 8000` chars, with a
  "…[N caracteres omitidos]" marker), and `storeBody` caps what is **kept**
  (`MAX_BODY = 512*1024`, previously declared but unused). Loaded history is
  sanitized on boot so pre-existing oversized logs cannot freeze the UI either.
  The same clipping applies to the repeater and the intercept editor.

**Stub strictness matters.** The title/Frame bug was invisible to the first
stub because it accepted *any* property on *any* class. The stubs now also
reject `.Text` on a `Frame` (only `TextLabel`/`TextButton`/`TextBox` accept it)
and `.PlaceholderText` outside a `TextBox`, mirroring the client error. Always
call every public `UI.*` function in the smoke test — a property assigned on
the wrong class aborts the handler silently otherwise.

### Rule added but not listed / not applied, and no copy button

- **"Adding a rule shows the toast but it never appears in the created list and
  doesn't work."** The rules *were* saved and pushed to the interceptor
  correctly; the defect was pure layout. `UI.buildRulesPanel` created the
  panel body (`bodyWrap`) with `Size = UDim2.new(1, 0, 0, 0)` and `setOpen`
  resized **only the panel**, never `bodyWrap`. A `ScrollingFrame` with height
  `0` clips its children, so every rule row rendered *invisible*, and the panel
  also started collapsed (`setOpen(false)`). Fix: `setOpen` now sizes
  `bodyWrap` to `panel height − 30`, `renderRules` re-runs `setOpen` after each
  render so the height tracks the rule count, and `saveRuleFromModal` opens the
  panel so the new rule is visible immediately. The header now shows the count
  (`Condições de substituição (N)`) as extra feedback.
- **Same latent bug in the block panel.** `UI.icpRulesBox` was a `Frame` with
  height `0` inside a `UIListLayout` column. Fix: give it an explicit height in
  `renderIcpRules` (`#S.icp * (rowH + 4)`, `30` when empty) plus
  `AutomaticSize.Y`. **Lesson:** any container that holds dynamically-added rows
  must be given a height (explicit sum or `AutomaticSize`) — a zero-height
  `Frame`/`ScrollingFrame` silently hides its children, which looks exactly
  like "the feature does nothing".
- **Copy buttons in the request detail.** The detail overlay only had a single
  "Copiar URL" action, so bodies/headers could not be copied. `showDetail`'s
  `section(title, body, copyVal)` now renders a `⧉ Copiar` button in the section
  header (right-aligned, title truncated with `-76px` reserved) whenever
  `copyVal ~= nil`, wired to `setClipboard` with a toast. Applied to URL,
  Method, Request/Response Headers and Request/Response Body — the layout the
  user asked for (`Request body [ texto [ copiar ] ]`).

### Variable search, response-code override and stale list (v7.10)

- **"Variable search does nothing."** The var engine was fine; the *modal* was
  the trap. `user.js` swaps the Find label and placeholders per mode, but the
  Lua port kept them fixed, so users typed the literal text placeholder
  (`"success": false`) while the var mode expects only the JSON key
  (`success`). Fix: `syncMode(refs)` (called on open and on every mode-button
  click) updates the Find/Replace labels and placeholders per mode, and
  `normalizeVarKey` strips quotes/`": valor"` from whatever the user typed so a
  pasted text-mode string still works.
- **New: response-code override (`mode = 'code'`).** A third rule mode; the
  rule's `find` is the request URL/name (substring, empty = all) and `replace`
  is the new status code. `codeOverrideFor(url, method)` runs in
  `Intercept.perform` and swaps the status returned to the game (the real body
  is untouched); `STATUS_TEXT` fills the reason phrase. Validated through the
  executor `request`, `HttpService:RequestAsync` and `game:HttpGet` hooks.
- **"Clearing logs leaves the old rows in the menu."** The list rows are
  `TextButton`s (built by `button(...)`), but the cleanup loops only destroyed
  `c:IsA('Frame') or c:IsA('TextLabel')`. Added `clearChildren(parent)`
  (destroys every `GuiObject`, keeps `UIListLayout`/`UIPadding`) and replaced
  the four cleanup sites (`fillList`, `renderHeld`, `renderIcpRules`,
  `renderRules`).

Strict-stub pitfalls found while testing (the stub must mirror the client or it
hides real bugs *and* invents fake ones):

- `GetChildren()` must return a **copy**; returning the live table makes a
  destroy-while-iterating loop skip elements (Roblox returns a snapshot).
- `IsA` must be **hierarchical** (`TextLabel:IsA('GuiObject') == true`);
  identity-only `IsA` made `clearChildren` look broken.
- Signals must be **cached per instance** (`MouseButton1Click` returns the same
  object every access) and only exist on the right classes (`FocusLost` on
  `TextBox`, `MouseButton1Click` on buttons) — `AGENTS.md`'s own guidance.
- Color props must reject strings (`invalid value for BackgroundColor3`).

## Browser extension (`extension/`, MV3)

`extension/` is a complete, self-contained MV3 port of `user.js` (not a wrapper): capture,
substitution rules, automatic blocking, hold → edit → release, Repeater, persistent history,
popup and a full options page. It is packaged as `burpimpure-x-<version>.zip` (manifest at zip root).

- **Two worlds + background**: `src/page-hook.js` is a `world: "MAIN"` content script at
  `document_start` (patches fetch/XHR; page CSP does not apply). `src/content.js` (isolated)
  pushes config, relays captures/decisions, and mounts the panel in the top frame.
  `src/background.js` owns history (`bipx_hist_index` + one `bipx_h_<id>` key per item),
  the badge, context menus and the `toggle-panel` command.
- **Panel = open ShadowRoot**, not an iframe (no `frame-src` CSP risk). CSS is a constructable
  stylesheet (`panel-css.js`), so `style-src` cannot block it. Events are delegated from a
  `window` capture listener and replayed with `composedPath()`; handlers MUST use
  `evTarget(e)` (path[0]) instead of `e.target`, which is retargeted to the shadow host.
  Toggles bind to the invisible `<input>` (it covers the switch; `.sl` has
  `pointer-events:none`) and read `checked` on `click` — the checkbox is toggled by the
  pre-click activation even when a page stops propagation.
- **Config sync**: `shared.js` is loaded in every context. Content/pages read config with
  `BIPX.loadConfig()` (config keys only) and write single keys; the background only writes
  history/stats. Content pushes `{__BIPX_CFG__:true, dir:'down'}` to the hook on load and on
  every storage change; the hook posts `hello` so a late content script can reply.
- **Decision ordering matters**: `waitDecision(id)` MUST be registered before posting a held
  item, otherwise a fast decision (or the synchronous test harness) is lost. Release adds the
  id to `__autoFwd`, so the matching response is not held again (one click per transaction).
- **Hook tests** (`tests/hook.test.mjs`) run the real `page-hook.js` in a `node:vm` with
  fake `window`/fetch/XHR. Each env needs a **fresh XHR class**: hooks patch the prototype,
  so reusing one class across tests chains wrappers and corrupts `__bipx`.
- **UI tests** (`tests/panel.dom.test.mjs`, `tests/pages.dom.test.mjs`) use jsdom when
  available (`npm i -D jsdom`, or `BIPX_JSDOM=<path>`), and skip otherwise. `npm test` runs
  everything; `--test-force-exit` is needed because the panel sets a 30s interval.
- **History export** reads `bipx_hist_index` + item keys directly from `chrome.storage.local`
  instead of a giant `history:all` message, avoiding message-size limits.

## Android app (`android/`)

`android/` is a separate Android app (Kotlin + Java + WebView) that ports the
BurpImpure X model to the device: local VPN + tun2socks + SOCKS5 + Netty MITM
proxy + user CA. It is not built by the userscript workflow.

### Build / test

- Toolchain: JDK 17, Android SDK 35, AGP 8.6.1, Kotlin 1.9.24, Gradle 8.7
  (wrapper included). `compileSdk/targetSdk 35`, `minSdk 26`.
- `cd android && ./gradlew assembleDebug` → `app/build/outputs/apk/debug/app-debug.apk`.
- `./gradlew testDebugUnitTest` → 14 JVM tests for `RuleEngine`.
- The built APK was validated with `aapt dump badging` and contains all four
  `libhev-socks5-tunnel.so` ABIs plus `assets/panel/*`.

### Architecture

- `hev.sockstun.TProxyService` is the `VpnService`. It builds the TUN
  (`10.8.0.2/32`, `fd00::2/128`, DNS `1.1.1.1`, all routes), starts
  `ProxyServer` on `127.0.0.1:1080`, writes a hev-socks5-tunnel config, and
  calls the JNI `TProxyStartService(path, fd)`.
- The native library is the MIT-licensed `libhev-socks5-tunnel.so` extracted
  from the sockstun 9.0 APK (`scripts/fetch-tun2socks.sh`). Its `JNI_OnLoad`
  registers natives for `hev/sockstun/TProxyService`; keep that class name and
  the four native signatures.
- `ProxyServer` is a Netty SOCKS5 server. `Socks5Handler` handles CONNECT and
  UDP ASSOCIATE; `MitmInstaller` installs the MITM for 80/443 (unless the
  `mitmHttps` setting is false for 443, in which case it relays raw).
- `MitmHandler`/`UpstreamHandler` aggregate HTTP/1.1, run `RuleEngine`, hold
  via `HoldManager`, and write the result. `SniHandler` + `CaManager.leafContext`
  generate a leaf cert per SNI; the upstream uses a validating
  `SslContextBuilder.forClient()` with ALPN forced to HTTP/1.1.
- `CaManager` stores a PKCS12 CA in app-private files with a random password in
  `EncryptedSharedPreferences` (`MasterKeys`, security-crypto 1.0.0). The CA
  install uses `KeyChain.createInstallIntent()`.
- `NativeBridge` is the `@JavascriptInterface` named `Android`. It implements
  `storageGet/Set/Remove/Clear`, `history*`, `sendDown` (decisions/repeater/
  resync), `saveFile`, `copy`, `installCa`, `startVpn/stopVpn`, `toast`.
- `assets/panel/` is a copy of the extension panel (`shared.js`,
  `panel-css.js`, `panel.js`) plus `bridge.js`, which shims the
  `chrome.storage`/`chrome.runtime` subset and mounts the panel. Native pushes
  use `window.__bipxOnCapture/OnHeld/OnHistory*/OnRepeaterResult/
  __bipxStorageChanged`.
- The app excludes itself from the VPN (`addDisallowedApplication`), so the
  proxy, repeater and WebView do not loop.

### Android pitfalls found while building

- `AsyncMapping` lives in `io.netty.util`, not `io.netty.handler.ssl`.
- `security-crypto:1.0.0` has `MasterKeys`, not `MasterKey`; use the
  `EncryptedSharedPreferences.create(fileName, masterKeyAlias, context, ...)`
  overload.
- Kotlin `Thread({ ... }, "name")` needs the parentheses; `Thread { ... },
  "name"` does not compile.
- `HttpHeaderValues.CLOSE` (not `HttpHeaderNames.CLOSE`) is the header value.
- `SimpleChannelInboundHandler(..., false)` is required when copying/releasing
  the request/response manually; always release the original after copying.
- Remove `Socks5InitialRequestDecoder` after the initial handshake, and remove
  the SOCKS command decoder/handler before installing the MITM.
- Held items need `phase = "request"/"response"`; the panel filters by it.
- For non-textual/encoded responses, pass the raw bytes through
  (`copyResponseRaw`) and only apply code-override rules; never replace the
  body with an empty string.
- `NativeBridge` methods run on the WebView thread; `startVpn`/`stopVpn` and
  any Activity intent must go through `runOnUiThread`.
- The panel uses a single window capture listener; jsdom tests must dispatch
  `MouseEvent` with `composed: true` to cross the shadow boundary.

### HTTPS reality

Without root, HTTPS interception only works for apps that trust a
user-installed CA and do not pin. Apps targeting API 24+ do not trust user CAs
by default, so most production apps break while MITM is on. The Config toggle
`mitmHttps` (native default true) turns 443 into a raw relay so those apps keep
working. Document this prominently; it is an Android platform limit, not a bug.

### Android follow-ups (v1.0.0)

- **Ignored URLs** (`bipx_ignored`, set by the detail's *Ignorar*) bypass
  capture/rules/hold entirely: `MitmHandler` forwards the request raw and
  `UpstreamHandler` relays the response unchanged.
- **Held queue resync**: `bridge.js` sends `{__BIPX_RESYNC__:true}` after the
  panel mounts, and `MainActivity` attaches the WebView before `loadUrl`, so a
  WebView reload does not lose held items. `emitHeldClear(id)` removes only one
  item; no id clears all.
- **Response status override** is exposed in the intercept editor and applied
  by `UpstreamHandler` (`Decision.resStatus`).
- **Toggle changes**: turning intercept off forwards everything
  (`HoldManager.forwardAll`); turning `holdReq`/`holdRes` off forwards just that
  phase (`forwardPhase`).
- **Known limits**: `HttpObjectAggregator` caps bodies at 8 MB and buffers
  streaming responses (SSE/WebSocket); large/streaming transfers can fail.
  `README.md` documents this. Toggle **MITM HTTPS** off for those apps.
- `HistoryStore` saves are debounced (400 ms) and `flush()` runs through the
  same single-thread executor, so shutdown writes the latest snapshot.
### VPN/CA fixes (v1.0.1)

- **CA signer provider**: Android already has a provider named `BC`, so
  `setProvider("BC")` used the platform BC and failed with
  `no such algorithm: SHA256withRSA for provider BC`. Always pass the bundled
  `BouncyCastleProvider` **instance** to `JcaContentSignerBuilder` and
  `JcaX509CertificateConverter`; do not rely on the provider name.
- **tun2socks task stack is bytes**: `misc.task-stack-size: 8192` (8 KB) made
  the native tunnel fail/crash. Use `81920` (sockstun's default is 81920).
- **Dynamic proxy port**: `ProxyServer.start(..., 0)` binds an ephemeral
  loopback port and returns it; the native config must use that returned port,
  not a hard-coded 1080.
- **MITM HTTPS defaults off** so the VPN keeps internet working out of the box.
  Enable it only after installing the CA; pinning apps still break.
- **Config → Diagnóstico** shows VPN/proxy/native/CA state and
  `ProxyState.lastError`. Use it before guessing why traffic is not captured.

### Manual CA fallback (v1.0.2)

Some Android OEMs reject `KeyChain.createInstallIntent()` for user CAs with
“Não é possível instalar certificados CA”. `CaManager.install()` now starts it
with `startActivityForResult(REQUEST_INSTALL_CA)`; on `RESULT_CANCELED`,
`MainActivity.onActivityResult` saves the PEM and opens a manual dialog.
`CaManager.saveCaFile()` writes `burpimpure-ca.crt` through `MediaStore.Downloads`
to **Download/burpimpure/** on API 29+, falling back to
`getExternalFilesDir(null)/burpimpure`. Config also has
**Certificado CA (instalação manual) → Salvar** (`Android.saveCa`).

### VPN blackhole / SOCKS5 handshake (v1.0.3)

The reported “VPN connects but every app loses internet” was **not** the native
tunnel: the local Netty proxy added `Socks5InitialRequestDecoder` and
`Socks5CommandRequestDecoder` but **no outbound encoder**, so
`DefaultSocks5InitialResponse`/`DefaultSocks5CommandResponse` were never
written. The native tun2socks client waited forever for the SOCKS5 greeting.
Fix: add `Socks5ServerEncoder.DEFAULT` (it is `@Sharable`) to the server
pipeline before the decoders. `Socks5RelayTest` now covers TCP CONNECT, UDP
ASSOCIATE, and a pipelined initial+command segment against real loopback echo
servers.

Also in 1.0.3:

- `Socks5InitialHandler` adds the command decoder **before** removing the
  initial decoder, so pipelined bytes are forwarded instead of dropped.
- `UdpRelay` uses separate outbound/inbound threads (no blocking
  request→response lockstep), so concurrent DNS/QUIC datagrams work.
- `TProxyService` is **IPv4-only** (no IPv6 address/route) to avoid blackholing
  apps on IPv4-only networks, uses the **active network's DNS** (IPv4 first,
  fallback 1.1.1.1/8.8.8.8), and runs a 2s watchdog that stops the VPN if
  tun2socks or the proxy dies.
- Diagnostics now includes `Proxy … (SOCKS5 ok)` via `ProxyServer.selfTest()`.
