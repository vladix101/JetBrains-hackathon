package com.mergeconflict.game

import com.mergeconflict.data.Globals
import com.mergeconflict.data.StatusDef
import com.mergeconflict.data.StatusName
import com.mergeconflict.data.UltDef
import kotlin.math.roundToInt
import kotlin.math.sign

/** The numbers of one attack, whether it comes from a body or an entity. */
data class AttackSpec(
    val damage: Int,
    val blockable: Boolean,
    val hitstun: Int,
    val blockstun: Int,
    val pushbackHit: Double,
    val pushbackBlock: Double,
    val status: StatusDef?,
)

fun UltDef.attackSpec() = AttackSpec(damage, blockable, hitstun, blockstun, pushbackHit, pushbackBlock, status)

fun Fighter.currentAttack(): AttackSpec = when (state) {
    FighterState.PUNCH -> currentPunch.let {
        AttackSpec(it.damage, true, it.hitstun, it.blockstun, it.pushbackHit, it.pushbackBlock, null)
    }

    FighterState.ULT -> def.ult.attackSpec()
    else -> error("fighter in $state is not attacking")
}

/** A decided hit, computed before any hit of the tick is applied. */
data class Hit(
    val attacker: Fighter,
    val defender: Fighter,
    val spec: AttackSpec,
    val blocked: Boolean,
    val damage: Int,
    val pushDirection: Int,
    val contactX: Double,
    val contactY: Double,
    val entity: Entity?,
    /** Clean punches in a row including this one; null for anything else. */
    val comboHits: Int?,
) {
    val breaksGuard get() = comboHits == attacker.comboLength
}

object Combat {
    private fun hurtbox(f: Fighter, g: Globals) = Box.anchored(f.x, f.y, g.physics.hurtbox)

    /** Tick step 5: find every hit of this tick from the same, unmodified state. */
    fun resolve(fighters: List<Fighter>, entities: List<Entity>, g: Globals): List<Hit> {
        val hits = mutableListOf<Hit>()

        for (attacker in fighters) {
            val defender = fighters.first { it !== attacker }
            val box = attacker.activeAttackBox() ?: continue
            val hurt = hurtbox(defender, g)
            val reachable = defender.hittable || attacker.chaining && defender.state != FighterState.KO
            if (!reachable || !box.overlaps(hurt)) continue
            val side = (attacker.x - defender.x).sign.toInt()
            val fromFront = side == 0 || side == defender.facing
            val push = if (side == 0) attacker.facing else -side
            hits += decide(attacker, defender, attacker.currentAttack(), fromFront, push, box.contactPoint(hurt), null, g)
        }

        for (entity in entities) {
            val box = entity.activeBox() ?: continue
            val attacker = fighters.first { it.slot == entity.owner }
            val defender = fighters.first { it.slot != entity.owner }
            val hurt = hurtbox(defender, g)
            // A later shot of a volley also reaches whoever is still reeling from an earlier one.
            val followUp = (entity as? Entity.Projectile)?.volley?.landed == true && defender.state != FighterState.KO
            if (!(defender.hittable || followUp) || !box.overlaps(hurt)) continue
            val fromFront = entity.direction == -defender.facing
            hits += decide(
                attacker, defender, entity.ult.attackSpec(), fromFront, entity.direction,
                box.contactPoint(hurt), entity, g,
            )
        }
        return hits
    }

    private fun decide(
        attacker: Fighter,
        defender: Fighter,
        spec: AttackSpec,
        fromFront: Boolean,
        pushDirection: Int,
        contact: Pair<Double, Double>,
        entity: Entity?,
        g: Globals,
    ): Hit {
        val blocked = spec.blockable && defender.guarding && fromFront
        return Hit(
            attacker, defender, spec, blocked,
            damage(spec.damage, attacker, defender, blocked, g),
            pushDirection, contact.first, contact.second, entity,
            comboHits = if (!blocked && entity == null && attacker.state == FighterState.PUNCH) attacker.comboHits + 1 else null,
        )
    }

    fun damage(base: Int, attacker: Fighter, defender: Fighter, blocked: Boolean, g: Globals): Int {
        val full = base * g.combat.damageMultiplier *
            defender.def.stats.damageTakenMultiplier * attacker.statuses.damageFactor
        return (if (blocked) full * g.combat.blockChipRatio else full).roundToInt()
    }

    fun gainMeter(f: Fighter, amount: Double, g: Globals) {
        f.meter = (f.meter + amount).coerceAtMost(g.combat.ultMeterMax)
    }

    /** Tick step 6, for one hit. Returns the hitstop it causes. */
    fun apply(hit: Hit, g: Globals): Int {
        val (attacker, defender, spec) = hit
        if (hit.entity != null) hit.entity.hasHit = true else attacker.attackConnected = true

        // A hit on the ground cancels a jump that has not left the floor yet.
        if (defender.grounded) defender.vy = 0.0
        defender.hp = (defender.hp - hit.damage).coerceAtLeast(0)
        defender.x += hit.pushDirection * if (hit.blocked) spec.pushbackBlock else spec.pushbackHit
        gainMeter(attacker, g.combat.meterPerDamageDealt * hit.damage, g)
        gainMeter(defender, g.combat.meterPerDamageTaken * hit.damage, g)

        if (hit.blocked) {
            defender.enter(FighterState.BLOCKSTUN, spec.blockstun)
        } else {
            defender.enter(FighterState.HITSTUN, spec.hitstun)
            defender.vx = 0.0
            (hit.entity as? Entity.Projectile)?.volley?.landed = true
            spec.status?.let { defender.statuses.apply(it) }
            hit.comboHits?.let { attacker.comboLanded(it) }
            if (hit.breaksGuard) {
                defender.statuses.apply(StatusDef(StatusName.GUARD_BROKEN, g.combat.guardBreakFrames))
            }
        }
        return if (hit.blocked) g.combat.hitstopBlock else g.combat.hitstopHit
    }
}
