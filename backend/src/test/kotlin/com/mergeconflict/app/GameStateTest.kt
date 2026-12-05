package com.mergeconflict.app

import com.mergeconflict.data.ArenaId
import com.mergeconflict.data.CharacterId
import com.mergeconflict.game.Snapshot
import com.mergeconflict.net.ArenaSelectPhase
import com.mergeconflict.net.ControllerMessage
import com.mergeconflict.net.DisplayMessage
import com.mergeconflict.net.ErrorMessage
import com.mergeconflict.net.FightPhase
import com.mergeconflict.net.HapticMessage
import com.mergeconflict.net.HudMessage
import com.mergeconflict.net.LobbyPhase
import com.mergeconflict.net.Phase
import com.mergeconflict.net.PhaseMessage
import com.mergeconflict.net.ResultPhase
import com.mergeconflict.net.SelectPhase
import com.mergeconflict.net.ServerMessage
import com.mergeconflict.net.YouMessage
import com.mergeconflict.net.YouStatus
import com.mergeconflict.testData
import kotlinx.serialization.json.JsonPrimitive
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Path
import kotlin.io.path.readText
import kotlin.io.path.writeText
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

private class ManualClock : Clock {
    var now = 1_000L
    override fun nowMs() = now
    override fun epochMs() = 1_000_000L + now
}

private class FakePort(override val id: Long) : ClientPort {
    val messages = mutableListOf<ServerMessage>()
    val huds = mutableListOf<HudMessage>()
    var snapshot: Snapshot? = null
    var closed: String? = null

    override fun send(message: ServerMessage) {
        messages += message
    }

    override fun sendSnapshot(snapshot: Snapshot) {
        this.snapshot = snapshot
    }

    override fun sendHud(hud: HudMessage) {
        huds += hud
    }

    override fun close(reason: String) {
        closed = reason
    }

    val you get() = messages.filterIsInstance<YouMessage>().last()
    val phase get() = messages.filterIsInstance<PhaseMessage>().last()
}

class GameStateTest {
    @TempDir
    lateinit var dir: Path

    private val clock = ManualClock()
    private val timing = testData.globals.timing
    private var nextId = 0L
    private var winnerStays = false
    private var codes: Path? = null

    private val state by lazy {
        GameState(
            { testData }, clock, RewardCodes(codes, dir.resolve("issued-codes.log")),
            winnerStays = winnerStays, random = Random(7),
        )
    }
    private val display by lazy {
        FakePort(++nextId).also {
            state.connectDisplay(it)
            state.onDisplay(it.id, DisplayMessage.Hello(1, "display"))
        }
    }

    private fun join(clientId: String, slot: Int? = null): FakePort {
        display
        val port = FakePort(++nextId)
        state.connectController(port)
        state.onController(port.id, ControllerMessage.Hello(1, clientId, slot))
        return port
    }

    private fun FakePort.say(message: ControllerMessage) = state.onController(id, message)

    private fun pass(ms: Long) {
        clock.now += ms
        state.update()
    }

    private fun startSelect(): Pair<FakePort, FakePort> {
        val a = join("a", 1)
        val b = join("b", 2)
        pass(timing.lobbyBannerMs)
        assertEquals(Phase.CHARACTER_SELECT, display.phase.phase)
        return a to b
    }

    private fun FakePort.pick(id: CharacterId) {
        say(ControllerMessage.Select(id))
        say(ControllerMessage.Lock(true))
    }

    private fun FakePort.pickArena(id: ArenaId) {
        say(ControllerMessage.SelectArena(id))
        say(ControllerMessage.Lock(true))
    }

    private fun startArenaSelect(p2: CharacterId = CharacterId.INTELLIJ): Pair<FakePort, FakePort> {
        val (a, b) = startSelect()
        a.pick(CharacterId.CLION)
        b.pick(p2)
        pass(timing.versusMs)
        assertEquals(Phase.ARENA_SELECT, display.phase.phase)
        return a to b
    }

    private fun startFight(p2: CharacterId = CharacterId.INTELLIJ): Pair<FakePort, FakePort> {
        val (a, b) = startArenaSelect(p2)
        a.pickArena(ArenaId.CITY)
        b.pickArena(ArenaId.CITY)
        pass(timing.afterLockMs)
        assertEquals(Phase.LOADING, display.phase.phase)
        pass(timing.loadingMinMs)
        assertEquals(Phase.FIGHT, display.phase.phase)
        return a to b
    }

