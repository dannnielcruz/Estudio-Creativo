package app.estudiocreativo.desktop

import android.app.Activity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/**
 * Oculta o muestra las barras del sistema para el modo de dibujo (la WebView no admite pantalla completa). La llama el
 * código Rust por JNI (immersive.rs) en el hilo de la interfaz. Deslizando desde el borde reaparecen un momento.
 */
object Immersive {
    @JvmStatic
    fun set(activity: Activity, on: Boolean) {
        val controller = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        if (on) controller.hide(WindowInsetsCompat.Type.systemBars()) else controller.show(WindowInsetsCompat.Type.systemBars())
    }
}
