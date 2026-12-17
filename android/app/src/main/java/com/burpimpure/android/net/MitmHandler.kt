package com.burpimpure.android.net

import com.burpimpure.android.ca.CaManager
import com.burpimpure.android.data.Capture
import com.burpimpure.android.data.ConfigStore
import com.burpimpure.android.data.HistoryStore
import com.burpimpure.android.data.ReqEdit
import com.burpimpure.android.data.RuleEngine
import com.burpimpure.android.data.StatusText
import io.netty.buffer.Unpooled
import io.netty.channel.Channel
import io.netty.channel.ChannelFutureListener
import io.netty.channel.ChannelHandlerContext
import io.netty.channel.ChannelInboundHandlerAdapter
import io.netty.channel.SimpleChannelInboundHandler
import io.netty.handler.codec.http.DefaultFullHttpRequest
import io.netty.handler.codec.http.DefaultFullHttpResponse
import io.netty.handler.codec.http.FullHttpRequest
import io.netty.handler.codec.http.FullHttpResponse
import io.netty.handler.codec.http.HttpClientCodec
import io.netty.handler.codec.http.HttpHeaderNames
import io.netty.handler.codec.http.HttpHeaderValues
import io.netty.handler.codec.http.HttpHeaders
import io.netty.handler.codec.http.HttpMethod
import io.netty.handler.codec.http.HttpObjectAggregator
import io.netty.handler.codec.http.HttpResponseStatus
import io.netty.handler.codec.http.HttpServerCodec
import io.netty.handler.codec.http.HttpVersion
import io.netty.handler.ssl.ApplicationProtocolConfig
import io.netty.handler.ssl.ApplicationProtocolNames
import io.netty.handler.ssl.SniHandler
import io.netty.handler.ssl.SslContext
import io.netty.handler.ssl.SslContextBuilder
import io.netty.handler.ssl.SslHandler
import io.netty.handler.ssl.SslHandshakeCompletionEvent
import io.netty.util.AsyncMapping
import io.netty.util.ReferenceCountUtil
import java.net.URI
import java.time.Instant
import java.util.UUID

const val MAX_BODY = 8 * 1024 * 1024

class ConnectionState {
    var current: Capture? = null
    var start: Long = 0L
    var ignored: Boolean = false
    val queue = ArrayDeque<FullHttpRequest>()
}

object MitmInstaller {
    fun install(client: Channel, upstream: Channel, host: String, port: Int) {
        if (port == 443 && !mitmHttpsEnabled()) {
            if (client.pipeline().get(RelayHandler::class.java) == null) {
                client.pipeline().addLast(RelayHandler(upstream))
            }
            return
        }
        val up = upstream.pipeline()
        if (up.get(RelayHandler::class.java) != null) up.remove(RelayHandler::class.java)

        if (port == 443) {
            val clientSsl = SslContextBuilder.forClient()
                .applicationProtocolConfig(h1Alpn())
                .endpointIdentificationAlgorithm("HTTPS")
                .build()
            up.addLast("ssl", SslHandler(clientSsl.newEngine(upstream.alloc(), host, port)))
            up.addLast("http", HttpClientCodec())
            up.addLast("agg", HttpObjectAggregator(MAX_BODY))
        } else {
            up.addLast("http", HttpClientCodec())
            up.addLast("agg", HttpObjectAggregator(MAX_BODY))
        }

        val state = ConnectionState()
        val mitm = MitmHandler(upstream, state, host, port)
        up.addLast("mitm-up", UpstreamHandler(client, mitm, state, host, port))

        if (port == 443) {
            val mapping = AsyncMapping<String, SslContext> { input, promise ->
                try {
                    val name = if (input.isNullOrBlank()) host else input
                    promise.setSuccess(CaManager.leafContext(name))
                } catch (e: Exception) {
                    promise.setFailure(e)
                }
                promise
            }
            client.pipeline().addLast("sni", SniHandler(mapping))
            client.pipeline().addLast("tls-done", TlsDoneHandler(upstream, mitm))
        } else {
            client.pipeline().addLast("http", HttpServerCodec())
            client.pipeline().addLast("agg", HttpObjectAggregator(MAX_BODY))
            client.pipeline().addLast("mitm", mitm)
        }
    }

    private fun mitmHttpsEnabled(): Boolean {
        val settings = ConfigStore.settings()
        return settings.get("mitmHttps")?.takeIf { it.isJsonPrimitive }?.asBoolean ?: false
    }

