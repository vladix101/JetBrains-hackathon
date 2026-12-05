package com.mergeconflict.app

import com.mergeconflict.data.ArenaId
import com.mergeconflict.data.CharacterId
import com.mergeconflict.data.GameData
import com.mergeconflict.data.TipDef
import com.mergeconflict.data.TipKind
import com.mergeconflict.game.EventType
import com.mergeconflict.game.GameEvent
import com.mergeconflict.game.Match
import com.mergeconflict.net.ArenaOutcome
import com.mergeconflict.net.ArenaPick
import com.mergeconflict.net.ArenaSelectPhase
import com.mergeconflict.net.ArenaSlot
import com.mergeconflict.net.Effect
import com.mergeconflict.net.FightPhase
import com.mergeconflict.net.FighterRef
import com.mergeconflict.net.Funnel
import com.mergeconflict.net.HapticMessage
import com.mergeconflict.net.HudMessage
import com.mergeconflict.net.LoadingPhase
import com.mergeconflict.net.LoadingTip
import com.mergeconflict.net.LobbyPhase
import com.mergeconflict.net.LobbySlot
import com.mergeconflict.net.Loser
import com.mergeconflict.net.Matchup
import com.mergeconflict.net.Phase
import com.mergeconflict.net.PhaseMessage
import com.mergeconflict.net.Pick
import com.mergeconflict.net.ResultPhase
import com.mergeconflict.net.SelectPhase
import com.mergeconflict.net.SelectSlot
import com.mergeconflict.net.SlotStatus
import org.slf4j.LoggerFactory
import kotlin.math.roundToInt
import kotlin.random.Random

const val LETS_FIGHT = "LETS_FIGHT"
private const val HUD_PER_SECOND = 10

object Haptics {
    val PROMOTED = listOf(100, 80, 100)
    val HIT_TAKEN = listOf(40)
    val ULT_READY = listOf(60, 40, 60)
}

/** How the flow reaches clients. Implemented by [GameState]; all calls are no-ops for absent clients. */
interface Audience {
    fun haptic(clientId: String, message: HapticMessage)
    fun hud(clientId: String, hud: HudMessage)
    fun snapshot(match: Match)

    /** Set the reason sent along with `you` for this client, or null to clear it. */
    fun reason(clientId: String, reason: String?)
}

private sealed interface Stage {
    val phase: Phase

    class Lobby : Stage {
        override val phase get() = Phase.LOBBY
        var bannerUntil: Long? = null
    }

    class Choice<T : Any> {
        var id: T? = null
        var locked = false
    }

    /** Both players pick something and lock it in. */
    sealed class Choosing<T : Any> : Stage {
        val choices = listOf(Choice<T>(), Choice<T>())
        /** Set once both have locked in. */
        var proceedAt: Long? = null
        val allLocked get() = choices.all { it.locked }
    }

    class Select : Choosing<CharacterId>() {
        override val phase get() = Phase.CHARACTER_SELECT
    }

    class ArenaSelect(val picks: List<CharacterId>) : Choosing<ArenaId>() {
        override val phase get() = Phase.ARENA_SELECT
        /** Decided the moment both have locked in. */
        var outcome: ArenaOutcome? = null
    }

    class Loading(val picks: List<CharacterId>, val arena: ArenaId, val tip: TipDef, val until: Long) : Stage {
        override val phase get() = Phase.LOADING
    }

    class Fight(
        val picks: List<CharacterId>,
        val arena: ArenaId,
        val clientIds: List<String>,
        val match: Match,
    ) : Stage {
        override val phase get() = Phase.FIGHT
        var ticksSinceHud = 0
        val lastHud = arrayOfNulls<HudMessage>(2)
    }

    class Result(
        val picks: List<CharacterId>,
        val arena: ArenaId,
        val winnerSlot: Int,
        val winnerClientId: String,
        val rounds: List<Int>,
        val code: String?,
        val until: Long,
        val untilEpoch: Long,
    ) : Stage {
        override val phase get() = Phase.RESULT
    }
}

/**
 * The phase machine LOBBY, SELECT, ARENA SELECT, LOADING, FIGHT, RESULT (Sections 6.4 to 6.6).
 * Single-threaded: only the game actor may call it.
 */
