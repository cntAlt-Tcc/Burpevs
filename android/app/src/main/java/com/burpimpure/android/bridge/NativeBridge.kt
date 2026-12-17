package com.burpimpure.android.bridge

import android.os.Build
import android.util.Log
import android.webkit.JavascriptInterface
import com.burpimpure.android.MainActivity
import com.burpimpure.android.ca.CaManager
import com.burpimpure.android.data.Capture
import com.burpimpure.android.data.ConfigStore
import com.burpimpure.android.data.Decision
import com.burpimpure.android.data.HistoryStore
import com.burpimpure.android.data.ReqEdit
import com.burpimpure.android.net.HoldManager
import com.burpimpure.android.net.ProxyServer
import com.burpimpure.android.net.ProxyState
import com.burpimpure.android.net.Repeater
import com.burpimpure.android.util.Json
import com.google.gson.JsonObject
import com.google.gson.JsonPrimitive
import hev.sockstun.TProxyService

class NativeBridge(private val activity: MainActivity) {

    @JavascriptInterface
    fun storageGet(keysJson: String): String {
        val keys = parseKeys(keysJson)
        val out = JsonObject()
        for ((key, value) in ConfigStore.snapshot(keys)) {
            out.add(key, Json.parse(value) ?: JsonPrimitive(value))
        }
        return out.toString()
    }

    @JavascriptInterface
    fun storageSet(json: String) {
        val obj = Json.parse(json)?.takeIf { it.isJsonObject }?.asJsonObject ?: return
        for ((key, element) in obj.entrySet()) {
            val raw = element.toString()
            ConfigStore.set(key, raw)
            if (key == "bipx_intercept") {
                val icp = Json.parse(raw)?.takeIf { it.isJsonObject }?.asJsonObject
                val on = icp?.get("on")?.takeIf { it.isJsonPrimitive }?.asBoolean ?: false
                if (!on) {
                    HoldManager.forwardAll()
                } else {
                    val holdReq = icp?.get("holdReq")?.takeIf { it.isJsonPrimitive }?.asBoolean ?: true
                    val holdRes = icp?.get("holdRes")?.takeIf { it.isJsonPrimitive }?.asBoolean ?: true
                    if (!holdReq) HoldManager.forwardPhase("request")
                    if (!holdRes) HoldManager.forwardPhase("response")
                }
            }
        }
    }

    @JavascriptInterface
    fun storageRemove(keysJson: String) {
        val keys = parseKeys(keysJson) ?: return
        for (key in keys) ConfigStore.remove(key)
    }

    @JavascriptInterface
    fun storageClear() {
        ConfigStore.clear()
    }

    @JavascriptInterface
    fun historyList(limit: Int): String =
        Json.toJson(mapOf("items" to HistoryStore.list(limit)))

    @JavascriptInterface
    fun historyItem(id: String): String =
        Json.toJson(mapOf("item" to HistoryStore.get(id)))

    @JavascriptInterface
    fun historyAll(): String =
        Json.toJson(mapOf("items" to HistoryStore.all()))

    @JavascriptInterface
    fun historyDelete(id: String) {
        HistoryStore.delete(id)
        ProxyState.emitHistoryDelete(id)
    }

    @JavascriptInterface
    fun historyClear() {
        HistoryStore.clear()
        ProxyState.emitHistoryClear()
    }

    @JavascriptInterface
    fun historyImport(json: String) {
        try {
            val arr = Json.gson.fromJson(json, Array<Capture>::class.java) ?: return
            HistoryStore.import(arr.toList())
            ProxyState.emitHistoryReset(HistoryStore.list())
        } catch (e: Exception) {
            Log.w("BIPX", "historyImport: ${e.message}")
        }
    }