    private fun h1Alpn(): ApplicationProtocolConfig = ApplicationProtocolConfig(
        ApplicationProtocolConfig.Protocol.ALPN,
        ApplicationProtocolConfig.SelectorFailureBehavior.NO_ADVERTISE,
        ApplicationProtocolConfig.SelectedListenerFailureBehavior.ACCEPT,
        ApplicationProtocolNames.HTTP_1_1,
    )
}

class TlsDoneHandler(
    private val upstream: Channel,
    private val mitm: MitmHandler,
) : ChannelInboundHandlerAdapter() {
    override fun userEventTriggered(ctx: ChannelHandlerContext, evt: Any) {
        if (evt is SslHandshakeCompletionEvent) {
            if (evt.isSuccess) {
                val p = ctx.pipeline()
                p.addLast("http", HttpServerCodec())
                p.addLast("agg", HttpObjectAggregator(MAX_BODY))
                p.addLast("mitm", mitm)
                p.remove(this)
            } else {
                ctx.close()
                upstream.close()
            }
            return
        }
        super.userEventTriggered(ctx, evt)
    }

    override fun exceptionCaught(ctx: ChannelHandlerContext, cause: Throwable) {
        ctx.close()
        upstream.close()
    }
}

class MitmHandler(
    private val upstream: Channel,
    private val state: ConnectionState,
    private val host: String,
    private val port: Int,
) : SimpleChannelInboundHandler<FullHttpRequest>(false) {

    private lateinit var ctx: ChannelHandlerContext

    override fun handlerAdded(ctx: ChannelHandlerContext) {
        this.ctx = ctx
    }

    override fun channelRead0(ctx: ChannelHandlerContext, req: FullHttpRequest) {
        val copy = copyRequest(req)
        ReferenceCountUtil.release(req)
        if (state.current != null) {
            state.queue.add(copy)
            return
        }
        process(copy)
    }

    private fun process(req: FullHttpRequest) {
        state.ignored = false
        val method = req.method().name()
        val url = absoluteUrl(req, host, port)
        req.setUri(originForm(req.uri()))
        if (RuleEngine.isIgnored(url)) {
            state.ignored = true
            state.current = Capture(method = method, url = url)
            state.start = System.currentTimeMillis()
            if (!upstream.isActive) {
                sendError(ctx.channel(), HttpResponseStatus.BAD_GATEWAY)
                ReferenceCountUtil.release(req)
                state.current = null
            } else {
                upstream.writeAndFlush(req)
            }
            return
        }
        val headers = headersMap(req.headers())
        val textual = isTextual(headers)
        val body = if (textual) bodyString(req.content()) else null
        val start = System.currentTimeMillis()

        var cap = Capture(
            id = UUID.randomUUID().toString(),
            kind = "xhr",
            method = method,
            url = url,
            reqH = headers,
            reqB = body,
            ts = Instant.now().toString(),
            hasBody = body != null,
        )
        state.current = cap
        state.start = start

        val block = RuleEngine.matchBlock(url, method, "request")
        if (block != null) {
            cap = cap.copy(blocked = true)
            state.current = cap
            finishCapture(cap)
            sendBlocked(ctx.channel())
            ReferenceCountUtil.release(req)
            state.current = null
            return
        }

        if (textual) {
            val rr = RuleEngine.apply(body, url, method, "request", null)
            if (rr.patched) {
                cap = cap.copy(patched = true, reqB = rr.body)
                setBody(req, rr.body)
            }
        }
        cap = cap.copy(reqH = headersMap(req.headers()), reqB = if (textual) bodyString(req.content()) else null)
        state.current = cap

        if (holdEnabled("request")) {
            val held = cap.copy(status = null, phase = "request")
            HoldManager.hold(held).whenComplete { decision, _ ->
                ctx.executor().execute {
                    if (decision?.drop == true) {
                        state.current = cap.copy(blocked = true)
                        finishCapture(state.current!!)
                        sendBlocked(ctx.channel())
                        ReferenceCountUtil.release(req)
                        state.current = null
                        return@execute
                    }
                    var edited = cap
                    if (decision?.req != null) {
                        edited = applyReqEdit(req, decision.req, edited)
                    }
                    forward(req, edited)
                }
            }
        } else {
            forward(req, cap)
        }
    }

    private fun applyReqEdit(req: FullHttpRequest, edit: ReqEdit, cap: Capture): Capture {
        var out = cap
        if (!edit.method.isNullOrBlank()) {
            try {
                req.setMethod(HttpMethod.valueOf(edit.method.uppercase()))
                out = out.copy(method = edit.method.uppercase())
            } catch (_: Exception) {
            }
        }
        if (!edit.url.isNullOrBlank()) {
            val newUrl = edit.url.trim()
            req.setUri(originForm(newUrl))
            out = out.copy(url = newUrl)
        }
        if (edit.headers != null) {
            req.headers().clear()
            for ((k, v) in edit.headers) req.headers().set(k, v)
        }
        if (edit.body != null) setBody(req, edit.body)
        if (!req.headers().contains(HttpHeaderNames.CONTENT_LENGTH)) {
            req.headers().set(HttpHeaderNames.CONTENT_LENGTH, req.content().readableBytes())
        }
        out = out.copy(
            reqH = headersMap(req.headers()),
            reqB = if (isTextual(headersMap(req.headers()))) bodyString(req.content()) else null,
        )
        return out
    }

    private fun forward(req: FullHttpRequest, cap: Capture) {
        if (!upstream.isActive) {
            state.current = cap.copy(blocked = true)
            finishCapture(state.current!!)
            sendError(ctx.channel(), HttpResponseStatus.BAD_GATEWAY)
            ReferenceCountUtil.release(req)
            state.current = null
            return
        }
        req.headers().set(HttpHeaderNames.ACCEPT_ENCODING, "identity")
        req.headers().remove(HttpHeaderNames.EXPECT)
        if (!req.headers().contains(HttpHeaderNames.HOST)) {
            req.headers().set(HttpHeaderNames.HOST, hostHeader(host, port))
        }
        if (!req.headers().contains(HttpHeaderNames.CONTENT_LENGTH) &&
            !req.headers().contains(HttpHeaderNames.TRANSFER_ENCODING)
        ) {
            req.headers().set(HttpHeaderNames.CONTENT_LENGTH, req.content().readableBytes())
        }
        state.current = cap
        finishCapture(cap)
        upstream.writeAndFlush(req)
    }

    fun onResponseDone() {
        state.current = null
        val next = state.queue.removeFirstOrNull()
        if (next != null) process(next)
    }

    fun onUpstreamClosed() {
        for (q in state.queue) ReferenceCountUtil.release(q)
        state.queue.clear()
        state.current = null
        if (ctx.channel().isActive) ctx.close()
    }

    override fun channelInactive(ctx: ChannelHandlerContext) {
        for (q in state.queue) ReferenceCountUtil.release(q)
        state.queue.clear()
        state.current = null
        if (upstream.isActive) upstream.close()
    }

    override fun exceptionCaught(ctx: ChannelHandlerContext, cause: Throwable) {
        ctx.close()
        if (upstream.isActive) upstream.close()
    }
}

