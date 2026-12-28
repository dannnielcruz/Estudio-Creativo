package app.estudiocreativo.desktop

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import java.io.File
import java.util.UUID

/**
 * Archivos que otra app entrega con «Abrir con» o «Compartir»: llegan como `content://`, sin ruta.
 * Se copian a la caché conservando su nombre para que la interfaz sepa qué son. La llama Rust por JNI.
 */
object IncomingFiles {
    private fun folder(ctx: Context) = File(ctx.cacheDir, "abiertos")

    /** Devuelve la ruta de la copia, o "" si no se pudo leer. */
    @JvmStatic
    fun copy(ctx: Context, uri: String): String = try {
        val source = Uri.parse(uri)
        var name: String? = null
        ctx.contentResolver.query(source, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) name = it.getString(0)
        }
        var file = (name ?: source.lastPathSegment ?: "archivo").substringAfterLast('/').replace('\\', '_')
        if (file.isBlank() || file == "." || file == "..") file = "archivo"
        if (!file.contains('.')) {
            val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(ctx.contentResolver.getType(source))
            if (ext != null) file = "$file.$ext"
        }
        val target = File(File(folder(ctx), UUID.randomUUID().toString()).apply { mkdirs() }, file)
        ctx.contentResolver.openInputStream(source)!!.use { input -> target.outputStream().use { input.copyTo(it) } }
        target.absolutePath
    } catch (e: Exception) {
        ""
    }

    /** Borra las copias de la vez anterior (la interfaz ya cargó su contenido en el proyecto). */
    @JvmStatic
    fun clean(ctx: Context): String {
        folder(ctx).deleteRecursively()
        return ""
    }
}