    @JavascriptInterface
    fun sendDown(json: String) {
        val obj = Json.parse(json)?.takeIf { it.isJsonObject }?.asJsonObject ?: return

        if (obj.flag("__BIPX_DECISION__")) {
            val id = obj.string("id") ?: return
            val drop = obj.bool("drop") ?: false
            val req = obj.get("req")?.takeIf { it.isJsonObject }?.let {
                Json.gson.fromJson(it, ReqEdit::class.java)
            }
            val resBody = obj.get("resBody")?.takeIf { it.isJsonPrimitive }?.asString
            val resStatus = obj.get("resStatus")?.takeIf { it.isJsonPrimitive }?.asInt
            HoldManager.decide(id, Decision(drop = drop, req = req, resBody = resBody, resStatus = resStatus))
            return
        }

        if (obj.flag("__BIPX_REPEATER__")) {
            val id = obj.string("id") ?: ""
            val method = obj.string("method") ?: "GET"
            val url = obj.string("url") ?: return
            val headers = obj.get("headers")?.takeIf { it.isJsonObject }?.asJsonObject
                ?.entrySet()
                ?.associate { it.key to it.value.asString }
                ?: emptyMap()
            val body = obj.get("body")?.takeIf { it.isJsonPrimitive }?.asString
            Repeater.send(id, method, url, headers, body)
            return
        }

        if (obj.flag("__BIPX_RESYNC__")) {
            HoldManager.resync()
        }
    }

    @JavascriptInterface
    fun setBadge(count: Int) {
        activity.setBadge(count)
    }

    @JavascriptInterface
    fun toast(message: String) {
        activity.toast(message)
    }

    @JavascriptInterface
    fun openOptions() {
        activity.toast("Use a aba Config do painel.")
    }

    @JavascriptInterface
    fun saveFile(name: String, text: String) {
        activity.saveExport(name, text)
    }

    @JavascriptInterface
    fun copy(text: String) {
        activity.copyToClipboard(text)
    }

    @JavascriptInterface
    fun installCa() {
        activity.installCa()
    }

    @JavascriptInterface
    fun saveCa() {
        activity.saveCa()
    }

    @JavascriptInterface
    fun startVpn() {
        activity.runOnUiThread { activity.startVpn() }
    }

    @JavascriptInterface
    fun stopVpn() {
        activity.runOnUiThread { activity.stopVpn() }
    }

    @JavascriptInterface
    fun isVpnRunning(): Boolean = ProxyState.vpnRunning

    @JavascriptInterface
    fun caPem(): String = CaManager.caPem()

    @JavascriptInterface
    fun version(): String = "1.0.4"

    @JavascriptInterface
    fun diagnostics(): String {
        val settings = ConfigStore.settings()
        val mitm = settings.get("mitmHttps")?.takeIf { it.isJsonPrimitive }?.asBoolean ?: false
        val native = try {
            TProxyService.isNativeRunning()
        } catch (_: Throwable) {
            false
        }
        return buildString {
            appendLine("BurpImpure X 1.0.4")
            appendLine("Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
            appendLine("VPN: ${if (ProxyState.vpnRunning) "ativa" else "parada"}")
            appendLine("Proxy: ${if (ProxyServer.isRunning()) "porta ${ProxyServer.port()} (${ProxyServer.selfTest()})" else "parado"}")
            appendLine("tun2socks: ${if (native) "rodando" else "parado"}")
            appendLine("CA: ${if (CaManager.isReady()) "pronta" else "não gerada"}")
            appendLine("MITM HTTPS: ${if (mitm) "ligado" else "desligado"}")
            appendLine("Último erro: ${ProxyState.lastError ?: "-"}")
            val log = java.io.File(activity.cacheDir, "tproxy.log")
            if (log.exists()) {
                appendLine("Log nativo (últimas linhas):")
                log.readLines().takeLast(15).forEach { appendLine(it) }
            } else {
                appendLine("Log nativo: ausente")
            }
        }
    }

    @JavascriptInterface
    fun log(message: String) {
        Log.d("BIPX", message)
    }

    private fun parseKeys(raw: String?): List<String>? {
        val element = Json.parse(raw) ?: return null
        if (element.isJsonNull) return null
        if (element.isJsonArray) {
            return element.asJsonArray.mapNotNull { if (it.isJsonPrimitive) it.asString else null }
        }
        if (element.isJsonPrimitive) return listOf(element.asString)
        return null
    }

    private fun JsonObject.flag(name: String): Boolean =
        get(name)?.takeIf { it.isJsonPrimitive }?.asBoolean ?: false

    private fun JsonObject.string(name: String): String? =
        get(name)?.takeIf { it.isJsonPrimitive }?.asString

    private fun JsonObject.bool(name: String): Boolean? =
        get(name)?.takeIf { it.isJsonPrimitive }?.asBoolean
}