class UpstreamHandler(
    private val client: Channel,
    private val mitm: MitmHandler,
    private val state: ConnectionState,
    private val host: String,
    private val port: Int,
) : SimpleChannelInboundHandler<FullHttpResponse>(false) {

    override fun channelRead0(ctx: ChannelHandlerContext, res: FullHttpResponse) {
        if (state.ignored) {
            if (client.isActive) client.writeAndFlush(res.retain())
            ReferenceCountUtil.release(res)
            mitm.onResponseDone()
            return
        }
        val current = state.current
        if (current == null) {
            ReferenceCountUtil.release(res)
            return
        }

        val headers = headersMap(res.headers())
        val textual = isTextual(headers)
        val body = if (textual) bodyString(res.content()) else null
        val realStatus = res.status().code()
        val realText = res.status().reasonPhrase()
        var cap = current.copy(
            status = realStatus,
            stxt = realText,
            resH = headers,
            resB = body,
            dur = System.currentTimeMillis() - state.start,
        )

        val block = RuleEngine.matchBlock(cap.url, cap.method, "response")
        if (block != null) {
            cap = cap.copy(blocked = true)
            finishCapture(cap)
            ReferenceCountUtil.release(res)
            sendBlocked(client)
            mitm.onResponseDone()
            return
        }

        if (cap.method.equals("HEAD", true)) {
            finishCapture(cap.copy(resB = null))
            if (client.isActive) client.writeAndFlush(res.retain())
            ReferenceCountUtil.release(res)
            mitm.onResponseDone()
            return
        }

        var outBody = body
        var outStatus = realStatus
        val rr = RuleEngine.apply(body, cap.url, cap.method, "response", realStatus)
        if (textual && rr.body != body) {
            outBody = rr.body
            cap = cap.copy(patched = true)
        }
        if (rr.status != null && rr.status != realStatus) {
            outStatus = rr.status
            cap = cap.copy(patched = true, overrideStatus = outStatus)
        }
        cap = cap.copy(resB = outBody)

        val response = if (textual) copyResponse(res, outBody, outStatus) else copyResponseRaw(res, outStatus)
        ReferenceCountUtil.release(res)

        if (holdEnabled("response")) {
            HoldManager.hold(cap.copy(phase = "response")).whenComplete { decision, _ ->
                client.eventLoop().execute {
                    if (decision?.drop == true) {
                        finishCapture(cap.copy(blocked = true))
                        sendBlocked(client)
                        mitm.onResponseDone()
                        return@execute
                    }
                    val finalBody = if (textual) (decision?.resBody ?: outBody) else null
                    val finalStatus = decision?.resStatus ?: outStatus
                    var finalCap = cap
                    if (decision?.resBody != null) {
                        finalCap = finalCap.copy(resB = decision.resBody, patched = true)
                    }
                    if (finalStatus != realStatus) {
                        finalCap = finalCap.copy(overrideStatus = finalStatus, patched = true)
                    }
                    finishCapture(finalCap)
                    writeResponse(client, response, finalBody, finalStatus, !textual)
                    mitm.onResponseDone()
                }
            }
        } else {
            finishCapture(cap)
            writeResponse(client, response, outBody, outStatus, !textual)
            mitm.onResponseDone()
        }
    }

    override fun channelInactive(ctx: ChannelHandlerContext) {
        mitm.onUpstreamClosed()
    }

    override fun userEventTriggered(ctx: ChannelHandlerContext, evt: Any) {
        if (evt is SslHandshakeCompletionEvent) {
            if (!evt.isSuccess) {
                ctx.close()
                if (client.isActive) client.close()
            }
            return
        }
        super.userEventTriggered(ctx, evt)
    }

    override fun exceptionCaught(ctx: ChannelHandlerContext, cause: Throwable) {
        ctx.close()
        if (client.isActive) client.close()
    }
}

