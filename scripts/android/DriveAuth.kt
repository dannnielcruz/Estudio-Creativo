package app.estudiocreativo.desktop

import android.accounts.Account
import android.app.Activity
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Bundle
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.ClearTokenRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.Scope
import com.google.android.gms.tasks.Tasks
import java.util.concurrent.TimeUnit

/**
 * Google Drive en la tablet (ADR 0074). Android no permite el inicio de sesión de escritorio (ni
 * navegador con redirección local ni WebView): se usa la autorización de Google Play Services. Google
 * reconoce la app por su paquete y la huella de la llave de firma, sin identificadores ni secretos.
 * La app no guarda ningún permiso: Play Services lo custodia y entrega un token de acceso cada vez.
 * La llama Rust por JNI (google_native.rs). Los tokens nunca se escriben en el registro.
 */
object DriveAuth {
    // Los mismos permisos que en Mac y Windows.
    private val scopes = listOf(
        Scope("https://www.googleapis.com/auth/drive.readonly"),
        Scope("https://www.googleapis.com/auth/drive.file")
    )

    // "idle", "pending", "ok:<token>", "cancelled" o "error:<mensaje>" del inicio de sesión en curso.
    @Volatile private var state = "idle"
    @Volatile var consent: PendingIntent? = null
        private set
    // Las respuestas de un intento cancelado no cuentan.
    @Volatile private var attempt = 0

    /** Empieza «Conectar»: el sistema deja elegir la cuenta y aceptar los permisos. */
    @JvmStatic
    fun start(ctx: Context): String {
        val app = ctx.applicationContext
        val mine = ++attempt
        state = "pending"
        consent = null
        val request = AuthorizationRequest.builder()
            .setRequestedScopes(scopes)
            .setPrompt(AuthorizationRequest.Prompt.SELECT_ACCOUNT)
            .build()
        Identity.getAuthorizationClient(app).authorize(request)
            .addOnSuccessListener { result ->
                if (mine != attempt) return@addOnSuccessListener
                if (result.hasResolution()) {
                    consent = result.pendingIntent
                    app.startActivity(Intent(app, DriveAuthActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } else {
                    finish(result)
                }
            }
            .addOnFailureListener { e -> if (mine == attempt) state = "error:" + explain(e) }
        return "started"
    }

    @JvmStatic
    fun status(ctx: Context): String {
        val s = state
        if (s != "pending") state = "idle" // el resultado se entrega una sola vez: el token no se queda aquí
        return s
    }

    @JvmStatic
    fun cancel(ctx: Context): String {
        attempt++
        consent = null
        state = "idle"
        return ""
    }

    /** Token para una cuenta ya autorizada, sin mostrar nada: "ok:<token>", "reauth" o "error:<mensaje>". */
    @JvmStatic
    fun token(ctx: Context, email: String): String = try {
        val request = AuthorizationRequest.builder()
            .setRequestedScopes(scopes)
            .setAccount(Account(email, "com.google"))
            .build()
        val result = Tasks.await(Identity.getAuthorizationClient(ctx.applicationContext).authorize(request), 30, TimeUnit.SECONDS)
        val token = result.accessToken
        if (result.hasResolution() || token == null) "reauth" else "ok:$token"
    } catch (e: Exception) {
        "error:" + explain(e.cause ?: e)
    }

    /** Olvida un token guardado por Play Services (caducado, o al desconectar la cuenta). */
    @JvmStatic
    fun clear(ctx: Context, token: String): String = try {
        val request = ClearTokenRequest.builder().setToken(token).build()
        Tasks.await(Identity.getAuthorizationClient(ctx.applicationContext).clearToken(request), 10, TimeUnit.SECONDS)
        "ok"
    } catch (e: Exception) {
        "error:" + explain(e.cause ?: e)
    }

    fun deliver(ctx: Context, resultCode: Int, data: Intent?) {
        consent = null
        if (state != "pending") return
        if (data == null) {
            state = "cancelled"
            return
        }
        try {
            finish(Identity.getAuthorizationClient(ctx).getAuthorizationResultFromIntent(data))
        } catch (e: ApiException) {
            // 16 = la persona cerró la ventana.
            state = if (e.statusCode == 16 || (resultCode != Activity.RESULT_OK && e.statusCode == 13)) "cancelled" else "error:" + explain(e)
        }
    }

    fun abort(message: String) {
        if (state == "pending") state = "error:$message"
    }

    private fun finish(result: AuthorizationResult) {
        val token = result.accessToken
        state = when {
            token == null -> "error:Google no entregó el permiso. Inténtalo de nuevo."
            // Google permite desmarcar permisos uno a uno: sin los dos la app no puede abrir o guardar.
            !scopes.all { it.scopeUri in result.grantedScopes } -> "error:Faltan permisos. Vuelve a conectar y deja marcadas las dos casillas de Drive."
            else -> "ok:$token"
        }
    }

    private fun explain(e: Throwable): String = when ((e as? ApiException)?.statusCode) {
        7 -> "Sin conexión con Google. Revisa la red e inténtalo de nuevo."
        10 -> "Google no reconoce esta instalación: falta registrar la app para Android (paquete y huella de la llave)."
        null -> "No se pudo hablar con Google Play Services (${e.javaClass.simpleName})."
        else -> "Google respondió con el error ${(e as ApiException).statusCode}."
    }
}

/** Actividad transparente que solo muestra la ventana de Google y entrega el resultado a DriveAuth. */
class DriveAuthActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState != null) return // recreada: la ventana de Google sigue abierta
        val pending = DriveAuth.consent
        if (pending == null) {
            finish()
            return
        }
        try {
            startIntentSenderForResult(pending.intentSender, REQUEST, null, 0, 0, 0)
        } catch (e: Exception) {
            DriveAuth.abort("No se pudo abrir la ventana de Google.")
            finish()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQUEST) DriveAuth.deliver(applicationContext, resultCode, data)
        finish()
    }

    private companion object {
        const val REQUEST = 53682
    }
}
