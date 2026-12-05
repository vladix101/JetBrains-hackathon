package com.mergeconflict

import com.mergeconflict.config.AppConfig
import com.mergeconflict.config.ConfigException
import com.mergeconflict.data.DataException
import com.mergeconflict.data.DataLoader
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Path
import kotlin.io.path.copyTo
import kotlin.io.path.readText
import kotlin.io.path.writeText
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class ConfigAndDataTest {
    @Test
    fun `arguments win over the environment`() {
        val config = AppConfig.parse(
            arrayOf("--port", "9000", "--dev", "--public-base-url=https://x.example/"),
            mapOf("PORT" to "8000", "WINNER_STAYS" to "true"),
        )
        assertEquals(9000, config.port)
        assertTrue(config.dev && config.winnerStays)
        assertEquals("https://x.example", config.publicBaseUrl)
        assertFailsWith<ConfigException> { AppConfig.parse(arrayOf("--nope"), emptyMap()) }
        assertFailsWith<ConfigException> { AppConfig.parse(emptyArray(), mapOf("PORT" to "eighty")) }
    }

    @TempDir
    lateinit var dir: Path

    private fun copyData() = listOf("globals.json", "characters.json", "tips.json").forEach {
        repoRoot.resolve("data/$it").copyTo(dir.resolve(it), overwrite = true)
    }

    @Test
    fun `broken data names the file`() {
        for ((file, from, to) in listOf(
            Triple("globals.json", "\"tickHz\"", "\"tickHZ\""),
            Triple("characters.json", "\"kind\": \"cone\"", "\"kind\": \"wave\""),
            Triple("characters.json", "\"hp\": 600", "\"hp\": 0"),
            Triple("tips.json", "\"id\": \"g2\"", "\"id\": \"g1\""),
        )) {
            copyData()
            val path = dir.resolve(file)
            path.writeText(path.readText().replace(from, to))
            val error = assertFailsWith<DataException> { DataLoader.load(dir) }
            assertContains(error.message!!, file)
        }
    }
}
