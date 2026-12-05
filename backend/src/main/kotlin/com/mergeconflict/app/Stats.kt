package com.mergeconflict.app

import com.mergeconflict.data.CharacterId
import kotlinx.serialization.Serializable

@Serializable
data class StatsView(val matches: Int, val picks: Map<String, Int>, val wins: Map<String, Int>, val uptimeS: Long)

/** In memory only; resets on restart. */
class Stats(private val clock: Clock) {
    private val startedAt = clock.nowMs()
    private var matches = 0
    private val picks = CharacterId.entries.associate { it.wire to 0 }.toMutableMap()
    private val wins = CharacterId.entries.associate { it.wire to 0 }.toMutableMap()

    fun record(winner: CharacterId, loser: CharacterId) {
        matches++
        for (id in listOf(winner, loser)) picks.merge(id.wire, 1, Int::plus)
        wins.merge(winner.wire, 1, Int::plus)
    }

    fun view() = StatsView(matches, picks.toMap(), wins.toMap(), (clock.nowMs() - startedAt) / 1000)
}
