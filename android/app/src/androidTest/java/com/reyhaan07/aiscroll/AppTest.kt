package com.reyhaan07.aiscroll

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.os.SystemClock
import androidx.test.ext.junit.rules.ActivityScenarioRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Runs on an emulator. The script turns the accessibility service on first. */
@RunWith(AndroidJUnit4::class)
class AppTest {
    @get:Rule val activity = ActivityScenarioRule(MainActivity::class.java)
    private val test = InstrumentationRegistry.getInstrumentation()

    private fun <T> onMain(block: () -> T): T {
        var out: T? = null
        test.runOnMainSync { out = block() }
        return out!!
    }

    private fun practice() = onMain { Hub.practice!! }

    @Test
    fun touchesScrollFlingAndZoom() {
        val until = SystemClock.uptimeMillis() + 60000
        while (Hub.touch == null && SystemClock.uptimeMillis() < until) SystemClock.sleep(200)
        val player = onMain { Hub.touch!!.player }
        val page = practice()
        // Emulators can be slow, so wait for the page to start moving and then to stand still.
        fun settle() {
            fun now() = page.metres to page.zoom
            val start = now()
            val limit = SystemClock.uptimeMillis() + 40000
            var last = start
            var since = SystemClock.uptimeMillis()
            while (SystemClock.uptimeMillis() < limit) {
                onMain { player.move(0.0, 0.0) }
                SystemClock.sleep(16)
                if (now() != last) {
                    last = now()
                    since = SystemClock.uptimeMillis()
                }
                if (last != start && SystemClock.uptimeMillis() - since > 1500) return
            }
        }
        test.waitForIdleSync()
        // The practice page only sees real touch events here, as any other app would.
        onMain { player.move(600.0, 0.0) }
        settle()
        val scrolled = page.metres
        assertTrue("scrolled to $scrolled", scrolled > 300 && scrolled < 700)

        onMain { player.fling(1500.0) }
        settle()
        val slow = page.metres - scrolled
        onMain { player.fling(5000.0) }
        settle()
        val fast = page.metres - scrolled - slow
        assertTrue("slow flick $slow, fast flick $fast", slow > 100 && fast > slow * 2)

        onMain { player.move(0.0, 0.7) }
        settle()
        val zoomed = page.zoom
        assertTrue("zoomed in to $zoomed", zoomed > 1.4)
        onMain { player.move(0.0, -0.7) }
        settle()
        assertTrue("zoomed out to ${page.zoom}", page.zoom < zoomed * 0.75)
    }

    @Test
    fun photoOfAHandScrolls() {
        val file = test.context.assets.list("")!!.contains("hand.jpg")
        assumeTrue("needs hand.jpg", file)
        val photo = BitmapFactory.decodeStream(test.context.assets.open("hand.jpg"))
        val small = Bitmap.createScaledBitmap(photo, 300, 300, true)
        val engine = GestureEngine()
        var scroll = 0.0
        var found = 0
        HandDetector(test.targetContext).use { detector ->
            for (i in 0 until 60) {
                val frame = Bitmap.createBitmap(640, 480, Bitmap.Config.ARGB_8888)
                val k = ((i - 30) / 10f).coerceIn(0f, 1f)
                Canvas(frame).apply {
                    drawColor(Color.GRAY)
                    drawBitmap(small, 170f, 150 - 130 * k, null)
                }
                val t = 1000L + i * 33
                val hands = detector.detect(frame, t)
                found = maxOf(found, hands.size)
                engine.update(t.toDouble(), 640.0 / 480, hands)
                for (j in 0..3) scroll += engine.tick(t + j * 8.0).scroll
            }
        }
        assertEquals("hands found", 1, found)
        assertTrue("scrolled $scroll", scroll > 200)
    }
}
