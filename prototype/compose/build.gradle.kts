plugins {
    kotlin("jvm") version "2.0.21"
    id("org.jetbrains.kotlin.plugin.compose") version "2.0.21"
    id("org.jetbrains.compose") version "1.7.3"
}
repositories { mavenCentral(); google() }
dependencies {
    implementation(compose.desktop.currentOs)
    implementation("net.java.dev.jna:jna:5.16.0")
    implementation("org.json:json:20250107")
}
compose.desktop { application { mainClass = "MainKt" } }
tasks.withType<JavaExec>().configureEach {
    workingDir = rootDir.parentFile
    systemProperty("jna.library.path", File(workingDir, "player/target/release").absolutePath)
}
