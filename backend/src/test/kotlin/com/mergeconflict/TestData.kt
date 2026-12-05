package com.mergeconflict

import com.mergeconflict.data.DataLoader
import com.mergeconflict.data.GameData
import java.nio.file.Path
import kotlin.io.path.Path

val repoRoot: Path = Path(checkNotNull(System.getProperty("repoRoot")) { "repoRoot system property not set" })

/** The real files in data/. */
val testData: GameData by lazy { DataLoader.load(repoRoot.resolve("data")) }
