package app.estudiocreativo.desktop

import android.app.Activity
import android.app.Presentation
import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.Color
import android.hardware.display.DisplayManager
import android.util.Base64
import android.view.Display
import android.widget.ImageView

/**
 * El lienzo en un monitor externo mientras se dibuja en la tableta. Solo muestra imágenes que envía la app; si algo
 * falla se cierra y devuelve `false`, sin tocar lo demás. Lo llama external.rs por JNI.
 */
object ExternalMonitor {
    private var presentation: Presentation? = null
    private var image: ImageView? = null

    private fun display(activity: Activity): Display? =
        (activity.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager)
            .getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION)
            .firstOrNull()

    /** `action`: "status", "start", "frame" (con JPEG en base64) o "stop". */
    @JvmStatic
    fun run(activity: Activity, action: String, data: String): Boolean =
        try {
            when (action) {
                "status" -> display(activity) != null
                "start" -> {
                    stop()
                    val target = display(activity)
                    if (target == null) false
                    else {
                        activity.runOnUiThread { show(activity, target) }
                        true
                    }
                }
                "frame" -> {
                    val bytes = Base64.decode(data, Base64.DEFAULT)
                    val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                    val shown = presentation?.isShowing != false && display(activity) != null
                    if (bitmap != null) activity.runOnUiThread { image?.setImageBitmap(bitmap) }
                    shown
                }
                else -> {
                    activity.runOnUiThread { stop() }
                    true
                }
            }
        } catch (e: Exception) {
            false
        }

    private fun show(activity: Activity, target: Display) {
        try {
            val p = Presentation(activity, target)
            val view = ImageView(p.context)
            view.setBackgroundColor(Color.rgb(24, 24, 26))
            view.scaleType = ImageView.ScaleType.FIT_CENTER
            p.setContentView(view)
            p.show()
            presentation = p
            image = view
        } catch (e: Exception) {
            stop()
        }
    }

    private fun stop() {
        try {
            presentation?.dismiss()
        } catch (e: Exception) {
            // La pantalla ya no estaba.
        }
        presentation = null
        image = null
    }
}