private fun captureEnabled(): Boolean =
    ConfigStore.settings().get("capture")?.takeIf { it.isJsonPrimitive }?.asBoolean ?: true

private fun finishCapture(capture: Capture) {
    if (!captureEnabled()) return
    HistoryStore.addOrUpdate(capture)
    ProxyState.emitCapture(capture)
    if (capture.status != null || capture.blocked) {
        ConfigStore.bumpStat("captured")
        if (capture.patched) ConfigStore.bumpStat("patched")
    }
    if (capture.blocked) ConfigStore.bumpStat("blocked")
    ProxyState.emitStorageChanged("bipx_stats", ConfigStore.stats())
}

private fun holdEnabled(phase: String): Boolean {
    val intercept = ConfigStore.intercept()
    val on = intercept.get("on")?.takeIf { it.isJsonPrimitive }?.asBoolean ?: false
    if (!on) return false
    val key = if (phase == "request") "holdReq" else "holdRes"
    return intercept.get(key)?.takeIf { it.isJsonPrimitive }?.asBoolean ?: true
}

private fun copyRequest(req: FullHttpRequest): FullHttpRequest {
    val copy = DefaultFullHttpRequest(
        req.protocolVersion(),
        req.method(),
        req.uri(),
        req.content().copy(),
    )
    copy.headers().set(req.headers())
    copy.trailingHeaders().set(req.trailingHeaders())
    return copy
}

private fun copyResponse(res: FullHttpResponse, body: String?, status: Int): DefaultFullHttpResponse {
    val safeBody = if (status == 204 || status == 304) "" else (body ?: "")
    val bytes = safeBody.toByteArray(Charsets.UTF_8)
    val out = DefaultFullHttpResponse(
        res.protocolVersion(),
        HttpResponseStatus.valueOf(status, StatusText.of(status)),
        Unpooled.wrappedBuffer(bytes),
    )
    out.headers().set(res.headers())
    out.headers().remove(HttpHeaderNames.TRANSFER_ENCODING)
    out.headers().set(HttpHeaderNames.CONTENT_LENGTH, bytes.size)
    out.trailingHeaders().set(res.trailingHeaders())
    return out
}

