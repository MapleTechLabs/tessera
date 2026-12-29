package tessera

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Choreographer
import com.caoccao.javet.enums.JavetPromiseRejectEvent
import com.caoccao.javet.exceptions.BaseJavetScriptingException
import com.caoccao.javet.interop.V8Host
import com.caoccao.javet.interop.V8Runtime
import com.caoccao.javet.interop.callback.IJavetDirectCallable
import com.caoccao.javet.interop.callback.JavetCallbackContext
import com.caoccao.javet.interop.callback.JavetCallbackType
import com.caoccao.javet.interop.options.V8RuntimeOptions
import com.caoccao.javet.values.V8Value
import com.caoccao.javet.values.primitive.V8ValuePrimitive
import com.caoccao.javet.values.reference.V8ValueArrayBuffer
import com.caoccao.javet.values.reference.V8ValueError
import com.caoccao.javet.values.reference.V8ValueFunction
import java.io.File
import java.io.IOException
import java.security.SecureRandom
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

/**
 * Runs an app's script, and draws what it writes with its `host`.
 *
 *     val script = TesseraScript(context, mapOf("apiOrigin" to "https://example.com"))
 *     script.host.register("map") { element, modifier -> Map(element, modifier) }
 *     script.start(assets.open("app.js").reader().readText(), "app.js")
 *
 *     setContent { TesseraView(script.host) }
 *
 * Make one for the whole process and not for an activity, which the system may make anew at any time. The script has a
 * thread of its own, on which it also reads its batches. `src/native/script.ts` is its side.
 */
class TesseraScript(
    context: Context, private val settings: Map<String, Any?> = emptyMap(),
    storage: TesseraStorage = TesseraStorage.preferences(context), client: OkHttpClient = patient(),
) {
    /** Something of the app that the script may call. Each runs on the main thread. */
    sealed interface Function {
        /** Gives nothing back, and the script does not wait for it. */
        class Action(val run: (List<Value>) -> Unit) : Function

        /** Answers later, with anything [Value.of] takes. The script gets a promise. */
        class Answer(val run: suspend (List<Value>) -> Any?) : Function

        /** Tells the script of each value. The script passes a callback, and gets a function that ends it. */
        class Events(val open: () -> Flow<Any?>) : Function
    }

    private val app = context.applicationContext as? Application
    private val main = Handler(Looper.getMainLooper())
    private val runner = Runner(context.applicationContext, storage, client, ::draw)

    /** Draws the script's view. Register elements before `start`. */
    val host = TesseraHost(runner::tell)

    /** Told of each error the script did not catch, on the script's thread. All are logged too. */
    var onError: ((error: String, stack: String) -> Unit)?
        get() = runner.onError
        set(value) { runner.onError = value }

    /** Has the script finish what it is at as the last activity goes out of view. */
    private val background = object : Application.ActivityLifecycleCallbacks {
        private var shown = 0
        override fun onActivityStarted(activity: Activity) { shown++ }
        override fun onActivityStopped(activity: Activity) {
            shown = maxOf(shown - 1, 0)
            if (shown == 0 && !activity.isChangingConfigurations) leave()
        }
        override fun onActivityCreated(activity: Activity, state: Bundle?) {}
        override fun onActivityResumed(activity: Activity) {}
        override fun onActivityPaused(activity: Activity) {}
        override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) {}
        override fun onActivityDestroyed(activity: Activity) {}
    }
    private val exposed = HashMap<String, Map<String, Function>>()

    init {
        // The pages of the app start with a slash. The rest belongs to a browser.
        host.onLink = { address ->
            val isPage = address.startsWith("/") && !address.startsWith("//")
            if (isPage) open(address)
            isPage
        }
        app?.registerActivityLifecycleCallbacks(background)
    }

    /** Lets the script call into the app, by `nativeObject(name)`. Call it before `start`. */
    fun expose(name: String, functions: Map<String, Function>) { exposed[name] = functions }

    /** Starts a script from its source. Later calls do nothing. */
    fun start(source: String, name: String = "app.js") {
        val (settings, exposed) = settings.toMap() to exposed.toMap()
        runner.perform { runner.start(source, name, settings, exposed) }
    }

    /** Has the script follow a link, such as one the system opened the app with. One that comes early is kept for it. */
    fun open(address: String) {
        runner.perform { runner.dispatch("open", address) }
    }

    /** Has the script finish what it is at. The app going to the background does this too. */
    fun leave(done: () -> Unit = {}) = runner.leave { main.post(done) }

    fun stop() {
        app?.unregisterActivityLifecycleCallbacks(background)
        runner.stop()
    }

    private var drawing: Pair<Long, Int>? = null

    /** Applies a batch, and tells the script how long the screen was busy with it. */
    private fun draw(batch: TesseraBatch) {
        main.post {
            val under = drawing
            if (under != null) drawing = under.copy(second = under.second + batch.operations.size)
            else {
                drawing = SystemClock.uptimeMillis() to batch.operations.size
                // The message after the next frame, so after Compose did its part.
                Choreographer.getInstance().postFrameCallback {
                    main.postAtFrontOfQueue {
                        val (start, changes) = drawing ?: return@postAtFrontOfQueue
                        drawing = null
                        val took = SystemClock.uptimeMillis() - start
                        Log.d("TesseraDraw", "$took ms for $changes changes")
                        runner.perform { runner.dispatch("drew", took.toDouble(), changes) }
                    }
                }
            }
            try {
                host.apply(batch)
            } catch (error: WireError) {
                Log.e(TAG, "Batch ${batch.sequence} was refused", error)
                // The script can send all of it again, unless that is what this was.
                if (!batch.resets) runner.tell("[\"resync\",${host.sequence}]")
            }
        }
    }
}

