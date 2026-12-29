import java.net.URI
import java.security.MessageDigest
import java.util.Base64

plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.compose)
}

group = "com.mapletechlabs"
version = "0.5.0"

android {
    namespace = "com.mapletechlabs.tessera"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        minSdk = 26
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        consumerProguardFiles("consumer-rules.pro")
    }
    // The same fixtures as the Swift and TypeScript tests.
    sourceSets["androidTest"].assets.srcDir("../../Tests/TesseraTests/Fixtures")
    buildFeatures { compose = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    api(platform(libs.compose.bom))
    api(libs.compose.foundation)
    api(libs.compose.material3)
    api(libs.compose.ui)
    api(libs.okhttp)
    implementation(libs.activity.compose)
    implementation(libs.androidsvg)
    implementation(libs.coil)
    implementation(libs.coil.okhttp)
    implementation(libs.coil.svg)
    implementation(libs.javet)
    testImplementation(libs.junit)
    androidTestImplementation(libs.compose.ui.test)
    androidTestImplementation(libs.compose.ui.test.manifest)
    androidTestImplementation(libs.test.junit)
    androidTestImplementation(libs.test.runner)
}

tasks.withType<Test>().configureEach {
    // The same fixtures as the Swift and TypeScript tests.
    systemProperty("tessera.root", rootDir.parentFile.absolutePath)
}

/**
 * What `Intl` knows of languages. The engine comes without it and does not start until it is told of a file, which has
 * to be the one of its own version of V8: see `third_party/icu` in V8's `DEPS` when Javet is updated.
 */
abstract class FetchLanguages : DefaultTask() {
    @get:Input abstract val revision: Property<String>
    @get:Input abstract val sha256: Property<String>
    @get:OutputDirectory abstract val folder: DirectoryProperty

    @TaskAction
    fun fetch() {
        val address = "https://chromium.googlesource.com/chromium/deps/icu/+/${revision.get()}/android/icudtl.dat?format=TEXT"
        val connection = URI(address).toURL().openConnection().apply {
            connectTimeout = 30_000
            readTimeout = 30_000
        }
        val bytes = Base64.getMimeDecoder().decode(connection.getInputStream().use { it.readBytes() })
        val found = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        check(found == sha256.get()) { "The language data is not what it was: $found" }
        folder.file("tessera/icudtl.dat").get().asFile.apply { parentFile.mkdirs() }.writeBytes(bytes)
    }
}

val fetchLanguages = tasks.register<FetchLanguages>("fetchLanguages") {
    revision = "b09986242cfb165b9111ade98be6b042ef973b86"
    sha256 = "dd5268a11675e14a21e0224c055843e09435e0439d749751f8b9d5520a29438f"
}

androidComponents.onVariants { it.sources.assets?.addGeneratedSourceDirectory(fetchLanguages, FetchLanguages::folder) }
