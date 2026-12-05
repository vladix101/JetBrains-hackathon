package com.mergeconflict.game

import com.mergeconflict.data.CharacterId
import com.mergeconflict.data.CharacterId.CLION
import com.mergeconflict.data.CharacterId.PYCHARM
import com.mergeconflict.data.StatusName
import com.mergeconflict.testData
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ComboTest {
    /** Slot 1 presses PUNCH every [every] ticks, as a mashing player does. */
    private fun Match.mash(ticks: Int, every: Int = 6, onTick: Match.() -> Unit = {}): List<GameEvent> =
        (0 until ticks).flatMap { i ->
            setInput(1, if (i % every == 0) PUNCH else 0)
            step().also { onTick() }
        }

    private fun Match.punchesThrown(ticks: Int, every: Int = 6): List<Int> {
        val seen = mutableListOf<Int>()
        var last = 0
        mash(ticks, every) {
            if (p1.comboNumber != 0 && p1.comboNumber != last) seen += p1.comboNumber
            last = p1.comboNumber
        }
        return seen
    }

    private fun duel(a: CharacterId, b: CharacterId): Match {
        val m = fight(a, b)
        val reach = testData.character(a).punch.hitbox.let { it.offsetX + it.width }
        // The farthest distance from which the first punch still connects.
        m.place(300.0, 300.0 + reach + m.globals.physics.hurtbox.width / 2 - 1)
        return m
    }

    @Test
    fun `every pair lands all three hits from the edge of punch reach`() {
        for (a in CharacterId.entries) {
            for (b in CharacterId.entries) {
                val m = duel(a, b)
                val events = m.mash(90)
                val def = testData.character(a)
                val hits = events.of(EventType.hit).take(3)
                val factor = if (def.passive == null) 1.0 else def.passive!!.startFactorDamage
                assertEquals(3, hits.size, "$a vs $b")
                // WARMUP lowers IntelliJ's damage at the start, so only compare the others exactly.
                if (factor == 1.0) {
                    val multiplier = testData.character(b).stats.damageTakenMultiplier
                    val expected = (listOf(def.punch) + def.combo).map { Math.round(it.damage * multiplier).toInt() }
                    assertEquals(expected, hits.map { it.dmg }, "$a vs $b")
                }
                assertTrue(m.p2.statuses.has(StatusName.GUARD_BROKEN), "$a vs $b")
            }
        }
    }

    @Test
    fun `a landed combo leaves the victim no frame to block`() {
        val m = duel(CLION, PYCHARM)
        var blockedOnce = false
        var hits = 0
        val events = (0 until 90).flatMap { i ->
            m.setInput(1, if (i % 6 == 0) PUNCH else 0)
            // The victim starts holding block as soon as the first hit has landed.
            if (hits > 0) m.setInput(2, DOWN)
            m.step().also { step ->
                hits += step.of(EventType.hit).size
                if (step.of(EventType.block).isNotEmpty() && hits < 3) blockedOnce = true
            }
        }
        assertFalse(blockedOnce)
        assertTrue(events.of(EventType.hit).size >= 3)
    }

    @Test
    fun `punches come in the order one two three, also when they miss`() {
        val m = fight()
        assertEquals(listOf(1, 2, 3, 1), m.punchesThrown(100))
    }

    @Test
    fun `a press within the window continues the combo and a later one restarts it`() {
        val window = baseGlobals.combat.comboWindowFrames
        for ((wait, expected) in listOf(window - 2 to 2, window + 2 to 1)) {
            val m = fight()
            m.tap(1, PUNCH)
            while (m.p1.state == FighterState.PUNCH) m.step()
            m.run(wait)
            m.tap(1, PUNCH)
            assertEquals(expected, m.p1.comboNumber, "after $wait frames")
        }
    }

    @Test
    fun `blocking the first hit stops the guard break`() {
        val m = duel(CLION, PYCHARM)
        m.setInput(2, DOWN)
        val events = m.mash(90)
        assertTrue(events.of(EventType.hit).isEmpty())
        assertTrue(events.of(EventType.block).size >= 2)
        assertFalse(m.p2.statuses.has(StatusName.GUARD_BROKEN))
    }

    @Test
    fun `two hits do not break the guard`() {
        val m = duel(CLION, PYCHARM)
        m.tap(1, PUNCH)
        m.tap(1, 0)
        m.tap(1, PUNCH)
        val events = m.run(60)
        assertTrue(events.of(EventType.status_on).isEmpty())
        assertEquals(750 - 25 - 22, m.p2.hp)
    }

    @Test
    fun `a missed hit in the chain means no guard break`() {
        val m = duel(CLION, PYCHARM)
        val near = m.p2.x
        var broke = false
        // The victim is out of reach while the second punch is out.
        m.mash(90) {
            p2.x = if (p1.comboNumber == 2) 1700.0 else near
            if (p2.statuses.has(StatusName.GUARD_BROKEN) && p1.comboNumber == 3) broke = true
        }
        assertFalse(broke)
    }

    @Test
    fun `a broken guard cannot block until it wears off`() {
        val m = duel(CLION, PYCHARM)
        var events = emptyList<GameEvent>()
        m.setInput(1, PUNCH)
        events += m.step()
        var i = 0
        while (!m.p2.statuses.has(StatusName.GUARD_BROKEN) && i++ < 90) {
            m.setInput(1, if (i % 6 == 0) PUNCH else 0)
            events += m.step()
        }
        assertEquals(StatusName.GUARD_BROKEN, events.of(EventType.status_on).single().status)
        m.setInput(1, 0)
        m.setInput(2, DOWN)
        m.run(60)
        assertEquals(FighterState.IDLE, m.p2.state)
        assertFalse(m.p2.guarding)

        val rest = m.run(baseGlobals.combat.guardBreakFrames - 60)
        assertEquals(StatusName.GUARD_BROKEN, rest.of(EventType.status_off).single().status)
        m.step()
        assertEquals(FighterState.BLOCK, m.p2.state)
    }

    @Test
    fun `getting hit ends the combo`() {
        val m = duel(CLION, PYCHARM)
        m.p1.let { assertEquals(0, it.comboHits) }
        m.tap(1, PUNCH)
        m.run(12 + m.globals.combat.hitstopHit)
        assertEquals(1, m.p1.comboHits)
        m.tap(2, PUNCH)
        m.run(20)
        assertEquals(0, m.p1.comboHits)
        m.run(10)
        m.tap(1, PUNCH)
        assertEquals(1, m.p1.comboNumber)
    }

    @Test
    fun `the snapshot says which hit is out`() {
        val m = fight()
        assertEquals(0, m.snapshot().f[0].combo)
        m.tap(1, PUNCH)
        assertEquals(1, m.snapshot().f[0].combo)
    }
}
