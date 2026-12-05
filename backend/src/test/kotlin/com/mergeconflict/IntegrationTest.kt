package com.mergeconflict

import com.mergeconflict.app.RewardCodes
import com.mergeconflict.config.AppConfig
import com.mergeconflict.data.DataStore
import io.ktor.client.HttpClient
import io.ktor.client.plugins.websocket.DefaultClientWebSocketSession
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocketSession
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import io.ktor.websocket.Frame
import io.ktor.websocket.close
import io.ktor.websocket.readText
import io.ktor.websocket.send
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Path
import kotlin.io.path.readText
import kotlin.io.path.writeText
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals

private fun JsonObject.str(name: String) = get(name)?.jsonPrimitive?.content

class IntegrationTest {
    @TempDir
    lateinit var dir: Path

    /** The real data with short timings and fighters that go down quickly. */
    private fun quickData(): Path {
        val edits = mapOf(
            "lobbyBannerMs" to "100", "afterLockMs" to "50", "arenaShuffleMs" to "50", "versusMs" to "50", "loadingMinMs" to "50", "resultMinMs" to "700",
            "reconnectGraceMs" to "3000", "introFrames" to "3", "koFrames" to "3", "hp" to "60",
        )
        for (file in listOf("globals.json", "characters.json", "tips.json")) {
            var text = repoRoot.resolve("data/$file").readText()
            for ((key, value) in edits) text = text.replace(Regex("\"$key\": *[0-9.]+"), "\"$key\": $value")
            text = text.replace("\"spawnX\": [560, 1360]", "\"spawnX\": [800, 960]")
            dir.resolve(file).writeText(text)
        }
        return dir
    }

    private fun server(block: suspend ApplicationTestBuilder.(HttpClient) -> Unit) = testApplication {
        val data = DataStore(quickData(), reloadable = false)
        application { mergeConflict(AppConfig(), data, RewardCodes(null, dir.resolve("issued.log"))) }
        val client = createClient {
            install(WebSockets)
            followRedirects = false
        }
        startApplication()
        block(client)
    }

    private suspend fun DefaultClientWebSocketSession.next(): JsonObject {
        val frame = incoming.receive() as Frame.Text
        return Json.parseToJsonElement(frame.readText()).jsonObject
    }

    private suspend fun DefaultClientWebSocketSession.await(
        timeoutMs: Long = 10_000,
        match: (JsonObject) -> Boolean,
    ): JsonObject =
        withTimeout(timeoutMs) {
            var message = next()
            while (!match(message)) message = next()
            message
        }

    private suspend fun DefaultClientWebSocketSession.awaitPhase(phase: String, timeoutMs: Long = 10_000) =
        await(timeoutMs) { it.str("t") == "phase" && it.str("phase") == phase }

    private suspend fun DefaultClientWebSocketSession.awaitYou(status: String) =
        await { it.str("t") == "you" && it.str("status") == status }

    private suspend fun HttpClient.controller(clientId: String, slot: Int?) =
        webSocketSession("/ws/controller").also {
            it.send("""{"t":"hello","v":1,"clientId":"$clientId","slot":$slot}""")
        }

    @Test
    fun `http endpoints`() = server { client ->
        assertEquals("/display/", client.get("/").headers[HttpHeaders.Location])
        assertEquals("/play/?slot=1", client.get("/play?slot=1").headers[HttpHeaders.Location])
        for (path in listOf("/display/", "/play/", "/play/?slot=2")) {
            val response = client.get(path)
            assertEquals(HttpStatusCode.OK, response.status, path)
            assertContains(response.bodyAsText(), "MERGE CONFLICT")
        }
        assertContains(client.get("/api/config").bodyAsText(), "\"protocol\":1")
        assertContains(client.get("/api/characters").bodyAsText(), "webstorm")
        assertContains(client.get("/api/tips").bodyAsText(), "ACP Agent Registry")
        assertContains(client.get("/api/stats").bodyAsText(), "\"matches\":0")
    }

    @Test
    fun `a whole match from lobby to result`() = server { client ->
        val display = client.webSocketSession("/ws/display")
        display.send("""{"t":"hello","v":1,"role":"display"}""")
        display.awaitPhase("LOBBY")

        val a = client.controller("a", 1)
        assertEquals("1", a.awaitYou("SLOT").str("slot"))
        val b = client.controller("b", 2)
        b.awaitYou("SLOT")
        a.awaitPhase("CHARACTER_SELECT")
        // Controllers get frames we do not care about; keep their buffers empty.
        b.awaitPhase("CHARACTER_SELECT")

        // Malformed and unknown messages must not cost the connection.
        a.send("not json")
        a.send("""{"t":"select","characterId":"vim"}""")
        for (player in listOf(a, b)) {
            player.send("""{"t":"select","characterId":"clion"}""")
            player.send("""{"t":"lock","locked":true}""")
        }
        a.awaitPhase("ARENA_SELECT")
        b.awaitPhase("ARENA_SELECT")
        for ((player, arena) in listOf(a to "city", b to "terminal")) {
            player.send("""{"t":"selectArena","arenaId":"$arena"}""")
            player.send("""{"t":"lock","locked":true}""")
        }
        display.awaitPhase("LOADING")
        display.awaitPhase("FIGHT")
        assertEquals("snap", display.await { it.str("t") == "snap" }.str("t"))

        val result = coroutineScope {
            val drain = listOf(a, b).map { session -> launch { for (frame in session.incoming) {} } }
            val mash = launch {
                var seq = 0
                while (isActive) {
                    // Punch once, then walk up again. Rounds last 45 s, so only a KO ends them in time.
                    a.send("""{"t":"input","seq":${++seq},"bits":8}""")
                    delay(40)
                    a.send("""{"t":"input","seq":${++seq},"bits":2}""")
                    delay(600)
                }
            }
            withTimeout(30_000) { display.awaitPhase("RESULT", timeoutMs = 30_000) }.also {
                mash.cancel()
                drain.forEach { it.cancel() }
            }
        }
        assertEquals("1", result.str("winnerSlot"))
        display.awaitPhase("LOBBY")
        assertContains(client.get("/api/stats").bodyAsText(), "\"matches\":1")
    }

    @Test
    fun `reconnect keeps the slot and the queue is promoted`() = server { client ->
        val a = client.controller("a", 1)
        a.awaitYou("SLOT")
        val b = client.controller("b", 2)
        b.awaitYou("SLOT")
        val c = client.controller("c", 1)
        assertEquals("1", c.awaitYou("QUEUED").str("queuePos"))

        a.close()
        val again = client.controller("a", 1)
        assertEquals("1", again.awaitYou("SLOT").str("slot"))

        again.send("""{"t":"leave"}""")
        assertEquals("1", c.awaitYou("SLOT").str("slot"))
        c.send("""{"t":"ping","ts":17}""")
        assertEquals("17", c.await { it.str("t") == "pong" }.str("ts"))
    }

    @Test
    fun `an oversize frame closes the socket`() = server { client ->
        val a = client.controller("a", 1)
        a.send("x".repeat(2000))
        withTimeout(5_000) {
            for (frame in a.incoming) {}
        }
    }
}
