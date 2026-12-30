package com.reyhaan07.aiscroll

import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.util.zip.GZIPInputStream

/** Replays the movements in fixtures/ and expects exactly what the web engine produced. */
class EngineParityTest {
    private fun doubles(a: JSONArray) = DoubleArray(a.length()) { a.getDouble(it) }

    @Test
    fun matchesTheWebEngine() {
        val dir = System.getProperty("fixtures") ?: "../../fixtures"
        val cases = JSONArray(GZIPInputStream(File(dir, "parity.json.gz").inputStream()).reader().readText())
        assertTrue(cases.length() > 15)
        for (i in 0 until cases.length()) {
            val case = cases.getJSONObject(i)
            val name = case.getString("name")
            val engine = GestureEngine()
            val frames = case.getJSONArray("frames")
            for (f in 0 until frames.length()) {
                val frame = frames.getJSONObject(f)
                val t = frame.getDouble("t")
                val hands = frame.getJSONArray("hands")
                val input = List(hands.length()) { h -> hands.getJSONArray(h).let { HandInput(doubles(it.getJSONArray(0)), doubles(it.getJSONArray(1))) } }
                val status = engine.update(t, 4.0 / 3, input)
                val out = listOf(0.0, 11.0, 22.0).map { engine.tick(t + it) }
                val want = case.getJSONArray("expected").getJSONArray(f)
                assertEquals("$name, frame $f", want.getString(0), status.action)
                assertEquals("$name, scroll at frame $f", want.getDouble(1), out.sumOf { it.scroll }, 0.01)
                assertEquals("$name, zoom at frame $f", want.getDouble(2), out.sumOf { it.zoom }, 0.001)
            }
        }
    }
}
