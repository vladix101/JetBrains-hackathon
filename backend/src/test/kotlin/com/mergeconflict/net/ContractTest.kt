package com.mergeconflict.net

import com.mergeconflict.repoRoot
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import kotlin.io.path.listDirectoryEntries
import kotlin.io.path.name
import kotlin.io.path.readText
import kotlin.test.Test
import kotlin.test.assertTrue

private val CONTROLLER = setOf("hello", "select", "selectArena", "lock", "input", "queue", "leave", "ping")
private val SERVER = setOf("you", "phase", "hud", "haptic", "pong", "error", "snap")

class ContractTest {
    private val fixtures = repoRoot.resolve("protocol-fixtures").listDirectoryEntries("*.json").sortedBy { it.name }

    @Test
    fun `every fixture survives a round trip`() {
        for (file in fixtures) {
            val text = file.readText()
            val type = file.name.substringBefore('.')
            val display = file.name == "hello.display.json" || type == "devInput"
            val again = when {
                display -> wireJson.encodeToString(wireJson.decodeFromString<DisplayMessage>(text))
                type in CONTROLLER -> wireJson.encodeToString(wireJson.decodeFromString<ControllerMessage>(text))
                type in SERVER -> encode(decodeServerMessage(text))
                else -> error("unknown fixture ${file.name}")
            }
            val expected = wireJson.parseToJsonElement(text)
            val actual = wireJson.parseToJsonElement(again)
            assertTrue(sameTree(expected, actual), "${file.name}\nexpected $expected\nactual   $actual")
        }
    }

    @Test
    fun `there is a fixture for every message type`() {
        val present = fixtures.map { it.name.substringBefore('.') }.toSet()
        val missing = (CONTROLLER + SERVER + "devInput") - present
        assertTrue(missing.isEmpty(), "missing fixtures: $missing")
    }

    /** JSON equality where 640 and 640.0 are the same number. */
    private fun sameTree(a: JsonElement, b: JsonElement): Boolean = when (a) {
        is JsonObject -> b is JsonObject && a.keys == b.keys && a.all { sameTree(it.value, b.getValue(it.key)) }
        is JsonArray -> b is JsonArray && a.size == b.size && a.indices.all { sameTree(a[it], b[it]) }
        is JsonNull -> b is JsonNull
        is JsonPrimitive -> b is JsonPrimitive && b !is JsonNull && a.isString == b.isString &&
            if (a.isString || a.doubleOrNull == null) a.content == b.content else a.doubleOrNull == b.doubleOrNull
    }
}
