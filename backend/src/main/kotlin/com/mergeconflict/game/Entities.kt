package com.mergeconflict.game

import com.mergeconflict.data.PuddleDef
import com.mergeconflict.data.ShotDef
import com.mergeconflict.data.UltDef
import kotlin.math.abs

/** Shared by the shots of one volley, so that the later ones know an earlier one got through. */
class Volley {
    var landed = false
}

/** A projectile, a puddle or a delayed strike. It lives on even if its caster is interrupted. */
sealed class Entity(val id: Int, val owner: Int) {
    var age = 0
    var x = 0.0
    var hasHit = false

    abstract val kind: String
    abstract val ult: UltDef
    abstract val bottom: Double
    abstract val width: Double
    abstract val height: Double

    /** Direction it pushes whoever it hits, also what "from the front" is judged by. */
    abstract val direction: Int
    abstract val expired: Boolean

    /** Frames until a marker turns dangerous; null for entities that are not delayed. */
    open val armedIn: Int? get() = null
    protected open val dangerous: Boolean get() = true

    open fun advance() {
        age++
    }

    val box get() = Box(x - width / 2, bottom, x + width / 2, bottom + height)

    fun activeBox(): Box? = if (!hasHit && !expired && dangerous) box else null

    class Projectile(
        id: Int, owner: Int, override val ult: UltDef.Projectile, casterX: Double, override val direction: Int,
        private val shot: ShotDef? = null, val volley: Volley? = null,
    ) : Entity(id, owner) {
        private val def = ult.projectile

        init {
            // spawnOffsetX follows the hitbox convention: caster center to the near edge.
            x = casterX + direction * (def.spawnOffsetX + def.width / 2)
        }

        override val kind get() = def.entityKind
        override val bottom get() = def.bottom + (shot?.rise ?: 0.0) * age
        override val width get() = def.width
        override val height get() = def.height
        override val expired get() = age >= def.lifetimeFrames || (hasHit && !def.pierces)

        override fun advance() {
            super.advance()
            x += direction * def.speed
        }
    }

    /** Left where a leaking projectile missed. It never hits; stepping into it applies the ult status. */
    class Puddle(
        id: Int, owner: Int, override val ult: UltDef.Projectile, private val def: PuddleDef,
        atX: Double, override val direction: Int,
    ) : Entity(id, owner) {
        init {
            x = atX
        }

        override val kind get() = def.entityKind
        override val bottom get() = 0.0
        override val width get() = def.width
        override val height get() = def.height
        override val expired get() = age >= def.durationFrames
        override val dangerous get() = false

        /** Whether the fighter stands in it; jumping over it is safe. */
        fun covers(f: Fighter) = f.grounded && abs(f.x - x) <= width / 2
    }

    class Strike(id: Int, owner: Int, override val ult: UltDef.DelayedStrike, targetX: Double, override val direction: Int) :
        Entity(id, owner) {
        init {
            x = targetX
        }

        override val kind get() = "strike_marker"
        override val bottom get() = ult.strike.bottom
        override val width get() = ult.strike.width
        override val height get() = ult.strike.height
        override val expired get() = age >= ult.markerFrames + ult.strikeActiveFrames
        override val armedIn get() = (ult.markerFrames - age).coerceAtLeast(0)
        override val dangerous get() = age >= ult.markerFrames
    }
}
