package com.mergeconflict.game

import com.mergeconflict.data.CharacterDef
import com.mergeconflict.data.Globals
import com.mergeconflict.data.PunchDef
import com.mergeconflict.data.ShotDef
import com.mergeconflict.data.StatusName
import com.mergeconflict.data.UltDef
import kotlinx.serialization.Serializable

@Serializable
enum class FighterState { IDLE, WALK, BACK, BLOCK, JUMP, PUNCH, ULT, HITSTUN, BLOCKSTUN, KO, WIN }

/** Something a fighter's state machine wants the match to do. */
sealed interface FighterAction {
    data class SpawnEntity(val ult: UltDef, val shot: ShotDef? = null, val volley: Volley? = null) : FighterAction
    data object UltStarted : FighterAction
}

class Fighter(val slot: Int, val def: CharacterDef, private val globals: Globals) {
    var x = 0.0
    var y = 0.0
    var vx = 0.0
    var vy = 0.0

    /** 1 = facing right, -1 = facing left. */
    var facing = 1
    var hp = def.stats.hp
    var meter = 0.0
    var state = FighterState.IDLE
        private set
    var stateFrame = 0
        private set

    /** Total frames of a finite state, 0 for open-ended ones. */
    var stateDuration = 0
        private set

    /** Whether the current attack already touched the opponent (hit or block). */
    var attackConnected = false
    private var whiffApplied = false

    /** The hits of the combo: the punch and its follow-ups. */
    private val punches = listOf(def.punch) + def.combo
    val comboLength get() = punches.size

    /** Index of the current punch, or of the latest one while the combo window is open. */
    private var comboStep = 0
    private var comboWindow = 0

    /** Clean hits in a row within this combo. */
    var comboHits = 0
        private set

    /** Whether the current punch hit without being blocked. */
    private var stepLanded = false
    private var punchQueued = false

    /** The volley of the ult being cast, if it throws one. */
    private var volley = Volley()

    val currentPunch: PunchDef get() = punches[comboStep]

    /** 1-based hit of the combo while punching, else 0. */
    val comboNumber get() = if (state == FighterState.PUNCH) comboStep + 1 else 0

    /** A follow-up of a hit that landed also reaches a victim who is still in hitstun from it. */
    val chaining get() = state == FighterState.PUNCH && comboStep > 0 && comboHits > 0

    /** Anti stun-lock frames left after leaving hitstun. */
    var graceFrames = 0
    val statuses = Statuses()

    val grounded get() = y <= 0.0
    val actionable
        get() = grounded && (state == FighterState.IDLE || state == FighterState.WALK ||
            state == FighterState.BACK || state == FighterState.BLOCK)
    val canGuard get() = !statuses.has(StatusName.GUARD_BROKEN)
    val guarding get() = canGuard && grounded && (state == FighterState.BLOCK || state == FighterState.BLOCKSTUN)
    val hittable get() = state != FighterState.KO && state != FighterState.HITSTUN && graceFrames == 0

    fun reset(spawnX: Double, spawnFacing: Int) {
        x = spawnX
        y = 0.0
        vx = 0.0
        vy = 0.0
        facing = spawnFacing
        hp = def.stats.hp
        // The ult meter is kept: it carries over to the next round (Section 4.6).
        statuses.clear()
        graceFrames = 0
        resetCombo()
        enter(FighterState.IDLE)
    }

    fun enter(next: FighterState, duration: Int = 0) {
        state = next
        stateFrame = 0
        stateDuration = duration
        attackConnected = false
        whiffApplied = false
        // Walking and blocking keep the combo window; anything else ends the combo.
        if (next != FighterState.PUNCH && next != FighterState.IDLE && next != FighterState.WALK &&
            next != FighterState.BACK && next != FighterState.BLOCK
        ) {
            resetCombo()
        }
    }

    private fun resetCombo() {
        comboStep = 0
        comboWindow = 0
        comboHits = 0
        stepLanded = false
        punchQueued = false
    }

    private fun startPunch(step: Int) {
        // The count survives only if the previous punch landed.
        if (step == 0 || !stepLanded) comboHits = 0
        comboStep = step
        comboWindow = 0
        stepLanded = false
        punchQueued = false
        val punch = currentPunch
        enter(FighterState.PUNCH, punch.startup + punch.active + punch.recovery)
    }

    /** The current punch hit cleanly; [hits] is the number of clean hits in a row including it. */
    fun comboLanded(hits: Int) {
        if (state != FighterState.PUNCH) return // interrupted by a hit in the same tick
        stepLanded = true
        comboHits = hits
    }

    /** The box that can hurt the opponent this frame, if the fighter's own body is attacking. */
    fun activeAttackBox(): Box? {
        if (attackConnected) return null
        return when (state) {
            FighterState.PUNCH -> currentPunch.takeIf { stateFrame in it.startup until it.startup + it.active }
                ?.let { Box.attack(x, y, facing, it.hitbox) }

            FighterState.ULT -> when (val ult = def.ult) {
                is UltDef.Dash -> ult.takeIf { stateFrame in it.startup until it.startup + it.dashFrames }
                    ?.let { Box.attack(x, y, facing, it.hitbox) }

                is UltDef.Cone -> ult.takeIf { stateFrame in it.startup until it.startup + it.active }
                    ?.let { Box.attack(x, y, facing, it.hitbox) }

                is UltDef.Projectile, is UltDef.DelayedStrike -> null
            }

            else -> null
        }
    }

