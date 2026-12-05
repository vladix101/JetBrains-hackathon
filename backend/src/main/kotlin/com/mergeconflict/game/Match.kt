package com.mergeconflict.game

import com.mergeconflict.data.CharacterDef
import com.mergeconflict.data.Globals
import com.mergeconflict.data.StatusName
import com.mergeconflict.data.UltDef
import kotlin.math.roundToInt
import kotlin.random.Random

/** A whole best-of-N between slots 1 and 2. Deterministic apart from the coin flip. */
class Match(
    val globals: Globals,
    p1: CharacterDef,
    p2: CharacterDef,
    private val random: Random = Random.Default,
) {
    val fighters = listOf(Fighter(1, p1, globals), Fighter(2, p2, globals))
    val inputs = listOf(InputState(), InputState())
    private val entityList = mutableListOf<Entity>()
    val entities: List<Entity> get() = entityList

    var tick = 0
        private set
    var roundNumber = 1
        private set
    var phase = RoundPhase.INTRO
        private set

    /** Frames left on the round clock. */
    var roundFramesLeft = 0
        private set
    private var phaseFramesLeft = 0
    private var replayUsed = false
    private var replaying = false
    var hitstop = 0
        private set

    private val wins = intArrayOf(0, 0)
    val roundWins: List<Int> get() = wins.toList()

    var winnerSlot: Int? = null
        private set
    val isOver get() = winnerSlot != null

    private val events = mutableListOf<GameEvent>()
    private var nextEntityId = 1

    init {
        startRound()
    }

    fun fighter(slot: Int) = fighters[slot - 1]

    fun setInput(slot: Int, bits: Int) = inputs[slot - 1].set(bits)

    private val roundLength get() = globals.match.roundSeconds * globals.tickHz

    private fun startRound() {
        fighters.forEachIndexed { i, f -> f.reset(globals.arena.spawnX[i], if (i == 0) 1 else -1) }
        inputs.forEach { it.clearBuffer() }
        entityList.clear()
        hitstop = 0
        roundFramesLeft = roundLength
        phase = RoundPhase.INTRO
        phaseFramesLeft = globals.match.introFrames
        events += GameEvent(EventType.round_start, n = roundNumber)
    }

    private fun startFighting() {
        phase = RoundPhase.FIGHT
        for (f in fighters) {
            f.def.passive?.let {
                f.statuses.apply(it)
                events += GameEvent(EventType.status_on, slot = f.slot, status = it.status)
            }
        }
    }

    /** Advance one tick (Section 4.4). The returned events also appear in the next [snapshot]. */
    fun step(): List<GameEvent> {
        // The round_start of the very first round is raised before the first step.
        if (tick > 0) events.clear()
        tick++
        if (isOver) return events

        // 1. Inputs.
        fighters.forEachIndexed { i, f ->
            inputs[i].beginTick(f.statuses.has(StatusName.REVERSED), globals.combat.inputBufferFrames)
        }

        when (phase) {
            RoundPhase.INTRO -> {
                inputs.forEach { it.age() }
                if (--phaseFramesLeft <= 0) startFighting()
            }

            RoundPhase.FIGHT -> fightTick()
            RoundPhase.KO -> koTick()
        }
        return events.toList()
    }

    private fun fightTick() {
        // 2. Hitstop freezes movement, entities and hits.
        if (hitstop > 0) {
            hitstop--
        } else {
            advanceAndResolve()
        }

        // 7. Statuses.
        for (f in fighters) {
            val result = f.statuses.tick()
            val damage = (result.damage * globals.combat.damageMultiplier).roundToInt()
            if (damage > 0) f.hp = (f.hp - damage).coerceAtLeast(0)
            for (name in result.expired) {
                val type = if (name == StatusName.WARMUP) EventType.warmup_done else EventType.status_off
                events += GameEvent(type, slot = f.slot, status = name)
            }
        }

        // 8. Pushboxes, arena, facing.
        val (a, b) = fighters
        Physics.separate(a, b, globals)
        Physics.updateFacing(a, b)
        Physics.updateFacing(b, a)
        stepIntoPuddles()

        // 9. KO and timer.
        checkRoundEnd()
    }

    private fun advanceAndResolve() {
        inputs.forEach { it.age() }

        // 3. Fighters. Positions are captured first so neither slot gets to see the other's move.
        val startX = fighters.map { it.x }
        val startY = fighters.map { it.y }
        val spawns = mutableListOf<Pair<Fighter, FighterAction.SpawnEntity>>()
        fighters.forEachIndexed { i, f ->
            val actions = mutableListOf<FighterAction>()
            f.advance(inputs[i], actions)
            for (action in actions) {
                when (action) {
                    is FighterAction.UltStarted ->
                        events += GameEvent(EventType.ult_start, slot = f.slot, char = f.def.id)

                    is FighterAction.SpawnEntity -> spawns += f to action
                }
            }
        }
        // Walls apply before hits, so a dash cannot connect from outside the arena.
        fighters.forEach { Physics.clampToArena(it, globals) }
        chargeFromMovement(startX, startY)

        // 4. Entities.
        entityList.forEach { it.advance() }
        landLeakingProjectiles()
        entityList.removeAll { it.expired }
        for ((caster, spawn) in spawns) {
            val ult = spawn.ult
            val target = startX[2 - caster.slot]
            entityList += when (ult) {
                is UltDef.Projectile -> Entity.Projectile(
                    nextEntityId++, caster.slot, ult, caster.x, caster.facing, spawn.shot, spawn.volley,
                )
                is UltDef.DelayedStrike -> Entity.Strike(nextEntityId++, caster.slot, ult, target, caster.facing)
                else -> error("ult ${ult.id} does not spawn entities")
            }
        }

        // 5 + 6. Decide all hits first, then apply them.
        for (hit in Combat.resolve(fighters, entityList, globals)) {
            val statusBefore = hit.defender.statuses.names
            hitstop = maxOf(hitstop, Combat.apply(hit, globals))
            events += GameEvent(
                if (hit.blocked) EventType.block else EventType.hit,
                slot = hit.defender.slot, x = round1(hit.contactX), y = round1(hit.contactY),
                dmg = hit.damage, blocked = hit.blocked,
            )
            val status = hit.spec.status
            if (!hit.blocked && status != null && status.name !in statusBefore) {
                events += GameEvent(EventType.status_on, slot = hit.defender.slot, status = status.name)
            }
            if (hit.breaksGuard && StatusName.GUARD_BROKEN !in statusBefore) {
                events += GameEvent(EventType.status_on, slot = hit.defender.slot, status = StatusName.GUARD_BROKEN)
            }
        }
        entityList.removeAll { it.expired }
    }

    /** Walking and jumping slowly fill the ult meter. Only real displacement counts, not holding into a wall. */
    private fun chargeFromMovement(startX: List<Double>, startY: List<Double>) {
        val gain = globals.combat.meterPerSecondMoving / globals.tickHz
        fighters.forEachIndexed { i, f ->
            val moving = f.state == FighterState.WALK || f.state == FighterState.BACK || f.state == FighterState.JUMP
            if (moving && (f.x != startX[i] || f.y != startY[i])) Combat.gainMeter(f, gain, globals)
        }
    }

    /** A leaking projectile that missed lands at the end of its range, or against a wall. */
    private fun landLeakingProjectiles() {
        val missed = entityList.filterIsInstance<Entity.Projectile>().filter {
            it.ult.projectile.puddle != null && !it.hasHit &&
                (it.expired || it.x <= globals.arena.minX || it.x >= globals.arena.maxX)
        }
        for (drop in missed) {
            val x = drop.x.coerceIn(globals.arena.minX, globals.arena.maxX)
            // One puddle per player: a new miss replaces the old one.
            entityList.removeAll { it === drop || it is Entity.Puddle && it.owner == drop.owner }
            entityList += Entity.Puddle(
                nextEntityId++, drop.owner, drop.ult, drop.ult.projectile.puddle!!, x, drop.direction,
            )
        }
    }

    /** Whoever stands in the opponent's puddle starts bleeding, unless they already are. */
    private fun stepIntoPuddles() {
        for (puddle in entityList.filterIsInstance<Entity.Puddle>()) {
            val victim = fighter(3 - puddle.owner)
            val status = puddle.ult.status ?: continue
            if (victim.hp <= 0 || !puddle.covers(victim) || victim.statuses.has(status.name)) continue
            victim.statuses.apply(status)
            events += GameEvent(EventType.status_on, slot = victim.slot, status = status.name)
        }
    }

    private fun checkRoundEnd() {
        val (a, b) = fighters
        val aDown = a.hp <= 0
        val bDown = b.hp <= 0
        if (aDown || bDown) {
            for (f in fighters.filter { it.hp <= 0 }) events += GameEvent(EventType.ko, slot = f.slot)
            endRound(if (aDown && bDown) null else if (aDown) 2 else 1)
            return
        }
        if (--roundFramesLeft > 0) return
        roundFramesLeft = 0
        // On time, the larger share of one's own max HP wins. Cross-multiplied, so equal shares tie exactly.
        val shareA = a.hp.toLong() * b.def.stats.hp
        val shareB = b.hp.toLong() * a.def.stats.hp
        endRound(if (shareA == shareB) null else if (shareA > shareB) 1 else 2)
    }

    /** [winner] is null for a tie: the round is replayed once, then decided by a coin flip. */
    private fun endRound(winner: Int?) {
        val decided = winner ?: if (replayUsed) random.nextInt(1, 3) else null
        replaying = decided == null
        if (decided != null) wins[decided - 1]++
        for (f in fighters) {
            when {
                f.hp <= 0 -> f.enter(FighterState.KO)
                f.slot == decided -> f.enter(FighterState.WIN)
                else -> f.enter(FighterState.IDLE)
            }
            f.vx = 0.0
        }
        entityList.clear()
        hitstop = 0
        phase = RoundPhase.KO
        phaseFramesLeft = globals.match.koFrames
        events += GameEvent(EventType.round_end, slot = decided, n = roundNumber)
    }

    private fun koTick() {
        fighters.forEach { it.fall() }
        fighters.forEach { Physics.clampToArena(it, globals) }
        if (--phaseFramesLeft > 0) return

        val champion = wins.indexOfFirst { it >= globals.match.roundsToWin }
        if (champion >= 0) {
            winnerSlot = champion + 1
            return
        }
        if (replaying) {
            replayUsed = true
        } else {
            replayUsed = false
            roundNumber++
        }
        startRound()
    }

    fun snapshot() = Snapshot(
        tick = tick,
        round = RoundInfo(roundNumber, phase, roundFramesLeft, roundWins),
        f = fighters.map {
            FighterSnapshot(
                it.slot, it.def.id, round1(it.x), round1(it.y), it.facing, it.state, it.stateFrame, it.stateDuration,
                it.comboNumber,
                it.hp, it.def.stats.hp, round1(it.meter), it.statuses.names, hitstop,
            )
        },
        ent = entityList.map {
            EntitySnapshot(it.id, it.kind, it.owner, round1(it.x), round1(it.bottom), it.width, it.height, it.age, it.armedIn)
        },
        ev = events.toList(),
    )

    private fun round1(v: Double) = (v * 10).roundToInt() / 10.0
}