    private fun ticks(n: Int) = repeat(n) { state.tick() }

    @Test
    fun `slots are claimed, others queue in order`() {
        val a = join("a", 1)
        assertEquals(YouMessage(YouStatus.SLOT, slot = 1), a.you)
        val b = join("b", 2)
        val c = join("c", 1)
        val d = join("d")
        assertEquals(2, b.you.slot)
        assertEquals(YouMessage(YouStatus.QUEUED, queuePos = 1, reason = "slot_taken"), c.you)
        assertEquals(2, d.you.queuePos)
        val lobby = display.phase as LobbyPhase
        assertEquals(2, lobby.queueLength)
        assertEquals("LETS_FIGHT", lobby.banner)
    }

    @Test
    fun `someone without a slot number takes a free slot`() {
        val a = join("a")
        assertEquals(1, a.you.slot)
        assertTrue(a.messages.none { it is HapticMessage })
    }

    @Test
    fun `the queue is limited`() {
        join("a", 1)
        join("b", 2)
        repeat(MAX_QUEUE) { join("q$it") }
        val extra = join("extra")
        assertEquals("queue_full", extra.messages.filterIsInstance<ErrorMessage>().single().code)
        assertEquals(YouStatus.IDLE, extra.you.status)
    }

    @Test
    fun `a player who never locks in is kicked from the slot`() {
        val a = join("a", 1)
        pass(timing.idleKickMs - 1)
        assertEquals(YouStatus.SLOT, a.you.status)
        pass(1)
        assertEquals(YouMessage(YouStatus.IDLE, reason = "idle_timeout"), a.you)
        assertEquals(1, join("b", 1).you.slot)
    }

    @Test
    fun `a promoted phone has to answer`() {
        val a = join("a", 1)
        join("b", 2)
        val c = join("c")
        val d = join("d")
        a.say(ControllerMessage.Leave)
        assertEquals(1, c.you.slot)
        assertTrue(c.messages.filterIsInstance<HapticMessage>().isNotEmpty())
        assertEquals(1, d.you.queuePos)
        pass(timing.queueConfirmMs)
        assertEquals("idle_timeout", c.you.reason)
        assertEquals(1, d.you.slot)
    }

    @Test
    fun `a heartbeat does not answer for a promoted player`() {
        val a = join("a", 1)
        join("b", 2)
        val c = join("c")
        a.say(ControllerMessage.Leave)
        c.say(ControllerMessage.Ping(JsonPrimitive(1), auto = true))
        pass(timing.queueConfirmMs)
        assertEquals("idle_timeout", c.you.reason)
    }

    @Test
    fun `reconnecting within the grace period restores the slot`() {
        val a = join("a", 1)
        state.disconnect(a.id)
        pass(timing.reconnectGraceMs - 1)
        val again = join("a", 1)
        pass(timing.reconnectGraceMs)
        assertEquals(1, again.you.slot)
    }

    @Test
    fun `after the grace period the slot goes to the queue`() {
        val a = join("a", 1)
        join("b", 2)
        val c = join("c")
        state.disconnect(a.id)
        pass(timing.reconnectGraceMs)
        assertEquals(1, c.you.slot)
    }

    @Test
    fun `a second connection with the same id replaces the first`() {
        val first = join("a", 1)
        val second = join("a", 1)
        assertEquals("replaced", first.closed)
        assertEquals(1, second.you.slot)
        state.disconnect(first.id)
        pass(timing.reconnectGraceMs)
        assertEquals(1, second.you.slot)
    }

    @Test
    fun `select shows the opponent only to controllers and allows unlocking`() {
        val (a, b) = startSelect()
        a.pick(CharacterId.CLION)
        assertEquals(true, (b.phase as SelectPhase).opponent?.locked)
        assertNull((display.phase as SelectPhase).opponent)

        a.say(ControllerMessage.Select(CharacterId.PYCHARM))
        assertEquals(CharacterId.CLION, (display.phase as SelectPhase).slots[0].characterId)
        a.say(ControllerMessage.Lock(false))
        a.say(ControllerMessage.Select(CharacterId.PYCHARM))
        assertEquals(CharacterId.PYCHARM, (display.phase as SelectPhase).slots[0].characterId)
    }

