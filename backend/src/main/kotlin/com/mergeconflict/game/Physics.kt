package com.mergeconflict.game

import com.mergeconflict.data.Globals
import com.mergeconflict.data.HitboxDef
import com.mergeconflict.data.SizeDef
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** Axis-aligned box in arena units; y is height above the floor. */
data class Box(val left: Double, val bottom: Double, val right: Double, val top: Double) {
    /** Touching edges do not count. */
    fun overlaps(other: Box) =
        left < other.right && other.left < right && bottom < other.top && other.bottom < top

    /** Center of the overlapping area, used to place hit effects. */
    fun contactPoint(other: Box): Pair<Double, Double> =
        (max(left, other.left) + min(right, other.right)) / 2 to (max(bottom, other.bottom) + min(top, other.top)) / 2

    companion object {
        /** A box standing on (x, y) bottom-center. */
        fun anchored(x: Double, y: Double, size: SizeDef) =
            Box(x - size.width / 2, y, x + size.width / 2, y + size.height)

        /** An attack box, mirrored when facing left. */
        fun attack(x: Double, y: Double, facing: Int, def: HitboxDef): Box {
            val near = x + facing * def.offsetX
            val far = near + facing * def.width
            return Box(min(near, far), y + def.offsetY, max(near, far), y + def.offsetY + def.height)
        }
    }
}

object Physics {
    fun clampToArena(f: Fighter, g: Globals) {
        f.x = f.x.coerceIn(g.arena.minX, g.arena.maxX)
    }

    /** Push apart two grounded fighters whose pushboxes overlap, staying inside the arena. */
    fun separate(a: Fighter, b: Fighter, g: Globals) {
        clampToArena(a, g)
        clampToArena(b, g)
        val pass = g.physics.airPassHeight
        if (a.y > pass || b.y > pass) return

        val minDistance = g.physics.pushbox.width
        val distance = abs(a.x - b.x)
        if (distance >= minDistance) return

        // Same position: the one facing right goes left; P1 goes left if both face the same way.
        val aIsLeft = when {
            a.x != b.x -> a.x < b.x
            a.facing != b.facing -> a.facing == 1
            else -> true
        }
        val left = if (aIsLeft) a else b
        val right = if (aIsLeft) b else a

        val half = (minDistance - distance) / 2
        left.x -= half
        right.x += half

        // Whatever a wall swallows is given to the other fighter.
        if (left.x < g.arena.minX) {
            right.x += g.arena.minX - left.x
            left.x = g.arena.minX
        }
        if (right.x > g.arena.maxX) {
            left.x -= right.x - g.arena.maxX
            right.x = g.arena.maxX
        }
        clampToArena(left, g)
        clampToArena(right, g)
    }

    /** Facing follows the opponent only while grounded and idle, walking or blocking. */
    fun updateFacing(f: Fighter, opponent: Fighter) {
        if (f.actionable && opponent.x != f.x) f.facing = if (opponent.x > f.x) 1 else -1
    }
}
