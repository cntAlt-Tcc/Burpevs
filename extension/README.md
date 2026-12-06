# BurpImpure X — extensão (MV3)

Extensão de navegador que reproduz e amplia o **BurpImpure** (`user.js`): um interceptor de
**fetch/XHR** estilo Burp Suite, com painel flutuante em qualquer site.

> **100% local.** Nenhuma requisição, corpo ou regra sai do seu navegador. Não há código remoto,
> telemetria, servidor ou `eval`. Todo o estado fica em `chrome.storage.local`.

---

## O que ela faz

| Recurso | Detalhes |
|---|---|
| **Captura** | fetch + XMLHttpRequest: método, URL, headers, corpo, status, tempo, tamanho, tipo. |
| **Send / Receive** | Listas separadas de envios (POST/PUT/PATCH/DELETE e GET com corpo) e recepções. Busca e filtro de GETs limpos. |
| **Detalhe** | Headers e corpos formatados, com **copiar** por seção, **cURL**, **Ignorar** e **Bloquear**. |
| **Intercept** | Segurar **envio** e/ou **recepção**. Fila com **Editar → Soltar / Bloquear**. "Fluir tudo" e "Fluir esta aba". |
| **Auto-bloqueio** | Regras por substring de URL, método e fase (request/response). Bloqueia sem pedir decisão. |
| **Substituição** | 4 modos: **texto literal**, **chave JSON** (com deep search), **regex** e **troca de status HTTP**. Filtro por URL, fase (request/response/ambas) e método (GET/POST). |
| **Repeater** | Reenvia a requisição editada usando a origem/cookies da página; mostra status, headers e corpo. |
| **Histórico** | Persistente entre reloads e entre sites (armazenamento da extensão), com limite configurável. |
| **Config** | Tema (9 cores), papel de parede, tamanho/posição, pausar captura, esconder GETs limpos, ativar/desativar por site. |
| **Opções completas** | Tabelas de regras/bloqueios, listas de URLs, histórico com detalhe, **exportar/importar JSON**, **HAR 1.2**, backup completo e reset. |
| **Popup** | Estado do site, toggles rápidos, estatísticas, abrir painel/opções, limpar histórico. |
| **Atalho** | `Alt+Shift+B` mostra/oculta o painel (configurável em `chrome://extensions/shortcuts`). |
| **Menu de contexto** | Abrir painel, ativar/desativar no site, bloquear URL do link. |
| **Orb / PiP** | Minimiza para uma bolinha com contador ou para uma lista compacta. |
| **Subframes** | Captura em todos os frames; a UI fica no frame principal. |

### Melhorias em relação ao userscript

- Painel em **Shadow DOM**: CSS, `pointer-events`, `z-index` e listeners de captura do site
  (anti-adblock/shortlink) **não quebram** o painel.
- Histórico **global** em `chrome.storage.local` (não depende de GM storage por script).
- **Regras por URL e por fase**, modo **regex**, **troca de status** e substituição de **request body**.
- **Repeater** com preview e cópia da resposta.
- **cURL**, cópia por seção, **HAR**, import/export, backup completo.
- Página de opções completa e popup.
- Código sem `eval`, sem script remoto e sem permissões além de `storage`, `unlimitedStorage` e
  `contextMenus` (+ `host_permissions` para injetar o hook).

---

## Instalação

### A partir do `.zip`

1. Baixe `burpimpure-x-1.0.0.zip`.
2. Descompacte em uma pasta permanente (não apague depois).
3. Abra `chrome://extensions` (ou `edge://extensions`).
4. Ative **Modo do desenvolvedor**.
5. Clique em **Carregar sem compactação** e selecione a pasta que contém `manifest.json`.
6. Recarregue as abas já abertas.

Requisitos: **Chrome/Edge/Brave 111+** (content script no `MAIN` world). Funciona em qualquer site
`http(s)`, exceto páginas internas do navegador (`chrome://`, Web Store etc.).

> Firefox: o `world: "MAIN"` em `content_scripts` é suportado a partir do Firefox 128, mas a
> extensão foi validada no Chrome/Edge. Para Firefox, troque o manifest para `background.scripts`
> ou use um polyfill de `chrome.*`; o restante do código é compatível.

### Desenvolvimento

```bash
# na raiz do repositório
cd extension
# carregue esta pasta como extensão sem compactação
```

Testes (Node 18+):

```bash
npm test                 # 36 testes; os testes de DOM são pulados sem jsdom
npm i -D jsdom           # opcional, habilita os testes de DOM
npm run test:dom         # painel + options + popup + content em jsdom
```

Os testes cobrem: hook fetch/XHR (captura, texto, JSON/var, regex, status, request phase,
hold/drop/auto-forward, bloqueio, ignore, pausa, repeater), background (histórico, merge,
metadados, item completo, clear, badge), helpers compartilhados, manifest/estrutura e a UI
(painel, opções, popup e content script: mount, config, relay e reattach) em jsdom.

---

## Como usar

### Painel

1. Abra um site e pressione **Alt+Shift+B** (ou use o popup → **Abrir painel**).
2. **Send** e **Receive** listam o tráfego. Clique em uma linha para abrir o detalhe.
3. **Intercept**:
   - Ligue o master **Interceptar**.
   - Escolha **Segurar envio** e/ou **Segurar recepção**.
   - Cada requisição/resposta fica na fila (abas **Send/Get**).
   - **Editar** abre o editor; **Soltar** libera; **Bloquear** descarta.
   - Ao soltar uma requisição, a resposta correspondente é liberada automaticamente
     (um clique por transação).
