@file:OptIn(ExperimentalSerializationApi::class)

package com.mergeconflict.net

import com.mergeconflict.data.ArenaId
import com.mergeconflict.data.CharacterId
import com.mergeconflict.data.DefeatDef
import com.mergeconflict.data.StatusName
import com.mergeconflict.game.Snapshot
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

const val PROTOCOL_VERSION = 1
const val MAX_FRAME_BYTES = 1024L

/**
 * The wire JSON. A nullable property WITHOUT a default is sent as `null`; one WITH a `null` default is
 * optional and left out. Section 3 relies on that difference.
 */
val wireJson = Json {
    classDiscriminator = "t"
    ignoreUnknownKeys = true
}

// ---- client to server ----

/** Section 3.3. */
@Serializable
sealed interface ControllerMessage {
    @Serializable
    @SerialName("hello")
    data class Hello(val v: Int, val clientId: String, val slot: Int?) : ControllerMessage

    @Serializable
    @SerialName("select")
    data class Select(val characterId: CharacterId) : ControllerMessage

    @Serializable
    @SerialName("selectArena")
    data class SelectArena(val arenaId: ArenaId) : ControllerMessage

    @Serializable
    @SerialName("lock")
    data class Lock(val locked: Boolean) : ControllerMessage

    @Serializable
    @SerialName("input")
    data class Input(val seq: Long, val bits: Int) : ControllerMessage

    @Serializable
    @SerialName("queue")
    data object Queue : ControllerMessage

    @Serializable
    @SerialName("leave")
    data object Leave : ControllerMessage

    @Serializable
    @SerialName("ping")
    data class Ping(val ts: JsonPrimitive, val auto: Boolean = false) : ControllerMessage
}

/** Section 3.5, D2S. */
@Serializable
sealed interface DisplayMessage {
    @Serializable
    @SerialName("hello")
    data class Hello(val v: Int, val role: String) : DisplayMessage

    @Serializable
    @SerialName("devInput")
    data class DevInput(val slot: Int, val bits: Int) : DisplayMessage

    @Serializable
    @SerialName("ping")
    data class Ping(val ts: JsonPrimitive) : DisplayMessage
}

// ---- server to client ----

@Serializable
enum class Phase { LOBBY, CHARACTER_SELECT, ARENA_SELECT, LOADING, FIGHT, RESULT }

@Serializable
enum class YouStatus { SLOT, QUEUED, IDLE }

@Serializable
enum class SlotStatus { EMPTY, READY }

@Serializable
data class LobbySlot(val slot: Int, val status: SlotStatus)

@Serializable
data class SelectSlot(val slot: Int, val characterId: CharacterId?, val locked: Boolean)

@Serializable
data class Pick(val characterId: CharacterId?, val locked: Boolean)

@Serializable
data class ArenaSlot(val slot: Int, val arenaId: ArenaId?, val locked: Boolean)

@Serializable
data class ArenaPick(val arenaId: ArenaId?, val locked: Boolean)

/** Set once both have locked in. [shuffled] when they chose differently; [ms] until loading starts. */
@Serializable
data class ArenaOutcome(val arenaId: ArenaId, val shuffled: Boolean, val ms: Long)

@Serializable
data class LoadingTip(val id: String, val text: String)

@Serializable
data class Matchup(val p1: CharacterId, val p2: CharacterId)

@Serializable
data class FighterRef(val characterId: CharacterId)

@Serializable
data class Loser(val slot: Int, val characterId: CharacterId, val defeat: DefeatDef)

@Serializable
data class Funnel(val url: String, val label: String, val code: String? = null)

@Serializable
data class Effect(val name: StatusName, val msLeft: Long)

/** Everything the server sends. Serialize with [encode]. */
sealed interface ServerMessage

@Serializable
data class YouMessage(
    val status: YouStatus,
    val slot: Int? = null,
    val queuePos: Int? = null,
    val reason: String? = null,
    @EncodeDefault val t: String = "you",
) : ServerMessage

/** `t:"phase"`, one class per payload of Section 3.6. */
sealed interface PhaseMessage : ServerMessage {
    val phase: Phase
}

@Serializable
data class LobbyPhase(
    val slots: List<LobbySlot>,
    val queueLength: Int,
    val banner: String?,
    @EncodeDefault val t: String = "phase",
    @EncodeDefault override val phase: Phase = Phase.LOBBY,
) : PhaseMessage

@Serializable
data class SelectPhase(
    val slots: List<SelectSlot>,
    /** Controllers only. */
    val opponent: Pick? = null,
    @EncodeDefault val t: String = "phase",
    @EncodeDefault override val phase: Phase = Phase.CHARACTER_SELECT,
) : PhaseMessage

