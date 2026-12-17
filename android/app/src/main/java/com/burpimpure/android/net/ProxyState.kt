package com.burpimpure.android.net

import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import com.burpimpure.android.data.Capture
import com.burpimpure.android.data.RepeaterResult
import com.burpimpure.android.util.Json
import org.json.JSONObject
import java.lang.ref.WeakReference

object ProxyState {
    private val main = Handler(Looper.getMainLooper())
    private var webView: WeakReference<WebView>? = null

    @Volatile
    var vpnRunning: Boolean = false

    @Volatile
    var lastError: String? = null

    fun recordError(message: String?) {
        lastError = message
    }

    fun attach(webView: WebView?) {
        this.webView = if (webView != null) WeakReference(webView) else null
    }

    fun emitCapture(capture: Capture) {
        eval("window.__bipxOnCapture && window.__bipxOnCapture(${JSONObject.quote(Json.toJson(capture))});")
    }

    fun emitHeld(capture: Capture) {
        eval("window.__bipxOnHeld && window.__bipxOnHeld(${JSONObject.quote(Json.toJson(capture))});")
    }

    fun emitHeldClear(id: String? = null) {
        val arg = if (id != null) JSONObject.quote(id) else ""
        eval("window.__bipxOnHeldClear && window.__bipxOnHeldClear($arg);")
    }

    fun emitHistoryReset(items: List<Capture>) {
        eval("window.__bipxOnHistoryReset && window.__bipxOnHistoryReset(${JSONObject.quote(Json.toJson(items))});")
    }

    fun emitHistoryDelete(id: String) {
        eval("window.__bipxOnHistoryDelete && window.__bipxOnHistoryDelete(${JSONObject.quote(id)});")
    }

    fun emitHistoryClear() {
        eval("window.__bipxOnHistoryClear && window.__bipxOnHistoryClear();")
    }

    fun emitRepeaterResult(result: RepeaterResult) {
        eval("window.__bipxOnRepeaterResult && window.__bipxOnRepeaterResult(${JSONObject.quote(Json.toJson(result))});")
    }

    fun emitStorageChanged(key: String, value: Any?) {
        val raw = """{"$key":{"newValue":${Json.toJson(value)}}}"""
        eval("window.__bipxStorageChanged && window.__bipxStorageChanged(${JSONObject.quote(raw)});")
    }

    private fun eval(js: String) {
        val view = webView?.get() ?: return
        main.post {
            try {
                view.evaluateJavascript(js, null)
            } catch (_: Throwable) {
                // the WebView can be destroyed while the proxy is running
            }
        }
    }
}
