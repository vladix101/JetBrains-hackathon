package com.mergeconflict.game

import com.mergeconflict.data.CharacterId.CLION
import com.mergeconflict.data.CharacterId.INTELLIJ
import com.mergeconflict.data.CharacterId.PYCHARM
import com.mergeconflict.data.CharacterId.WEBSTORM
import com.mergeconflict.data.HitboxDef
import com.mergeconflict.testData
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class CombatTest {
    @Test
    fun `hitbox is mirrored when facing left`() {
        val def = HitboxDef(offsetX = 60.0, offsetY = 130.0, width = 150.0, height = 80.0)
        assertEquals(Box(560.0, 130.0, 710.0, 210.0), Box.attack(500.0, 0.0, 1, def))
        assertEquals(Box(290.0, 130.0, 440.0, 210.0), Box.attack(500.0, 0.0, -1, def))
    }

    @Test
    fun `boxes that only touch do not overlap`() {
        val a = Box(0.0, 0.0, 10.0, 10.0)
        assertFalse(a.overlaps(Box(10.0, 0.0, 20.0, 10.0)))
        assertTrue(a.overlaps(Box(9.9, 0.0, 20.0, 10.0)))
    }

    @Test
    fun `punch reach ends where hitbox meets hurtbox`() {
        // CLion reaches 210 forward, the hurtbox starts 60 before the center.
        for ((distance, expected) in listOf(269.0 to 1, 271.0 to 0)) {
            val m = fight()
            m.place(600.0, 600.0 + distance)
            val events = m.tap(1, PUNCH) + m.run(20)
            assertEquals(expected, events.of(EventType.hit).size, "distance $distance")
        }
    }

    @Test
    fun `punch is active only after startup`() {
        val m = fight()
        m.place(700.0, 860.0)
        m.tap(1, PUNCH)
        assertEquals(FighterState.PUNCH, m.p1.state)
        assertEquals(16, m.p1.stateDuration)
        assertTrue(m.run(3).of(EventType.hit).isEmpty())
        val hit = m.run(1).of(EventType.hit).single()
        assertEquals(2, hit.slot)
        assertEquals(25, hit.dmg)
        assertEquals(750 - 25, m.p2.hp)
        assertEquals(FighterState.HITSTUN, m.p2.state)
        assertEquals(m.globals.combat.hitstopHit, m.hitstop)
    }

    @Test
    fun `a connected punch recovers on time and a whiff takes longer`() {
        val hit = fight()
        hit.place(700.0, 860.0)
        hit.tap(1, PUNCH)
        hit.run(15 + hit.globals.combat.hitstopHit)
        assertEquals(FighterState.PUNCH, hit.p1.state)
        hit.run(1)
        assertEquals(FighterState.IDLE, hit.p1.state)

        val whiff = fight()
        whiff.tap(1, PUNCH)
        whiff.run(25)
        assertEquals(FighterState.PUNCH, whiff.p1.state)
        whiff.run(1)
        assertEquals(FighterState.IDLE, whiff.p1.state)
    }

    @Test
    fun `a press shortly before recovery ends is buffered`() {
        val m = fight()
        m.tap(1, PUNCH)
        m.run(25 - 3)
        m.tap(1, PUNCH)
        m.run(3)
        assertEquals(FighterState.PUNCH, m.p1.state)
        assertTrue(m.p1.stateFrame < 3, "second punch should have started")
    }

    @Test
    fun `a press early in a punch queues the next hit of the combo`() {
        val m = fight()
        m.tap(1, PUNCH)
        m.run(10)
        m.tap(1, PUNCH)
        m.run(15)
        assertEquals(FighterState.PUNCH, m.p1.state)
        assertEquals(2, m.p1.comboNumber)
    }

    @Test
    fun `holding down blocks and takes only chip damage`() {
        val m = fight()
        m.place(700.0, 860.0)
        m.setInput(2, DOWN)
        m.step()
        assertEquals(FighterState.BLOCK, m.p2.state)
        val events = m.tap(1, PUNCH) + m.run(10)
        assertEquals(4, events.of(EventType.block).single().dmg)
        assertTrue(events.of(EventType.hit).isEmpty())
        assertEquals(750 - 4, m.p2.hp)
    }

    @Test
    fun `walking away does not block`() {
        val m = fight()
        m.place(700.0, 860.0)
        m.setInput(2, RIGHT)
        m.step()
        assertEquals(FighterState.BACK, m.p2.state)
        val events = m.tap(1, PUNCH) + m.run(10)
        assertTrue(events.of(EventType.block).isEmpty())
        assertEquals(1, events.of(EventType.hit).size)
    }

    @Test
    fun `a blocker stands still, also on a diagonal`() {
        val m = fight()
        val before = m.p1.x
        for (bits in listOf(DOWN, DOWN or LEFT, DOWN or RIGHT)) {
            m.setInput(1, bits)
            m.run(5)
            assertEquals(FighterState.BLOCK, m.p1.state)
        }
        assertEquals(before, m.p1.x)
        m.setInput(1, 0)
        m.step()
        assertEquals(FighterState.IDLE, m.p1.state)
    }

    @Test
    fun `an attack pressed while blocking comes out`() {
        val m = fight()
        m.setInput(1, DOWN)
        m.step()
        m.setInput(1, DOWN or PUNCH)
        m.step()
        assertEquals(FighterState.PUNCH, m.p1.state)
    }

    @Test
    fun `meter is gained from the damage actually dealt`() {
        val m = fight()
        m.place(700.0, 860.0)
        m.tap(1, PUNCH)
        m.run(4)
        assertEquals(25 * 0.15, m.p1.meter, 1e-9)
        assertEquals(25 * 0.25, m.p2.meter, 1e-9)
    }

    @Test
    fun `damage multiplier of the defender applies`() {
        val m = fight(CLION, WEBSTORM)
        m.place(700.0, 860.0)
        m.tap(1, PUNCH)
        m.run(4)
        assertEquals(650 - 31, m.p2.hp)
    }

    @Test
    fun `the global damage multiplier scales punches and the meter they give`() {
        val doubled = baseGlobals.copy(combat = baseGlobals.combat.copy(damageMultiplier = 2.0))
        val m = fight(globals = doubled)
        m.place(700.0, 860.0)
        m.tap(1, PUNCH)
        m.run(4)
        assertEquals(750 - 50, m.p2.hp)
        assertEquals(50 * 0.15, m.p1.meter, 1e-9)
    }

    @Test
    fun `mutual hits on the same tick both land`() {
        val m = fight(CLION, CLION)
        m.place(700.0, 860.0)
        m.setInput(1, PUNCH)
        m.setInput(2, PUNCH)
        val events = m.run(5)
        assertEquals(setOf(1, 2), events.of(EventType.hit).map { it.slot }.toSet())
        assertEquals(575, m.p1.hp)
        assertEquals(575, m.p2.hp)
    }

    @Test
    fun `no stun lock - a new combo cannot start on a victim who just left hitstun`() {
        val m = fight(CLION, PYCHARM)
        val grace = testData.globals.combat.stunLockGraceFrames
        var framesSinceStun = Int.MAX_VALUE
        var hits = 0
        repeat(900) { i ->
            m.place(700.0, 860.0)
            m.setInput(1, if (i % 2 == 0) PUNCH else 0)
            val frozen = m.hitstop > 0
            val wasStunned = m.p2.state == FighterState.HITSTUN
            val events = m.step()
            if (frozen || m.phase != RoundPhase.FIGHT) return@repeat
            val stunned = m.p2.state == FighterState.HITSTUN
            // Follow-ups of a combo are meant to reach into hitstun (ComboTest).
            if (events.of(EventType.hit).any { it.slot == 2 } && m.p1.comboHits == 1) {
                hits++
                assertFalse(wasStunned, "hit while in hitstun")
                assertTrue(framesSinceStun >= grace, "hit $framesSinceStun frames after hitstun")
                framesSinceStun = Int.MAX_VALUE
            } else if (wasStunned && !stunned) {
                framesSinceStun = 0
            } else if (framesSinceStun != Int.MAX_VALUE) {
                framesSinceStun++
            }
        }
        assertTrue(hits > 3)
    }

    @Test
    fun `warmup ramps speed and damage and reports when done`() {
        val m = fight(INTELLIJ, CLION)
        assertEquals(0.7, m.p1.statuses.speedFactor, 0.01)
        assertEquals(0.8, m.p1.statuses.damageFactor, 0.01)

        val before = m.p1.x
        m.setInput(1, RIGHT)
        m.step()
        assertEquals(5.5 * 0.7, m.p1.x - before, 0.01)
        m.setInput(1, 0)

        m.run(299)
        assertEquals(0.85, m.p1.statuses.speedFactor, 0.01)
        assertEquals(0.9, m.p1.statuses.damageFactor, 0.01)

        val events = m.run(300)
        assertEquals(1, events.of(EventType.warmup_done).size)
        assertEquals(1.0, m.p1.statuses.damageFactor)
    }

    @Test
    fun `warmup reduces early damage`() {
        val m = fight(INTELLIJ, PYCHARM)
        m.place(700.0, 860.0)
        m.tap(1, PUNCH)
        val hit = m.run(12).of(EventType.hit).single()
        assertEquals(32, hit.dmg)
    }

    @Test
    fun `statuses belong to the defender only when unblocked`() {
        val m = fight(PYCHARM, CLION)
        m.place(700.0, 900.0)
        m.chargeUlt(1)
        m.tap(1, ULT)
        m.run(40)
        assertTrue(m.p2.statuses.has(com.mergeconflict.data.StatusName.REVERSED))
        assertFalse(m.p1.statuses.has(com.mergeconflict.data.StatusName.REVERSED))
    }
}
