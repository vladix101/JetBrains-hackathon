package com.mergeconflict.app

import com.mergeconflict.net.HudMessage
import com.mergeconflict.net.ServerMessage
import com.mergeconflict.game.Snapshot

/** One connected client as the game sees it. No method may block. */
interface ClientPort {
    val id: Long

    /** Queued in order; never dropped. */
    fun send(message: ServerMessage)

    /** Only the newest one matters; events of a replaced snapshot are kept. */
    fun sendSnapshot(snapshot: Snapshot)

    /** Only the newest one matters. */
    fun sendHud(hud: HudMessage)

    /** Flush what is queued, then close the socket. */
    fun close(reason: String)
}

interface Clock {
    /** Monotonic, for timers. */
    fun nowMs(): Long

    /** Wall clock, for deadlines sent to clients. */
    fun epochMs(): Long

    object System : Clock {
        override fun nowMs() = java.lang.System.nanoTime() / 1_000_000
        override fun epochMs() = java.lang.System.currentTimeMillis()
    }
}
