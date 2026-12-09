package io.pureportal.northstar

import android.app.Activity
import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

@InvokeArg
class SecureEntry {
  lateinit var key: String
  var value: String? = null
}

@TauriPlugin
class SecureStorePlugin(activity: Activity) : Plugin(activity) {
  private val preferences = activity.getSharedPreferences("northstar-secure-store", Context.MODE_PRIVATE)

  private fun secretKey(): SecretKey {
    val keyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
    (keyStore.getKey(ALIAS, null) as SecretKey?)?.let { return it }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
    generator.init(
      KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .build(),
    )
    return generator.generateKey()
  }

  @Command
  fun get(invoke: Invoke) {
    val entry = invoke.parseArgs(SecureEntry::class.java)
    val result = JSObject()
    val stored = preferences.getString(entry.key, null)
    if (stored != null) {
      try {
        val bytes = Base64.decode(stored, Base64.NO_WRAP)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(TAG_BITS, bytes, 0, IV_BYTES))
        result.put("value", String(cipher.doFinal(bytes, IV_BYTES, bytes.size - IV_BYTES), Charsets.UTF_8))
      } catch (error: GeneralSecurityException) {
        preferences.edit().remove(entry.key).apply()
      }
    }
    invoke.resolve(result)
  }

  @Command
  fun set(invoke: Invoke) {
    val entry = invoke.parseArgs(SecureEntry::class.java)
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.ENCRYPT_MODE, secretKey())
    val sealed = cipher.iv + cipher.doFinal(entry.value.orEmpty().toByteArray(Charsets.UTF_8))
    preferences.edit().putString(entry.key, Base64.encodeToString(sealed, Base64.NO_WRAP)).apply()
    invoke.resolve()
  }

  @Command
  fun delete(invoke: Invoke) {
    val entry = invoke.parseArgs(SecureEntry::class.java)
    preferences.edit().remove(entry.key).apply()
    invoke.resolve()
  }

  private companion object {
    const val KEYSTORE = "AndroidKeyStore"
    const val ALIAS = "northstar-tokens"
    const val TRANSFORMATION = "AES/GCM/NoPadding"
    const val TAG_BITS = 128
    const val IV_BYTES = 12
  }
}
