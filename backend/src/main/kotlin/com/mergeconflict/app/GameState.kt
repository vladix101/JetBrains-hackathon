package com.mergeconflict.app

import com.mergeconflict.data.GameData
import com.mergeconflict.game.Match
import com.mergeconflict.net.ControllerMessage
import com.mergeconflict.net.DisplayMessage
import com.mergeconflict.net.ErrorMessage
import com.mergeconflict.net.HapticMessage
import com.mergeconflict.net.HudMessage
import com.mergeconflict.net.PROTOCOL_VERSION
import com.mergeconflict.net.Phase
import com.mergeconflict.net.PhaseMessage
import com.mergeconflict.net.PongMessage
import com.mergeconflict.net.YouMessage
import com.mergeconflict.net.YouStatus
import org.slf4j.LoggerFactory
import kotlin.random.Random

private const val MAX_CLIENT_ID_LENGTH = 100

/**
 * All mutable server state and the routing of client messages to it. Not thread safe on purpose:
 * [GameActor] is its only caller. Every change ends in [update], which tells clients what is new.
 */
class GameState(
    dataSource: () -> GameData,
    private val clock: Clock = Clock.System,
    rewards: RewardCodes,
    private val dev: Boolean = false,
    winnerStays: Boolean = false,
    random: Random = Random.Default,
) : Audience {
    private val log = LoggerFactory.getLogger(GameState::class.java)

    private class Controller(val port: ClientPort) {
        var clientId: String? = null
        var lastSeq = Long.MIN_VALUE
        var lastYou: YouMessage? = null
        var lastPhase: PhaseMessage? = null
    }

    private class Display(val port: ClientPort) {
        var greeted = false
        var lastPhase: PhaseMessage? = null
    }

    private val controllers = LinkedHashMap<Long, Controller>()
    private val displays = LinkedHashMap<Long, Display>()
    private val byClientId = HashMap<String, Controller>()
    private val reasons = HashMap<String, String>()

    private val lobby = Lobby()
    private val stats = Stats(clock)
    private val flow = Flow(dataSource, lobby, this, clock, rewards, stats, winnerStays, random)

    val simulating get() = flow.simulating
    val tickHz get() = flow.data.globals.tickHz
    fun nextDeadline() = flow.nextDeadline()
    fun statsView() = stats.view()

    // ---- connections ----

    fun connectController(port: ClientPort) {
        controllers[port.id] = Controller(port)
    }

    fun connectDisplay(port: ClientPort) {
        displays[port.id] = Display(port)
    }

    fun disconnect(portId: Long) {
        displays.remove(portId)
        val controller = controllers.remove(portId) ?: return
        val clientId = controller.clientId ?: return
        // A newer connection of the same person may already have replaced this one.
        if (byClientId[clientId] !== controller) return
        byClientId.remove(clientId)
        log.info("Phone {} disconnected ({})", shortId(clientId), place(clientId))
        releaseInput(clientId)
        lobby.disconnect(clientId, clock.nowMs(), flow.timing)
        update()
    }

    /** Enough of the clientId to tell phones apart in the log. */
    private fun shortId(clientId: String) = clientId.take(8)

    private fun place(clientId: String) = lobby.slotOf(clientId)?.let { "player $it" }
        ?: lobby.queuePosition(clientId)?.let { "#$it in line" }
        ?: "idle"

    private fun releaseInput(clientId: String) {
        lobby.slotOf(clientId)?.let { flow.input(it, 0) }
    }

    // ---- messages ----

    fun onController(portId: Long, message: ControllerMessage) {
        val controller = controllers[portId] ?: return
        if (message is ControllerMessage.Hello) {
            hello(controller, message)
        } else {
            // Nothing but hello is accepted from a stranger.
            val clientId = controller.clientId ?: return
            // A heartbeat only shows that the page is open, not that anyone is looking at it.
            if (message !is ControllerMessage.Ping || !message.auto) lobby.confirm(clientId)
            handle(controller, clientId, message)
        }
        update()
    }

    private fun handle(controller: Controller, clientId: String, message: ControllerMessage) {
        when (message) {
            is ControllerMessage.Select -> flow.select(clientId, message.characterId)
            is ControllerMessage.SelectArena -> flow.selectArena(clientId, message.arenaId)
            is ControllerMessage.Lock -> flow.lock(clientId, message.locked)

            is ControllerMessage.Input -> {
                if (message.seq < controller.lastSeq) return
                controller.lastSeq = message.seq
                lobby.slotOf(clientId)?.let { flow.input(it, message.bits) }
            }

            ControllerMessage.Queue -> {
                when (flow.requestQueue(clientId)) {
                    JoinResult.QUEUE_FULL -> queueFull(controller)
                    JoinResult.QUEUED -> {
                        reasons.remove(clientId)
                        flow.seatNewcomer(clientId)
                    }

                    else -> Unit
                }
            }

            ControllerMessage.Leave -> {
                releaseInput(clientId)
                flow.leave(clientId)
            }

            is ControllerMessage.Ping -> controller.port.send(PongMessage(message.ts))
            is ControllerMessage.Hello -> Unit
        }
    }

    private fun hello(controller: Controller, hello: ControllerMessage.Hello) {
        if (controller.clientId != null) return
        if (hello.v != PROTOCOL_VERSION) {
            reject(controller.port, "protocol_version", "Reload the page: this server speaks version $PROTOCOL_VERSION.")
            return
        }
        val clientId = hello.clientId
        if (clientId.isBlank() || clientId.length > MAX_CLIENT_ID_LENGTH || hello.slot !in listOf(null, 1, 2)) {
            reject(controller.port, "bad_message", "Invalid hello.")
            return
        }

        byClientId[clientId]?.let { previous ->
            log.info("Phone {} opened a new connection, closing the old one", shortId(clientId))
            controllers.remove(previous.port.id)
            reject(previous.port, "replaced", "Opened somewhere else.")
            releaseInput(clientId)
        }
        controller.clientId = clientId
        byClientId[clientId] = controller

        val result = lobby.join(
            clientId, hello.slot, flow.phase == Phase.LOBBY, clock.nowMs(), flow.timing,
        )
        when (result) {
            JoinResult.QUEUE_FULL -> queueFull(controller)
            JoinResult.QUEUED -> {
                reasons.remove(clientId)
                if (hello.slot != null && lobby.occupant(hello.slot) != null) reasons[clientId] = "slot_taken"
                flow.seatNewcomer(clientId)
            }

            JoinResult.SLOT -> reasons.remove(clientId)
            JoinResult.REATTACHED -> lobby.confirm(clientId)
        }
    }

    private fun queueFull(controller: Controller) {
        controller.port.send(ErrorMessage("queue_full", "The line is full, try again in a few minutes."))
    }

    private fun reject(port: ClientPort, code: String, text: String) {
        port.send(ErrorMessage(code, text))
        port.close(code)
    }

    fun onDisplay(portId: Long, message: DisplayMessage) {
        val display = displays[portId] ?: return
        when (message) {
            is DisplayMessage.Hello -> {
                if (message.v != PROTOCOL_VERSION) {
                    reject(display.port, "protocol_version", "Reload the page.")
                    return
                }
                display.greeted = true
                display.lastPhase = null
                update()
            }

            is DisplayMessage.DevInput -> if (dev && message.slot in 1..2) flow.input(message.slot, message.bits)
            is DisplayMessage.Ping -> display.port.send(PongMessage(message.ts))
        }
    }

    // ---- time ----

    /** Run due timers and fill free slots, then send `you` and `phase` where they changed. */
    fun update() {
        flow.update()
        publish()
    }

    /** One simulation tick. */
    fun tick() {
        val before = flow.phase
        flow.tick()
        if (flow.phase != before) publish()
    }

    // ---- output ----

    override fun haptic(clientId: String, message: HapticMessage) {
        byClientId[clientId]?.port?.send(message)
    }

    override fun hud(clientId: String, hud: HudMessage) {
        byClientId[clientId]?.port?.sendHud(hud)
    }

    override fun snapshot(match: Match) {
        val snapshot = match.snapshot()
        displays.values.filter { it.greeted }.forEach { it.port.sendSnapshot(snapshot) }
    }

    override fun reason(clientId: String, reason: String?) {
        if (reason == null) reasons.remove(clientId) else reasons[clientId] = reason
    }

    private fun youFor(clientId: String): YouMessage {
        val reason = reasons[clientId]
        lobby.slotOf(clientId)?.let { return YouMessage(YouStatus.SLOT, slot = it, reason = reason) }
        lobby.queuePosition(clientId)?.let { return YouMessage(YouStatus.QUEUED, queuePos = it, reason = reason) }
        return YouMessage(YouStatus.IDLE, reason = reason)
    }

    /** Send `you` and `phase` to whoever has not seen the current version. */
    private fun publish() {
        for ((clientId, controller) in byClientId) {
            val you = youFor(clientId)
            if (you != controller.lastYou) {
                controller.lastYou = you
                controller.port.send(you)
            }
            val phase = flow.phaseMessage(clientId)
            if (phase != controller.lastPhase) {
                controller.lastPhase = phase
                controller.port.send(phase)
                // A (re)connected phone also needs its HUD without waiting for the next change.
                flow.hudFor(clientId)?.let { controller.port.sendHud(it) }
            }
        }
        val phase = flow.phaseMessage(null)
        for (display in displays.values) {
            if (!display.greeted || phase == display.lastPhase) continue
            display.lastPhase = phase
            display.port.send(phase)
            flow.match?.let { display.port.sendSnapshot(it.snapshot().copy(ev = emptyList())) }
        }
        forgetOldReasons()
    }

    private fun forgetOldReasons() {
        if (reasons.size > 200) {
            reasons.keys.retainAll { it in byClientId }
        }
    }
}