@Serializable
data class ArenaSelectPhase(
    val slots: List<ArenaSlot>,
    /** Controllers only. */
    val opponent: ArenaPick? = null,
    val outcome: ArenaOutcome? = null,
    @EncodeDefault val t: String = "phase",
    @EncodeDefault override val phase: Phase = Phase.ARENA_SELECT,
) : PhaseMessage

@Serializable
data class LoadingPhase(
    val tip: LoadingTip,
    val minMs: Long,
    val matchup: Matchup,
    val arenaId: ArenaId,
    @EncodeDefault val t: String = "phase",
    @EncodeDefault override val phase: Phase = Phase.LOADING,
) : PhaseMessage

@Serializable
data class FightPhase(
    val arenaId: ArenaId,
    @EncodeDefault val t: String = "phase",
    @EncodeDefault override val phase: Phase = Phase.FIGHT,
) : PhaseMessage

@Serializable
data class ResultPhase(
    val winnerSlot: Int,
    val fighters: Map<String, FighterRef>,
    val loser: Loser,
    val rounds: List<Int>,
    val untilMs: Long,
    val funnel: Funnel,
    val arenaId: ArenaId,
    @EncodeDefault val t: String = "phase",
    @EncodeDefault override val phase: Phase = Phase.RESULT,
) : PhaseMessage

@Serializable
data class HudMessage(
    val hp: Int,
    val maxHp: Int,
    val meter: Double,
    val ultReady: Boolean,
    val effects: List<Effect>,
    @EncodeDefault val t: String = "hud",
) : ServerMessage

@Serializable
data class HapticMessage(val pattern: List<Int>, @EncodeDefault val t: String = "haptic") : ServerMessage

@Serializable
data class PongMessage(val ts: JsonPrimitive, @EncodeDefault val t: String = "pong") : ServerMessage

@Serializable
data class ErrorMessage(val code: String, val message: String, @EncodeDefault val t: String = "error") : ServerMessage

data class SnapMessage(val snapshot: Snapshot) : ServerMessage

fun encode(message: ServerMessage): String = when (message) {
    is YouMessage -> wireJson.encodeToString(message)
    is LobbyPhase -> wireJson.encodeToString(message)
    is SelectPhase -> wireJson.encodeToString(message)
    is ArenaSelectPhase -> wireJson.encodeToString(message)
    is LoadingPhase -> wireJson.encodeToString(message)
    is FightPhase -> wireJson.encodeToString(message)
    is ResultPhase -> wireJson.encodeToString(message)
    is HudMessage -> wireJson.encodeToString(message)
    is HapticMessage -> wireJson.encodeToString(message)
    is PongMessage -> wireJson.encodeToString(message)
    is ErrorMessage -> wireJson.encodeToString(message)
    is SnapMessage -> wireJson.encodeToString(message.snapshot)
}

/** The inverse of [encode]; the server never needs it, the contract tests do. */
fun decodeServerMessage(text: String): ServerMessage {
    val tree: JsonObject = wireJson.parseToJsonElement(text).jsonObject
    fun field(name: String) = tree[name]?.jsonPrimitive?.content
    return when (val t = field("t")) {
        "you" -> wireJson.decodeFromJsonElement<YouMessage>(tree)
        "hud" -> wireJson.decodeFromJsonElement<HudMessage>(tree)
        "haptic" -> wireJson.decodeFromJsonElement<HapticMessage>(tree)
        "pong" -> wireJson.decodeFromJsonElement<PongMessage>(tree)
        "error" -> wireJson.decodeFromJsonElement<ErrorMessage>(tree)
        "snap" -> SnapMessage(wireJson.decodeFromJsonElement<Snapshot>(tree))
        "phase" -> when (Phase.valueOf(field("phase") ?: throw SerializationException("phase missing"))) {
            Phase.LOBBY -> wireJson.decodeFromJsonElement<LobbyPhase>(tree)
            Phase.CHARACTER_SELECT -> wireJson.decodeFromJsonElement<SelectPhase>(tree)
            Phase.ARENA_SELECT -> wireJson.decodeFromJsonElement<ArenaSelectPhase>(tree)
            Phase.LOADING -> wireJson.decodeFromJsonElement<LoadingPhase>(tree)
            Phase.FIGHT -> wireJson.decodeFromJsonElement<FightPhase>(tree)
            Phase.RESULT -> wireJson.decodeFromJsonElement<ResultPhase>(tree)
        }

        else -> throw SerializationException("unknown message type $t")
    }
}
