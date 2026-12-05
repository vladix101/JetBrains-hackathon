package com.mergeconflict.app

import com.mergeconflict.data.TimingDef

const val MAX_QUEUE = 20

/** A person holding a slot or a place in line. Deadlines are monotonic milliseconds. */
class Occupant(val clientId: String) {
    var connected = true
    var graceDeadline: Long? = null
    var idleDeadline: Long? = null
    var confirmDeadline: Long? = null
}

enum class JoinResult { SLOT, QUEUED, REATTACHED, QUEUE_FULL }

/**
 * Slots, queue and their timers (Section 6.4). Knows nothing about phases or sockets;
 * the caller passes the current time and decides when promotion is allowed.
 */
class Lobby {
    private val slots = arrayOfNulls<Occupant>(2)
    private val queue = ArrayList<Occupant>()

    val queueLength get() = queue.size
    val bothOccupied get() = slots.all { it != null }

    fun occupant(slot: Int): Occupant? = slots[slot - 1]
    fun slotOf(clientId: String): Int? = slots.indexOfFirst { it?.clientId == clientId }.takeIf { it >= 0 }?.plus(1)

    /** 1-based position in line. */
    fun queuePosition(clientId: String): Int? = queue.indexOfFirst { it.clientId == clientId }.takeIf { it >= 0 }?.plus(1)

    private fun find(clientId: String): Occupant? =
        slots.firstOrNull { it?.clientId == clientId } ?: queue.firstOrNull { it.clientId == clientId }

    /** A controller said hello. [canClaim] is true while in LOBBY. */
    fun join(clientId: String, requestedSlot: Int?, canClaim: Boolean, now: Long, timing: TimingDef): JoinResult {
        find(clientId)?.let {
            it.connected = true
            it.graceDeadline = null
            return JoinResult.REATTACHED
        }
        if (requestedSlot != null && canClaim && slots[requestedSlot - 1] == null) {
            occupy(requestedSlot, Occupant(clientId), now, timing)
            return JoinResult.SLOT
        }
        return enqueue(clientId)
    }

    fun enqueue(clientId: String): JoinResult {
        if (queue.size >= MAX_QUEUE) return JoinResult.QUEUE_FULL
        queue += Occupant(clientId)
        return JoinResult.QUEUED
    }

    private fun occupy(slot: Int, occupant: Occupant, now: Long, timing: TimingDef) {
        occupant.idleDeadline = now + timing.idleKickMs
        slots[slot - 1] = occupant
    }

    /**
     * Fill free slots with the first connected people in line. [needsConfirm] lists the ones who must
     * respond in time; someone who only just joined does not have to.
     * Returns the promoted client ids by slot.
     */
    fun promote(now: Long, timing: TimingDef, needsConfirm: (String) -> Boolean): List<Pair<Int, String>> {
        val promoted = mutableListOf<Pair<Int, String>>()
        for (slot in 1..2) {
            if (slots[slot - 1] != null) continue
            val next = queue.firstOrNull { it.connected } ?: break
            queue.remove(next)
            if (needsConfirm(next.clientId)) next.confirmDeadline = now + timing.queueConfirmMs
            occupy(slot, next, now, timing)
            promoted += slot to next.clientId
        }
        return promoted
    }

    /** Any message from the phone counts as a sign of life. */
    fun confirm(clientId: String) {
        find(clientId)?.confirmDeadline = null
    }

    fun disconnect(clientId: String, now: Long, timing: TimingDef) {
        find(clientId)?.let {
            it.connected = false
            it.graceDeadline = now + timing.reconnectGraceMs
        }
    }

    /** Give up a slot or a place in line. */
    fun remove(clientId: String) {
        slotOf(clientId)?.let { slots[it - 1] = null }
        queue.removeAll { it.clientId == clientId }
    }

    /** Queued people whose grace period ran out just disappear from the line. */
    fun expireQueue(now: Long) {
        queue.removeAll { it.graceDeadline?.let { deadline -> now >= deadline } == true }
    }

    /** Slots whose reconnect grace ran out. */
    fun graceExpired(now: Long): List<String> =
        slots.filterNotNull().filter { it.graceDeadline?.let { d -> now >= d } == true }.map { it.clientId }

    /** Slots to kick for not locking in, or for not reacting to a promotion. */
    fun idleExpired(now: Long): List<String> = slots.filterNotNull().filter {
        it.idleDeadline?.let { d -> now >= d } == true || it.confirmDeadline?.let { d -> now >= d } == true
    }.map { it.clientId }

    /** (Re)start the countdown after which this person is removed for doing nothing. */
    fun startIdleTimer(clientId: String, now: Long, timeoutMs: Long) {
        find(clientId)?.idleDeadline = now + timeoutMs
    }

    /** Locking in ends the idle timer. */
    fun stopIdleTimer(clientId: String) {
        find(clientId)?.idleDeadline = null
    }

    fun stopSlotTimers() {
        slots.filterNotNull().forEach {
            it.idleDeadline = null
            it.confirmDeadline = null
        }
    }

    fun restartIdleTimers(now: Long, timeoutMs: Long) {
        slots.filterNotNull().forEach { it.idleDeadline = now + timeoutMs }
    }

    val anyDisconnected get() = slots.any { it != null && !it.connected }

    fun nextDeadline(): Long? = (slots.filterNotNull() + queue)
        .flatMap { listOfNotNull(it.graceDeadline, it.idleDeadline, it.confirmDeadline) }
        .minOrNull()
}