    /** Tick step 3: advance the state machine and movement by one frame. */
    fun advance(input: InputState, actions: MutableList<FighterAction>) {
        if (graceFrames > 0 && state != FighterState.HITSTUN) graceFrames--
        if (state == FighterState.KO || state == FighterState.WIN) {
            stateFrame++
            fall()
            return
        }

        stateFrame++
        if (!grounded || state == FighterState.JUMP) fall()
        if (state != FighterState.PUNCH && comboWindow > 0 && --comboWindow == 0) resetCombo()

        when (state) {
            FighterState.PUNCH -> punchFrame(input)

            FighterState.ULT -> {
                if (stateFrame >= stateDuration) enter(FighterState.IDLE) else ultFrame(actions)
            }

            FighterState.HITSTUN -> if (stateFrame >= stateDuration) {
                graceFrames = globals.combat.stunLockGraceFrames
                if (grounded) enter(FighterState.IDLE) else enter(FighterState.JUMP)
            }

            FighterState.BLOCKSTUN -> if (stateFrame >= stateDuration) enter(FighterState.IDLE)

            else -> Unit
        }

        if (actionable) act(input, actions)
    }

    /** Gravity for anything off the floor. Also used outside of FIGHT, where nobody can act. */
    fun fall() {
        if (grounded && vy <= 0.0) {
            // A fighter that was hit in the air stops sliding once it touches the floor.
            if (state == FighterState.JUMP) land()
            return
        }
        y += vy
        vy -= globals.physics.gravity
        x += vx
        if (y <= 0.0) {
            y = 0.0
            vy = 0.0
            vx = 0.0
            if (state == FighterState.JUMP) land()
        }
    }

    private fun land() {
        y = 0.0
        vy = 0.0
        vx = 0.0
        enter(FighterState.IDLE)
    }

    private fun act(input: InputState, actions: MutableList<FighterAction>) {
        if (input.ultBuffered && meter >= globals.combat.ultMeterMax) {
            input.consumeUlt()
            meter = 0.0
            enter(FighterState.ULT, def.ult.totalFrames)
            volley = Volley()
            actions += FighterAction.UltStarted
            ultFrame(actions)
            return
        }
        if (input.punchBuffered) {
            input.consumePunch()
            startPunch(if (comboWindow > 0) comboStep + 1 else 0)
            return
        }

        val direction = (if (input.has(InputBits.RIGHT)) 1 else 0) - (if (input.has(InputBits.LEFT)) 1 else 0)
        val speed = def.stats.walkSpeed * statuses.speedFactor

        if (input.has(InputBits.UP)) {
            enter(FighterState.JUMP)
            vy = globals.physics.jumpVelocity
            vx = direction * speed
            return
        }

        when {
            // Blocking stands still, also on a diagonal.
            input.has(InputBits.DOWN) && canGuard -> keep(FighterState.BLOCK)
            direction == 0 -> keep(FighterState.IDLE)
            direction == facing -> {
                keep(FighterState.WALK)
                x += direction * speed
            }

            else -> {
                keep(FighterState.BACK)
                x += direction * speed * globals.combat.backWalkMultiplier
            }
        }
    }

    /**
     * A press during a punch queues the next hit of the combo. It comes out when the punch ends, or right
     * after the active frames if the punch landed, so that the victim cannot recover in between.
     */
    private fun punchFrame(input: InputState) {
        val punch = currentPunch
        val last = comboStep == punches.lastIndex
        if (!last && input.punchBuffered) {
            input.consumePunch()
            punchQueued = true
        }
        if (!whiffApplied && !attackConnected && stateFrame == punch.startup + punch.active) {
            whiffApplied = true
            stateDuration += punch.whiffExtraRecovery
        }
        val over = stateFrame >= stateDuration
        val cancel = stepLanded && stateFrame >= punch.startup + punch.active
        val ultWanted = input.ultBuffered && meter >= globals.combat.ultMeterMax
        if (punchQueued && (over || cancel) && !ultWanted) {
            startPunch(comboStep + 1)
        } else if (over) {
            enter(FighterState.IDLE)
            if (last) resetCombo() else comboWindow = globals.combat.comboWindowFrames
        }
    }

    /** Switch to an open-ended state without restarting its animation if already in it. */
    private fun keep(next: FighterState) {
        if (state != next) enter(next)
    }

    private fun ultFrame(actions: MutableList<FighterAction>) {
        when (val ult = def.ult) {
            is UltDef.Dash -> if (stateFrame in ult.startup until ult.startup + ult.dashFrames) {
                x += facing * ult.dashSpeed
            }

            is UltDef.Projectile -> {
                val shots = ult.projectile.volley
                if (shots == null) {
                    if (stateFrame == ult.startup) actions += FighterAction.SpawnEntity(ult)
                } else {
                    // Whoever is interrupted never throws the rest.
                    for (shot in shots.filter { stateFrame == ult.startup + it.delayFrames }) {
                        actions += FighterAction.SpawnEntity(ult, shot, volley)
                    }
                }
            }
            is UltDef.DelayedStrike -> if (stateFrame == ult.startup) actions += FighterAction.SpawnEntity(ult)
            is UltDef.Cone -> Unit
        }
    }
}
