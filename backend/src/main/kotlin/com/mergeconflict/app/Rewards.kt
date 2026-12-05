package com.mergeconflict.app

import org.slf4j.LoggerFactory
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardOpenOption
import java.time.Instant
import kotlin.io.path.exists
import kotlin.io.path.readLines

/**
 * One-time reward codes (Section 6.6). Codes already present in the issued log are never handed out again,
 * so a restart does not repeat them.
 */
class RewardCodes(codesFile: Path?, private val issuedLog: Path) {
    private val log = LoggerFactory.getLogger(RewardCodes::class.java)
    private val unused = ArrayDeque<String>()

    init {
        if (codesFile != null) {
            if (codesFile.exists()) {
                val issued = if (issuedLog.exists()) {
                    issuedLog.readLines().map { it.substringAfterLast('\t') }.toSet()
                } else {
                    emptySet()
                }
                unused += codesFile.readLines().map { it.trim() }.filter { it.isNotEmpty() && it !in issued }.distinct()
                log.info("{} unused reward codes", unused.size)
            } else {
                log.warn("Reward codes file {} does not exist, no codes will be issued", codesFile.toAbsolutePath())
            }
        }
    }

    /** The next unused code, or null when there are none. A code that cannot be logged is not issued. */
    fun issue(clientId: String): String? {
        val code = unused.firstOrNull() ?: return null
        val safeId = clientId.replace(Regex("\\s"), "_")
        try {
            Files.writeString(
                issuedLog, "${Instant.now()}\t$safeId\t$code\n",
                StandardOpenOption.CREATE, StandardOpenOption.APPEND,
            )
        } catch (e: IOException) {
            log.error("Cannot write {}, not issuing a reward code", issuedLog.toAbsolutePath(), e)
            return null
        }
        unused.removeFirst()
        return code
    }
}