4. **Receive → Condições de substituição**:
   - **Texto literal**: `"success": false` → `"success": true`.
   - **Chave JSON**: `success` → `true` (deep search opcional).
   - **Regex**: `"token"\s*:\s*"[^"]+"` → `"token": "novo"`.
   - **Status HTTP**: troca o código que o site vê (200–599), sem alterar o corpo.
   - Cada regra pode limitar por **URL contém**, **fase** (request/response/ambas) e **GET/POST**.
5. **Repeater**: no detalhe, clique em **Repeater**, edite método/URL/headers/body e **Enviar**.
6. **Config**: tema, wallpaper, tamanho, pausar captura, limpar/exportar histórico,
   ativar/desativar no site e abrir as opções completas.

### Opções

`chrome://extensions` → BurpImpure X → **Detalhes** → **Opções de extensão** (ou popup → Opções).

- **Geral**: captura, filtro de GET, limite do histórico, sites desativados, tema e wallpaper.
- **Substituição**: tabela de regras com ativar/desativar, reordenar, editar, excluir, importar/exportar.
- **Bloqueios**: regras automáticas + listas de URLs ignoradas/bloqueadas.
- **Histórico**: busca, detalhe, excluir, exportar JSON, exportar **HAR**, importar e limpar.
- **Dados**: backup/restauração da configuração, reset de estatísticas e reset total.

### Semântica importante

- **Ignorar** uma URL: ela não aparece no painel, mas continua passando.
- **Bloquear** uma URL: a requisição é recusada (`fetch` rejeita, XHR aborta) e some do painel.
- **Bloqueio automático** (regras): vale para request (não envia) e/ou response (não entrega).
- **Hold request** (fetch/XHR): pausa antes de enviar; edições valem de verdade.
- **Hold response (fetch)**: pausa antes de devolver ao site; edições valem de verdade.
- **Hold response (XHR)**: a resposta já foi carregada pelo navegador quando o evento `load`
  dispara; o editor altera o que o **nosso getter** entrega (`responseText`/`response`/`status`),
  mas um listener do site registrado antes pode ler o valor original. Para bloqueio/edição
  confiável de resposta, prefira **fetch** ou regras de substituição/status.

---

## Arquitetura

```
manifest.json
src/
  shared.js       constantes, defaults, merge de estado, helpers (carregado em todos os contextos)
  page-hook.js    MAIN world, document_start: patch de fetch/XHR, regras, hold/drop, repeater
  content.js      isolated world, document_start: ponte com o hook, ciclo de vida do painel,
                  sync de regras via chrome.storage, relay para o background
  panel-css.js    CSS do painel (constructable stylesheet)
  panel.js        UI do painel em Shadow DOM (tabs, detalhe, intercept, repeater, config)
  background.js   service worker: histórico por item + índice, badge, menus, comandos
  popup.html/js/css
  options.html/js/css
  icons/
tests/            runtime do hook, background, shared, estáticos e DOM (jsdom)
```

Fluxo:

```
página (fetch/XHR)
  → page-hook (MAIN world) ──postMessage──► content (isolated)
       ▲                                         │
       └──────── decisões / repeater ────────────┘
                                                 │ chrome.runtime.sendMessage
                                                 ▼
                                          background (SW)
                                     histórico + storage.local
                                                 │ chrome.tabs.sendMessage(frameId 0)
                                                 ▼
                                          panel (Shadow DOM)
```

- O **hook** é injetado pelo navegador como content script `MAIN`, então **não sofre CSP** da página.
- O **painel** vive em um `ShadowRoot` aberto. A delegação de eventos é feita em `window` na fase de
  captura, com replay via `composedPath()`, e os handlers usam `composedPath()[0]` como alvo
  (porque `event.target` é retargeted para o host do shadow).
- O CSS do painel usa `new CSSStyleSheet().replaceSync()` (CSSOM), imune a `style-src` da página.
- O **background** guarda o histórico em chaves por item (`bipx_h_<id>`) + um índice
  (`bipx_hist_index`), evitando reescrever o histórico inteiro a cada captura.
- **Todos os frames** capturam; só o frame principal monta a UI e enforça hold/block.
- A UI é re-anexada por `MutationObserver` + intervalo se o site remover o host.

---

## Limitações conhecidas

- **XHR response hold** não consegue impedir um listener `onload` do site registrado antes do
  nosso (ver acima). O request hold e o fetch response hold são reais.
- **Repeater** usa `fetch` da própria página: sujeito a CORS/cookies da origem, como qualquer
  requisição do site.
- Páginas internas do navegador e a Chrome Web Store não permitem injeção.
- Sites que registram um listener `stopImmediatePropagation` em `window` **antes** do content
  script podem impedir a delegação; é raro e o painel continua visível.
- O histórico é local ao perfil do navegador; não sincroniza entre dispositivos.

---

## Privacidade

- Sem servidores, sem telemetria, sem anúncios.
- Sem `eval`, sem `new Function`, sem scripts remotos.
- Permissões: `storage` (estado/histórico), `unlimitedStorage` (histórico maior),
  `contextMenus` (menu de contexto) e `host_permissions` `<all_urls>` (para injetar o hook e
  capturar o tráfego da própria página).
- Você pode apagar tudo em **Opções → Dados → Resetar tudo**.

---

## Versão

`1.0.0` — porte completo do BurpImpure v7 para extensão MV3.