    @Test
    fun `character select never picks for a player`() {
        val (a, b) = startSelect()
        a.pick(CharacterId.CLION)
        pass(timing.selectIdleKickMs - 1)
        val select = display.phase as SelectPhase
        assertEquals(listOf(true, false), select.slots.map { it.locked })
        assertNull(select.slots[1].characterId)

        b.pick(CharacterId.PYCHARM)
        pass(timing.versusMs)
        assertEquals(Phase.ARENA_SELECT, display.phase.phase)
    }

    @Test
    fun `both characters stay revealed before arena select`() {
        val (a, b) = startSelect()
        a.pick(CharacterId.CLION)
        b.pick(CharacterId.PYCHARM)
        // Locked is final once both are in.
        a.say(ControllerMessage.Lock(false))
        pass(timing.versusMs - 1)
        val select = display.phase as SelectPhase
        assertEquals(listOf(CharacterId.CLION, CharacterId.PYCHARM), select.slots.map { it.characterId })
        assertEquals(listOf(true, true), select.slots.map { it.locked })
        pass(1)
        assertEquals(Phase.ARENA_SELECT, display.phase.phase)
    }

    @Test
    fun `agreeing on an arena plays on it`() {
        val (a, b) = startArenaSelect()
        a.pickArena(ArenaId.TERMINAL)
        assertNull((display.phase as ArenaSelectPhase).outcome)
        assertEquals(ArenaId.TERMINAL, (b.phase as ArenaSelectPhase).opponent?.arenaId)
        b.pickArena(ArenaId.TERMINAL)
        val outcome = (display.phase as ArenaSelectPhase).outcome!!
        assertEquals(ArenaId.TERMINAL, outcome.arenaId)
        assertEquals(false, outcome.shuffled)

        pass(timing.afterLockMs)
        pass(timing.loadingMinMs)
        assertEquals(ArenaId.TERMINAL, (display.phase as FightPhase).arenaId)
    }

    @Test
    fun `different arenas are shuffled between the two choices`() {
        val (a, b) = startArenaSelect()
        a.pickArena(ArenaId.CITY)
        b.pickArena(ArenaId.TERMINAL)
        val outcome = (display.phase as ArenaSelectPhase).outcome!!
        assertTrue(outcome.shuffled)
        assertEquals(timing.arenaShuffleMs, outcome.ms)
        // Locked is final once both are in.
        a.say(ControllerMessage.Lock(false))
        assertEquals(outcome, (display.phase as ArenaSelectPhase).outcome)

        pass(timing.arenaShuffleMs - 1)
        assertEquals(Phase.ARENA_SELECT, display.phase.phase)
        pass(1)
        assertEquals(Phase.LOADING, display.phase.phase)
        pass(timing.loadingMinMs)
        assertEquals(outcome.arenaId, (display.phase as FightPhase).arenaId)
    }

    @Test
    fun `a player who does nothing during arena select is removed`() {
        val (a, b) = startArenaSelect()
        a.pickArena(ArenaId.CITY)
        // A leftover lock from character select must not count as an arena choice.
        b.say(ControllerMessage.Lock(true))
        pass(timing.selectIdleKickMs)
        assertEquals(YouStatus.SLOT, a.you.status)
        assertEquals(YouMessage(YouStatus.IDLE, reason = "idle_timeout"), b.you)
        assertEquals(Phase.LOBBY, display.phase.phase)
    }

    @Test
    fun `a player who does nothing during select is removed and the queue moves up`() {
        val (a, b) = startSelect()
        val c = join("c")
        a.pick(CharacterId.CLION)
        pass(timing.selectIdleKickMs)
        assertEquals(YouMessage(YouStatus.IDLE, reason = "idle_timeout"), b.you)
        assertEquals(Phase.LOBBY, display.phase.phase)
        assertEquals(1, a.you.slot)
        assertEquals(2, c.you.slot)
    }

    @Test
    fun `choosing restarts the select idle timer`() {
        val (a, b) = startSelect()
        pass(timing.selectIdleKickMs - 1)
        a.say(ControllerMessage.Select(CharacterId.CLION))
        // A lock without a character is ignored and must not stop the timer.
        b.say(ControllerMessage.Lock(true))
        pass(1)
        assertEquals(YouStatus.SLOT, a.you.status)
        assertEquals(YouStatus.IDLE, b.you.status)
    }

