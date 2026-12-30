package com.reyhaan07.aiscroll

import android.content.Context
import android.graphics.Bitmap

/** One processed camera picture. Touch only on the main thread. */
class Frame(val image: Bitmap?, val hands: List<HandInput>, val status: Status, val aspect: Float)

/** Something that can swipe and pinch other apps. Only the full version has one. */
interface Touch {
    fun move(scrollDp: Double, zoomLog: Double)
    fun fling(speed: Double)
    fun stopFling()
    fun show(frame: Frame)
    fun hide()
}

/** What the screen, the camera service and the touch service share. Main thread only. */
object Hub {
    val options = EngineOptions()
    var touch: Touch? = null
    var hands: HandService? = null
    var control = false
    var onFrame: ((Frame) -> Unit)? = null
    var onStateChange: (() -> Unit)? = null

    /** The practice page takes the movement while other apps are not being controlled. */
    var practice: PracticeView? = null

    private const val PREFS = "settings"

    fun load(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).run {
        options.sensitivity = getFloat("sensitivity", 1f).toDouble()
        options.scrollSpeed = getFloat("scrollSpeed", 1f).toDouble()
        options.zoomSpeed = getFloat("zoomSpeed", 1f).toDouble()
        options.natural = getBoolean("natural", true)
    }

    fun save(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
        .putFloat("sensitivity", options.sensitivity.toFloat())
        .putFloat("scrollSpeed", options.scrollSpeed.toFloat())
        .putFloat("zoomSpeed", options.zoomSpeed.toFloat())
        .putBoolean("natural", options.natural)
        .apply()
}
