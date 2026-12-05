package com.mergeconflict.game

import com.mergeconflict.data.CharacterId
import com.mergeconflict.testData
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertTrue

/** Headless random play: nothing may throw and the invariants hold on every tick. */
class SimulationTest {
    @Test
    fun `20000 ticks of random input for every pair`() {
        val g = testData.globals
        var ults = 0
        var matches = 0
        for (a in CharacterId.entries) {
            for (b in CharacterId.entries) {
                val random = Random(a.ordinal * 31 + b.ordinal)
                fun newMatch() = Match(g, testData.character(a), testData.character(b), random)
                var m = newMatch()
                repeat(20_000) { tick ->
                    for (slot in 1..2) {
                        if (random.nextInt(8) == 0) m.setInput(slot, random.nextInt(InputBits.MASK + 1))
                        if (random.nextInt(200) == 0) m.fighter(slot).meter = g.combat.ultMeterMax
                    }
                    ults += m.step().count { it.e == EventType.ult_start }

                    val where = "$a vs $b tick $tick"
                    for (f in m.fighters) {
                        assertTrue(f.hp in 0..f.def.stats.hp, "hp ${f.hp} at $where")
                        assertTrue(f.x in g.arena.minX..g.arena.maxX, "x ${f.x} at $where")
                        assertTrue(f.y >= 0.0, "y ${f.y} at $where")
                        assertTrue(f.meter in 0.0..g.combat.ultMeterMax, "meter at $where")
                        assertTrue(f.stateFrame >= 0 && f.stateDuration >= 0 && f.graceFrames >= 0, "frames at $where")
                        assertTrue(f.statuses.all.all { it.framesLeft > 0 }, "status frames at $where")
                    }
                    assertTrue(m.roundFramesLeft >= 0 && m.hitstop >= 0, "match frames at $where")
                    assertTrue(m.entities.size <= 8, "entities pile up at $where")
                    m.snapshot()
                    if (m.isOver) {
                        matches++
                        m = newMatch()
                    }
                }
            }
        }
        assertTrue(ults > 100, "ults exercised: $ults")
        assertTrue(matches > 16, "matches finished: $matches")
    }
}
