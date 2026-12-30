package app.estudiocreativo.desktop

import android.app.Activity
import android.view.View
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/**
 * Android 15 dibuja la app debajo de la barra de estado y la de navegación: sin este margen los botones de arriba quedan
 * bajo el reloj. La llama MainActivity (lo añade setup.sh). En el modo de dibujo a pantalla completa (Immersive) las
 * barras se ocultan, el margen queda en cero y el lienzo ocupa todo. El teclado no se toca.
 */
object SystemBars {
    fun fit(activity: Activity) {
        val content = activity.findViewById<View>(android.R.id.content)
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
            val types = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            val bars = insets.getInsets(types)
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            // La WebView recibe las barras en cero para no descontarlas dos veces.
            WindowInsetsCompat.Builder(insets).setInsets(types, Insets.NONE).build()
        }
    }
}
