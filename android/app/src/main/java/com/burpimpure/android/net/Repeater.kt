package com.burpimpure.android.net

import com.burpimpure.android.data.Capture
import com.burpimpure.android.data.HistoryStore
import com.burpimpure.android.data.RepeaterResult
import com.burpimpure.android.data.StatusText
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.time.Instant
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

object Repeater {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .followRedirects(false)
        .build()

    private val io = Executors.newCachedThreadPool { r ->
        Thread(r, "bipx-repeater").apply { isDaemon = true }
    }

    fun send(id: String, method: String, url: String, headers: Map<String, String>, body: String?) {
        io.execute {
            val start = System.currentTimeMillis()
            try {
                val upper = method.uppercase()
                val requestBody = if (upper == "GET" || upper == "HEAD") null else body?.toRequestBody(null)
                val builder = Request.Builder().url(url).method(upper, requestBody)
                for ((k, v) in headers) {
                    if (k.equals("content-length", true) || k.equals("host", true)) continue
                    builder.header(k, v)
                }
                client.newCall(builder.build()).execute().use { resp ->
                    val bytes = resp.body?.bytes() ?: ByteArray(0)
                    val text = bytes.toString(Charsets.UTF_8)
                    val hdrs = resp.headers.toMultimap().mapValues { it.value.joinToString(", ") }
                    val dur = System.currentTimeMillis() - start
                    val result = RepeaterResult(
                        id = id,
                        ok = resp.isSuccessful,
                        status = resp.code,
                        statusText = resp.message,
                        headers = hdrs,
                        body = text,
                        dur = dur,
                    )
                    ProxyState.emitRepeaterResult(result)
                    HistoryStore.addOrUpdate(
                        Capture(
                            id = id,
                            kind = "repeater",
                            method = upper,
                            url = url,
                            reqH = headers,
                            reqB = body,
                            resH = hdrs,
                            resB = text,
                            status = resp.code,
                            stxt = resp.message.ifBlank { StatusText.of(resp.code) },
                            ts = Instant.now().toString(),
                            dur = dur,
                            hasBody = body != null,
                            hasResBody = true,
                        ),
                    )
                }
            } catch (e: Exception) {
                ProxyState.emitRepeaterResult(
                    RepeaterResult(
                        id = id,
                        ok = false,
                        error = e.message ?: e.javaClass.simpleName,
                        dur = System.currentTimeMillis() - start,
                    ),
                )
            }
        }
    }
}
