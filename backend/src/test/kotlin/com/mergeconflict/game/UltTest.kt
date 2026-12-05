package com.mergeconflict.game

import com.mergeconflict.data.CharacterId.CLION
import com.mergeconflict.data.CharacterId.GOLAND
import com.mergeconflict.data.CharacterId.INTELLIJ
import com.mergeconflict.data.CharacterId.PYCHARM
import com.mergeconflict.data.CharacterId.WEBSTORM
import com.mergeconflict.data.HitboxDef
import com.mergeconflict.data.StatusName
import com.mergeconflict.data.UltDef
import com.mergeconflict.testData
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class UltTest {
    /** No character in the data dashes, so the kind is tested with this one. */
    private fun dashFight(): Match {
        val clion = testData.character(CLION)
        val leak = clion.ult
        val dash = UltDef.Dash(
            id = "dash", name = "Dash", startup = 6, dashFrames = 14, dashSpeed = 34.0, recovery = 22,
            hitbox = HitboxDef(0.0, 0.0, 180.0, 140.0), damage = 35, blockable = true, status = leak.status,
            hitstun = 16, blockstun = 10, pushbackHit = 80.0, pushbackBlock = 50.0,
        )
        val match = Match(baseGlobals, clion.copy(ult = dash), testData.character(PYCHARM))
        match.skipIntro()
        return match
    }

    /** CLion throws a drop at PyCharm from the given positions. */
    private fun throwDrop(x1: Double, x2: Double): Match {
        val m = fight(CLION, PYCHARM)
        m.place(x1, x2)
        m.chargeUlt(1)
        m.tap(1, ULT)
        return m
    }

    /** GoLand starts her barrage at IntelliJ from the given positions. */
    private fun throwKunai(x1: Double, x2: Double): Match {
        val m = fight(GOLAND, INTELLIJ)
        m.place(x1, x2)
        m.chargeUlt(1)
        m.tap(1, ULT)
        return m
    }

    private val Match.puddle get() = entities.single { it.kind == "leak_puddle" }

    @Test
    fun `ult needs a full meter and empties it`() {
        val m = fight()
        m.p1.meter = 99.0
        m.tap(1, ULT)
        assertEquals(FighterState.IDLE, m.p1.state)
        m.run(10)
        m.chargeUlt(1)
        val events = m.tap(1, ULT)
        assertEquals(FighterState.ULT, m.p1.state)
        assertEquals(0.0, m.p1.meter)
        assertEquals(CLION, events.of(EventType.ult_start).single().char)
    }

    @Test
    fun `dash travels, hits once and leaves a leak`() {
        val m = dashFight()
        m.place(500.0, 900.0)
        m.chargeUlt(1)
        val events = m.tap(1, ULT) + m.run(60)
        assertEquals(1, events.of(EventType.hit).size)
        assertEquals(StatusName.LEAK, events.of(EventType.status_on).single().status)
        assertTrue(m.p1.x > 700, "the dash should have moved the user")
    }

    @Test
    fun `a blocked dash only chips`() {
        val m = dashFight()
        m.place(700.0, 900.0)
        m.setInput(2, DOWN)
        m.step()
        m.chargeUlt(1)
        val events = m.tap(1, ULT) + m.run(20)
        assertEquals(5, events.of(EventType.block).single().dmg)
        assertTrue(m.p2.statuses.names.isEmpty())
    }

    @Test
    fun `a whiffed dash keeps its full recovery`() {
        val m = dashFight()
        m.place(1500.0, 200.0)
        m.p1.facing = 1
        m.chargeUlt(1)
        m.tap(1, ULT)
        m.run(6 + 14 + 22 - 1)
        assertEquals(FighterState.ULT, m.p1.state)
        m.run(1)
        assertTrue(m.p1.state != FighterState.ULT)
    }

    @Test
    fun `leak deals damage over time without meter`() {
        val m = fight(CLION, PYCHARM)
        m.place(700.0, 900.0)
        m.chargeUlt(1)
        m.tap(1, ULT)
        m.run(20)
        val hp = m.p2.hp
        val meter = m.p2.meter
        val events = m.run(500)
        assertEquals(hp - 80, m.p2.hp)
        assertEquals(meter, m.p2.meter)
        assertEquals(StatusName.LEAK, events.of(EventType.status_off).single().status)
    }

    @Test
    fun `the global damage multiplier scales leak ticks too`() {
        val doubled = baseGlobals.copy(combat = baseGlobals.combat.copy(damageMultiplier = 2.0))
        val m = fight(CLION, PYCHARM, globals = doubled)
        m.place(700.0, 900.0)
        m.chargeUlt(1)
        m.tap(1, ULT)
        m.run(20)
        val hp = m.p2.hp
        m.run(500)
        assertEquals(hp - 160, m.p2.hp)
    }

    @Test
    fun `leak can knock out`() {
        val m = fight(CLION, PYCHARM)
        m.place(700.0, 900.0)
        m.p2.hp = 60
        m.chargeUlt(1)
        m.tap(1, ULT)
        val events = m.run(200)
        assertEquals(2, events.of(EventType.ko).single().slot)
        assertEquals(listOf(1, 0), m.roundWins)
    }

    @Test
    fun `memory leak drop hits at range and the target bleeds`() {
        val m = throwDrop(500.0, 1100.0)
        m.run(14)
        assertEquals("leak_drop", m.entities.single().kind)
        val events = m.run(30)
        assertEquals(35, events.of(EventType.hit).single().dmg)
        assertEquals(StatusName.LEAK, events.of(EventType.status_on).single().status)
        assertTrue(m.entities.isEmpty(), "a drop that hit leaves no puddle")
        assertEquals(500.0, m.p1.x, "the caster stays put")
    }

    @Test
    fun `a blocked drop leaves no puddle`() {
        val m = throwDrop(500.0, 900.0)
        m.setInput(2, DOWN)
        val events = m.run(60)
        assertEquals(5, events.of(EventType.block).single().dmg)
        assertTrue(m.p2.statuses.names.isEmpty())
        assertTrue(m.entities.isEmpty())
    }

    @Test
    fun `a drop that runs out of range leaves a puddle`() {
        val m = throwDrop(200.0, 1700.0)
        m.run(60)
        assertEquals(200.0 + 80 + 55 + 34 * 24, m.puddle.x)
        assertEquals(750, m.p2.hp)
    }

    @Test
    fun `a drop that reaches the wall lands there`() {
        val m = throwDrop(1500.0, 200.0)
        m.p1.facing = 1
        m.run(60)
        assertEquals(testData.globals.arena.maxX, m.puddle.x)
    }

    @Test
    fun `walking into the puddle starts the bleed once`() {
        val m = throwDrop(200.0, 1500.0)
        m.run(60)
        assertTrue(m.p2.statuses.names.isEmpty())
        m.setInput(2, LEFT)
        val events = m.run(60)
        m.setInput(2, 0)
        assertTrue(m.p2.x < m.puddle.x + 110)
        assertEquals(StatusName.LEAK, events.of(EventType.status_on).single().status)
        val after = m.run(500)
        assertEquals(750 - 80, m.p2.hp)
        assertTrue(after.of(EventType.status_on).isEmpty())
    }

    @Test
    fun `jumping over the puddle and the caster standing in it are safe`() {
        val m = throwDrop(200.0, 1500.0)
        m.run(60)
        val at = m.puddle.x
        m.p1.x = at
        m.p2.x = at + 130
        m.setInput(2, UP or LEFT)
        m.step()
        m.setInput(2, 0)
        val events = m.run(80)
        assertTrue(m.p2.x < at - 110, "the jump should have crossed the puddle")
        assertTrue(events.of(EventType.status_on).isEmpty())
        assertTrue(m.p1.statuses.names.isEmpty())
    }

    @Test
    fun `the puddle dries up`() {
        val m = throwDrop(200.0, 1700.0)
        m.run(60)
        assertEquals("leak_puddle", m.entities.single().kind)
        m.run(360)
        assertTrue(m.entities.isEmpty())
    }

    @Test
    fun `a second miss replaces the first puddle`() {
        val m = throwDrop(200.0, 1700.0)
        m.run(60)
        val first = m.puddle.id
        m.chargeUlt(1)
        m.tap(1, ULT)
        m.run(60)
        assertTrue(m.puddle.id != first)
    }

    @Test
    fun `projectile spawns after startup, flies and is consumed on hit`() {
        val m = fight(INTELLIJ, CLION)
        m.p1.statuses.clear()
        m.place(300.0, 1500.0)
        m.chargeUlt(1)
        m.tap(1, ULT)
        m.run(29)
        assertTrue(m.entities.isEmpty())
        m.step()
        val entity = m.entities.single()
        assertEquals("boilerplate", entity.kind)
        assertEquals(300.0 + 100 + 350, entity.x)
        m.step()
        assertEquals(759.0, entity.x)
        val events = m.run(100)
        assertEquals(120, events.of(EventType.hit).single().dmg)
        assertTrue(m.entities.isEmpty())
    }

    @Test
    fun `projectile can be blocked`() {
        val m = fight(INTELLIJ, CLION)
        m.p1.statuses.clear()
        m.place(300.0, 1200.0)
        m.chargeUlt(1)
        m.tap(1, ULT)
        m.setInput(2, DOWN)
        val events = m.run(120)
        assertEquals(18, events.of(EventType.block).single().dmg)
        assertTrue(events.of(EventType.hit).isEmpty())
    }

    @Test
    fun `cone cannot be blocked and reverses the victim`() {
        val m = fight(PYCHARM, CLION)
        m.place(500.0, 1000.0)
        m.chargeUlt(1)
        m.setInput(2, DOWN)
        val events = m.tap(1, ULT) + m.run(35)
        assertEquals(15, events.of(EventType.hit).single().dmg)
        assertTrue(m.p2.statuses.has(StatusName.REVERSED))
    }

    @Test
    fun `reversed swaps left and right`() {
        val m = fight(PYCHARM, CLION)
        m.place(500.0, 1000.0)
        m.chargeUlt(1)
        m.tap(1, ULT)
        m.run(70)
        assertEquals(FighterState.IDLE, m.p2.state)
        val before = m.p2.x
        m.setInput(2, LEFT)
        m.step()
        assertTrue(m.p2.x > before, "LEFT should move right while reversed")
        m.setInput(2, 0)
        val events = m.run(240)
        assertEquals(1, events.of(EventType.status_off).size)
        val after = m.p2.x
        m.setInput(2, LEFT)
        m.step()
        assertTrue(m.p2.x < after)
    }

    @Test
    fun `delayed strike marks the opponent, warns, then hits through block`() {
        val m = fight(WEBSTORM, CLION)
        m.place(300.0, 1400.0)
        m.chargeUlt(1)
        m.tap(1, ULT)
        m.run(14)
        val marker = m.entities.single()
        assertEquals("strike_marker", marker.kind)
        assertEquals(1400.0, marker.x)
        assertEquals(45, marker.armedIn)
        assertNull(marker.activeBox())
        m.setInput(2, DOWN)

        m.run(20)
        assertEquals(FighterState.IDLE, m.p1.state, "caster is free while the marker runs")
        assertEquals(25, m.entities.single().armedIn)
        assertEquals(600, m.p2.hp)

        val events = m.run(60)
        assertEquals(180, events.of(EventType.hit).single().dmg)
        assertTrue(m.entities.isEmpty())
    }

    @Test
    fun `delayed strike is dodged by moving away`() {
        val m = fight(WEBSTORM, CLION)
        m.place(300.0, 1400.0)
        m.chargeUlt(1)
        m.tap(1, ULT)
        m.run(15)
        m.setInput(2, LEFT)
        val events = m.run(90)
        assertTrue(events.of(EventType.hit).isEmpty())
        assertEquals(600, m.p2.hp)
    }

    @Test
    fun `each kunai of the barrage hits on its own`() {
        val m = throwKunai(600.0, 1000.0)
        val events = m.run(120)
        assertEquals(listOf(45, 45, 45), events.of(EventType.hit).map { it.dmg })
        assertEquals(900 - 135, m.p2.hp)
        assertTrue(m.entities.isEmpty())
    }

    @Test
    fun `blocking stops every kunai but for chip damage`() {
        val m = throwKunai(600.0, 1000.0)
        m.setInput(2, DOWN)
        val events = m.run(120)
        assertEquals(3, events.of(EventType.block).size)
        assertTrue(events.of(EventType.hit).isEmpty())
    }

    @Test
    fun `an interrupted barrage throws no further kunai`() {
        val m = fight(GOLAND, INTELLIJ)
        m.place(600.0, 800.0)
        m.chargeUlt(1)
        m.tap(2, PUNCH)
        m.tap(1, ULT)
        val events = m.run(120)
        assertEquals(listOf(1), events.of(EventType.hit).map { it.slot })
        assertTrue(m.entities.isEmpty())
        assertEquals(900, m.p2.hp)
    }

    @Test
    fun `the kunai fan out, one climbing and one falling`() {
        val m = throwKunai(150.0, 1800.0)
        val bottoms = mutableMapOf<Int, MutableList<Double>>()
        repeat(60) {
            m.step()
            for (e in m.entities) bottoms.getOrPut(e.id) { mutableListOf() } += e.bottom
        }
        val climbed = bottoms.values.map { it.last() - it.first() }
        assertEquals(3, climbed.size)
        assertTrue(climbed[0] > 0 && climbed[1] < 0 && climbed[2] < climbed[1], "$climbed")
    }
}
