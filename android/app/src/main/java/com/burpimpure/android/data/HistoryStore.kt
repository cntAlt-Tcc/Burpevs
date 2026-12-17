package com.burpimpure.android.data

import android.content.Context
import com.burpimpure.android.util.Json
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

object HistoryStore {
    private const val MAX_STORED_BODY = 32 * 1024
    private const val MAX_HISTORY_HARD = 2000

    private val lock = Any()
    private val items = mutableListOf<Capture>()
    private val io = Executors.newSingleThreadScheduledExecutor()
    private val listeners = CopyOnWriteArrayList<(Capture) -> Unit>()
    private var file: File? = null
    private var initialized = false
    private var savePending = false

    fun init(context: Context) {
        if (initialized) return
        file = File(context.filesDir, "history.json")
        load()
        initialized = true
    }

    fun addListener(listener: (Capture) -> Unit) {
        listeners.add(listener)
    }

    fun removeListener(listener: (Capture) -> Unit) {
        listeners.remove(listener)
    }

    fun addOrUpdate(capture: Capture) {
        val clean = capture.copy(
            reqB = truncate(capture.reqB),
            resB = truncate(capture.resB),
            hasBody = capture.reqB != null,
            hasResBody = capture.resB != null,
        )
        synchronized(lock) {
            val idx = items.indexOfFirst { it.id == clean.id }
            if (idx >= 0) items[idx] = clean else items.add(0, clean)
            val cap = ConfigStore.maxHistory().coerceIn(20, MAX_HISTORY_HARD)
            while (items.size > cap) items.removeAt(items.size - 1)
            saveLocked()
        }
        listeners.forEach { it(clean) }
    }

    fun list(limit: Int = 500): List<Capture> = synchronized(lock) {
        items.take(limit.coerceIn(1, MAX_HISTORY_HARD)).map { it.meta() }
    }

    fun get(id: String): Capture? = synchronized(lock) {
        items.firstOrNull { it.id == id }
    }

    fun all(): List<Capture> = synchronized(lock) { items.toList() }

    fun delete(id: String) {
        synchronized(lock) {
            items.removeAll { it.id == id }
            saveLocked()
        }
    }

    fun clear() {
        synchronized(lock) {
            items.clear()
            saveLocked()
        }
    }

    fun import(raw: List<Capture>) {
        synchronized(lock) {
            val existing = items.map { it.id }.toHashSet()
            for (c in raw.asReversed()) {
                val clean = c.copy(
                    reqB = truncate(c.reqB),
                    resB = truncate(c.resB),
                    hasBody = c.reqB != null,
                    hasResBody = c.resB != null,
                )
                if (clean.id.isNotEmpty() && existing.add(clean.id)) items.add(0, clean)
            }
            val cap = ConfigStore.maxHistory().coerceIn(20, MAX_HISTORY_HARD)
            while (items.size > cap) items.removeAt(items.size - 1)
            saveLocked()
        }
    }

    fun flush() {
        val f = file ?: return
        try {
            io.submit {
                val snapshot = synchronized(lock) { Json.gson.toJson(items) }
                writeSync(f, snapshot)
            }.get(2, TimeUnit.SECONDS)
        } catch (_: Exception) {
            // best effort on shutdown
        }
    }

    private fun load() {
        val f = file ?: return
        if (!f.exists()) return
        try {
            val arr = Json.gson.fromJson(f.readText(), Array<Capture>::class.java) ?: return
            synchronized(lock) {
                items.clear()
                items.addAll(arr.take(MAX_HISTORY_HARD).map {
                    it.copy(
                        reqB = truncate(it.reqB),
                        resB = truncate(it.resB),
                        hasBody = it.reqB != null,
                        hasResBody = it.resB != null,
                    )
                })
            }
        } catch (_: Exception) {
            // corrupted history: keep the app usable, start empty
        }
    }

    private fun saveLocked() {
        val f = file ?: return
        if (savePending) return
        savePending = true
        io.schedule({
            val snapshot = synchronized(lock) {
                savePending = false
                Json.gson.toJson(items)
            }
            writeSync(f, snapshot)
        }, 400, TimeUnit.MILLISECONDS)
    }

    private fun writeSync(f: File, snapshot: String) {
        try {
            val tmp = File(f.parentFile, f.name + ".tmp")
            tmp.writeText(snapshot)
            if (!tmp.renameTo(f)) {
                f.writeText(snapshot)
                tmp.delete()
            }
        } catch (_: Exception) {
            // best effort; history is not critical
        }
    }

    private fun truncate(s: String?): String? =
        if (s != null && s.length > MAX_STORED_BODY) {
            s.substring(0, MAX_STORED_BODY) + "\n…[truncado]"
        } else s
}
