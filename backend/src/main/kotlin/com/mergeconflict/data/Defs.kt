package com.mergeconflict.data

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonClassDiscriminator
import java.io.IOException
import java.nio.file.Path
import kotlin.io.path.readText

@Serializable
enum class CharacterId {
    @SerialName("intellij") INTELLIJ,
    @SerialName("pycharm") PYCHARM,
    @SerialName("webstorm") WEBSTORM,
    @SerialName("clion") CLION,
    @SerialName("goland") GOLAND;

    /** The name used on the wire and in JSON. */
    val wire: String get() = name.lowercase()
}

@Serializable
enum class StatusName { REVERSED, LEAK, WARMUP, GUARD_BROKEN }

/** The backdrops a match can be played on. Only the display draws them; they change no rules. */
@Serializable
enum class ArenaId {
    @SerialName("city") CITY,
    @SerialName("terminal") TERMINAL,
    @SerialName("japan") JAPAN,
    @SerialName("mountains") MOUNTAINS,
    @SerialName("motherboard") MOTHERBOARD,
    @SerialName("sakura") SAKURA,
}

// ---- globals.json ----

@Serializable
data class ArenaDef(
    val width: Double, val height: Double, val floorY: Double,
    val minX: Double, val maxX: Double, val spawnX: List<Double>,
)

@Serializable
data class SizeDef(val width: Double, val height: Double)

@Serializable
data class PhysicsDef(
    val jumpVelocity: Double, val gravity: Double, val airPassHeight: Double,
    val hurtbox: SizeDef, val pushbox: SizeDef,
)

@Serializable
data class CombatDef(
    val blockChipRatio: Double, val hitstopHit: Int, val hitstopBlock: Int, val stunLockGraceFrames: Int,
    val ultMeterMax: Double, val meterPerDamageDealt: Double, val meterPerDamageTaken: Double,
    /** Slow ult charge from walking and jumping. */
    val meterPerSecondMoving: Double,
   
    val lowHpRatio: Double, val inputBufferFrames: Int, val backWalkMultiplier: Double,
    /** How long after a punch ends another press still continues the combo. */
    val comboWindowFrames: Int,
    /** How long block is disabled after a whole combo landed. */
    val guardBreakFrames: Int,
    /** Scales all damage: punches, ults, chip and damage over time. */
    val damageMultiplier: Double,
)

@Serializable
data class MatchDef(val roundsToWin: Int, val roundSeconds: Int, val introFrames: Int, val koFrames: Int)

@Serializable
data class TimingDef(
    val lobbyBannerMs: Long, val selectIdleKickMs: Long, val afterLockMs: Long,
    val loadingMinMs: Long, val resultMinMs: Long, val idleKickMs: Long,
    val reconnectGraceMs: Long, val queueConfirmMs: Long,
    /** How long the display rolls between two different arena choices. */
    val arenaShuffleMs: Long,
    /** How long both characters stay revealed before arena select. */
    val versusMs: Long,
)

@Serializable
data class FunnelDef(val url: String, val label: String)

@Serializable
data class Globals(
    val tickHz: Int, val arena: ArenaDef, val physics: PhysicsDef, val combat: CombatDef,
    val match: MatchDef, val timing: TimingDef, val funnel: FunnelDef,
)

// ---- characters.json ----

@Serializable
data class UiDef(val speed: Int, val power: Int, val defense: Int, val range: Int)

@Serializable
data class StatsDef(val hp: Int, val walkSpeed: Double, val damageTakenMultiplier: Double)

/** Facing right: offsetX = center to near edge, offsetY = box bottom above the feet. */
@Serializable
data class HitboxDef(val offsetX: Double, val offsetY: Double, val width: Double, val height: Double)

@Serializable
data class PunchDef(
    val damage: Int, val startup: Int, val active: Int, val recovery: Int, val whiffExtraRecovery: Int,
    val hitbox: HitboxDef, val hitstun: Int, val blockstun: Int,
    val pushbackHit: Double, val pushbackBlock: Double,
)

@Serializable
data class StatusDef(
    val name: StatusName, val durationFrames: Int,
    val tickDamage: Int = 0, val tickEvery: Int = 0,
)

/** What a projectile leaves on the floor when it misses. */
@Serializable
data class PuddleDef(val entityKind: String, val width: Double, val height: Double, val durationFrames: Int)

