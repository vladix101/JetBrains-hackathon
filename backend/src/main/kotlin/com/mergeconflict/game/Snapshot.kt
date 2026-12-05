@file:OptIn(ExperimentalSerializationApi::class)

package com.mergeconflict.game

import com.mergeconflict.data.CharacterId
import com.mergeconflict.data.StatusName
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable

@Serializable
enum class RoundPhase { INTRO, FIGHT, KO }

@Serializable
@Suppress("EnumEntryName")
enum class EventType { hit, block, ult_start, status_on, status_off, ko, round_start, round_end, warmup_done }

/** A one-shot event for VFX and audio. Only the fields that make sense for its type are set. */
@Serializable
data class GameEvent(
    val e: EventType,
    /** The fighter it happened to; for round_end the round winner. */
    val slot: Int? = null,
    val x: Double? = null,
    val y: Double? = null,
    val dmg: Int? = null,
    val blocked: Boolean? = null,
    val char: CharacterId? = null,
    val status: StatusName? = null,
    /** Round number, for round events. */
    val n: Int? = null,
)

@Serializable
data class RoundInfo(val n: Int, val phase: RoundPhase, val framesLeft: Int, val wins: List<Int>)

@Serializable
data class FighterSnapshot(
    val slot: Int, val char: CharacterId, val x: Double, val y: Double, val face: Int,
    val st: FighterState, val sf: Int, val sd: Int,
    /** Which hit of the combo a PUNCH is (1-3), else 0. */
    val combo: Int,
    val hp: Int, val max: Int, val meter: Double, val fx: List<StatusName>, val freeze: Int,
)

@Serializable
data class EntitySnapshot(
    val id: Int, val kind: String, val owner: Int,
    val x: Double, val y: Double, val w: Double, val h: Double, val age: Int,
    val armedIn: Int? = null,
)

/** The `snap` message of Section 3.7. */
@Serializable
data class Snapshot(
    val tick: Int,
    val round: RoundInfo,
    val f: List<FighterSnapshot>,
    val ent: List<EntitySnapshot>,
    val ev: List<GameEvent>,
    @EncodeDefault val t: String = "snap",
)
