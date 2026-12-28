package app.estudiocreativo.desktop

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import java.io.File

/**
 * Instala un APK ya descargado con PackageInstaller. La llama el código Rust por JNI (android_update.rs).
 * Si la app es el instalador de origen de la versión actual, Android 12+ actualiza sin pedir confirmación;
 * si no, el sistema muestra su pantalla de confirmación (la abrimos aquí). Android solo acepta el APK
 * si está firmado con la misma llave que el instalado.
 */
object ApkInstaller {
    private const val ACTION = "app.estudiocreativo.desktop.APK_INSTALL_STATUS"
    private const val TAG = "ApkInstaller"
    private var receiver: BroadcastReceiver? = null

    // Lo último que dijo Android sobre la instalación en curso; la interfaz lo consulta con status().
    @Volatile private var state = "idle"
    @Volatile private var confirm: Intent? = null
    @Volatile private var session = -1

    /** Devuelve "started" o "needs_permission" (se abrió el ajuste «instalar apps desconocidas» para esta app). */
    @JvmStatic
    fun install(ctx: Context, path: String): String {
        val app = ctx.applicationContext
        if (Build.VERSION.SDK_INT >= 26 && !app.packageManager.canRequestPackageInstalls()) {
            val i = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.packageName))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            app.startActivity(i)
            return "needs_permission"
        }
        register(app)
        val installer = app.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        if (Build.VERSION.SDK_INT >= 31) {
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        // Los intentos anteriores que quedaron a medias ocupan espacio y pueden estorbar al nuevo.
        session = -1
        confirm = null
        installer.mySessions.forEach { runCatching { installer.abandonSession(it.sessionId) } }
        val id = installer.createSession(params)
        session = id
        state = "pending"
        val file = File(path)
        installer.openSession(id).use { session ->
            file.inputStream().use { input ->
                session.openWrite("estudio.apk", 0, file.length()).use { out ->
                    input.copyTo(out)
                    session.fsync(out)
                }
            }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val pi = PendingIntent.getBroadcast(app, id, Intent(ACTION).setPackage(app.packageName), flags)
            session.commit(pi.intentSender)
        }
        return "started"
    }

    /** "idle", "pending" (sin respuesta aún), "confirm" (falta aceptar), "success" o "failed:<código>:<detalle>". */
    @JvmStatic
    fun status(ctx: Context): String = state

    /** Vuelve a abrir la pantalla de confirmación del sistema, por si no apareció o se cerró. */
    @JvmStatic
    fun confirm(ctx: Context): String {
        val i = confirm ?: return "none"
        ctx.applicationContext.startActivity(i)
        return "opened"
    }

    /** Abre la descarga del APK en el navegador, para instalarlo a mano encima de la app. */
    @JvmStatic
    fun browse(ctx: Context, url: String): String {
        ctx.applicationContext.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return "opened"
    }

    private fun register(app: Context) {
        if (receiver != null) return
        val r = object : BroadcastReceiver() {
            @Suppress("DEPRECATION")
            override fun onReceive(c: Context, intent: Intent) {
                // Las respuestas de intentos abandonados no cuentan.
                if (intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) != session) return
                val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
                val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: ""
                Log.i(TAG, "estado=$status $message")
                if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    val i = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                    i?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    confirm = i
                    if (i == null) {
                        state = "failed:1:Android no envió la pantalla de confirmación"
                        return
                    }
                    state = "confirm"
                    try {
                        c.startActivity(i)
                    } catch (e: Exception) {
                        Log.w(TAG, "no se pudo abrir la confirmación", e)
                    }
                } else {
                    confirm = null
                    state = if (status == PackageInstaller.STATUS_SUCCESS) "success" else "failed:$status:$message"
                }
            }
        }
        val filter = IntentFilter(ACTION)
        val handler = Handler(Looper.getMainLooper())
        if (Build.VERSION.SDK_INT >= 33) {
            app.registerReceiver(r, filter, null, handler, Context.RECEIVER_NOT_EXPORTED)
        } else {
            app.registerReceiver(r, filter, null, handler)
        }
        receiver = r
    }
}
