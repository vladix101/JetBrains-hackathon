package com.mergeconflict

import com.mergeconflict.app.GameActor
import com.mergeconflict.app.GameState
import com.mergeconflict.app.RewardCodes
import com.mergeconflict.config.AppConfig
import com.mergeconflict.config.ConfigException
import com.mergeconflict.config.Lan
import com.mergeconflict.data.DataException
import com.mergeconflict.data.DataStore
import com.mergeconflict.net.MAX_FRAME_BYTES
import com.mergeconflict.net.gameRoutes
import com.mergeconflict.net.trailingSlashRedirect
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.Application
import io.ktor.server.application.ApplicationCallPipeline
import io.ktor.server.application.ApplicationStopping
import io.ktor.server.application.ServerReady
import io.ktor.server.application.call
import io.ktor.server.application.install
import io.ktor.server.engine.embeddedServer
import io.ktor.server.netty.Netty
import io.ktor.server.plugins.calllogging.CallLogging
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.plugins.cors.routing.CORS
import io.ktor.server.plugins.statuspages.StatusPages
import io.ktor.server.request.path
import io.ktor.server.request.queryString
import io.ktor.server.response.respond
import io.ktor.server.response.respondRedirect
import io.ktor.server.routing.routing
import io.ktor.server.websocket.WebSockets
import io.ktor.server.websocket.pingPeriod
import io.ktor.server.websocket.timeout
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import org.slf4j.event.Level
import kotlin.io.path.Path
import kotlin.system.exitProcess
import kotlin.time.Duration.Companion.seconds

private val log by lazy { LoggerFactory.getLogger("com.mergeconflict.Application") }

fun Application.mergeConflict(config: AppConfig, data: DataStore, rewards: RewardCodes) {
    val state = GameState(data::get, rewards = rewards, dev = config.dev, winnerStays = config.winnerStays)
    val actor = GameActor(state)
    actor.start(this)
    monitor.subscribe(ApplicationStopping) { actor.stop() }

    install(WebSockets) {
        // Short, so a phone that vanished is noticed before it is given a slot.
        pingPeriod = 5.seconds
        timeout = 10.seconds
        maxFrameSize = MAX_FRAME_BYTES
    }
    install(ContentNegotiation) {
        json(Json { encodeDefaults = true })
    }
    install(StatusPages) {
        exception<Throwable> { call, cause ->
            log.error("Request failed: {}", call.request.path(), cause)
            call.respond(HttpStatusCode.InternalServerError)
        }
    }
    install(CallLogging) {
        level = if (config.dev) Level.INFO else Level.DEBUG
    }
    if (config.dev) {
        install(CORS) {
            anyHost()
            allowHeader(HttpHeaders.ContentType)
        }
    }
    intercept(ApplicationCallPipeline.Plugins) {
        trailingSlashRedirect(call.request.path(), call.request.queryString())?.let {
            call.respondRedirect(it)
            finish()
        }
    }

    // Looked up once: enumerating network interfaces on every request is wasteful.
    val lanBaseUrl = Lan.baseUrl(config)
    routing {
        gameRoutes(actor, data::get, { lanBaseUrl }, config.dev)
    }
}

private fun fail(message: String?): Nothing {
    System.err.println("ERROR: $message")
    exitProcess(1)
}

fun main(args: Array<String>) {
    val config = try {
        AppConfig.parse(args, System.getenv())
    } catch (e: ConfigException) {
        fail(e.message)
    }
    if (config.dev) System.setProperty("mergeconflict.logLevel", "DEBUG")
    val data = try {
        DataStore(config.dataDir, reloadable = config.dev)
    } catch (e: DataException) {
        fail(e.message)
    }
    val rewards = RewardCodes(config.rewardCodesFile, Path("issued-codes.log"))

    val server = embeddedServer(Netty, port = config.port, host = config.bind) {
        mergeConflict(config, data, rewards)
    }
    server.monitor.subscribe(ServerReady) {
        val base = Lan.baseUrl(config)
        val local = "http://localhost:${config.port}"
        log.info("Listening on {}:{}{}", config.bind, config.port, if (config.dev) " (dev mode)" else "")
        log.info("LAN IPv4 addresses: {}", Lan.addresses().ifEmpty { listOf("none found") }.joinToString())
        log.info("Big screen:  {}/display/", local)
        log.info("Player 1:    {}/play/?slot=1", base)
        log.info("Config:      {}/api/config", local)
    }
    server.start(wait = true)
}