private const val TAG = "Tessera"

/** As long as a request may take on an iPhone. OkHttp gives up after ten seconds. */
private fun patient() = OkHttpClient.Builder().connectTimeout(1, TimeUnit.MINUTES).readTimeout(1, TimeUnit.MINUTES)
    .writeTimeout(1, TimeUnit.MINUTES).build()

/** The script's context, and what a browser would give it. All but `perform`, `tell` and `stop` runs on its thread. */
private class Runner(
    private val context: Context, private val storage: TesseraStorage, private val client: OkHttpClient,
    private val deliver: (TesseraBatch) -> Unit,
) {
    @Volatile var onError: ((String, String) -> Unit)? = null
    private val loop: Handler
    private val reader = TesseraBatchReader()
    private val random = SecureRandom()
    private var runtime: V8Runtime? = null
    private var entry: V8ValueFunction? = null

    /** What came for the script before it was started. */
    private val early = ArrayList<() -> Unit>()
    private val timers = HashMap<Int, Runnable>()
    private val requests = ConcurrentHashMap<Int, Call>()
    private val leaving = HashMap<Int, () -> Unit>()
    private var isWaitingForIdle = false

    /** What was rejected in this turn with nobody listening, by the promise. Someone may still come before it ends. */
    private val rejected = LinkedHashMap<Int, Pair<String, String>>()
    private val streams = HashMap<Int, Job>()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    init {
        val ready = CountDownLatch(1)
        lateinit var made: Handler
        // Deeply nested views need more than the megabyte a thread gets.
        Thread(null, {
            Looper.prepare()
            made = Handler(Looper.myLooper()!!)
            ready.countDown()
            Looper.loop()
        }, "Tessera script", STACK).start()
        ready.await()
        loop = made
    }

    /** The messages that the script takes in one turn: nothing was sent to its thread after them. */
    private var burst: ArrayList<String>? = null
    private val lock = Any()

    /** False once it was stopped. */
    fun perform(work: () -> Unit): Boolean {
        // Sent under the lock, or a message could still join a burst that this comes after.
        synchronized(lock) {
            burst = null
            return loop.post(work)
        }
    }

    /** Has the script receive a message, together with those that come before it has time for it. */
    fun tell(message: String) {
        synchronized(lock) {
            burst?.let { it += message; return }
            val made = arrayListOf(message)
            burst = made
            loop.post {
                synchronized(lock) { if (burst === made) burst = null }
                if (made.size == 1) dispatch("receive", made[0]) else dispatch("receiveMany", made.toList())
            }
        }
    }

    fun leave(done: () -> Unit) {
        val isRunning = perform {
            // One that never started has nothing to finish.
            if (entry == null) return@perform done()
            val id = (leaving.keys.maxOrNull() ?: 0) + 1
            leaving[id] = done
            dispatch("leave", id)
        }
        if (!isRunning) done()
    }

    fun stop() {
        scope.cancel()
        perform {
            requests.values.forEach { it.cancel() }
            entry?.close()
            runtime?.close()
            entry = null
            runtime = null
            // Nobody is to wait for a script that will not answer any more.
            leaving.values.forEach { it() }
            leaving.clear()
            loop.looper.quit()
        }
    }

    fun start(source: String, name: String, settings: Map<String, Any?>, exposed: Map<String, Map<String, TesseraScript.Function>>) {
        if (runtime != null) return
        try {
            prepareEngine(context)
            run(source, name, settings, exposed)
        } catch (error: Exception) {
            report("The script could not be started: $error", error.stackTraceToString())
        } catch (error: LinkageError) {
            report("The engine could not be loaded: $error", error.stackTraceToString())
        }
    }

    private fun run(source: String, name: String, settings: Map<String, Any?>, exposed: Map<String, Map<String, TesseraScript.Function>>) {
        val runtime = V8Host.getV8I18nInstance().createV8Runtime<V8Runtime>()
        this.runtime = runtime
        runtime.setPromiseRejectCallback { event, promise, value ->
            when (event) {
                JavetPromiseRejectEvent.PromiseRejectWithNoHandler ->
                    rejected[promise.identityHash] = "Unhandled rejection: $value" to (value as? V8ValueError)?.stack.orEmpty()
                JavetPromiseRejectEvent.PromiseHandlerAddedAfterReject -> rejected -= promise.identityHash
                // It was settled before, which changes nothing.
                else -> {}
            }
        }
        val prelude = context.assets.open("tessera/bridge.js").use { it.reader().readText() }
        val kinds = exposed.mapValues { (_, functions) ->
            functions.mapValues { (_, function) ->
                when (function) {
                    is TesseraScript.Function.Action -> "action"
                    is TesseraScript.Function.Answer -> "function"
                    is TesseraScript.Function.Events -> "events"
                }
            }
        }
        guarded {
            runtime.createV8ValueObject().use { host ->
                for ((key, function) in functions(runtime, exposed)) {
                    val call = IJavetDirectCallable.NoThisAndResult<Exception> { given: Array<out V8Value>? ->
                        try {
                            // Without arguments it is null.
                            function(given ?: emptyArray()) ?: runtime.createV8ValueUndefined()
                        } catch (error: Throwable) {
                            // The engine tells the script only that something failed.
                            Log.e(TAG, "$key failed", error)
                            throw error
                        }
                    }
                    host.bindFunction(JavetCallbackContext(key, JavetCallbackType.DirectCallNoThisAndResult, call))
                }
                val given = runtime.getExecutor("(${json(settings)})").execute<V8Value>()
                val named = runtime.getExecutor("(${json(kinds)})").execute<V8Value>()
                entry = runtime.getExecutor(prelude).setResourceName("tessera-bridge.js").execute<V8ValueFunction>()
                    .use { it.call<V8ValueFunction>(null, host, given, named) }
                given.close()
                named.close()
            }
        }
        val began = SystemClock.uptimeMillis()
        guarded { runtime.getExecutor(source).setResourceName(name).executeVoid() }
        settle()
        Log.i(TAG, "The script ran for ${SystemClock.uptimeMillis() - began} ms at its start")
        early.forEach { it() }
        early.clear()
    }

    /** Calls into the script. What it promised itself meanwhile runs before this returns. */
    fun dispatch(what: String, vararg given: Any?) {
        val entry = entry ?: return early.add { dispatch(what, *given) }.let {}
        guarded { entry.callVoid(null, what, *given) }
        settle()
    }

    /** Runs what the script promised itself, and says what nobody caught of it. */
    private fun settle() {
        runtime?.await()
        if (rejected.isEmpty()) return
        val left = rejected.values.toList()
        rejected.clear()
        for ((error, stack) in left) report(error, stack)
    }

    private inline fun guarded(run: () -> Unit) {
        try {
            run()
        } catch (error: BaseJavetScriptingException) {
            report(error.scriptingError?.detailedMessage ?: error.message.orEmpty(), error.scriptingError?.stack.orEmpty())
        }
    }

    private fun report(error: String, stack: String) {
        Log.e(TAG, "$error\n$stack")
        onError?.invoke(error, stack)
    }

    private fun text(value: V8Value) = value.toString()
    private fun int(value: V8Value) = (value as V8ValuePrimitive<*>).asInt()

    private fun functions(
        runtime: V8Runtime, exposed: Map<String, Map<String, TesseraScript.Function>>,
    ): Map<String, (Array<out V8Value>) -> V8Value?> = mapOf(
        "post" to { given ->
            try {
                deliver(reader.read(text(given[0])))
            } catch (error: Exception) {
                Log.e(TAG, "The script wrote a batch that cannot be read", error)
            }
            null
        },
        "log" to { given -> null.also { Log.println(int(given[0]), TAG, text(given[1])) } },
        "now" to { runtime.createV8ValueDouble(System.nanoTime() / 1e6) },
        "schedule" to { given ->
            val id = int(given[0])
            val work = Runnable {
                timers.remove(id)
                dispatch("timer", id)
            }
            timers[id] = work
            loop.postDelayed(work, Math.round((given[1] as V8ValuePrimitive<*>).asDouble()).coerceIn(0, Int.MAX_VALUE.toLong()))
            null
        },
        "unschedule" to { given -> null.also { timers.remove(int(given[0]))?.let(loop::removeCallbacks) } },
        "whenIdle" to {
            if (!isWaitingForIdle) {
                isWaitingForIdle = true
                loop.looper.queue.addIdleHandler {
                    isWaitingForIdle = false
                    dispatch("idle")
                    false
                }
            }
            null
        },
        "openUrl" to { given ->
            val address = text(given[0])
            null.also { scope.launch { context.openAddress(address) } }
        },
        "request" to { given ->
            send(int(given[0]), text(given[1]), text(given[2]), text(given[3]), (given[4] as? V8ValueArrayBuffer)?.toBytes())
            null
        },
        "cancel" to { given -> null.also { requests.remove(int(given[0]))?.cancel() } },
        "encodeUtf8" to { given -> buffer(runtime, text(given[0]).toByteArray()) },
        "decodeUtf8" to { given ->
            val text = String((given[0] as V8ValueArrayBuffer).toBytes())
            // As the web does, without the mark some files begin with.
            runtime.createV8ValueString(text.removePrefix("\uFEFF"))
        },
        "randomBytes" to { given -> buffer(runtime, ByteArray(maxOf(int(given[0]), 0)).also(random::nextBytes)) },
        "storageKeys" to { runtime.createV8ValueString(json(storage.keys())) },
        "storageGet" to { given -> storage.read(text(given[0]))?.let(runtime::createV8ValueString) ?: runtime.createV8ValueNull() },
        "storageSet" to { given -> null.also { storage.write(text(given[0]), text(given[1])) } },
        "storageRemove" to { given -> null.also { storage.write(text(given[0]), null) } },
        "left" to { given -> null.also { leaving.remove(int(given[0]))?.invoke() } },
        "call" to { given ->
            val function = exposed.getValue(text(given[0])).getValue(text(given[1]))
            call(function, int(given[2]), Value.parse(text(given[3])).list.orEmpty())
            null
        },
        "end" to { given -> null.also { streams.remove(int(given[0]))?.cancel() } },
    )

    private fun call(function: TesseraScript.Function, id: Int, given: List<Value>) {
        when (function) {
            is TesseraScript.Function.Action -> scope.launch(Dispatchers.Main) { function.run(given) }
            is TesseraScript.Function.Answer -> scope.launch(Dispatchers.Main) {
                // One that gives nothing back gives `Unit`, which the script has no word for.
                val answer = runCatching { json(function.run(given).takeIf { it != Unit }) }
                perform {
                    answer.onSuccess { dispatch("resolved", id, it) }
                        .onFailure { dispatch("rejected", id, it.message ?: it.toString()) }
                }
            }
            is TesseraScript.Function.Events -> streams[id] = scope.launch(Dispatchers.Main) {
                try {
                    // One that was ended may still have values on their way, which the script then drops.
                    function.open().collect { value -> json(value).let { perform { dispatch("event", id, it) } } }
                } catch (stopped: CancellationException) {
                    throw stopped
                } catch (error: Exception) {
                    perform { report("The app's events ended: $error", error.stackTraceToString()) }
                } finally {
                    perform {
                        streams -= id
                        dispatch("ended", id)
                    }
                }
            }
        }
    }

    private fun buffer(runtime: V8Runtime, bytes: ByteArray): V8Value =
        runtime.createV8ValueArrayBuffer(bytes.size).also { if (bytes.isNotEmpty()) it.fromBytes(bytes) }

    private fun send(id: Int, method: String, address: String, headers: String, body: ByteArray?) {
        // Later, as every other answer: the caller does not know the id yet.
        fun fail(why: String) { perform { if (requests.remove(id) != null) dispatch("failed", id, why) } }
        val request = try {
            Request.Builder().url(address).apply {
                for ((name, value) in Value.parse(headers).fields.orEmpty()) header(name, value.string.orEmpty())
                // Some methods have to have a body, if only an empty one.
                method(method, body?.toRequestBody() ?: if (method in setOf("POST", "PUT", "PATCH")) ByteArray(0).toRequestBody() else null)
            }.build()
        } catch (error: IllegalArgumentException) {
            perform { dispatch("failed", id, "Not a request that can be sent: ${error.message}") }
            return
        }
        val call = client.newCall(request)
        requests[id] = call
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) = fail(e.message ?: "No answer")

            override fun onResponse(call: Call, response: Response) {
                val bytes = try {
                    response.use { it.body.bytes() }
                } catch (error: IOException) {
                    return fail(error.message ?: "The answer broke off")
                }
                val fields = json(response.headers.toMultimap().mapValues { (_, values) -> values.joinToString(", ") })
                perform {
                    if (requests.remove(id) == null) return@perform
                    val runtime = runtime ?: return@perform
                    buffer(runtime, bytes).use { dispatch("answered", id, response.code, fields, it) }
                }
            }
        })
    }

    private companion object {
        const val STACK = 8L shl 20

        /** V8 has to be told of the larger stack too, and where the languages are, once and before the first script. */
        fun prepareEngine(context: Context) = synchronized(this) {
            val flags = V8RuntimeOptions.V8_FLAGS
            if (flags.isSealed) return@synchronized
            flags.setCustomFlags("--stack-size=${(STACK shr 10) * 3 / 4}")
            flags.setIcuDataFile(languages(context).path)
        }

        /** It has to be a file. One is made for each version of the app, as the data may differ. */
        private fun languages(context: Context): File {
            val version = context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime
            val file = File(context.noBackupFilesDir, "tessera/icudtl-$version.dat")
            if (file.exists()) return file
            file.parentFile!!.deleteRecursively()
            file.parentFile!!.mkdirs()
            val part = File(file.path + ".part")
            context.assets.open("tessera/icudtl.dat").use { from ->
                part.outputStream().use {
                    from.copyTo(it)
                    // On the disk before it has its name, or a phone that dies now would have half of it for good.
                    it.fd.sync()
                }
            }
            check(part.renameTo(file)) { "The language data could not be written" }
            return file
        }
    }
}
