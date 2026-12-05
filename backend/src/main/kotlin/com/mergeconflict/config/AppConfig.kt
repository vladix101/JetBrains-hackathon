package com.mergeconflict.config

import java.nio.file.Path
import kotlin.io.path.Path

class ConfigException(message: String) : RuntimeException(message)

/** Section 6.2. Command line arguments win over environment variables. */
data class AppConfig(
    val port: Int = 8080,
    val bind: String = "0.0.0.0",
    val dev: Boolean = false,
    val publicBaseUrl: String? = null,
    val dataDir: Path = Path("./data"),
    val winnerStays: Boolean = false,
    val rewardCodesFile: Path? = null,
) {
    companion object {
        private val FLAGS = setOf("DEV", "WINNER_STAYS")
        private val NAMES = FLAGS + setOf("PORT", "BIND", "PUBLIC_BASE_URL", "DATA_DIR", "REWARD_CODES_FILE")

        /** Accepts `--public-base-url=x`, `--public-base-url x` and, for flags, a bare `--dev`. */
        fun parse(args: Array<String>, env: Map<String, String>): AppConfig {
            val values = HashMap<String, String>()
            for (name in NAMES) env[name]?.takeIf { it.isNotBlank() }?.let { values[name] = it }

            var i = 0
            while (i < args.size) {
                val arg = args[i++]
                if (!arg.startsWith("--")) throw ConfigException("Unexpected argument: $arg")
                val name = arg.removePrefix("--").substringBefore('=').uppercase().replace('-', '_')
                if (name !in NAMES) throw ConfigException("Unknown option: $arg")
                values[name] = when {
                    '=' in arg -> arg.substringAfter('=')
                    name in FLAGS -> "true"
                    i < args.size -> args[i++]
                    else -> throw ConfigException("Missing value for $arg")
                }
            }

            fun flag(name: String) = when (val v = values[name]?.lowercase()) {
                null, "false", "0" -> false
                "true", "1" -> true
                else -> throw ConfigException("$name must be true or false, not '$v'")
            }

            val defaults = AppConfig()
            return AppConfig(
                port = values["PORT"]?.let {
                    it.toIntOrNull()?.takeIf { p -> p in 0..65535 } ?: throw ConfigException("PORT is not a port: $it")
                } ?: defaults.port,
                bind = values["BIND"] ?: defaults.bind,
                dev = flag("DEV"),
                publicBaseUrl = values["PUBLIC_BASE_URL"]?.trimEnd('/'),
                dataDir = values["DATA_DIR"]?.let { Path(it) } ?: defaults.dataDir,
                winnerStays = flag("WINNER_STAYS"),
                rewardCodesFile = values["REWARD_CODES_FILE"]?.let { Path(it) },
            )
        }
    }
}
