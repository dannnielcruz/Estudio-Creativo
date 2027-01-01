package app.estudiocreativo.desktop

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.media.MediaRecorder
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.DisplayMetrics
import android.view.WindowManager
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer

/**
 * Grabar la pantalla en la tablet (ADR 0128). La vista web de Android no puede capturar, así que se usa
 * MediaProjection: el sistema pide permiso cada vez, un aviso fijo deja detener y el video queda en la
 * caché de la app, de donde lo lee la interfaz. La llama Rust por JNI (screenrec.rs).
 */
object ScreenRecorder {
    // "idle", "asking", "recording", "done" o "error".
    @Volatile var state = "idle"
    @Volatile var error = ""
    @Volatile var seconds = 0.0
    @Volatile var level = 0.0
    @Volatile var mic = false
    @Volatile var sound = false
    @Volatile var stopRequested = false
    @Volatile var discarded = false
    var maxSeconds = 900

    fun file(ctx: Context) = File(ctx.cacheDir, "screenrec.mp4")

    fun fail(message: String) {
        error = message
        state = "error"
    }

    /** `arg` = "mic,sound,maxSeconds" (1 o 0). */
    @JvmStatic
    fun start(ctx: Context, arg: String): String {
        if (state == "asking" || state == "recording") return "busy"
        val parts = arg.split(",")
        mic = parts.getOrNull(0) == "1"
        sound = parts.getOrNull(1) == "1" && Build.VERSION.SDK_INT >= 29
        maxSeconds = parts.getOrNull(2)?.toIntOrNull() ?: 900
        error = ""
        seconds = 0.0
        level = 0.0
        stopRequested = false
        discarded = false
        file(ctx).delete()
        state = "asking"
        ctx.startActivity(Intent(ctx, ScreenRecordActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return "started"
    }

    @JvmStatic
    fun status(ctx: Context): String {
        return JSONObject()
            .put("state", state)
            .put("error", error)
            .put("seconds", seconds)
            .put("level", level)
            .put("mic", mic)
            .put("sound", sound)
            .put("size", if (state == "done") file(ctx).length() else 0L)
            .toString()
    }

    @JvmStatic
    fun stop(ctx: Context): String {
        stopRequested = true
        return ""
    }

    @JvmStatic
    fun discard(ctx: Context): String {
        discarded = true
        stopRequested = true
        if (state != "recording") {
            state = "idle"
            file(ctx).delete()
        }
        return ""
    }
}

/** Ventana transparente que pide los permisos y arranca el servicio. */
class ScreenRecordActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState != null) return
        val wanted = mutableListOf<String>()
        if ((ScreenRecorder.mic || ScreenRecorder.sound) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            wanted.add(Manifest.permission.RECORD_AUDIO)
        }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            wanted.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (wanted.isEmpty()) askScreen() else requestPermissions(wanted.toTypedArray(), 1)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        // Sin el aviso se puede grabar; sin micrófono, no lo que se pidió.
        if ((ScreenRecorder.mic || ScreenRecorder.sound) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            ScreenRecorder.fail("No hay permiso para grabar audio. Actívalo en Ajustes → Apps → Estudio Creativo → Permisos, o graba sin audio.")
            finish()
            return
        }
        askScreen()
    }

    @Suppress("DEPRECATION")
    private fun askScreen() {
        val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        startActivityForResult(manager.createScreenCaptureIntent(), 2)
    }

    @Deprecated("La API nueva exige AndroidX en esta ventana")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (resultCode != RESULT_OK || data == null) {
            ScreenRecorder.fail("No se dio permiso para grabar la pantalla.")
        } else {
            val service = Intent(this, ScreenRecordService::class.java).putExtra("code", resultCode).putExtra("data", data)
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(service) else startService(service)
        }
        finish()
    }
}

