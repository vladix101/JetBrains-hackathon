package com.mergeconflict.net

import com.mergeconflict.app.ClientPort
import com.mergeconflict.game.Snapshot
import io.ktor.websocket.CloseReason
import io.ktor.websocket.Frame
import io.ktor.websocket.WebSocketSession
import io.ktor.websocket.close
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import java.util.concurrent.atomic.AtomicReference

private const val CONTROL_CAPACITY = 64
const val MAX_MESSAGES_PER_SECOND = 120

/** Fixed one-second window; used by a single reader coroutine. */
class RateLimiter(private val limit: Int, private val nowNanos: () -> Long = System::nanoTime) {
    private var windowStart = nowNanos()
    private var count = 0

    fun allow(): Boolean {
        val now = nowNanos()
        if (now - windowStart >= 1_000_000_000L) {
            windowStart = now
            count = 0
        }
        return ++count <= limit
    }
}

/**
 * Outbound side of one WebSocket. The game actor only ever drops things here, so a slow phone can
 * never stall it: `snap` and `hud` are conflated, everything else is buffered.
 */
class Connection(override val id: Long, private val session: WebSocketSession) : ClientPort {
    private val control = Channel<ServerMessage>(CONTROL_CAPACITY)
    private val snapshot = AtomicReference<Snapshot?>()
    private val hud = AtomicReference<HudMessage?>()
    private val wake = Channel<Unit>(Channel.CONFLATED)

    @Volatile
    private var closeReason: String? = null

    override fun send(message: ServerMessage) {
        // Whatever was pending belongs to the fight that just ended.
        if (message is PhaseMessage && message.phase != Phase.FIGHT) {
            snapshot.set(null)
            hud.set(null)
        }
        // A client that cannot take this many messages is gone; drop it and let it reconnect.
        if (control.trySend(message).isFailure) session.cancel()
        wake.trySend(Unit)
    }

    override fun sendSnapshot(snapshot: Snapshot) {
        this.snapshot.updateAndGet { pending ->
            if (pending == null) snapshot else snapshot.copy(ev = pending.ev + snapshot.ev)
        }
        wake.trySend(Unit)
    }

    override fun sendHud(hud: HudMessage) {
        this.hud.set(hud)
        wake.trySend(Unit)
    }

    override fun close(reason: String) {
        closeReason = reason
        wake.trySend(Unit)
    }

    /** Runs until the socket is closed or this coroutine is cancelled. */
    suspend fun writeLoop() {
        for (signal in wake) {
            // Read first: whatever was sent before close() is then sure to go out before the close.
            val closing = closeReason
            while (true) {
                val next = control.tryReceive().getOrNull()
                    ?: snapshot.getAndSet(null)?.let { SnapMessage(it) }
                    ?: hud.getAndSet(null)
                    ?: break
                session.send(Frame.Text(encode(next)))
            }
            closing?.let {
                session.close(CloseReason(CloseReason.Codes.NORMAL, it))
                return
            }
        }
    }
}