/** One throw of a volley: when it leaves, counted from `startup`, and how far it climbs each tick. */
@Serializable
data class ShotDef(val delayFrames: Int, val rise: Double = 0.0)

@Serializable
data class ProjectileDef(
    val entityKind: String, val spawnOffsetX: Double, val speed: Double, val width: Double, val height: Double,
    val bottom: Double, val lifetimeFrames: Int, val pierces: Boolean, val puddle: PuddleDef? = null,
    /** Several projectiles from one cast, each hitting on its own; null for the usual single one. */
    val volley: List<ShotDef>? = null,
)

@Serializable
data class StrikeDef(val width: Double, val height: Double, val bottom: Double)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
@JsonClassDiscriminator("kind")
sealed class UltDef {
    abstract val id: String
    abstract val name: String
    abstract val startup: Int
    abstract val recovery: Int
    abstract val damage: Int
    abstract val blockable: Boolean
    abstract val hitstun: Int
    abstract val blockstun: Int
    abstract val pushbackHit: Double
    abstract val pushbackBlock: Double
    abstract val status: StatusDef?

    /** Frames the caster is locked in the ULT state. */
    abstract val totalFrames: Int

    @Serializable
    @SerialName("dash")
    data class Dash(
        override val id: String, override val name: String, override val startup: Int,
        val dashFrames: Int, val dashSpeed: Double, override val recovery: Int, val hitbox: HitboxDef,
        override val damage: Int, override val blockable: Boolean, override val status: StatusDef? = null,
        override val hitstun: Int, override val blockstun: Int,
        override val pushbackHit: Double, override val pushbackBlock: Double,
    ) : UltDef() {
        override val totalFrames get() = startup + dashFrames + recovery
    }

    @Serializable
    @SerialName("projectile")
    data class Projectile(
        override val id: String, override val name: String, override val startup: Int,
        override val recovery: Int, val projectile: ProjectileDef,
        override val damage: Int, override val blockable: Boolean, override val status: StatusDef? = null,
        override val hitstun: Int, override val blockstun: Int,
        override val pushbackHit: Double, override val pushbackBlock: Double,
    ) : UltDef() {
        override val totalFrames get() = startup + recovery
    }

    @Serializable
    @SerialName("cone")
    data class Cone(
        override val id: String, override val name: String, override val startup: Int,
        val active: Int, override val recovery: Int, val hitbox: HitboxDef,
        override val damage: Int, override val blockable: Boolean, override val status: StatusDef? = null,
        override val hitstun: Int, override val blockstun: Int,
        override val pushbackHit: Double, override val pushbackBlock: Double,
    ) : UltDef() {
        override val totalFrames get() = startup + active + recovery
    }

    @Serializable
    @SerialName("delayed_strike")
    data class DelayedStrike(
        override val id: String, override val name: String, override val startup: Int,
        override val recovery: Int, val markerFrames: Int, val strikeActiveFrames: Int, val strike: StrikeDef,
        override val damage: Int, override val blockable: Boolean, override val status: StatusDef? = null,
        override val hitstun: Int, override val blockstun: Int,
        override val pushbackHit: Double, override val pushbackBlock: Double,
    ) : UltDef() {
        override val totalFrames get() = startup + recovery
    }
}

@Serializable
data class PassiveDef(
    val id: String, val name: String, val status: StatusName, val durationFrames: Int,
    val startFactorSpeed: Double, val startFactorDamage: Double,
)

@Serializable
data class DefeatDef(val error: String, val traits: String, val message: String)

/** What the display shows for the winner. */
@Serializable
data class VictoryDef(val title: String, val message: String)

@Serializable
data class CharacterDef(
    val id: CharacterId, val name: String, val title: String, val language: String, val tagline: String,
    val ui: UiDef, val stats: StatsDef, val punch: PunchDef,
    /** The follow-ups of [punch]; together they are the character's combo. */
    val combo: List<PunchDef>,
    val ult: UltDef,
    val passive: PassiveDef?, val defeat: DefeatDef, val victory: VictoryDef,
)

@Serializable
data class CharactersFile(val characters: List<CharacterDef>)

// ---- tips.json ----

@Serializable
enum class TipKind {
    @SerialName("game") GAME,
    @SerialName("ide") IDE,
}

