package com.mergeconflict.game

import com.mergeconflict.data.PassiveDef
import com.mergeconflict.data.StatusDef
import com.mergeconflict.data.StatusName

class ActiveStatus(
    val name: StatusName,
    val durationFrames: Int,
    val tickDamage: Int = 0,
    val tickEvery: Int = 0,
    val startFactorSpeed: Double = 1.0,
    val startFactorDamage: Double = 1.0,
) {
    var elapsed = 0
    val framesLeft get() = durationFrames - elapsed

    private fun ramp(start: Double) = start + (1.0 - start) * (elapsed.toDouble() / durationFrames).coerceIn(0.0, 1.0)

    val speedFactor get() = ramp(startFactorSpeed)
    val damageFactor get() = ramp(startFactorDamage)
}

/** The statuses of one fighter. Applying a status that is already active restarts it. */
class Statuses {
    private val active = LinkedHashMap<StatusName, ActiveStatus>()

    val names: List<StatusName> get() = active.keys.toList()
    val all: List<ActiveStatus> get() = active.values.toList()

    fun has(name: StatusName) = name in active

    fun apply(def: StatusDef) {
        active[def.name] = ActiveStatus(def.name, def.durationFrames, def.tickDamage, def.tickEvery)
    }

    fun apply(passive: PassiveDef) {
        active[passive.status] = ActiveStatus(
            passive.status, passive.durationFrames,
            startFactorSpeed = passive.startFactorSpeed, startFactorDamage = passive.startFactorDamage,
        )
    }

    fun clear() = active.clear()

    val speedFactor get() = active[StatusName.WARMUP]?.speedFactor ?: 1.0
    val damageFactor get() = active[StatusName.WARMUP]?.damageFactor ?: 1.0

    /** Advance one frame. Returns the damage-over-time to deal and the statuses that ended. */
    fun tick(): StatusTick {
        var damage = 0
        val expired = mutableListOf<StatusName>()
        for (status in active.values) {
            status.elapsed++
            if (status.tickEvery > 0 && status.elapsed % status.tickEvery == 0) damage += status.tickDamage
            if (status.framesLeft <= 0) expired += status.name
        }
        expired.forEach { active.remove(it) }
        return StatusTick(damage, expired)
    }
}

data class StatusTick(val damage: Int, val expired: List<StatusName>)
