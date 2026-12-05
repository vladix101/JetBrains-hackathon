package com.mergeconflict.game

object InputBits {
    const val LEFT = 1
    const val RIGHT = 2
    const val UP = 4
    const val PUNCH = 8
    const val ULT = 16
    const val DOWN = 32
    const val MASK = LEFT or RIGHT or UP or PUNCH or ULT or DOWN

    fun swapLeftRight(bits: Int): Int {
        var out = bits and (LEFT or RIGHT).inv()
        if (bits and LEFT != 0) out = out or RIGHT
        if (bits and RIGHT != 0) out = out or LEFT
        return out
    }
}

/**
 * Level-triggered input of one slot, plus the short buffer for PUNCH/ULT presses.
 * Presses are latched when they arrive so a tap between two ticks is never lost.
 */
class InputState {
    private var held = 0
    private var latched = 0

    /** Bits seen by the current tick, after status transforms. */
    var bits = 0
        private set

    private var punchFrames = -1
    private var ultFrames = -1
    private var pendingPresses = 0

    fun set(newBits: Int) {
        val masked = newBits and InputBits.MASK
        val pressed = masked and held.inv()
        latched = latched or (pressed and InputBits.UP)
        pendingPresses = pendingPresses or (pressed and (InputBits.PUNCH or InputBits.ULT))
        held = masked
    }

    /** Tick step 1: fix the bits for this tick and move new presses into the buffer. */
    fun beginTick(reversed: Boolean, bufferFrames: Int) {
        val raw = held or latched
        latched = 0
        bits = if (reversed) InputBits.swapLeftRight(raw) else raw
        if (pendingPresses and InputBits.PUNCH != 0) punchFrames = bufferFrames
        if (pendingPresses and InputBits.ULT != 0) ultFrames = bufferFrames
        pendingPresses = 0
    }

    /** Age buffered presses. Not called during hitstop, so presses made then survive it. */
    fun age() {
        if (punchFrames >= 0) punchFrames--
        if (ultFrames >= 0) ultFrames--
    }

    fun has(bit: Int) = bits and bit != 0

    val punchBuffered get() = punchFrames >= 0
    val ultBuffered get() = ultFrames >= 0

    fun consumePunch() {
        punchFrames = -1
    }

    fun consumeUlt() {
        ultFrames = -1
    }

    /** Forget buffered presses, e.g. between rounds. Held directions stay. */
    fun clearBuffer() {
        punchFrames = -1
        ultFrames = -1
        pendingPresses = 0
        latched = 0
    }
}
