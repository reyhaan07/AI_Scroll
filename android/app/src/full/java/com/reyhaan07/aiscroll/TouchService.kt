package com.reyhaan07.aiscroll

import android.accessibilityservice.AccessibilityService
import android.graphics.PixelFormat
import android.view.Gravity
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent

/** Swipes and pinches the screen for the user, and shows the small hand view over other apps. */
class TouchService : AccessibilityService(), Touch {
    private lateinit var player: TouchPlayer
    private var overlay: SkeletonView? = null

    override fun onServiceConnected() {
        player = TouchPlayer(this)
        Hub.touch = this
        Hub.onStateChange?.invoke()
    }

    override fun move(scrollDp: Double, zoomLog: Double) = player.move(scrollDp, zoomLog)
    override fun fling(speed: Double) = player.fling(speed)
    override fun stopFling() = player.stopFling()

    override fun show(frame: Frame) {
        if (!Hub.control) return hide()
        val view = overlay ?: SkeletonView(this).also {
            val d = resources.displayMetrics.density
            val layout = WindowManager.LayoutParams(
                (120 * d).toInt(), (150 * d).toInt(),
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                PixelFormat.TRANSLUCENT,
            )
            layout.gravity = Gravity.TOP or Gravity.END
            layout.x = (12 * d).toInt()
            layout.y = (72 * d).toInt()
            it.compact = true
            getSystemService(WindowManager::class.java).addView(it, layout)
            overlay = it
        }
        view.show(frame)
    }

    override fun hide() {
        overlay?.let { getSystemService(WindowManager::class.java).removeView(it) }
        overlay = null
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit

    override fun onDestroy() {
        hide()
        if (Hub.touch === this) Hub.touch = null
        Hub.control = false
        Hub.onStateChange?.invoke()
        super.onDestroy()
    }
}
