# BurpImpure X — Android

Versão Android do BurpImpure X: um interceptor estilo Burp Suite para o tráfego
de **outros aplicativos** do aparelho. O app sobe uma VPN local, entrega o
tráfego a um SOCKS5 interno (tun2socks) e um proxy MITM local captura, segura,
edita, bloqueia e reescreve requisições/respostas HTTP.

> **Status:** MVP funcional. O código compila (`assembleDebug`), os testes JVM
> do motor de regras passam (14/14) e o painel WebView foi exercitado com jsdom
> (captura, fila de interceptação, edição, fluir, copiar, exportar e repetidor).
> O APK de debug é gerado em `app/build/outputs/apk/debug/app-debug.apk`.

---

## O que ele faz

- **Captura** HTTP e HTTPS (quando o app de destino confia no CA do usuário).
- **Segurar → editar → soltar** requisições e respostas:
  - Soltar (deixar ir), Bloquear (drop) ou Editar (método, URL, headers, body;
    no response, body e status).
- **Bloqueio automático** por URL/método/fase, sem pedir decisão.
- **Substituição de resposta** em quatro modos:
  - texto (`find`/`replace`),
  - JSON por chave (`var`, com busca profunda opcional),
  - regex,
  - override de status code.
- **Repeater** nativo (OkHttp) para reenviar uma requisição editada.
- **Histórico persistente** em arquivo, com corpos truncados e exportação JSON.
- **Gerenciador de CA**: gera a CA local e abre o instalador do Android.
- **Painel** completo (Send/Receive/Intercept/Config) reaproveitado da extensão
  original, dentro de um WebView.
- **Toggle “MITM HTTPS”**: vem **desligado por padrão** para a internet
  continuar funcionando. Ligue depois de instalar a CA e só para apps que
  confiam nela; apps com pinning quebram quando o MITM está ligado.

---

## Arquitetura

```
┌──────────────────────────── Android ────────────────────────────┐
│  MainActivity (WebView + toolbar)                               │
│    └── assets/panel  (shared.js + panel.js + bridge.js)         │
│          ↕ JavaScriptInterface "Android" (NativeBridge)         │
│  ConfigStore / HistoryStore / RuleEngine / CaManager            │
│                                                                  │
│  TProxyService (VpnService, foreground)                         │
│    ├── VpnService.Builder  (10.8.0.2/32, fd00::2/128, DNS 1.1.1.1)
│    ├── libhev-socks5-tunnel.so  (tun2socks)                     │
│    └── Netty SOCKS5 em 127.0.0.1:1080                           │
│          ├── CONNECT 80/443 → MITM (CA local + Netty)           │
│          ├── CONNECT outros → relay TCP cru                     │
│          └── UDP ASSOCIATE → relay UDP (DNS)                    │
│                                                                  │
│  O próprio app é excluído da VPN (addDisallowedApplication),    │
│  então o proxy, o repeater e o WebView não entram em loop.      │
└──────────────────────────────────────────────────────────────────┘
```

