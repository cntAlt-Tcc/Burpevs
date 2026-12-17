package com.burpimpure.android.data

import com.burpimpure.android.util.Json
import com.google.gson.JsonElement
import com.google.gson.JsonPrimitive

object RuleEngine {

    fun isIgnored(url: String, patterns: List<String> = ConfigStore.ignored()): Boolean =
        patterns.any { it.isNotBlank() && url.contains(it, ignoreCase = true) }

    fun matchBlock(
        url: String,
        method: String,
        phase: String,
        rules: List<BlockRule> = ConfigStore.blockRules(),
    ): BlockRule? =
        rules.firstOrNull { r ->
            r.enabled &&
                phaseMatches(r.phase, phase) &&
                (r.method.equals("ANY", true) || r.method.equals(method, true)) &&
                (r.url.isBlank() || url.contains(r.url, ignoreCase = true))
        }

    fun apply(
        body: String?,
        url: String,
        method: String,
        phase: String,
        status: Int?,
        rules: List<Rule> = ConfigStore.rules(),
    ): RuleResult {
        var out = body
        var patched = false
        var nextStatus = status
        val isGet = method.equals("GET", true) || method.equals("HEAD", true)

        for (r in rules) {
            if (!r.enabled) continue
            if (!phaseMatches(r.phase, phase)) continue
            if (r.url.isNotBlank() && !url.contains(r.url, ignoreCase = true)) continue
            if (isGet && !r.applyGet) continue
            if (!isGet && !r.applyPost) continue

            when (r.mode) {
                "code" -> {
                    if (phase == "response") {
                        val code = r.replace.trim().toIntOrNull()
                        if (code != null && code in 100..599) {
                            nextStatus = code
                            patched = true
                        }
                    }
                }

                "text" -> {
                    if (out != null && r.find.isNotEmpty() && out.contains(r.find)) {
                        out = out.replace(r.find, r.replace)
                        patched = true
                    }
                }

                "regex" -> {
                    if (out != null && r.find.isNotEmpty()) {
                        try {
                            val rx = Regex(r.find)
                            val next = rx.replace(out, r.replace)
                            if (next != out) {
                                out = next
                                patched = true
                            }
                        } catch (_: Exception) {
                            // invalid regex or invalid group reference: leave unchanged
                        }
                    }
                }

                "var" -> {
                    if (out != null && r.find.isNotBlank()) {
                        val key = normalizeVarKey(r.find)
                        if (key.isNotEmpty()) {
                            val next = replaceVar(out, key, r.replace, r.deepSearch)
                            if (next != out) {
                                out = next
                                patched = true
                            }
                        }
                    }
                }
            }
        }
        return RuleResult(out, patched, nextStatus)
    }

    fun normalizeVarKey(raw: String): String {
        var k = raw.trim()
        if (k.startsWith("\"") && k.endsWith("\"") && k.length >= 2) k = k.substring(1, k.length - 1)
        val colon = k.indexOf(':')
        if (colon > 0) k = k.substring(0, colon)
        return k.trim().trim('"')
    }

    private fun phaseMatches(rulePhase: String, phase: String): Boolean =
        rulePhase == phase || rulePhase == "both" || rulePhase.isBlank()

    private fun replaceVar(body: String, key: String, rawValue: String, deep: Boolean): String {
        val root = Json.parse(body)
        if (root != null && (root.isJsonObject || root.isJsonArray)) {
            val replacement = Json.parse(rawValue) ?: JsonPrimitive(rawValue)
            if (walk(root, key, replacement, deep)) return Json.gson.toJson(root)
        }
        return regexFallback(body, key, rawValue)
    }

    private fun walk(node: JsonElement, key: String, value: JsonElement, deep: Boolean): Boolean {
        var changed = false
        when {
            node.isJsonObject -> {
                val obj = node.asJsonObject
                if (obj.has(key)) {
                    obj.add(key, value)
                    changed = true
                }
                if (deep) {
                    for ((_, child) in obj.entrySet()) {
                        if (walk(child, key, value, true)) changed = true
                    }
                }
            }

            node.isJsonArray && deep -> {
                for (child in node.asJsonArray) {
                    if (walk(child, key, value, true)) changed = true
                }
            }
        }
        return changed
    }

    private fun regexFallback(body: String, key: String, value: String): String {
        val k = Regex.escape(key)
        val rx = Regex("\"$k\"\\s*:\\s*(\"(?:[^\"\\\\]|\\\\.)*\"|true|false|null|-?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?)")
        return rx.replace(body) { "\"$key\": $value" }
    }
}
