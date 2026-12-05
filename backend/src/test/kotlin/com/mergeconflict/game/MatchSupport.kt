package com.mergeconflict.game

import com.mergeconflict.data.CharacterId
import com.mergeconflict.data.Globals
import com.mergeconflict.testData
import kotlin.random.Random

const val LEFT = InputBits.LEFT
const val RIGHT = InputBits.RIGHT
const val UP = InputBits.UP
const val PUNCH = InputBits.PUNCH
const val ULT = InputBits.ULT
const val DOWN = InputBits.DOWN

/** The real settings without the damage scaling, so tests can compare with characters.json. */
val baseGlobals = testData.globals.let { it.copy(combat = it.combat.copy(damageMultiplier = 1.0)) }

/** A match that has already left the intro. */
fun fight(
    p1: CharacterId = CharacterId.CLION,
    p2: CharacterId = CharacterId.PYCHARM,
    random: Random = Random(1),
    globals: Globals = baseGlobals,
): Match {
    val match = Match(globals, testData.character(p1), testData.character(p2), random)
    match.skipIntro()
    return match
}

fun Match.skipIntro() {
    while (phase == RoundPhase.INTRO) step()
}

val Match.p1 get() = fighter(1)
val Match.p2 get() = fighter(2)

fun Match.run(ticks: Int): List<GameEvent> = (1..ticks).flatMap { step() }

fun Match.place(x1: Double, x2: Double) {
    p1.x = x1
    p2.x = x2
}

/** Press for one tick, then release. */
fun Match.tap(slot: Int, bits: Int): List<GameEvent> {
    setInput(slot, bits)
    val events = step()
    setInput(slot, 0)
    return events
}

fun Match.chargeUlt(slot: Int) {
    fighter(slot).meter = globals.combat.ultMeterMax
}

fun List<GameEvent>.of(type: EventType) = filter { it.e == type }
