package tessera

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Where a script's `localStorage` is kept. The script waits for each call, on a thread of its own. */
interface TesseraStorage {
    fun keys(): List<String>
    fun read(key: String): String?

    /** Null removes it. */
    fun write(key: String, value: String?)

    companion object {
        /** In the app's own settings, as they are. */
        fun preferences(context: Context, name: String = "tessera"): TesseraStorage =
            Preferences(context.getSharedPreferences(name, Context.MODE_PRIVATE))

        /**
         * The same, but locked with a key that never leaves the device, for a script that keeps its session in there. What
         * is locked cannot be read on another device, so leave `name` out of the app's backups.
         */
        fun locked(context: Context, name: String): TesseraStorage =
            Locked(context.getSharedPreferences(name, Context.MODE_PRIVATE), "tessera.$name")
    }
}

private class Preferences(private val kept: SharedPreferences) : TesseraStorage {
    override fun keys() = kept.all.keys.sorted()
    override fun read(key: String): String? = kept.getString(key, null)
    override fun write(key: String, value: String?) = kept.edit().putString(key, value).apply()
}

private class Locked(private val kept: SharedPreferences, private val alias: String) : TesseraStorage {
    private val key: SecretKey by lazy {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getEntry(alias, null) as? KeyStore.SecretKeyEntry)?.secretKey
            ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
                val purposes = KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
                init(
                    KeyGenParameterSpec.Builder(alias, purposes).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build(),
                )
                generateKey()
            }
    }

    override fun keys() = kept.all.keys.filter { read(it) != null }.sorted()

    /** One that cannot be unlocked any more counts as gone, as for a browser whose data was cleared. */
    override fun read(key: String): String? {
        val stored = kept.getString(key, null) ?: return null
        return runCatching {
            val bytes = Base64.decode(stored, Base64.NO_WRAP)
            val cipher = Cipher.getInstance(CIPHER)
            cipher.init(Cipher.DECRYPT_MODE, this.key, GCMParameterSpec(128, bytes, 0, IV))
            // The name belongs to the value, so nobody can put one in the place of another.
            cipher.updateAAD(key.toByteArray())
            String(cipher.doFinal(bytes, IV, bytes.size - IV))
        }.onFailure { Log.e("Tessera", "A stored value cannot be unlocked", it) }.getOrNull()
    }

    override fun write(key: String, value: String?) {
        if (value == null) return kept.edit().remove(key).apply()
        runCatching {
            val cipher = Cipher.getInstance(CIPHER)
            cipher.init(Cipher.ENCRYPT_MODE, this.key)
            cipher.updateAAD(key.toByteArray())
            kept.edit().putString(key, Base64.encodeToString(cipher.iv + cipher.doFinal(value.toByteArray()), Base64.NO_WRAP)).apply()
        }.onFailure { Log.e("Tessera", "A value cannot be stored", it) }
    }

    private companion object {
        const val CIPHER = "AES/GCM/NoPadding"
        const val IV = 12
    }
}