@Serializable
data class TipDef(val id: String, val kind: TipKind, val text: String)

@Serializable
data class TipsFile(val tips: List<TipDef>)

// ---- loader / validator ----

data class GameData(
    val globals: Globals,
    val characters: Map<CharacterId, CharacterDef>,
    val tips: List<TipDef>,
    /** Raw file contents, served as-is over REST. */
    val charactersJson: String,
    val tipsJson: String,
) {
    fun character(id: CharacterId): CharacterDef = characters.getValue(id)
}

class DataException(message: String, cause: Throwable? = null) : RuntimeException(message, cause)

object DataLoader {
    // Strict on purpose: a typo in a data file must fail loudly.
    private val json = Json { ignoreUnknownKeys = false }

    fun load(dir: Path): GameData {
        val (_, globals) = read<Globals>(dir, "globals.json")
        val (charactersJson, characters) = read<CharactersFile>(dir, "characters.json")
        val (tipsJson, tips) = read<TipsFile>(dir, "tips.json")
        validate(globals)
        validate(characters)
        validate(tips)
        return GameData(globals, characters.characters.associateBy { it.id }, tips.tips, charactersJson, tipsJson)
    }

    private inline fun <reified T> read(dir: Path, file: String): Pair<String, T> {
        val path = dir.resolve(file)
        val text = try {
            path.readText()
        } catch (e: IOException) {
            throw DataException("Cannot read data file ${path.toAbsolutePath()}: ${e.message}", e)
        }
        return try {
            text to json.decodeFromString<T>(text)
        } catch (e: SerializationException) {
            throw DataException("Invalid data file ${path.toAbsolutePath()}: ${e.message}", e)
        } catch (e: IllegalArgumentException) {
            throw DataException("Invalid data file ${path.toAbsolutePath()}: ${e.message}", e)
        }
    }

    private fun check(ok: Boolean, file: String, message: () -> String) {
        if (!ok) throw DataException("Invalid data file $file: ${message()}")
    }

    private fun validate(g: Globals) {
        val f = "globals.json"
        check(g.tickHz in 1..240, f) { "tickHz must be 1..240" }
        check(g.arena.minX < g.arena.maxX, f) { "arena.minX must be below arena.maxX" }
        check(g.arena.spawnX.size == 2, f) { "arena.spawnX must have two entries" }
        check(g.arena.spawnX.all { it in g.arena.minX..g.arena.maxX }, f) { "arena.spawnX must be inside the arena" }
        check(g.physics.gravity > 0 && g.physics.jumpVelocity >= 0, f) { "gravity must be positive" }
        check(g.physics.hurtbox.width > 0 && g.physics.hurtbox.height > 0, f) { "hurtbox must have a size" }
        check(g.physics.pushbox.width in 0.0..(g.arena.maxX - g.arena.minX), f) { "pushbox.width must fit the arena" }
        check(g.combat.ultMeterMax > 0, f) { "ultMeterMax must be positive" }
        check(g.combat.meterPerSecondMoving >= 0, f) { "meterPerSecondMoving must not be negative" }
        check(g.combat.damageMultiplier > 0, f) { "damageMultiplier must be positive" }
        check(g.combat.comboWindowFrames >= 0, f) { "comboWindowFrames must not be negative" }
        check(g.combat.guardBreakFrames > 0, f) { "guardBreakFrames must be positive" }
        check(g.combat.blockChipRatio in 0.0..1.0, f) { "blockChipRatio must be 0..1" }
        check(
            listOf(g.combat.hitstopHit, g.combat.hitstopBlock, g.combat.stunLockGraceFrames, g.combat.inputBufferFrames)
                .all { it >= 0 },
            f,
        ) { "combat frame counts must not be negative" }
        check(g.match.roundsToWin >= 1 && g.match.roundSeconds >= 1, f) { "match needs at least one round of one second" }
        check(g.match.introFrames >= 0 && g.match.koFrames >= 0, f) { "match frame counts must not be negative" }
        val t = g.timing
        check(
            listOf(
                t.lobbyBannerMs, t.selectIdleKickMs, t.afterLockMs, t.loadingMinMs, t.resultMinMs,
                t.idleKickMs, t.reconnectGraceMs, t.queueConfirmMs, t.arenaShuffleMs, t.versusMs,
            ).all { it >= 0 },
            f,
        ) { "timings must not be negative" }
    }