private fun copyResponseRaw(res: FullHttpResponse, status: Int): DefaultFullHttpResponse {
    val empty = status == 204 || status == 304
    val content = if (empty) Unpooled.buffer(0) else res.content().copy()
    val out = DefaultFullHttpResponse(
        res.protocolVersion(),
        HttpResponseStatus.valueOf(status, StatusText.of(status)),
        content,
    )
    out.headers().set(res.headers())
    out.headers().remove(HttpHeaderNames.TRANSFER_ENCODING)
    out.headers().set(HttpHeaderNames.CONTENT_LENGTH, content.readableBytes())
    out.trailingHeaders().set(res.trailingHeaders())
    return out
}

private fun writeResponse(client: Channel, base: FullHttpResponse, body: String?, status: Int, raw: Boolean) {
    if (!client.isActive) {
        ReferenceCountUtil.release(base)
        return
    }
    val out = if (raw) copyResponseRaw(base, status) else copyResponse(base, body, status)
    ReferenceCountUtil.release(base)
    client.writeAndFlush(out)
}

private fun sendBlocked(client: Channel) {
    sendError(client, HttpResponseStatus.FORBIDDEN)
}

private fun sendError(client: Channel, status: HttpResponseStatus) {
    if (!client.isActive) return
    val bytes = "BurpImpure X: ${status.code()} ${status.reasonPhrase()}".toByteArray(Charsets.UTF_8)
    val res = DefaultFullHttpResponse(
        HttpVersion.HTTP_1_1,
        status,
        Unpooled.wrappedBuffer(bytes),
    )
    res.headers().set(HttpHeaderNames.CONTENT_TYPE, "text/plain; charset=utf-8")
    res.headers().set(HttpHeaderNames.CONTENT_LENGTH, bytes.size)
    res.headers().set(HttpHeaderNames.CONNECTION, HttpHeaderValues.CLOSE)
    client.writeAndFlush(res).addListener(ChannelFutureListener.CLOSE)
}

private fun setBody(req: FullHttpRequest, body: String?) {
    val bytes = (body ?: "").toByteArray(Charsets.UTF_8)
    req.content().clear().writeBytes(bytes)
    req.headers().set(HttpHeaderNames.CONTENT_LENGTH, bytes.size)
    req.headers().remove(HttpHeaderNames.TRANSFER_ENCODING)
}

private fun bodyString(buf: io.netty.buffer.ByteBuf): String? =
    if (buf.readableBytes() == 0) null else buf.toString(Charsets.UTF_8)

private fun headersMap(headers: HttpHeaders): Map<String, String> {
    val out = LinkedHashMap<String, String>()
    for (entry in headers) {
        val existing = out.keys.firstOrNull { it.equals(entry.key, ignoreCase = true) }
        if (existing != null) {
            out[existing] = out[existing] + ", " + entry.value
        } else {
            out[entry.key] = entry.value
        }
    }
    return out
}

private fun isTextual(headers: Map<String, String>): Boolean {
    val ce = headers.entries.firstOrNull { it.key.equals("content-encoding", true) }?.value?.lowercase()
    if (ce != null && ce.isNotBlank() && ce != "identity") return false
    val ct = headers.entries.firstOrNull { it.key.equals("content-type", true) }?.value?.lowercase()
        ?: return true
    return ct.startsWith("text/") ||
        ct.contains("json") ||
        ct.contains("xml") ||
        ct.contains("javascript") ||
        ct.contains("x-www-form-urlencoded") ||
        ct.contains("graphql")
}

private fun absoluteUrl(req: FullHttpRequest, host: String, port: Int): String {
    val uri = req.uri()
    if (uri.startsWith("http://") || uri.startsWith("https://")) return uri
    val scheme = if (port == 443) "https" else "http"
    val hostHeader = req.headers()[HttpHeaderNames.HOST] ?: hostHeader(host, port)
    return "$scheme://$hostHeader${if (uri.startsWith("/")) uri else "/$uri"}"
}

private fun hostHeader(host: String, port: Int): String {
    val defaultPort = (port == 80 || port == 443)
    return if (defaultPort) host else "$host:$port"
}

private fun originForm(uri: String): String {
    if (!uri.startsWith("http://") && !uri.startsWith("https://")) return uri
    return try {
        val u = URI(uri)
        val path = u.rawPath.ifEmpty { "/" }
        if (u.rawQuery != null) "$path?${u.rawQuery}" else path
    } catch (_: Exception) {
        uri
    }
}
