package com.mergeconflict.game

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class MovementMeterTest {
    @Test
    fun `walking forward or back slowly charges the ult`() {
        for (direction in listOf(RIGHT, LEFT)) {
            val m = fight()
            m.setInput(1, direction)
            m.run(60)
            assertEquals(m.globals.combat.meterPerSecondMoving, m.p1.meter, 1e-9)
            assertEquals(0.0, m.p2.meter)
        }
    }

    @Test
    fun `jumping charges the ult`() {
        val m = fight()
        m.tap(1, UP)
        m.run(20)
        assertTrue(m.p1.meter > 0.0)
    }

    @Test
    fun `standing, blocking and holding into a wall charge nothing`() {
        val m = fight()
        m.run(60)
        m.setInput(1, DOWN)
        m.run(60)
        assertEquals(0.0, m.p1.meter)

        m.setInput(1, LEFT)
        m.run(300)
        val atWall = m.p1.meter
        m.run(60)
        assertEquals(atWall, m.p1.meter)
    }
}
