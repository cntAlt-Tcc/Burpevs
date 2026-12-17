package com.burpimpure.android.util

import com.google.gson.Gson
import com.google.gson.GsonBuilder
import com.google.gson.JsonElement
import com.google.gson.JsonParser

object Json {
    val gson: Gson = GsonBuilder().disableHtmlEscaping().create()

    fun toJson(value: Any?): String = gson.toJson(value)

    fun <T> fromJson(raw: String?, cls: Class<T>): T? = try {
        if (raw.isNullOrBlank()) null else gson.fromJson(raw, cls)
    } catch (_: Exception) {
        null
    }

    fun parse(raw: String?): JsonElement? = try {
        if (raw.isNullOrBlank()) null else JsonParser.parseString(raw)
    } catch (_: Exception) {
        null
    }
}
