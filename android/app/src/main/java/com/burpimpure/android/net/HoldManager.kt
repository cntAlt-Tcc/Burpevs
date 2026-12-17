package com.burpimpure.android.net

import com.burpimpure.android.data.Capture
import com.burpimpure.android.data.Decision
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

object HoldManager {
    private const val DECISION_TIMEOUT_SEC = 60L

    private data class Held(
        val capture: Capture,
        val future: CompletableFuture<Decision>,
    )

    private val held = ConcurrentHashMap<String, Held>()
    private val timeout = Executors.newScheduledThreadPool(1) { r ->
        Thread(r, "bipx-hold-timeout").apply { isDaemon = true }
    }

    fun hold(capture: Capture): CompletableFuture<Decision> {
        val future = CompletableFuture<Decision>()
        held[capture.id] = Held(capture, future)
        ProxyState.emitHeld(capture)
        timeout.schedule({
            val h = held.remove(capture.id)
            if (h != null) {
                h.future.complete(Decision())
                ProxyState.emitHeldClear(capture.id)
            }
        }, DECISION_TIMEOUT_SEC, TimeUnit.SECONDS)
        return future
    }

    fun decide(id: String, decision: Decision): Boolean {
        val h = held.remove(id) ?: return false
        h.future.complete(decision)
        return true
    }

    fun forwardAll() {
        for (id in held.keys.toList()) {
            val h = held.remove(id) ?: continue
            h.future.complete(Decision())
        }
        ProxyState.emitHeldClear()
    }

    fun forwardPhase(phase: String) {
        for ((id, h) in held.entries.toList()) {
            if (h.capture.phase != phase) continue
            if (held.remove(id) == null) continue
            h.future.complete(Decision())
            ProxyState.emitHeldClear(id)
        }
    }

    fun resync() {
        held.values.forEach { ProxyState.emitHeld(it.capture) }
    }

    fun pending(): List<Capture> = held.values.map { it.capture }
}
