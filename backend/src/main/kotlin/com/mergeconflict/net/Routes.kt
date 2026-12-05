package com.mergeconflict.net

import com.mergeconflict.app.ActorMsg
import com.mergeconflict.app.GameActor
import com.mergeconflict.data.GameData
import io.ktor.http.ContentType
import io.ktor.server.http.content.staticResources
import io.ktor.server.response.respond
import io.ktor.server.response.respondRedirect
import io.ktor.server.response.respondText
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.websocket.DefaultWebSocketServerSession
import io.ktor.server.websocket.webSocket
import io.ktor.websocket.CloseReason
import io.ktor.websocket.Frame
import io.ktor.websocket.FrameTooBigException
import io.ktor.websocket.close
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import org.slf4j.LoggerFactory
import java.util.concurrent.atomic.AtomicLong

private val log = LoggerFactory.getLogger("com.mergeconflict.net.Routes")
private val connectionIds = AtomicLong()

@Serializable
data class ConfigView(val protocol: Int, val lanBaseUrl: String, val dev: Boolean, val tickHz: Int)

/** Section 3.1. */
fun Route.gameRoutes(actor: GameActor, data: () -> GameData, lanBaseUrl: () -> String, dev: Boolean) {
    get("/") { call.respondRedirect("/display/") }

    webApp("display")
    webApp("play")

    get("/api/config") {
        call.respond(ConfigView(PROTOCOL_VERSION, lanBaseUrl(), dev, data().globals.tickHz))
    }
    get("/api/characters") { call.respondText(data().charactersJson, ContentType.Application.Json) }
    get("/api/tips") { call.respondText(data().tipsJson, ContentType.Application.Json) }
    get("/api/stats") { call.respond(actor.stats()) }

    webSocket("/ws/controller") {
        serve(
            actor,
            connected = { ActorMsg.ControllerConnected(it) },
            decode = { id, text -> ActorMsg.FromController(id, wireJson.decodeFromString<ControllerMessage>(text)) },
        )
    }
    webSocket("/ws/display") {
        serve(
            actor,
            connected = { ActorMsg.DisplayConnected(it) },
            decode = { id, text -> ActorMsg.FromDisplay(id, wireJson.decodeFromString<DisplayMessage>(text)) },
        )
    }
}

/** `/play` must redirect to `/play/` (query kept); returns null for every other path. */
fun trailingSlashRedirect(path: String, query: String): String? =
    if (path == "/play" || path == "/display") "$path/" + (if (query.isEmpty()) "" else "?$query") else null

/** The built web app, or a placeholder page while there is no build output. */
private fun Route.webApp(name: String) {
    val loader = checkNotNull(Thread.currentThread().contextClassLoader)
    if (loader.getResource("static/$name/index.html") != null) {
        staticResources("/$name", "static/$name")
    } else {
        val page = checkNotNull(loader.getResource("placeholder/$name.html")).readText()
        get("/$name/") { call.respondText(page, ContentType.Text.Html) }
    }
}

private suspend fun DefaultWebSocketServerSession.serve(
    actor: GameActor,
    connected: (Connection) -> ActorMsg,
    decode: (Long, String) -> ActorMsg,
) {
    val connection = Connection(connectionIds.incrementAndGet(), this)
    val limiter = RateLimiter(MAX_MESSAGES_PER_SECOND)
    actor.post(connected(connection))
    val writer = launch { connection.writeLoop() }
    try {
        for (frame in incoming) {
            if (frame !is Frame.Text) continue
            if (frame.data.size > MAX_FRAME_BYTES) {
                close(CloseReason(CloseReason.Codes.TOO_BIG, "frame too big"))
                break
            }
            if (!limiter.allow()) continue
            val text = frame.data.decodeToString()
            val message = try {
                decode(connection.id, text)
            } catch (e: IllegalArgumentException) {
                // SerializationException included: log, drop, keep the socket.
                log.debug("Dropping malformed message from connection {}: {}", connection.id, e.message)
                continue
            }
            actor.post(message)
        }
    } catch (e: FrameTooBigException) {
        // Ktor has already closed the socket.
        log.debug("Connection {} sent an oversize frame: {}", connection.id, e.message)
    } finally {
        actor.post(ActorMsg.Disconnected(connection.id))
        writer.cancel()
    }
}
