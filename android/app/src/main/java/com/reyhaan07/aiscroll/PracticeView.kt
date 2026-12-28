package com.reyhaan07.aiscroll

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.util.AttributeSet
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.widget.OverScroller
import java.text.NumberFormat
import kotlin.math.exp

/** A page to practise on: the ocean, to scale. It answers to hands through the camera and to real touches. */
class PracticeView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : View(context, attrs) {
    private val d = resources.displayMetrics.density
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val sea = Paint().apply {
        shader = LinearGradient(
            0f, 0f, 0f, BOTTOM,
            intArrayOf(0xFF58B4C9.toInt(), 0xFF1F7F9E.toInt(), 0xFF0D4A68.toInt(), 0xFF082C43.toInt(), 0xFF051A29.toInt(), 0xFF03080C.toInt()),
            floatArrayOf(0f, 200 / BOTTOM, 700 / BOTTOM, 1300 / BOTTOM, 4000 / BOTTOM, 1f), Shader.TileMode.CLAMP,
        )
    }
    private val scroller = OverScroller(context)

    /** Metres at the top edge of the view. */
    var metres = 0f
        private set
    var zoom = 1f
        private set

    private val taps = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e: MotionEvent): Boolean {
            scroller.forceFinished(true)
            return true
        }

        override fun onScroll(e1: MotionEvent?, e2: MotionEvent, dx: Float, dy: Float): Boolean {
            if (e2.pointerCount == 1) moveBy(dy / d.toDouble(), 0.0)
            return true
        }

        override fun onFling(e1: MotionEvent?, e2: MotionEvent, vx: Float, vy: Float): Boolean {
            val scale = d * zoom
            scroller.fling(0, (metres * scale).toInt(), 0, -vy.toInt(), 0, 0, 0, (BOTTOM * scale - height).toInt().coerceAtLeast(0))
            postInvalidateOnAnimation()
            return true
        }
    })
    private val pinches = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
        override fun onScale(s: ScaleGestureDetector): Boolean {
            moveBy(0.0, Math.log(s.scaleFactor.toDouble()))
            return true
        }
    })

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        pinches.onTouchEvent(e)
        taps.onTouchEvent(e)
        return true
    }

    override fun computeScroll() {
        if (scroller.computeScrollOffset()) {
            metres = scroller.currY / (d * zoom)
            limit()
        }
    }

    fun moveBy(scrollDp: Double, zoomLog: Double) {
        if (scrollDp == 0.0 && zoomLog == 0.0) return
        metres += (scrollDp / zoom).toFloat()
        if (zoomLog != 0.0) {
            val middle = metres + height / 2 / (d * zoom)
            zoom = (zoom * exp(zoomLog)).toFloat().coerceIn(0.35f, 4f)
            metres = middle - height / 2 / (d * zoom)
        }
        limit()
    }

    private fun limit() {
        metres = metres.coerceIn(0f, (BOTTOM - height / (d * zoom)).coerceAtLeast(0f))
        postInvalidateOnAnimation()
    }

    override fun onDraw(canvas: Canvas) {
        val scale = d * zoom
        canvas.save()
        canvas.scale(scale, scale)
        canvas.translate(0f, -metres)
        val w = width / scale
        canvas.drawRect(0f, metres, w, metres + height / scale + 1, sea)
        MARKS.forEachIndexed { i, (m, title, text) ->
            val y = m + 40f
            if (y > metres - 100 && y < metres + height / scale + 20) {
                val x = if (i % 2 == 0) 20f else w * 0.3f
                paint.color = 0xFFFFD166.toInt()
                canvas.drawRect(x, y, x + 3, y + 62, paint)
                paint.color = 0xFFF4F1E8.toInt()
                paint.textSize = 13f
                canvas.drawText("${NumberFormat.getInstance().format(m)} m", x + 14, y + 13, paint)
                paint.textSize = 19f
                paint.isFakeBoldText = true
                canvas.drawText(title, x + 14, y + 36, paint)
                paint.isFakeBoldText = false
                paint.textSize = 13f
                canvas.drawText(text, x + 14, y + 57, paint)
            }
        }
        canvas.restore()
    }

    private companion object {
        const val BOTTOM = 11200f
        val MARKS = listOf(
            Triple(0, "Sea level", "Flick up to dive."),
            Triple(200, "The twilight zone", "Too dim for plants to grow."),
            Triple(332, "Deepest scuba dive", "Ahmed Gabr, 2014."),
            Triple(564, "Emperor penguin", "The deepest dive by a bird."),
            Triple(1000, "The midnight zone", "No sunlight past here."),
            Triple(2992, "Cuvier's beaked whale", "The deepest dive by a mammal."),
            Triple(3800, "Wreck of the Titanic", "Found in 1985."),
            Triple(6000, "The hadal zone", "Only trenches go deeper."),
            Triple(8849, "Everest, upside down", "Its summit would reach here."),
            Triple(10935, "Challenger Deep", "The deepest known point."),
        )
    }
}
