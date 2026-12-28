package com.reyhaan07.aiscroll

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.Matrix
import android.hardware.display.DisplayManager
import android.os.SystemClock
import android.util.Log
import android.util.Size
import android.view.Choreographer
import android.view.Display
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import java.util.concurrent.Executors

/** Keeps the front camera and the gesture engine running, also while another app is in front. */
class HandService : LifecycleService() {
    private val worker = Executors.newSingleThreadExecutor()
    private var detector: HandDetector? = null // worker thread only
    private val engine = GestureEngine(Hub.options)
    private var lastGlide = 0.0
    private var alive = false

    private val ticker = object : Choreographer.FrameCallback {
        override fun doFrame(nanos: Long) {
            if (!alive) return
            move()
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    override fun onCreate() {
        super.onCreate()
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.app_name), NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 1, Intent(this, HandService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
        val note = Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentTitle(getString(R.string.running))
            .setContentIntent(open)
            .addAction(Notification.Action.Builder(null, getString(R.string.stop), stop).build())
            .setOngoing(true)
            .build()
        ServiceCompat.startForeground(this, 1, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA)
        alive = true
        Hub.hands = this
        Hub.onStateChange?.invoke()
        openCamera()
        Choreographer.getInstance().postFrameCallback(ticker)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        if (intent?.action == STOP) stopSelf()
        return START_NOT_STICKY
    }

    private fun openCamera() {
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener({
            if (!alive) return@addListener
            try {
                val analysis = ImageAnalysis.Builder()
                    .setResolutionSelector(
                        ResolutionSelector.Builder()
                            .setResolutionStrategy(ResolutionStrategy(Size(640, 480), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
                            .build(),
                    )
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                    .build()
                val display = getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY)
                analysis.setAnalyzer(worker) { image ->
                    analysis.targetRotation = display.rotation
                    analyse(image)
                }
                future.get().unbindAll()
                future.get().bindToLifecycle(this, CameraSelector.DEFAULT_FRONT_CAMERA, analysis)
            } catch (e: Exception) {
                Log.e(TAG, "The camera could not start", e)
                stopSelf()
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun analyse(image: ImageProxy) {
        try {
            val turn = image.imageInfo.rotationDegrees
            val raw = image.toBitmap()
            val bitmap = if (turn == 0) raw else Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, Matrix().apply { postRotate(turn.toFloat()) }, true)
            val t = SystemClock.uptimeMillis()
            val hands = (detector ?: HandDetector(this).also { detector = it }).detect(bitmap, t)
            mainExecutor.execute { if (alive) show(bitmap, hands, t) }
        } catch (e: Exception) {
            Log.e(TAG, "Could not read a camera picture", e)
        } finally {
            image.close()
        }
    }

    private fun show(bitmap: Bitmap, hands: List<HandInput>, t: Long) {
        // Other apps glide by themselves after a flick, so hand the flick over instead of imitating it.
        engine.onFling = if (Hub.control && Hub.touch != null) { v -> Hub.touch?.player?.fling(v) } else null
        val aspect = bitmap.width.toFloat() / bitmap.height
        val status = engine.update(t.toDouble(), aspect.toDouble(), hands)
        val frame = Frame(bitmap, hands, status, aspect)
        Hub.onFrame?.invoke(frame)
        Hub.touch?.show(frame)
    }

    private fun move() {
        val o = engine.tick(SystemClock.uptimeMillis().toDouble())
        val player = if (Hub.control) Hub.touch?.player else null
        if (player != null) {
            if (engine.glide == 0.0 && Math.abs(lastGlide) > 200) player.stopFling()
            player.move(o.scroll, o.zoom)
        } else if (!Hub.control) {
            Hub.practice?.moveBy(o.scroll, o.zoom)
        }
        lastGlide = engine.glide
    }

    override fun onDestroy() {
        alive = false
        Hub.hands = null
        Hub.touch?.hide()
        Hub.onStateChange?.invoke()
        worker.execute { detector?.close() }
        worker.shutdown()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "AiScroll"
        private const val CHANNEL = "running"
        private const val STOP = "stop"
        fun start(c: Context) = ContextCompat.startForegroundService(c, Intent(c, HandService::class.java))
        fun stop(c: Context) = c.stopService(Intent(c, HandService::class.java))
    }
}
