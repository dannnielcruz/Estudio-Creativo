package app.estudiocreativo.desktop

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * OneDrive y Dropbox en la tablet (ADR 0077): abre el inicio de sesión en el navegador del sistema y
 * guarda el permiso duradero cifrado con una llave de Android Keystore, que no sale del equipo.
 * La llama Rust por JNI. Los permisos nunca se escriben en el registro.
 */
object CloudAuth {
    private const val ALIAS = "estudio-cuentas-nube"
    private const val PREFS = "cuentas_nube"
    private const val AES = "AES/GCM/NoPadding"

    @JvmStatic
    fun open(ctx: Context, url: String): String = try {
        require(url.startsWith("https://"))
        ctx.applicationContext.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        "ok:"
    } catch (e: Exception) {
        "error:No se pudo abrir el navegador."
    }

    /** "ok:<secreto>", "none" (no hay, o ya no se puede descifrar) o "error:<mensaje>". */
    @JvmStatic
    fun load(ctx: Context, account: String): String {
        val saved = prefs(ctx).getString(account, null) ?: return "none"
        return try {
            val (iv, data) = saved.split(':', limit = 2).map { Base64.decode(it, Base64.NO_WRAP) }
            val cipher = Cipher.getInstance(AES)
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
            "ok:" + String(cipher.doFinal(data), Charsets.UTF_8)
        } catch (e: Exception) {
            // Copia restaurada en otro equipo o llave borrada: hay que volver a conectar.
            "none"
        }
    }

    /** `entry` es "<cuenta>\n<secreto>". */
    @JvmStatic
    fun save(ctx: Context, entry: String): String = try {
        val (account, secret) = entry.split('\n', limit = 2)
        val cipher = Cipher.getInstance(AES)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val data = cipher.doFinal(secret.toByteArray(Charsets.UTF_8))
        val value = Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(data, Base64.NO_WRAP)
        check(prefs(ctx).edit().putString(account, value).commit())
        "ok:"
    } catch (e: Exception) {
        "error:No se pudo guardar el permiso en la tablet."
    }

    @JvmStatic
    fun delete(ctx: Context, account: String): String =
        if (prefs(ctx).edit().remove(account).commit()) "ok:" else "error:No se pudo borrar el permiso de la tablet."

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        )
        return generator.generateKey()
    }
}