class ScreenRecordService : Service() {
    private var worker: Thread? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "stop") {
            ScreenRecorder.stopRequested = true
            return START_NOT_STICKY
        }
        if (worker != null || intent == null) return START_NOT_STICKY
        try {
            foreground()
            @Suppress("DEPRECATION")
            val data = intent.getParcelableExtra<Intent>("data")!!
            val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            val projection = manager.getMediaProjection(intent.getIntExtra("code", 0), data)!!
            // Android 14 exige avisar antes de crear la pantalla virtual; también llega al pulsar «Detener» del sistema.
            projection.registerCallback(object : MediaProjection.Callback() {
                override fun onStop() {
                    ScreenRecorder.stopRequested = true
                }
            }, Handler(Looper.getMainLooper()))
            ScreenRecorder.state = "recording"
            worker = Thread { record(projection) }.also { it.start() }
        } catch (e: Exception) {
            ScreenRecorder.fail("No se pudo empezar a grabar: ${e.message}")
            stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun foreground() {
        val notifications = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            notifications.createNotificationChannel(NotificationChannel("screenrec", "Grabación de pantalla", NotificationManager.IMPORTANCE_LOW))
        }
        val stop = PendingIntent.getService(this, 0, Intent(this, ScreenRecordService::class.java).setAction("stop"), PendingIntent.FLAG_IMMUTABLE)
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, "screenrec") else Notification.Builder(this)
        @Suppress("DEPRECATION")
        val notification = builder
            .setSmallIcon(android.R.drawable.presence_video_online)
            .setContentTitle("Grabando la pantalla")
            .setContentText("Estudio Creativo")
            .setOngoing(true)
            .setUsesChronometer(true)
            .addAction(android.R.drawable.ic_media_pause, "Detener", stop)
            .build()
        if (Build.VERSION.SDK_INT >= 29) {
            var type = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            if (Build.VERSION.SDK_INT >= 30 && (ScreenRecorder.mic || ScreenRecorder.sound)) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            startForeground(41, notification, type)
        } else {
            startForeground(41, notification)
        }
    }

    private fun record(projection: MediaProjection) {
        var display: VirtualDisplay? = null
        var writer: Writer? = null
        var video: MediaCodec? = null
        var audio: MediaCodec? = null
        var voice: AudioRecord? = null
        var computer: AudioRecord? = null
        try {
            val metrics = DisplayMetrics()
            @Suppress("DEPRECATION")
            (getSystemService(Context.WINDOW_SERVICE) as WindowManager).defaultDisplay.getRealMetrics(metrics)
            // Como mucho 1920 px de lado, en múltiplos de 16 para cualquier codificador.
            val scale = minOf(1.0, 1920.0 / maxOf(metrics.widthPixels, metrics.heightPixels))
            val width = (metrics.widthPixels * scale).toInt() / 16 * 16
            val height = (metrics.heightPixels * scale).toInt() / 16 * 16
            val videoFormat = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                setInteger(MediaFormat.KEY_BIT_RATE, 4_000_000)
                setInteger(MediaFormat.KEY_FRAME_RATE, 30)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
                // Con la pantalla quieta se repite el último cuadro.
                setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 100_000L)
            }
            video = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            video.configure(videoFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            val surface = video.createInputSurface()
            val withAudio = ScreenRecorder.mic || ScreenRecorder.sound
            if (ScreenRecorder.mic) voice = microphone()
            if (ScreenRecorder.sound && Build.VERSION.SDK_INT >= 29) computer = playback(projection)
            if (withAudio) {
                val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, RATE, 1).apply {
                    setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
                    setInteger(MediaFormat.KEY_BIT_RATE, 128_000)
                    setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, CHUNK * 4)
                }
                audio = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
                audio.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                audio.start()
            }
            video.start()
            writer = Writer(ScreenRecorder.file(this), if (withAudio) 2 else 1)
            display = projection.createVirtualDisplay("estudio", width, height, metrics.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, surface, null, null)
            voice?.startRecording()
            computer?.startRecording()

            val origin = System.nanoTime() / 1000
            var samples = 0L
            val mine = ShortArray(CHUNK)
            val theirs = ShortArray(CHUNK)
            while (!ScreenRecorder.stopRequested) {
                ScreenRecorder.seconds = (System.nanoTime() / 1000 - origin) / 1e6
                if (ScreenRecorder.seconds >= ScreenRecorder.maxSeconds) break
                if (audio != null) {
                    val count = read(voice, computer, mine, theirs)
                    if (count > 0) {
                        var peak = 0
                        for (i in 0 until count) peak = maxOf(peak, Math.abs(mine[i].toInt()))
                        ScreenRecorder.level = minOf(1.0, peak / 32767.0)
                        val index = audio.dequeueInputBuffer(10_000)
                        if (index >= 0) {
                            val buffer = audio.getInputBuffer(index)!!
                            buffer.clear()
                            buffer.asShortBuffer().put(mine, 0, count)
                            audio.queueInputBuffer(index, 0, count * 2, samples * 1_000_000 / RATE, 0)
                        }
                        samples += count
                    }
                    drain(audio, writer, 1, 0, false)
                } else {
                    Thread.sleep(20)
                }
                drain(video, writer, 0, origin, false)
            }
            video.signalEndOfInputStream()
            if (audio != null) {
                val index = audio.dequeueInputBuffer(100_000)
                if (index >= 0) audio.queueInputBuffer(index, 0, 0, samples * 1_000_000 / RATE, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                drain(audio, writer, 1, 0, true)
            }
            drain(video, writer, 0, origin, true)
            val wrote = writer.close()
            writer = null
            if (ScreenRecorder.discarded) {
                ScreenRecorder.file(this).delete()
                ScreenRecorder.state = "idle"
            } else if (wrote) {
                ScreenRecorder.state = "done"
            } else {
                ScreenRecorder.fail("La grabación salió vacía.")
            }
        } catch (e: Exception) {
            ScreenRecorder.fail("La grabación se interrumpió: ${e.message}")
        } finally {
            runCatching { writer?.close() }
            runCatching { display?.release() }
            runCatching { voice?.stop(); voice?.release() }
            runCatching { computer?.stop(); computer?.release() }
            runCatching { video?.stop(); video?.release() }
            runCatching { audio?.stop(); audio?.release() }
            runCatching { projection.stop() }
            worker = null
            @Suppress("DEPRECATION")
            stopForeground(true)
            stopSelf()
        }
    }

    @SuppressLint("MissingPermission")
    private fun microphone(): AudioRecord =
        AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, CHUNK * 8)

    @SuppressLint("MissingPermission", "NewApi")
    private fun playback(projection: MediaProjection): AudioRecord {
        val config = AudioPlaybackCaptureConfiguration.Builder(projection)
            .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
            .addMatchingUsage(AudioAttributes.USAGE_GAME)
            .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
            .build()
        val format = AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_IN_MONO).build()
        return AudioRecord.Builder().setAudioFormat(format).setBufferSizeInBytes(CHUNK * 8).setAudioPlaybackCaptureConfig(config).build()
    }

    /** Lee un trozo y deja en `out` la mezcla de micrófono y sonido del equipo. */
    private fun read(voice: AudioRecord?, computer: AudioRecord?, out: ShortArray, other: ShortArray): Int {
        if (voice == null) return computer?.read(out, 0, CHUNK) ?: 0
        val count = voice.read(out, 0, CHUNK)
        if (computer != null && count > 0) {
            // Sin bloquear: si no suena nada, la voz no se detiene.
            val got = maxOf(0, computer.read(other, 0, count, AudioRecord.READ_NON_BLOCKING))
            for (i in 0 until got) out[i] = (out[i] + other[i]).coerceIn(-32768, 32767).toShort()
        }
        return count
    }

    private fun drain(codec: MediaCodec, writer: Writer, track: Int, origin: Long, toEnd: Boolean) {
        val info = MediaCodec.BufferInfo()
        val deadline = System.currentTimeMillis() + 3000
        while (true) {
            val index = codec.dequeueOutputBuffer(info, if (toEnd) 10_000 else 0)
            if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                writer.format(track, codec.outputFormat)
            } else if (index >= 0) {
                if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
                    info.presentationTimeUs = maxOf(0L, info.presentationTimeUs - origin)
                    writer.sample(track, codec.getOutputBuffer(index)!!, info)
                }
                codec.releaseOutputBuffer(index, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
            } else if (!toEnd || System.currentTimeMillis() > deadline) {
                return
            }
        }
    }

    /** El contenedor solo empieza cuando conoce el formato de todas las pistas: lo anterior se guarda. */
    private class Writer(file: File, private val tracks: Int) {
        private val muxer = MediaMuxer(file.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        private val ids = HashMap<Int, Int>()
        private val waiting = ArrayList<Triple<Int, ByteBuffer, MediaCodec.BufferInfo>>()
        private var started = false
        private var written = false
        private var closed = false

        fun format(track: Int, format: MediaFormat) {
            ids[track] = muxer.addTrack(format)
            if (ids.size < tracks) return
            muxer.start()
            started = true
            for ((t, data, info) in waiting) write(t, data, info)
            waiting.clear()
        }

        fun sample(track: Int, data: ByteBuffer, info: MediaCodec.BufferInfo) {
            data.position(info.offset)
            data.limit(info.offset + info.size)
            if (started) return write(track, data, info)
            if (waiting.size > 600) return
            val copy = ByteBuffer.allocate(info.size)
            copy.put(data)
            copy.flip()
            waiting.add(Triple(track, copy, MediaCodec.BufferInfo().apply { set(0, info.size, info.presentationTimeUs, info.flags) }))
        }

        private fun write(track: Int, data: ByteBuffer, info: MediaCodec.BufferInfo) {
            muxer.writeSampleData(ids[track]!!, data, info)
            written = true
        }

        fun close(): Boolean {
            if (closed) return written
            closed = true
            if (started) runCatching { muxer.stop() }
            muxer.release()
            return written
        }
    }

    private companion object {
        const val RATE = 48000
        const val CHUNK = 2048
    }
}
