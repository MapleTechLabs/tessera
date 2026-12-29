# Tessera for Android

Draws Tessera's screens with Jetpack Compose. It reads what the SwiftUI host reads, so an app's script runs on both unchanged.

```kotlin
class MyApp : Application() {
    val script by lazy {
        TesseraScript(this, mapOf("apiOrigin" to "https://example.com")).apply {
            host.register("map") { element, modifier -> Map(element, modifier) }
            start(assets.open("app.js").reader().readText(), "app.js")
        }
    }
}

setContent { TesseraView((application as MyApp).script.host) }
```

Add it to an app with `includeBuild("path/to/tessera/android")` in `settings.gradle.kts` and `implementation("com.mapletechlabs:tessera")`. It needs Android 8, and Java 21 to build.

## What to know

- **Size.** Scripts run in V8 (Javet), which has the `Intl` that Android's own engines lack. For one kind of processor it is about 65 MB installed and 17 MB to download, once stripped. Only a machine with the NDK strips it; without it the library is 114 MB.
- **Symbols.** Scripts name symbols as Apple does. `Symbols.kt` has Android pictures for the common ones, and `host.symbol` adds yours.
- **Materials** are drawn as their fallback colour. There is no blur or glass.
- **Changes of size** are not animated. Colours, opacity and movement are.
- **Wire.** It reads version 4, and version 3 of Tessera 0.5.0 except for `detach`.

## Tests

```bash
./gradlew :tessera:testDebugUnitTest            # layout and wire, against the fixtures the Swift tests use
./gradlew :tessera:connectedDebugAndroidTest    # the same layouts in Compose, and the script engine; needs a device
```

Of 250 layouts measured in a browser, 247 are the same in Compose. Two of the others differ in Swift too, and the third is 1.23 points off where 1.2 is allowed.