class Flow(
    private val dataSource: () -> GameData,
    private val lobby: Lobby,
    private val audience: Audience,
    private val clock: Clock,
    private val rewards: RewardCodes,
    private val stats: Stats,
    private val winnerStays: Boolean,
    private val random: Random,
) {
    private val log = LoggerFactory.getLogger(Flow::class.java)

    /** Fixed from character select until the next lobby, so a reload cannot change a running match. */
    var data: GameData = dataSource()
        private set
    private var stage: Stage = Stage.Lobby()
    private var matchesStarted = 0

    val phase get() = stage.phase
    val timing get() = data.globals.timing

    /** The match, while in FIGHT. */
    val match: Match? get() = (stage as? Stage.Fight)?.match

    /** True while the simulation should advance: in FIGHT with both players connected. */
    val simulating get() = stage is Stage.Fight && !lobby.anyDisconnected

    // ---- player actions ----

    fun select(clientId: String, characterId: CharacterId) {
        val select = stage as? Stage.Select ?: return
        if (characterId in data.characters) choose(select, clientId, characterId)
    }

    fun selectArena(clientId: String, arenaId: ArenaId) {
        choose(stage as? Stage.ArenaSelect ?: return, clientId, arenaId)
    }

    private fun <T : Any> choose(choosing: Stage.Choosing<T>, clientId: String, id: T) {
        val choice = choosing.choices[(lobby.slotOf(clientId) ?: return) - 1]
        if (choice.locked) return
        choice.id = id
        lobby.startIdleTimer(clientId, clock.nowMs(), timing.selectIdleKickMs)
    }

    fun lock(clientId: String, locked: Boolean) {
        val choosing = stage as? Stage.Choosing<*> ?: return
        val choice = choosing.choices[(lobby.slotOf(clientId) ?: return) - 1]
        if (choosing.allLocked || choice.id == null) return
        choice.locked = locked
        // Waiting for the opponent is not idling.
        if (locked) lobby.stopIdleTimer(clientId)
        else lobby.startIdleTimer(clientId, clock.nowMs(), timing.selectIdleKickMs)
        if (!choosing.allLocked) return
        choosing.proceedAt = clock.nowMs() + when (choosing) {
            is Stage.Select -> timing.afterLockMs
            is Stage.ArenaSelect -> decideArena(choosing).ms
        }
    }

    /** The same choice wins outright; two different ones are shuffled. */
    private fun decideArena(select: Stage.ArenaSelect): ArenaOutcome {
        val chosen = select.choices.map { it.id!! }.distinct()
        val shuffled = chosen.size > 1
        val outcome = ArenaOutcome(
            arenaId = if (shuffled) chosen.random(random) else chosen.single(),
            shuffled = shuffled,
            ms = if (shuffled) timing.arenaShuffleMs else timing.afterLockMs,
        )
        select.outcome = outcome
        return outcome
    }

    fun input(slot: Int, bits: Int) {
        match?.setInput(slot, bits)
    }

    /** `queue`: get in line, giving up the slot first on the result screen ("Play again"). */
    fun requestQueue(clientId: String): JoinResult? {
        if (lobby.queuePosition(clientId) != null) return null
        if (lobby.slotOf(clientId) != null) {
            if (stage !is Stage.Result) return null
            if (winnerStays && clientId == (stage as Stage.Result).winnerClientId) return null
            lobby.remove(clientId)
        }
        return lobby.enqueue(clientId)
    }

    fun leave(clientId: String) {
        val slot = lobby.slotOf(clientId)
        if (slot == null) lobby.remove(clientId) else freeSlot(slot, clientId)
    }

    // ---- timers ----

    /** Run every timer that is due, then fill free slots. Safe to call at any time. */
    fun update() {
        val now = clock.nowMs()
        lobby.expireQueue(now)
        for (clientId in lobby.graceExpired(now)) {
            lobby.slotOf(clientId)?.let { freeSlot(it, clientId) }
        }
        if (stage is Stage.Lobby || stage is Stage.Choosing<*>) {
            for (clientId in lobby.idleExpired(now)) {
                val slot = lobby.slotOf(clientId) ?: continue
                audience.reason(clientId, "idle_timeout")
                freeSlot(slot, clientId)
            }
        }

        when (val current = stage) {
            is Stage.Lobby -> updateLobby(current, now)
            is Stage.Select -> updateSelect(current, now)
            is Stage.ArenaSelect -> updateArenaSelect(current, now)
            is Stage.Loading -> if (now >= current.until) startFight(current)
            is Stage.Fight -> Unit
            is Stage.Result -> if (now >= current.until) finishResult(current)
        }
    }

    fun nextDeadline(): Long? {
        val own = when (val current = stage) {
            is Stage.Lobby -> current.bannerUntil
            is Stage.Choosing<*> -> current.proceedAt
            is Stage.Loading -> current.until
            is Stage.Fight -> null
            is Stage.Result -> current.until
        }
        return listOfNotNull(own, lobby.nextDeadline()).minOrNull()
    }

    private fun promote(needsConfirm: (String) -> Boolean = { true }) {
        for ((_, clientId) in lobby.promote(clock.nowMs(), timing, needsConfirm)) {
            audience.reason(clientId, null)
            if (needsConfirm(clientId)) audience.haptic(clientId, HapticMessage(Haptics.PROMOTED))
        }
    }

    /** Someone who queued while a slot was free moves straight in, without having to confirm. */
    fun seatNewcomer(clientId: String) {
        if (stage is Stage.Lobby) promote { it != clientId }
    }

    private fun updateLobby(current: Stage.Lobby, now: Long) {
        // LOBBY invariant: nobody waits in line while a slot is free.
        promote()
        val bannerUntil = current.bannerUntil
        when {
            !lobby.bothOccupied -> current.bannerUntil = null
            bannerUntil == null -> current.bannerUntil = now + timing.lobbyBannerMs
            now >= bannerUntil -> startSelect()
        }
    }

    private fun startSelect() {
        data = dataSource()
        startChoosing(Stage.Select())
    }

    private fun startChoosing(next: Stage.Choosing<*>) {
        // No time limit and no automatic pick; only a player who does nothing for very long is removed.
        lobby.stopSlotTimers()
        lobby.restartIdleTimers(clock.nowMs(), timing.selectIdleKickMs)
        stage = next
    }

    private fun updateSelect(select: Stage.Select, now: Long) {
        val proceedAt = select.proceedAt ?: return
        if (now >= proceedAt) startChoosing(Stage.ArenaSelect(select.choices.map { it.id!! }))
    }

    private fun updateArenaSelect(select: Stage.ArenaSelect, now: Long) {
        val proceedAt = select.proceedAt ?: return
        if (now >= proceedAt) startLoading(select.picks, select.outcome!!.arenaId)
    }

    private fun startLoading(picks: List<CharacterId>, arena: ArenaId) {
        // Alternate between game and IDE tips.
        val kind = if (matchesStarted % 2 == 0) TipKind.GAME else TipKind.IDE
        matchesStarted++
        val tip = data.tips.filter { it.kind == kind }.ifEmpty { data.tips }.random(random)
        lobby.stopSlotTimers()
        stage = Stage.Loading(picks, arena, tip, clock.nowMs() + timing.loadingMinMs)
    }

    private fun startFight(loading: Stage.Loading) {
        val (p1, p2) = loading.picks
        val clientIds = listOf(lobby.occupant(1)!!.clientId, lobby.occupant(2)!!.clientId)
        stage = Stage.Fight(
            loading.picks, loading.arena, clientIds,
            Match(data.globals, data.character(p1), data.character(p2), random),
        )
        log.info("Fight: {} vs {} in {}", p1.wire, p2.wire, loading.arena)
    }

    // ---- fight ----

    /** One simulation tick. Does nothing unless [simulating]. */
    fun tick() {
        val fight = stage as? Stage.Fight ?: return
        if (lobby.anyDisconnected) return

        val match = fight.match
        val readyBefore = match.fighters.map { ultReady(match, it.slot) }
        val events = match.step()
        audience.snapshot(match)
        sendHaptics(fight, events, readyBefore)
        sendHud(fight)
        match.winnerSlot?.let { finishFight(fight, it) }
    }

    private fun ultReady(match: Match, slot: Int) = match.fighter(slot).meter >= match.globals.combat.ultMeterMax

    private fun sendHaptics(fight: Stage.Fight, events: List<GameEvent>, readyBefore: List<Boolean>) {
        for (event in events) {
            if (event.e == EventType.hit) {
                audience.haptic(fight.clientIds[event.slot!! - 1], HapticMessage(Haptics.HIT_TAKEN))
            }
        }
        for (slot in 1..2) {
            if (!readyBefore[slot - 1] && ultReady(fight.match, slot)) {
                audience.haptic(fight.clientIds[slot - 1], HapticMessage(Haptics.ULT_READY))
            }
        }
    }

    fun hudFor(clientId: String): HudMessage? {
        val match = match ?: return null
        val fighter = match.fighter(lobby.slotOf(clientId) ?: return null)
        val msPerFrame = 1000.0 / match.globals.tickHz
        return HudMessage(
            hp = fighter.hp,
            maxHp = fighter.def.stats.hp,
            meter = (fighter.meter * 10).roundToInt() / 10.0,
            ultReady = ultReady(match, fighter.slot),
            effects = fighter.statuses.all.map { Effect(it.name, (it.framesLeft * msPerFrame).toLong()) },
        )
    }

    /** 10 Hz, plus immediately when hp, ult readiness or the set of effects changes. */
    private fun sendHud(fight: Stage.Fight) {
        val periodic = ++fight.ticksSinceHud >= (data.globals.tickHz / HUD_PER_SECOND).coerceAtLeast(1)
        if (periodic) fight.ticksSinceHud = 0
        fight.clientIds.forEachIndexed { i, clientId ->
            val hud = hudFor(clientId) ?: return@forEachIndexed
            val last = fight.lastHud[i]
            val changed = last == null || last.hp != hud.hp || last.ultReady != hud.ultReady ||
                last.effects.map { it.name } != hud.effects.map { it.name }
            if (periodic || changed) {
                fight.lastHud[i] = hud
                audience.hud(clientId, hud)
            }
        }
    }

    private fun finishFight(fight: Stage.Fight, winnerSlot: Int) {
        val winnerId = fight.clientIds[winnerSlot - 1]
        stats.record(fight.picks[winnerSlot - 1], fight.picks[2 - winnerSlot])
        val resultMs = timing.resultMinMs
        stage = Stage.Result(
            picks = fight.picks,
            arena = fight.arena,
            winnerSlot = winnerSlot,
            winnerClientId = winnerId,
            rounds = fight.match.roundWins,
            code = rewards.issue(winnerId),
            until = clock.nowMs() + resultMs,
            untilEpoch = clock.epochMs() + resultMs,
        )
        log.info("Slot {} wins {}", winnerSlot, fight.match.roundWins)
    }

    // ---- slots freeing up ----

    private fun freeSlot(slot: Int, clientId: String) {
        val current = stage
        lobby.remove(clientId)
        when (current) {
            is Stage.Fight -> {
                audience.reason(clientId, "forfeit")
                audience.reason(current.clientIds[2 - slot], "forfeit")
                finishFight(current, 3 - slot)
            }
            // Cannot go on with one player: back to the lobby, the other one keeps the slot.
            is Stage.Choosing<*>, is Stage.Loading -> enterLobby()
            is Stage.Lobby, is Stage.Result -> Unit
        }
    }

    private fun enterLobby() {
        data = dataSource()
        lobby.restartIdleTimers(clock.nowMs(), timing.idleKickMs)
        stage = Stage.Lobby()
    }

    private fun finishResult(result: Stage.Result) {
        for (slot in 1..2) {
            val clientId = lobby.occupant(slot)?.clientId ?: continue
            if (winnerStays && clientId == result.winnerClientId) {
                audience.reason(clientId, null)
                continue
            }
            lobby.remove(clientId)
            audience.reason(clientId, "match_over")
        }
        enterLobby()
        // Queue head becomes P1, the next one P2.
        promote()
    }

    // ---- what clients see ----

    /** The current `phase` message; [clientId] is null for displays. */
    fun phaseMessage(clientId: String?): PhaseMessage = when (val current = stage) {
        is Stage.Lobby -> LobbyPhase(
            slots = (1..2).map {
                LobbySlot(it, if (lobby.occupant(it) == null) SlotStatus.EMPTY else SlotStatus.READY)
            },
            queueLength = lobby.queueLength,
            banner = if (current.bannerUntil != null) LETS_FIGHT else null,
        )

        is Stage.Select -> {
            val ownSlot = clientId?.let { lobby.slotOf(it) }
            SelectPhase(
                slots = current.choices.mapIndexed { i, c -> SelectSlot(i + 1, c.id, c.locked) },
                opponent = ownSlot?.let { current.choices[2 - it] }?.let { Pick(it.id, it.locked) },
            )
        }

        is Stage.ArenaSelect -> {
            val ownSlot = clientId?.let { lobby.slotOf(it) }
            ArenaSelectPhase(
                slots = current.choices.mapIndexed { i, c -> ArenaSlot(i + 1, c.id, c.locked) },
                opponent = ownSlot?.let { current.choices[2 - it] }?.let { ArenaPick(it.id, it.locked) },
                outcome = current.outcome,
            )
        }

        is Stage.Loading -> LoadingPhase(
            LoadingTip(current.tip.id, current.tip.text),
            timing.loadingMinMs,
            Matchup(current.picks[0], current.picks[1]),
            current.arena,
        )

        is Stage.Fight -> FightPhase(current.arena)

        is Stage.Result -> {
            val loserSlot = 3 - current.winnerSlot
            val loser = data.character(current.picks[loserSlot - 1])
            val funnel = data.globals.funnel
            ResultPhase(
                winnerSlot = current.winnerSlot,
                fighters = mapOf("1" to FighterRef(current.picks[0]), "2" to FighterRef(current.picks[1])),
                loser = Loser(loserSlot, loser.id, loser.defeat),
                rounds = current.rounds,
                untilMs = current.untilEpoch,
                // The code goes to the winner's phone and nowhere else.
                funnel = Funnel(funnel.url, funnel.label, current.code.takeIf { clientId == current.winnerClientId }),
                arenaId = current.arena,
            )
        }
    }
}