    private fun validate(file: CharactersFile) {
        val f = "characters.json"
        val ids = file.characters.map { it.id }
        check(ids.size == ids.toSet().size, f) { "duplicate character id" }
        check(ids.toSet() == CharacterId.entries.toSet(), f) {
            "expected exactly these characters: ${CharacterId.entries.joinToString { it.wire }}"
        }
        for (c in file.characters) {
            val who = c.id.wire
            check(c.stats.hp > 0, f) { "$who: hp must be positive" }
            check(c.stats.walkSpeed >= 0 && c.stats.damageTakenMultiplier >= 0, f) { "$who: negative stats" }
            check(c.combo.size == 2, f) { "$who: combo needs the two follow-ups of the punch" }
            for (p in listOf(c.punch) + c.combo) {
                check(p.damage >= 0 && p.active > 0, f) { "$who: punch needs damage >= 0 and active > 0" }
                check(
                    listOf(p.startup, p.recovery, p.whiffExtraRecovery, p.hitstun, p.blockstun).all { it >= 0 },
                    f,
                ) { "$who: punch frame counts must not be negative" }
                check(p.hitbox.width > 0 && p.hitbox.height > 0, f) { "$who: punch hitbox needs a size" }
            }
            val u = c.ult
            check(listOf(u.startup, u.recovery, u.hitstun, u.blockstun, u.damage).all { it >= 0 }, f) {
                "$who: ult numbers must not be negative"
            }
            when (u) {
                is UltDef.Dash -> check(u.dashFrames > 0, f) { "$who: dashFrames must be positive" }
                is UltDef.Cone -> check(u.active > 0, f) { "$who: cone active must be positive" }
                is UltDef.Projectile -> check(u.projectile.lifetimeFrames > 0, f) { "$who: lifetimeFrames must be positive" }
                is UltDef.DelayedStrike -> check(u.markerFrames >= 0 && u.strikeActiveFrames > 0, f) {
                    "$who: strike frames invalid"
                }
            }
            // The entity spawns at frame `startup`, so the ULT state must still be running then.
            check(u !is UltDef.Projectile && u !is UltDef.DelayedStrike || u.recovery > 0, f) {
                "$who: recovery must be positive for ults that spawn something"
            }
            (u as? UltDef.Projectile)?.projectile?.volley?.let { shots ->
                // Each shot spawns during the ULT state, which ends `recovery` frames after `startup`.
                check(shots.isNotEmpty() && shots.all { it.delayFrames in 0 until u.recovery }, f) {
                    "$who: a volley needs shots with delayFrames from 0 to below recovery"
                }
                check(u.projectile.puddle == null, f) { "$who: a volley cannot leave puddles" }
            }
            (u as? UltDef.Projectile)?.projectile?.puddle?.let { puddle ->
                check(puddle.width > 0 && puddle.height > 0 && puddle.durationFrames > 0, f) {
                    "$who: puddle needs a size and durationFrames > 0"
                }
                check(u.status != null, f) { "$who: a puddle applies the ult status, so the ult needs one" }
            }
            u.status?.let { s ->
                check(s.durationFrames > 0, f) { "$who: status durationFrames must be positive" }
                check(s.name != StatusName.LEAK || (s.tickEvery > 0 && s.tickDamage >= 0), f) {
                    "$who: LEAK needs tickEvery > 0 and tickDamage >= 0"
                }
                check(s.name != StatusName.WARMUP, f) { "$who: WARMUP is a passive, not an ult status" }
                check(s.name != StatusName.GUARD_BROKEN, f) { "$who: GUARD_BROKEN comes from combos, not from an ult" }
            }
            c.passive?.let {
                check(it.status == StatusName.WARMUP, f) { "$who: only the WARMUP passive is supported" }
                check(it.durationFrames > 0, f) { "$who: passive durationFrames must be positive" }
            }
        }
    }

    private fun validate(file: TipsFile) {
        val f = "tips.json"
        check(file.tips.isNotEmpty(), f) { "at least one tip is required" }
        check(file.tips.map { it.id }.toSet().size == file.tips.size, f) { "duplicate tip id" }
    }
}
