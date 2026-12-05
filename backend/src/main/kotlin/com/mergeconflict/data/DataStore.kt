package com.mergeconflict.data

import org.slf4j.LoggerFactory
import java.nio.file.Path

/**
 * Loads the data files once, failing fast. When [reloadable] (dev mode) every read re-reads them,
 * keeping the last good version if an edit is broken.
 */
class DataStore(private val dir: Path, private val reloadable: Boolean) {
    private val log = LoggerFactory.getLogger(DataStore::class.java)

    @Volatile
    private var current = DataLoader.load(dir)

    fun get(): GameData {
        if (reloadable) {
            try {
                current = DataLoader.load(dir)
            } catch (e: DataException) {
                log.error("Keeping the previous data. {}", e.message)
            }
        }
        return current
    }
}
