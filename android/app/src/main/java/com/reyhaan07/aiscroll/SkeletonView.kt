package com.reyhaan07.aiscroll

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.util.AttributeSet
import android.view.View
import kotlin.math.hypot
import kotlin.math.max

/** The "how it works" window: the camera picture, the 21 points of each hand, and what the app makes of them. */
class SkeletonView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : View(context, attrs) {
    /** The small version that floats over other apps: no picture and no bars. */
    var compact = false
    private var frame: Frame? = null
    private val d = resources.displayMetrics.density
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val dash = DashPathEffect(floatArrayOf(6 * d, 7 * d), 0f)
    private val clip = Path()

    fun show(f: Frame?) {
        frame = f
        contentDescription = f?.let { LABELS[it.status.action] }
        invalidate()
    }

    override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) {
        clip.reset()
        clip.addRoundRect(0f, 0f, w.toFloat(), h.toFloat(), 12 * d, 12 * d, Path.Direction.CW)
    }

    override fun onDraw(canvas: Canvas) {
        canvas.clipPath(clip)
        canvas.drawColor(if (compact) 0xD910202B.toInt() else INK)
        val f = frame ?: return
        val w = width.toFloat()
        val h = height.toFloat()
        val vh = max(h, w / f.aspect)
        val vw = vh * f.aspect
        fun x(p: DoubleArray, i: Int) = w / 2 - (p[i * 3].toFloat() - 0.5f) * vw // mirrored
        fun y(p: DoubleArray, i: Int) = h / 2 + (p[i * 3 + 1].toFloat() - 0.5f) * vh

        if (!compact && f.image != null) {
            val m = Matrix()
            m.setScale(-vw / f.image.width, vh / f.image.height)
            m.postTranslate(w / 2 + vw / 2, h / 2 - vh / 2)
            paint.alpha = 170
            canvas.drawBitmap(f.image, m, paint)
            paint.alpha = 255
        }
        paint.strokeCap = Paint.Cap.ROUND
        for (hand in f.hands) {
            val p = hand.landmarks
            val line = (hypot(x(p, 0) - x(p, 9), y(p, 0) - y(p, 9)) * 0.045f).coerceIn(1.5f * d, 5 * d)
            fun bones(ids: IntArray, color: Int) {
                paint.color = color
                paint.strokeWidth = line
                for (i in 1 until ids.size) canvas.drawLine(x(p, ids[i - 1]), y(p, ids[i - 1]), x(p, ids[i]), y(p, ids[i]), paint)
            }
            bones(intArrayOf(5, 9, 13, 17), PAPER)
            FINGERS.forEach { (ids, color) -> bones(ids, color) }
            if (f.status.method == "pinch") {
                paint.pathEffect = dash
                bones(intArrayOf(4, 8), Color.WHITE)
                paint.pathEffect = null
            }
            for (i in 0..20) {
                val r = if (i > 0 && i % 4 == 0) line * 1.5f else line
                paint.color = PAPER
                canvas.drawCircle(x(p, i), y(p, i), r + line * 0.35f, paint)
                paint.color = INK
                canvas.drawCircle(x(p, i), y(p, i), r - line * 0.1f, paint)
            }
        }
        if (f.status.method == "two" && f.hands.size == 2) {
            val (a, b) = f.hands
            paint.color = Color.WHITE
            paint.strokeWidth = 3 * d
            paint.pathEffect = dash
            canvas.drawLine(x(a.landmarks, 9), y(a.landmarks, 9), x(b.landmarks, 9), y(b.landmarks, 9), paint)
            paint.pathEffect = null
        }
        if (!compact) drawBars(canvas, f)
        drawLabel(canvas, f.status.action)
    }

    /** How close each movement is to triggering. */
    private fun drawBars(canvas: Canvas, f: Frame) {
        paint.textSize = 12 * resources.displayMetrics.scaledDensity
        var y = 22 * d
        val left = 12 * d
        for ((key, name) in BARS) {
            val v = f.status.evidence.getValue(key).coerceAtMost(1.0).toFloat()
            paint.setShadowLayer(3 * d, 0f, 0f, INK)
            paint.color = PAPER
            canvas.drawText(name, left, y, paint)
            paint.clearShadowLayer()
            val x0 = left + 112 * d
            paint.color = 0x8810202B.toInt()
            canvas.drawRect(x0, y - 9 * d, x0 + 90 * d, y - d, paint)
            paint.color = if (v >= 1f) HOT else PAPER
            canvas.drawRect(x0, y - 9 * d, x0 + 90 * d * v, y - d, paint)
            y += 19 * d
        }
    }

    private fun drawLabel(canvas: Canvas, action: String) {
        val text = LABELS[action] ?: return
        paint.textSize = (if (compact) 12 else 16) * resources.displayMetrics.scaledDensity
        paint.isFakeBoldText = true
        val pad = 8 * d
        val w = paint.measureText(text)
        val busy = action.startsWith("scroll") || action.startsWith("zoom") || action.startsWith("glide")
        val bottom = height - 8 * d
        paint.color = if (busy) HOT else INK
        canvas.drawRoundRect(pad, bottom - paint.textSize - 1.6f * pad, pad * 3 + w, bottom, 6 * d, 6 * d, paint)
        paint.color = PAPER
        canvas.drawText(text, pad * 2, bottom - pad * 1.1f, paint)
        paint.isFakeBoldText = false
    }

    companion object {
        private val INK = 0xFF10202B.toInt()
        private val PAPER = 0xFFF4F1E8.toInt()
        private val HOT = 0xFFC8431B.toInt()
        private val FINGERS = listOf(
            intArrayOf(0, 1, 2, 3, 4) to 0xFFFF8A5C.toInt(),
            intArrayOf(0, 5, 6, 7, 8) to 0xFFFFD166.toInt(),
            intArrayOf(9, 10, 11, 12) to 0xFF7BDCB5.toInt(),
            intArrayOf(13, 14, 15, 16) to 0xFF6CC5F0.toInt(),
            intArrayOf(0, 17, 18, 19, 20) to 0xFFC7A6FF.toInt(),
        )
        private val BARS = listOf("scroll" to "Hand up or down", "pinch" to "Thumb and finger", "grab" to "Whole hand", "two" to "Two hands")
        val LABELS = mapOf(
            "none" to "Show your hand", "steady" to "Hold still a moment", "ready" to "Ready", "fist" to "Hand closed", "return" to "Moving back",
            "scroll-down" to "Scrolling down", "scroll-up" to "Scrolling up", "glide-down" to "Gliding down", "glide-up" to "Gliding up",
            "zoom-in" to "Zooming in", "zoom-out" to "Zooming out",
        )
    }
}
