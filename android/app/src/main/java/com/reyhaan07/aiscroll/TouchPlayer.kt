package com.reyhaan07.aiscroll

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.accessibilityservice.GestureDescription.StrokeDescription
import android.graphics.Path
import android.os.SystemClock
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.min

/**
 * Turns scroll and zoom amounts into fingers on the screen. It keeps virtual fingers down and moves them
 * in short steps, so apps react as they do to a real touch. Main thread only.
 */
class TouchPlayer(private val service: AccessibilityService) {
    private enum class Mode { NONE, SCROLL, ZOOM }

    private var mode = Mode.NONE
    private var strokes: List<StrokeDescription> = emptyList()
    private var busy = false
    private var pos = 0f // finger height when scrolling, gap between the fingers when zooming
    private var scroll = 0.0 // px still to move
    private var zoom = 0.0
    private var fling = 0.0
    private var stop = false
    private var idleSince = 0L

    private val metrics get() = service.resources.displayMetrics
    private val density get() = metrics.density
    private val width get() = metrics.widthPixels.toFloat()
    private val height get() = metrics.heightPixels.toFloat()

    fun move(scrollDp: Double, zoomLog: Double) {
        scroll += scrollDp * density
        zoom += zoomLog
        pump()
    }

    /** Swipe quickly and let go, so the app glides on at this speed (dp a second). */
    fun fling(speed: Double) {
        fling = speed * density
        pump()
    }

    /** A short drag stops a gliding page. Unlike a tap, it can never press a button. */
    fun stopFling() {
        stop = true
        fling = 0.0
        scroll = 0.0
        pump()
    }

    private fun pump() {
        if (busy) return
        val now = SystemClock.uptimeMillis()
        when {
            stop -> {
                if (mode != Mode.NONE) return lift()
                stop = false
                val y = height / 2
                play(Mode.SCROLL, y, y + 14 * density, 60, false)
            }
            fling != 0.0 -> {
                if (mode == Mode.ZOOM) return lift()
                val v = fling
                fling = 0.0
                scroll = 0.0
                // Fingers move against the page: up to go further down.
                val dir = if (v > 0) -1f else 1f
                val from = if (mode == Mode.SCROLL) pos else height * (if (dir < 0) 0.68f else 0.32f)
                val room = if (dir < 0) from - height * 0.12f else height * 0.88f - from
                if (room < 48 * density) return lift().also { fling = v }
                val length = min(room, (abs(v) * 0.09).toFloat().coerceAtLeast(40 * density))
                val ms = (length / abs(v) * 1000).toLong().coerceIn(20, 200)
                play(Mode.SCROLL, from, from + dir * length, ms, false)
            }
            abs(zoom) > 0.02 && mode != Mode.SCROLL -> {
                val small = 170 * density
                val large = min(height * 0.7f, 620 * density)
                val from = if (mode == Mode.ZOOM) pos else if (zoom > 0) small else large
                val want = (from * exp(zoom)).toFloat()
                val to = want.coerceIn(small * 0.6f, large)
                if (abs(to - from) < 1f) return lift()
                zoom = Math.log((want / to).toDouble())
                play(Mode.ZOOM, from, to, STEP, true)
            }
            abs(scroll) > density && mode != Mode.ZOOM -> {
                val from = if (mode == Mode.SCROLL) pos else height * (if (scroll > 0) 0.7f else 0.3f)
                val want = from - scroll.toFloat()
                val to = want.coerceIn(height * 0.2f, height * 0.8f)
                if (abs(to - from) < 1f) return lift()
                scroll = (to - want).toDouble()
                play(Mode.SCROLL, from, to, STEP, true)
            }
            mode != Mode.NONE -> {
                val waiting = if (mode == Mode.SCROLL) abs(zoom) > 0.02 else abs(scroll) > density
                if (waiting || now - idleSince > 150) lift()
            }
        }
    }

    /** Let go after holding still, so the app does not take it for a flick. */
    private fun lift() = play(mode, pos, pos, 60, false)

    private fun play(next: Mode, from: Float, to: Float, ms: Long, keep: Boolean) {
        val x = width / 2
        val y = height / 2
        fun line(y0: Float, y1: Float) = Path().apply {
            moveTo(x, y0)
            lineTo(x, y1)
        }
        val paths = if (next == Mode.SCROLL) listOf(line(from, to)) else listOf(line(y - from / 2, y - to / 2), line(y + from / 2, y + to / 2))
        val old = strokes
        strokes = paths.mapIndexed { i, p -> old.getOrNull(i)?.continueStroke(p, 0, ms, keep) ?: StrokeDescription(p, 0, ms, keep) }
        val gesture = GestureDescription.Builder().apply { strokes.forEach { addStroke(it) } }.build()
        mode = next
        pos = to
        busy = service.dispatchGesture(gesture, object : AccessibilityService.GestureResultCallback() {
            override fun onCompleted(g: GestureDescription?) = finished(keep)
            override fun onCancelled(g: GestureDescription?) = finished(false)
        }, null)
        if (!busy) finished(false)
    }

    private fun finished(stillDown: Boolean) {
        busy = false
        idleSince = SystemClock.uptimeMillis()
        if (!stillDown) {
            mode = Mode.NONE
            strokes = emptyList()
        }
    }

    private companion object {
        const val STEP = 40L
    }
}