    @Test
    fun `losing a player during select returns to the lobby`() {
        val (a, b) = startSelect()
        val c = join("c")
        a.say(ControllerMessage.Leave)
        assertEquals(Phase.LOBBY, display.phase.phase)
        assertEquals(2, b.you.slot)
        assertEquals(1, c.you.slot)
    }

    @Test
    fun `inputs move the fighter and stale sequence numbers are ignored`() {
        val (a, _) = startFight()
        ticks(testData.globals.match.introFrames)
        a.say(ControllerMessage.Input(5, 2))
        a.say(ControllerMessage.Input(4, 0))
        ticks(5)
        assertTrue(display.snapshot!!.f[0].x > 560)
        assertTrue(a.huds.isNotEmpty())
    }

    @Test
    fun `a disconnect pauses the fight and then forfeits`() {
        codes = dir.resolve("codes.txt").also { it.writeText("CODE-1\nCODE-2\n") }
        val (a, b) = startFight()
        ticks(10)
        val tick = display.snapshot!!.tick
        state.disconnect(a.id)
        assertTrue(!state.simulating)
        ticks(10)
        assertEquals(tick, display.snapshot!!.tick)

        pass(timing.reconnectGraceMs)
        val result = b.phase as ResultPhase
        assertEquals(2, result.winnerSlot)
        assertEquals("forfeit", b.you.reason)
        assertEquals("CODE-1", result.funnel.code)
        assertNull((display.phase as ResultPhase).funnel.code)
        assertTrue(dir.resolve("issued-codes.log").readText().contains("b\tCODE-1"))
        assertEquals(1, state.statsView().matches)
        assertEquals(1, state.statsView().wins["intellij"])
        assertEquals(1, state.statsView().picks["clion"])
    }

    @Test
    fun `reconnecting resumes a paused fight and resends phase and hud`() {
        val (a, _) = startFight()
        ticks(10)
        state.disconnect(a.id)
        val again = join("a")
        assertEquals(1, again.you.slot)
        assertEquals(Phase.FIGHT, again.phase.phase)
        assertNotNull(again.huds.lastOrNull())
        assertTrue(state.simulating)
    }

    @Test
    fun `after the result both slots are released and the queue moves up`() {
        val (a, b) = startFight()
        val c = join("c")
        a.say(ControllerMessage.Leave)
        assertEquals(Phase.RESULT, display.phase.phase)

        b.say(ControllerMessage.Queue)
        assertEquals(2, b.you.queuePos)
        pass(timing.resultMinMs)
        assertEquals(Phase.LOBBY, display.phase.phase)
        assertEquals(1, c.you.slot)
        assertEquals(2, b.you.slot)
        assertEquals(YouStatus.IDLE, a.you.status)
    }

    @Test
    fun `with winner stays the winner keeps the slot`() {
        winnerStays = true
        val (a, b) = startFight()
        val c = join("c")
        a.say(ControllerMessage.Leave)
        pass(timing.resultMinMs)
        assertEquals(2, b.you.slot)
        assertEquals(1, c.you.slot)
    }

    @Test
    fun `a fight played to the end shows the loser's defeat`() {
        val (a, _) = startFight(p2 = CharacterId.CLION)
        var seq = 0L
        var guard = 0
        while (display.phase.phase == Phase.FIGHT && guard++ < 20_000) {
            // Punch once, then walk up again.
            val bits = if (guard % 40 == 0) 8 else 2
            a.say(ControllerMessage.Input(++seq, bits))
            state.tick()
        }
        val result = display.phase as ResultPhase
        assertEquals(1, result.winnerSlot)
        assertEquals(listOf(2, 0), result.rounds)
        assertEquals("Segmentation fault (core dumped)", result.loser.defeat.error)
    }

    @Test
    fun `issued codes are not handed out again`() {
        val file = dir.resolve("codes.txt").also { it.writeText("ONE\nTWO\n") }
        val log = dir.resolve("log")
        assertEquals("ONE", RewardCodes(file, log).issue("a"))
        val restarted = RewardCodes(file, log)
        assertEquals("TWO", restarted.issue("b"))
        assertNull(restarted.issue("c"))
    }
}