- O **tun2socks** é o `libhev-socks5-tunnel.so` do projeto
  [hev-socks5-tunnel](https://github.com/heiher/hev-socks5-tunnel), extraído do
  APK do [sockstun](https://github.com/heiher/sockstun) 9.0 (MIT). Veja
  `NOTICE`.
- O **proxy MITM** é Netty puro:
  - cliente: `SniHandler` + `SslHandler` (certificado folha gerado na hora para
    o SNI) + `HttpServerCodec` + `HttpObjectAggregator`;
  - upstream: `SslHandler` (valida o servidor real) + `HttpClientCodec` +
    `HttpObjectAggregator`;
  - regras e fila de interceptação no meio.
- O **painel** é o mesmo da extensão. O `bridge.js` implementa o subconjunto de
  `chrome.storage`/`chrome.runtime` que o painel usa e traduz decisões para o
  `NativeBridge`.

---

## Requisitos

- Android **8.0+** (minSdk 26), ideal Android 10+.
- Para compilar: JDK 17, Android SDK 35, Gradle 8.7 (o wrapper já está incluso).
- Sem root.

---

## Como compilar

### Android Studio

1. Abra a pasta `android/` no Android Studio.
2. Deixe o Gradle sincronizar (AGP 8.6.1 / Kotlin 1.9.24).
3. Rode o módulo `app` em um aparelho/emulador.

### Linha de comando

```bash
cd android
export JAVA_HOME=/caminho/para/jdk-17
export ANDROID_HOME=/caminho/para/android-sdk
./gradlew assembleDebug
```

APK gerado em:

```
android/app/build/outputs/apk/debug/app-debug.apk
```

O `local.properties` com `sdk.dir=...` é local e não deve ser commitado.

### Testes

```bash
cd android
./gradlew testDebugUnitTest
```

14 testes do motor de regras (texto, regex, JSON/var, deep search, code
override, fase, GET/POST, URL, bloqueio e ignore).

---

## Como instalar e usar

1. Instale o APK.
2. Abra o app e toque em **CA**. O Android tenta abrir o instalador de
   certificado.
   - Se o Android recusar (“Não é possível instalar certificados CA”), o app
     salva `burpimpure-ca.crt` em **Download/burpimpure/** e mostra o passo a
     passo.
   - Em Config também há **Certificado CA (instalação manual) → Salvar**.
   - Instale manualmente em **Configurações → Segurança → Criptografia e
     credenciais → Instalar um certificado → Certificado de CA**, escolhendo
     `Download/burpimpure/burpimpure-ca.crt`.
3. Toque em **Iniciar VPN** e aceite a solicitação de VPN do Android.
4. Abra o app que você quer inspecionar. HTTP aparece no painel; HTTPS só
   aparece depois de ligar **MITM HTTPS** no Config.
5. No painel:
   - **Send/Receive**: histórico.
   - **Intercept**: ligue a interceptação, escolha segurar envio/recepção e
     use **Soltar**, **Bloquear** ou **Editar**.
   - **Config**: regras de substituição, bloqueio automático, tema, histórico,
     exportação e o toggle **MITM HTTPS**.

> O painel é a tela principal do app; o botão **CA** e o botão **VPN** ficam na
> barra superior.

---

## A verdade sobre HTTPS (leia antes de reclamar)

Sem root, **não existe** como interceptar HTTPS de todos os apps. O que este
app faz é o máximo possível:

- Ele instala uma **CA de usuário**.
- Apps que **confiam em CAs de usuário** e **não usam certificate pinning**
  podem ser interceptados e editados.
- A partir do Android 7, apps com `targetSdk >= 24` **não confiam em CAs de
  usuário por padrão**. Isso inclui a maioria dos apps de produção. Para esses
  apps, o handshake TLS falha enquanto o MITM está ligado.
- Apps com **pinning**, **Conscrypt com trust store próprio**, **mTLS** ou
  **certificados fixos** não podem ser interceptados.
- Bancos, redes sociais e apps de pagamento quase sempre estão nessa categoria.

O **MITM HTTPS** vem desligado por padrão. Nesse modo, 443 passa direto (sem
captura/edição) e os apps continuam funcionando. Depois de instalar a CA, ligue
o toggle no Config para capturar HTTPS — mas só em apps que confiam em CA de
usuário e não fazem pinning. HTTP (porta 80) continua capturável para todos.

Isso é uma limitação do Android, não um bug do app. Root + CA de sistema +
módulos de bypass de pinning é o único caminho para “todos os apps”.

---

## Limitações conhecidas

- **HTTPS**: só apps que confiam em CA de usuário e não fazem pinning.
- **Portas**: só 80 e 443 são inspecionadas. Outras portas TCP passam cru.
- **QUIC/HTTP3 (UDP 443)**: não é MITMado; se o app usar QUIC, ele pode
  escapar da captura. Desligue QUIC no app quando possível.
- **WebSocket, SSE e streaming**: o `HttpObjectAggregator` espera a resposta
  completa; conexões longas/streaming podem travar ou ser cortadas.
- **Corpos binários** (imagens, protobuf, gzip/br): passam crus; regras de
  texto não se aplicam. O proxy pede `Accept-Encoding: identity`, mas se o
  servidor insistir em comprimir, a resposta é repassada sem edição.
- **HTTP/2**: forçamos HTTP/1.1 via ALPN dos dois lados. Alguns servidores
  exigem h2; nesses casos a conexão pode falhar.
- **DNS**: UDP 53 é encaminhado; DoH/DoT (443) depende do MITM/confiança.
- **Um VPN por vez**: o Android só permite uma VPN ativa.
- **IPv4-only**: a VPN captura IPv4; o IPv6 passa pela rede normal. Isso evita
  apps ficarem sem internet quando a operadora não tem IPv6 funcional.
- **DNS**: a VPN usa os DNS da rede ativa; se não houver, cai para 1.1.1.1 e
  8.8.8.8.
- **Repeater** usa a rede normal do app (excluído da VPN); não passa pelo
  histórico de interceptação.
- **Sem root** e sem distribuição: é um app pessoal, assinado com debug key.

---

## Solução de problemas

| Sintoma | Causa provável | O que fazer |
| --- | --- | --- |
| VPN não inicia | Permissão de VPN negada ou outra VPN ativa | Aceite a permissão; desligue outras VPNs |
| VPN liga mas tudo fica sem internet | O proxy SOCKS5 não respondia ao handshake do tun2socks (corrigido na 1.0.3 com `Socks5ServerEncoder`) | Atualize para a 1.0.3; em Config → Diagnóstico, “Proxy … SOCKS5 ok” confirma |
| VPN liga e só IPv6 funciona/não funciona | A VPN agora é **IPv4-only** para não buraco-negro o IPv6 | Use a 1.0.3; IPv6 passa fora da VPN |
| Apps mostram erro de certificado | App não confia em CA de usuário ou faz pinning | Desligue **MITM HTTPS** ou use o app só em apps compatíveis |
| Wi-Fi com “sem internet” | MITM ligado sem CA instalada, ou app com pinning | Desligue **MITM HTTPS**, instale a CA e religue |
| Nada aparece no histórico | Captura pausada, tráfego em porta não suportada ou QUIC | Confira Config → pausar captura; teste HTTP; desligue QUIC |
| CA não instala | OEM sem a tela padrão | Instale manualmente em Configurações → Segurança → CA |
| Repeater falha | URL inválida, TLS não confiável ou rede | Teste uma URL HTTP/HTTPS pública; confira a rede |
| App trava ao abrir log grande | Corpo muito grande | O app trunca em 32 KB por corpo; exporte e limpe o histórico |
| VPN para sozinha | Android revogou a VPN ou o serviço foi morto | Reabra o app e inicie de novo |

---

## Segurança

- A chave privada da CA fica em `files/bipx-ca.p12`, na área privada do app, com
  senha aleatória em `EncryptedSharedPreferences` (fallback para prefs privadas
  se o keystore falhar).
- O proxy escuta **somente em 127.0.0.1**, em porta efêmera escolhida em tempo de execução.
- O app se exclui da VPN para evitar loop.
- O CA permite personificar qualquer site para apps que confiem nele. Use só
  em aparelho pessoal; remova o CA quando terminar.
- Não distribua o APK com a CA/privkey nem o histórico exportado.

---

## Estrutura

```
android/
  app/src/main/java/com/burpimpure/android/
    App.kt, MainActivity.kt
    bridge/NativeBridge.kt
    ca/CaManager.kt
    data/{Models,ConfigStore,HistoryStore,RuleEngine,StatusText}.kt
    net/{ProxyServer,Socks5Handler,MitmHandler,RelayHandler,UdpRelay,
         HoldManager,ProxyState,Repeater}.kt
    util/Json.kt
  app/src/main/java/hev/sockstun/TProxyService.java   # VpnService + JNI
  app/src/main/assets/panel/                           # painel da extensão + bridge
  app/src/main/jniLibs/<abi>/libhev-socks5-tunnel.so
  app/src/test/java/.../RuleEngineTest.kt
  scripts/fetch-tun2socks.sh
  NOTICE
```

---

## Terceiros

- `libhev-socks5-tunnel.so` — hev-socks5-tunnel, MIT, binários do sockstun 9.0.
- Netty, BouncyCastle, Gson, OkHttp, AndroidX — licenças originais.

Veja `NOTICE` para atribuição e licença MIT.
