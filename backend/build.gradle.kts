plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
    application
}

kotlin {
    // JDK 21 by default; override locally with jdkVersion=NN in ~/.gradle/gradle.properties.
    jvmToolchain((findProperty("jdkVersion") as String?)?.toInt() ?: 21)
}

application {
    mainClass = "com.mergeconflict.ApplicationKt"
}

dependencies {
    implementation(libs.ktor.server.core)
    implementation(libs.ktor.server.netty)
    implementation(libs.ktor.server.websockets)
    implementation(libs.ktor.server.content.negotiation)
    implementation(libs.ktor.server.status.pages)
    implementation(libs.ktor.server.call.logging)
    implementation(libs.ktor.server.cors)
    implementation(libs.ktor.serialization.json)
    implementation(libs.coroutines.core)
    implementation(libs.serialization.json)
    implementation(libs.logback)

    testImplementation(libs.kotlin.test)
    testImplementation(libs.junit.jupiter)
    testImplementation(libs.ktor.server.test.host)
    testImplementation(libs.ktor.client.websockets)
    testRuntimeOnly(libs.junit.launcher)
}

// Web build output goes to src/main/resources/static (configured in the Vite apps).
// Skipped until the web workspace has a lockfile, so the server runs without Node.
val buildWeb by tasks.registering(Exec::class) {
    workingDir = rootDir
    commandLine("sh", "-c", "npm ci && npm run build")
    val lockfile = rootDir.resolve("package-lock.json")
    onlyIf("package-lock.json exists") { lockfile.exists() }
}

tasks.processResources {
    mustRunAfter(buildWeb)
}

tasks.named<JavaExec>("run") {
    dependsOn(buildWeb)
    // Repository root, so DATA_DIR=./data resolves.
    workingDir = rootDir
}

tasks.test {
    useJUnitPlatform()
    systemProperty("repoRoot", rootDir.absolutePath)
    inputs.dir(rootDir.resolve("data"))
    inputs.dir(rootDir.resolve("protocol-fixtures"))
}
