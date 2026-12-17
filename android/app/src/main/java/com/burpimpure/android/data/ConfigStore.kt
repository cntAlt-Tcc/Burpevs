package com.burpimpure.android.data

import android.content.Context
import android.content.SharedPreferences
import com.burpimpure.android.util.Json
import com.google.gson.JsonArray
import com.google.gson.JsonObject

object ConfigStore {
    private const val PREFS = "bipx"
    private lateinit var prefs: SharedPreferences

    fun init(context: Context) {
        prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    }

    fun get(key: String): String? = prefs.getString(key, null)

    fun set(key: String, value: String) {
        prefs.edit().putString(key, value).apply()
    }

    fun remove(key: String) {
        prefs.edit().remove(key).apply()
    }

    fun clear() {
        prefs.edit().clear().apply()
    }

    fun keys(): Set<String> = prefs.all.keys

    fun snapshot(keys: List<String>?): Map<String, String> {
        if (keys == null) {
            return prefs.all.mapNotNull { (k, v) -> (v as? String)?.let { k to it } }.toMap()
        }
        val out = LinkedHashMap<String, String>()
        for (k in keys) get(k)?.let { out[k] = it }
        return out
    }

    fun rules(): List<Rule> = try {
        Json.gson.fromJson(get("bipx_rules") ?: "[]", Array<Rule>::class.java).toList()
    } catch (_: Exception) {
        emptyList()
    }

    fun blockRules(): List<BlockRule> = try {
        Json.gson.fromJson(get("bipx_blockRules") ?: "[]", Array<BlockRule>::class.java).toList()
    } catch (_: Exception) {
        emptyList()
    }

    fun ignored(): List<String> = try {
        Json.gson.fromJson(get("bipx_ignored") ?: "[]", Array<String>::class.java).toList()
    } catch (_: Exception) {
        emptyList()
    }

    fun settings(): JsonObject =
        Json.parse(get("bipx_settings"))?.takeIf { it.isJsonObject }?.asJsonObject ?: JsonObject()

    fun maxHistory(): Int = try {
        val n = settings().get("maxHistory")
        if (n != null && n.isJsonPrimitive) n.asInt.coerceIn(20, 2000) else 300
    } catch (_: Exception) {
        300
    }

    fun intercept(): JsonObject =
        Json.parse(get("bipx_intercept"))?.takeIf { it.isJsonObject }?.asJsonObject ?: JsonObject()

    fun stats(): JsonObject =
        Json.parse(get("bipx_stats"))?.takeIf { it.isJsonObject }?.asJsonObject ?: JsonObject()

    @Synchronized
    fun bumpStat(key: String, delta: Int = 1): JsonObject {
        val o = stats()
        val next = (o.get(key)?.takeIf { it.isJsonPrimitive }?.asInt ?: 0) + delta
        o.addProperty(key, next)
        set("bipx_stats", o.toString())
        return o
    }

    fun rulesArray(): JsonArray = try {
        Json.parse(get("bipx_rules"))?.takeIf { it.isJsonArray }?.asJsonArray ?: JsonArray()
    } catch (_: Exception) {
        JsonArray()
    }
}
