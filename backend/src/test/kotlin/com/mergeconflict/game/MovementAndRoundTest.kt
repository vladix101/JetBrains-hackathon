package com.mergeconflict.game

import com.mergeconflict.data.CharacterId.CLION
import com.mergeconflict.data.CharacterId.INTELLIJ
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class MovementAndRoundTest {
    @Test
    fun `fighters spawn facing each other and inputs do nothing during the intro`() {
        val m = Match(baseGlobals, com.mergeconflict.testData.character(CLION),
            com.mergeconflict.testData.character(CLION))
        assertEquals(listOf(560.0, 1360.0), m.fighters.map { it.x })
        assertEquals(listOf(1, -1), m.fighters.map { it.facing })
        m.setInput(1, RIGHT)
        m.run(m.globals.match.introFrames - 1)
        assertEquals(RoundPhase.INTRO, m.phase)
        assertEquals(560.0, m.p1.x)
        m.run(2)
        assertEquals(569.0, m.p1.x)
    }

    @Test
    fun `walking back is slower`() {
        val m = fight()
        m.setInput(1, LEFT)
        m.step()
        assertEquals(560 - 9 * 0.6, m.p1.x, 1e-9)
        assertEquals(FighterState.BACK, m.p1.state)
    }

    @Test
    fun `fighters stay inside the arena`() {
        val m = fight()
        m.setInput(1, LEFT)
        m.run(300)
        assertEquals(m.globals.arena.minX, m.p1.x)
    }

    @Test
    fun `pushboxes keep grounded fighters apart, also at a wall`() {
        val m = fight()
        m.place(105.0, 110.0)
        m.step()
        assertEquals(100.0, m.p1.x)
        assertEquals(200.0, m.p2.x)
    }

    @Test
    fun `jumping over swaps sides and facing waits for the landing`() {
        val m = fight(INTELLIJ, INTELLIJ)
        m.place(800.0, 920.0)
        m.setInput(1, UP or RIGHT)
        m.step()
        m.setInput(1, 0)
        var airTicks = 0
        while (m.p1.state == FighterState.JUMP && airTicks < 200) {
            assertEquals(1, m.p1.facing)
            m.step()
            airTicks++
        }
        assertTrue(airTicks in 40..70, "air time $airTicks")
        assertTrue(m.p1.x > m.p2.x)
        assertEquals(0.0, m.p1.y)
        assertEquals(-1, m.p1.facing)
        assertEquals(1, m.p2.facing)
    }

    @Test
    fun `facing does not flip during an attack`() {
        val m = fight()
        m.tap(1, PUNCH)
        m.p2.x = 150.0
        m.run(5)
        assertEquals(1, m.p1.facing)
        m.run(30)
        assertEquals(-1, m.p1.facing)
    }

    private val roundTicks get() = com.mergeconflict.testData.globals.match.roundSeconds * 60

    @Test
    fun `on timeout the larger share of max hp wins, not the larger number`() {
        val m = fight()
        // CLion has 80% of 600, PyCharm only 68% of 750.
        m.p1.hp = 480
        m.p2.hp = 510
        m.run(roundTicks - 1)
        assertEquals(RoundPhase.FIGHT, m.phase)
        val events = m.step()
        assertEquals(1, events.of(EventType.round_end).single().slot)
        assertEquals(listOf(1, 0), m.roundWins)
        assertEquals(0, m.roundFramesLeft)
        assertEquals(FighterState.WIN, m.p1.state)
    }

    @Test
    fun `a tie is replayed once and then decided`() {
        val m = fight()
        m.p1.hp = 120
        m.p2.hp = 150
        m.run(roundTicks)
        assertEquals(listOf(0, 0), m.roundWins)
        m.run(m.globals.match.koFrames)
        m.skipIntro()
        assertEquals(1, m.roundNumber)
        assertEquals(600, m.p1.hp)

        m.p1.hp = 120
        m.p2.hp = 150
        m.run(roundTicks)
        assertEquals(1, m.roundWins.sum())
    }

    @Test
    fun `double ko counts as a tie`() {
        val m = fight()
        m.p1.hp = 0
        m.p2.hp = 0
        val events = m.step()
        assertEquals(2, events.of(EventType.ko).size)
        assertEquals(listOf(0, 0), m.roundWins)
    }

    @Test
    fun `winning two rounds wins the match, restoring hp but keeping the ult meter`() {
        val m = fight()
        m.chargeUlt(1)
        m.p2.meter = 40.0
        m.p2.hp = 0
        m.step()
        assertEquals(FighterState.KO, m.p2.state)
        m.run(m.globals.match.koFrames)
        assertEquals(2, m.roundNumber)
        assertEquals(750, m.p2.hp)
        assertEquals(m.globals.combat.ultMeterMax, m.p1.meter)
        assertEquals(40.0, m.p2.meter)
        m.skipIntro()
        m.p2.hp = 0
        m.step()
        m.run(m.globals.match.koFrames - 1)
        assertTrue(!m.isOver)
        m.step()
        assertEquals(1, m.winnerSlot)
        assertEquals(listOf(2, 0), m.roundWins)
    }
}
