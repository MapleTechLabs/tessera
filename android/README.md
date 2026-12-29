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

Name the application in the manifest as `android:name=".MyApp"`. The permission to use the internet comes with the library.

Add it to an app with `includeBuild("path/to/tessera/android")` in `settings.gradle.kts` and `implementation("com.mapletechlabs:tessera")`. It needs Android 8, and Java 21 to build.

## What to know

- **Size.** Scripts run in V8 (Javet), which has the `Intl` that Android's own engines lack. For one kind of processor it is about 65 MB installed and 17 MB to download, once stripped. Only a machine with the NDK strips it; without it the library is 114 MB.
- **Symbols.** Scripts name symbols as Apple does. `Symbols.kt` has Android pictures for the common ones, and `host.symbol` adds yours.
- **Materials** are drawn as their fallback colour. There is no blur or glass.
- **Changes of size** are not animated. Colours, opacity and movement are.
- **Cookies** are not kept, as they are on an iPhone. Pass `TesseraScript` a `client` with a `cookieJar` if your server needs them.
- **Views of your own** that are built like a `LazyColumn` cannot say how large they are, so their style has to.
- **Left out:** `folded` choices in a menu are listed like the others, the `titleSize` of a bar is always small, and the `hint` of an input or box is not read out.
- **Versions.** The script and this library have to be of the same release of Tessera. If they are not, the log says so and nothing is drawn.

## Tests

```bash
./gradlew :tessera:testDebugUnitTest            # layout and wire, against the fixtures the Swift tests use
./gradlew :tessera:connectedDebugAndroidTest    # the same layouts in Compose, what someone does, and the script engine; needs a device
```

Of 250 layouts measured in a browser, 248 are the same in Compose, to 1.2 points and in one case 1.3. The other two differ in Swift as well.
