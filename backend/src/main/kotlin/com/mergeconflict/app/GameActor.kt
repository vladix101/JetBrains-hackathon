@file:OptIn(ExperimentalCoroutinesApi::class)

package com.mergeconflict.app

import com.mergeconflict.net.ControllerMessage
import com.mergeconflict.net.DisplayMessage
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.selects.onTimeout
import kotlinx.coroutines.selects.select
import org.slf4j.LoggerFactory
import java.util.concurrent.Executors

private const val MAX_STEPS_PER_WAKEUP = 5

sealed interface ActorMsg {
    data class ControllerConnected(val port: ClientPort) : ActorMsg
    data class DisplayConnected(val port: ClientPort) : ActorMsg
    data class Disconnected(val portId: Long) : ActorMsg
    data class FromController(val portId: Long, val message: ControllerMessage) : ActorMsg
    data class FromDisplay(val portId: Long, val message: DisplayMessage) : ActorMsg
    data class StatsRequest(val reply: CompletableDeferred<StatsView>) : ActorMsg
}

/** The single coroutine that owns [GameState] and runs the fixed-timestep game loop (Section 6.3). */
class GameActor(private val state: GameState, private val clock: Clock = Clock.System) {
    private val log = LoggerFactory.getLogger(GameActor::class.java)
    private val inbox = Channel<ActorMsg>(Channel.UNLIMITED)
    private val dispatcher = Executors.newSingleThreadExecutor { task ->
        Thread(task, "game-actor").apply { isDaemon = true }
    }.asCoroutineDispatcher()
    private var job: Job? = null

    fun post(message: ActorMsg) {
        inbox.trySend(message)
    }

    suspend fun stats(): StatsView {
        val reply = CompletableDeferred<StatsView>()
        post(ActorMsg.StatsRequest(reply))
        return reply.await()
    }

    fun start(scope: CoroutineScope) {
        job = scope.launch(dispatcher) { run() }
    }

    fun stop() {
        job?.cancel()
        dispatcher.close()
    }

    private suspend fun CoroutineScope.run() {
        var last = System.nanoTime()
        var accumulator = 0L
        while (isActive) {
            if (state.simulating) {
                while (true) handle(inbox.tryReceive().getOrNull() ?: break)
                if (timerDue()) guarded { state.update() }

                val tickNs = 1_000_000_000L / state.tickHz
                val now = System.nanoTime()
                accumulator += now - last
                last = now
                var steps = 0
                while (accumulator >= tickNs && steps < MAX_STEPS_PER_WAKEUP && state.simulating) {
                    guarded { state.tick() }
                    accumulator -= tickNs
                    steps++
                }
                if (accumulator >= tickNs && state.simulating) {
                    log.warn("Game loop fell behind, dropping {} ticks", accumulator / tickNs)
                    accumulator %= tickNs
                }
                delay(1)
            } else {
                idle()
                last = System.nanoTime()
                accumulator = 0
            }
        }
    }

    private fun timerDue() = state.nextDeadline()?.let { it <= clock.nowMs() } == true

    /** Outside of the fight: sleep until a message arrives or the next timer is due. */
    private suspend fun idle() {
        val wait = state.nextDeadline()?.let { (it - clock.nowMs()).coerceAtLeast(1) }
        val message = select<ActorMsg?> {
            inbox.onReceive { it }
            if (wait != null) onTimeout(wait) { null }
        }
        if (message != null) handle(message)
        if (timerDue()) guarded { state.update() }
    }

    private fun handle(message: ActorMsg) = guarded {
        when (message) {
            is ActorMsg.ControllerConnected -> state.connectController(message.port)
            is ActorMsg.DisplayConnected -> state.connectDisplay(message.port)
            is ActorMsg.Disconnected -> state.disconnect(message.portId)
            is ActorMsg.FromController -> state.onController(message.portId, message.message)
            is ActorMsg.FromDisplay -> state.onDisplay(message.portId, message.message)
            is ActorMsg.StatsRequest -> message.reply.complete(state.statsView())
        }
    }

    /** One bad message or tick must never end the loop. */
    private inline fun guarded(block: () -> Unit) {
        try {
            block()
        } catch (e: Exception) {
            log.error("Error in game loop", e)
        }
    }
}
