package com.reyhaan07.aiscroll

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sign
import kotlin.math.sqrt

/**
 * Port of web/src/engine.js, which explains the ideas. Change both together:
 * EngineParityTest replays fixtures/parity.json.gz and fails if they differ.
 *
 * Landmarks are flat arrays of 21 x, y, z triples.
 */
class HandInput(val landmarks: DoubleArray, val world: DoubleArray?)

class EngineOptions(
    var sensitivity: Double = 1.0,
    var scrollSpeed: Double = 1.0,
    var zoomSpeed: Double = 1.0,
    var natural: Boolean = true,
)

class Output(val scroll: Double, val zoom: Double)

class Status(val action: String, val method: String?, val evidence: Map<String, Double>)

private object T {
    const val SCROLL_START = 0.22
    const val PINCH_START = 0.24
    const val GRAB_START = 0.26
    const val TWO_START = 0.4
    const val ANCHOR_TAU = 500.0
    const val REVERSE = 0.15
    const val FLIP = 0.35
    const val SETTLE_SPEED = 0.35
    const val SETTLE_MS = 300.0
    const val ARM_SPEED = 1.2
    const val ARM_MS = 120.0
    const val ARM_MAX_MS = 700.0
    const val LOST_MS = 250.0
    const val FIST_MS = 100.0
    const val FLICK_SPEED = 2.2
    const val SCROLL_GAIN = 180.0
    const val SCROLL_ACCEL = 0.28
    const val MAX_SPEED = 14.0
    const val FLICK_BOOST = 2.0
    const val GLIDE_TAU = 700.0
    const val PENDING_TAU = 35.0
    const val MAX_GLIDE = 14000.0
}

private val ZOOM_GAIN = mapOf("pinch" to 0.9, "grab" to 0.8, "two" to 0.35)

private class OneEuro(private val minCutoff: Double, private val beta: Double) {
    private var x = Double.NaN
    private var dx = 0.0

    private fun alpha(cutoff: Double, dt: Double): Double {
        val r = 2 * PI * cutoff * dt
        return r / (r + 1)
    }

    fun next(v: Double, dt: Double): Double {
        if (x.isNaN()) {
            x = v
            return x
        }
        dx += alpha(1.5, dt) * ((v - x) / dt - dx)
        x += alpha(minCutoff + beta * abs(dx), dt) * (v - x)
        return x
    }
}

private class Signal {
    var value = Double.NaN
    var anchor = 0.0
    var speed = 0.0
    val moved get() = if (value.isNaN()) 0.0 else value - anchor

    fun set(v: Double, dt: Double) {
        if (value.isNaN()) {
            value = v
            anchor = v
            return
        }
        val raw = (v - value) / dt
        speed += (1 - exp(-dt * 1000 / 22)) * (raw - speed)
        value = v
        anchor += (1 - exp(-dt * 1000 / T.ANCHOR_TAU)) * (v - anchor)
    }

    fun rest() {
        if (!value.isNaN()) anchor = value
    }
}

private class Measure(
    val scale: Double,
    val palmX: Double, val palmY: Double,
    val tipX: Double, val tipY: Double,
    val thumbX: Double, val thumbY: Double,
    val pinch: Double, val grab: Double,
    val flatPinch: Double, val flatGrab: Double,
    val fist: Boolean, val pointing: Boolean,
)

private fun measure(hand: HandInput, aspect: Double): Measure {
    val p = DoubleArray(63) { if (it % 3 == 0) hand.landmarks[it] * aspect else if (it % 3 == 1) hand.landmarks[it] else 0.0 }
    val w = hand.world ?: p
    fun flat(a: Int, b: Int) = hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1])
    fun deep(a: Int, b: Int): Double {
        val x = w[a * 3] - w[b * 3]
        val y = w[a * 3 + 1] - w[b * 3 + 1]
        val z = w[a * 3 + 2] - w[b * 3 + 2]
        return sqrt(x * x + y * y + z * z)
    }
    val knuckles = intArrayOf(0, 5, 9, 13, 17)
    val size = max(max(deep(0, 9), 1.55 * deep(5, 17)), 1e-4)
    fun curled(tip: Int, pip: Int) = deep(tip, 0) < deep(pip, 0)
    val c = booleanArrayOf(curled(8, 6), curled(12, 10), curled(16, 14), curled(20, 18))
    val pointing = c[1] && !c[0]
    val tips = if (pointing) intArrayOf(8) else intArrayOf(8, 12)
    return Measure(
        scale = max(max(flat(0, 9), 1.55 * flat(5, 17)), 0.02),
        palmX = knuckles.sumOf { p[it * 3] } / 5, palmY = knuckles.sumOf { p[it * 3 + 1] } / 5,
        tipX = tips.sumOf { p[it * 3] } / tips.size, tipY = tips.sumOf { p[it * 3 + 1] } / tips.size,
        thumbX = p[12], thumbY = p[13],
        pinch = deep(4, 8) / size,
        grab = (deep(4, 8) + deep(4, 12) + deep(4, 16) + deep(4, 20)) / 4 / size,
        flatPinch = flat(4, 8),
        flatGrab = (flat(4, 8) + flat(4, 12) + flat(4, 16) + flat(4, 20)) / 4,
        fist = c.all { it }, pointing = pointing,
    )
}

private class Track(val filter: OneEuro) {
    val signal = Signal()
    var pos = 0.0
}

private class Hand(val born: Double) {
    var seen = born
    var armed = false
    var fist = false
    var muted = false
    var quietSince: Double? = null
    var scale = Double.NaN
    var raw: Measure? = null
    var palmX = 0.0
    var palmY = 0.0
    private var fistSince: Double? = null

    private fun move() = Track(OneEuro(2.0, 0.6))
    private fun shape() = Track(OneEuro(1.6, 0.6))
    private val tx = move(); private val ty = move()
    private val px = move(); private val py = move()
    private val hx = move(); private val hy = move()
    private val pi = shape(); private val gr = shape()
    private val fp = shape(); private val fg = shape()
    private val all = listOf(tx, ty, px, py, hx, hy, pi, gr, fp, fg)

    val sTipX get() = tx.signal
    val sTipY get() = ty.signal
    val sPalmX get() = px.signal
    val sPalmY get() = py.signal
    val sThumbX get() = hx.signal
    val sThumbY get() = hy.signal
    val pinch get() = pi.signal
    val grab get() = gr.signal
    val flatPinch get() = fp.signal
    val flatGrab get() = fg.signal

    fun update(m: Measure, t: Double) {
        val dt = ((t - seen) / 1000).coerceIn(0.004, 0.5)
        seen = t
        scale = if (scale.isNaN()) m.scale else scale + (1 - exp(-dt / 0.25)) * (m.scale - scale)
        raw?.let { r ->
            tx.pos += (m.tipX - r.tipX) / scale
            ty.pos += (m.tipY - r.tipY) / scale
            px.pos += (m.palmX - r.palmX) / scale
            py.pos += (m.palmY - r.palmY) / scale
            hx.pos += (m.thumbX - r.thumbX) / scale
            hy.pos += (m.thumbY - r.thumbY) / scale
        }
        pi.pos = m.pinch
        gr.pos = m.grab
        fp.pos = m.flatPinch / scale
        fg.pos = m.flatGrab / scale
        raw = m
        palmX = m.palmX
        palmY = m.palmY
        for (k in all) k.signal.set(k.filter.next(k.pos, dt), dt)

        fistSince = if (m.fist) fistSince ?: t else null
        fist = fistSince?.let { t - it >= T.FIST_MS } ?: false

        val calm = hypot(sPalmX.speed, sPalmY.speed) < T.ARM_SPEED && abs(grab.speed) < T.ARM_SPEED
        quietSince = if (calm) quietSince ?: t else null
        val quiet = quietSince?.let { t - it >= T.ARM_MS } ?: false
        if (quiet) muted = false
        if (!armed) {
            rest()
            if (t - born >= 150 && (quiet || t - born >= T.ARM_MAX_MS)) armed = true
        }
    }

    fun rest() = all.forEach { it.signal.rest() }

    fun leaving(aspect: Double): Boolean {
        val m = 0.45 * scale
        return palmY > 1 - m || palmY < m * 0.4 || palmX < m * 0.6 || palmX > aspect - m * 0.6
    }
}

private class Pair2(val a: Hand, val b: Hand, var gap: Double, var seen: Double) {
    var sum = 0.0
    val filter = OneEuro(2.0, 0.6)
    val signal = Signal()
}

private class Candidate(val scroll: Boolean, val method: String, val signal: Signal, val hand: Hand?, val score: Double)

private class Stroke(val c: Candidate, var sign: Double, val start: Double) {
    val scroll = c.scroll
    val method = c.method
    val signal = c.signal
    val hand = c.hand
    val boost = if (c.method == "flick") T.FLICK_BOOST else 1.0
    var active = true
    var origin = signal.anchor
    var last = signal.anchor
    var turn = signal.value
    var peak = abs(signal.speed)
    var top = 0.0
    var flicked = false
    var quietSince: Double? = null
    var sent = 0.0
}

private class Memory(val scroll: Boolean, val sign: Double, val speed: Double, val until: Double)
private class Exit(val hand: Hand, val sent: Double, val t: Double)

class GestureEngine(val options: EngineOptions = EngineOptions()) {
    private var hands = listOf<Hand>()
    private var two: Pair2? = null
    private var stroke: Stroke? = null
    private var memory: Memory? = null
    private var exit: Exit? = null
    private var pending = 0.0
    private var pendingZoom = 0.0
    private var lastTick = Double.NaN

    /** Speed of the glide after a flick, px/s. */
    var glide = 0.0
        private set

    /** When set, flicks are handed over here instead of adding the glide to tick(). */
    var onFling: ((Double) -> Unit)? = null

    fun reset() {
        hands = listOf()
        two = null
        stroke = null
        memory = null
        exit = null
        glide = 0.0
        pending = 0.0
        pendingZoom = 0.0
        lastTick = Double.NaN
    }

    fun update(t: Double, aspect: Double, input: List<HandInput>): Status {
        val found = mutableListOf<Measure>()
        for (h in input) {
            val m = measure(h, aspect)
            if (found.none { hypot(it.palmX - m.palmX, it.palmY - m.palmY) < 0.5 * max(it.scale, m.scale) }) found += m
        }
        track(found, t)
        trackPair(t)
        if (glide != 0.0 && hands.any { it.fist }) glide = 0.0
        if (stroke != null) follow(t, aspect)
        val s = stroke
        if (s == null || (s.scroll && t - s.start < 250)) detect(t, aspect)
        return status()
    }

    fun tick(t: Double): Output {
        val dt = if (lastTick.isNaN()) 0.0 else (t - lastTick).coerceIn(0.0, 100.0)
        lastTick = t
        val share = 1 - exp(-dt / T.PENDING_TAU)
        var scroll = pending * share
        pending -= scroll
        val zoom = pendingZoom * share
        pendingZoom -= zoom
        if (glide != 0.0) {
            val decay = exp(-dt / T.GLIDE_TAU)
            if (onFling == null) scroll += glide * (1 - decay) * T.GLIDE_TAU / 1000
            glide *= decay
            if (abs(glide) < 25) glide = 0.0
        }
        return Output(scroll, zoom)
    }

    private fun status(): Status {
        val s = stroke
        var action = if (hands.isEmpty()) "none" else "ready"
        if (hands.isNotEmpty() && hands.none { it.armed }) action = "steady"
        else if (hands.isNotEmpty() && hands.all { it.fist }) action = "fist"
        if (s != null && s.active) {
            val out = if (s.scroll) s.sign * direction() else s.sign
            action = if (s.scroll) (if (out > 0) "scroll-down" else "scroll-up") else if (out > 0) "zoom-in" else "zoom-out"
        } else if (glide != 0.0) action = if (glide > 0) "glide-down" else "glide-up"
        else if (s != null) action = "return"
        return Status(action, s?.method, evidence())
    }

    private fun evidence(): Map<String, Double> {
        val k = options.sensitivity
        return mapOf(
            "scroll" to (hands.maxOfOrNull { abs(it.sTipY.moved) } ?: 0.0) * k / T.SCROLL_START,
            "pinch" to (hands.maxOfOrNull { abs(it.pinch.moved) } ?: 0.0) * k / T.PINCH_START,
            "grab" to (hands.maxOfOrNull { abs(it.grab.moved) } ?: 0.0) * k / T.GRAB_START,
            "two" to abs(two?.signal?.moved ?: 0.0) * k / T.TWO_START,
        )
    }

    private fun direction() = if (options.natural) -1.0 else 1.0

    private fun track(measures: List<Measure>, t: Double) {
        val free = measures.toMutableList()
        val done = mutableSetOf<Hand>()
        val pairs = hands.flatMap { h -> measures.map { m -> Triple(hypot(h.palmX - m.palmX, h.palmY - m.palmY), h, m) } }.sortedBy { it.first }
        for ((d, h, m) in pairs) {
            if (h in done || m !in free || d > max(0.25, 4 * h.scale)) continue
            done += h
            free -= m
            h.update(m, t)
        }
        hands = (hands + free.map { m -> Hand(t).also { it.update(m, t) } }).filter { t - it.seen <= T.LOST_MS }
        val x = exit ?: return
        if (x.hand !in hands) {
            pending -= x.sent
            exit = null
        } else if (t - x.t > 700) exit = null
    }

    private fun trackPair(t: Double) {
        if (hands.size != 2) {
            two = null
            return
        }
        val (a, b) = hands
        if (a.seen != t || b.seen != t) return
        val gap = hypot(a.palmX - b.palmX, a.palmY - b.palmY)
        val p = two
        if (p == null || p.a !== a || p.b !== b) {
            two = Pair2(a, b, gap, t)
            return
        }
        val dt = ((t - p.seen) / 1000).coerceIn(0.004, 0.5)
        p.seen = t
        p.sum += (gap - p.gap) / ((a.scale + b.scale) / 2)
        p.gap = gap
        p.signal.set(p.filter.next(p.sum, dt), dt)
        if (!a.armed || !b.armed) p.signal.rest()
    }

    private fun detect(t: Double, aspect: Double) {
        val k = 1 / options.sensitivity
        val pair = twoHands(k)
        if (pair != null && begin(pair, t)) return
        if (stroke != null) return
        var best: Candidate? = null
        for (h in hands) {
            if (!h.armed || h.muted || h.seen != t || h.leaving(aspect)) continue
            val c = oneHand(h, k)
            if (c != null && (best == null || c.score > best.score)) best = c
        }
        best?.let { begin(it, t) }
    }

    private fun twoHands(k: Double): Candidate? {
        val p = two ?: return null
        if (p.signal.value.isNaN() || p.a.fist != p.b.fist) return null
        if (stroke?.scroll == false) return null
        val score = abs(p.signal.moved) / (T.TWO_START * k)
        if (score < 1) return null
        val d = max(p.gap, 1e-6)
        val ux = (p.b.palmX - p.a.palmX) / d
        val uy = (p.b.palmY - p.a.palmY) / d
        val ma = p.a.sPalmX.moved * ux + p.a.sPalmY.moved * uy
        val mb = p.b.sPalmX.moved * ux + p.b.sPalmY.moved * uy
        if (ma * mb >= 0 || min(abs(ma), abs(mb)) < 0.2 * (abs(ma) + abs(mb))) return null
        return Candidate(false, "two", p.signal, null, score)
    }

    private fun oneHand(h: Hand, k: Double): Candidate? {
        val raw = h.raw ?: return null
        val tip = abs(h.sTipY.moved)
        val palm = h.sPalmY.moved * sign(h.sTipY.moved)
        val vertical = tip > 1.2 * abs(h.sTipX.moved)
        val withPalm = palm > 0.35 * tip && abs(h.sPalmY.moved) > 1.1 * abs(h.sPalmX.moved)
        val thumb = hypot(h.sThumbX.moved - h.sPalmX.moved, h.sThumbY.moved - h.sPalmY.moved)
        val flick = !withPalm && vertical && thumb < 0.25 * tip && (raw.pointing || raw.pinch > 0.45)
        val list = mutableListOf<Candidate>()
        if (!h.fist && vertical && (withPalm || flick)) {
            list += Candidate(true, if (flick) "flick" else "swipe", h.sTipY, h, tip / (T.SCROLL_START * k))
        }
        if (!flick) {
            fun seen(a: Signal, b: Signal) = if (a.moved * b.moved > 0) min(abs(a.moved), 2 * abs(b.moved)) else 0.0
            list += Candidate(false, "pinch", h.pinch, h, seen(h.pinch, h.flatPinch) / (T.PINCH_START * k))
            list += Candidate(false, "grab", h.grab, h, seen(h.grab, h.flatGrab) / (T.GRAB_START * k))
        }
        return list.filter { it.score >= 1 }.maxByOrNull { it.score }
    }

    private fun begin(c: Candidate, t: Double): Boolean {
        val sign = sign(c.signal.moved)
        val m = memory
        if (m != null && t < m.until && m.scroll == c.scroll && sign == -m.sign && abs(c.signal.speed) < m.speed) {
            restAll()
            return false
        }
        if (!c.scroll && glide != 0.0) {
            glide = 0.0
            if (c.hand != null) {
                c.hand.muted = true
                c.hand.quietSince = null
                restAll()
                return false
            }
        }
        memory = null
        val s = Stroke(c, sign, t)
        stroke = s
        if (c.scroll && glide * sign * direction() < 0) glide = 0.0
        emit(s)
        return true
    }

    private fun restAll() {
        hands.forEach { it.rest() }
        two?.signal?.rest()
    }

    private fun end(s: Stroke, t: Double) {
        memory = Memory(s.scroll, s.sign, 0.5 * s.top, t + if (s.scroll) 1500 else 800)
        stroke = null
        restAll()
    }

    private fun follow(t: Double, aspect: Double) {
        val s = stroke ?: return
        val owners = if (s.hand != null) listOf(s.hand) else listOf(two?.a, two?.b)
        if (owners.any { it == null || it !in hands }) {
            if (s.hand != null && !s.hand.leaving(aspect)) launch(s)
            return end(s, t)
        }
        if (owners.any { it!!.seen != t }) return
        if (s.scroll && s.hand!!.leaving(aspect)) {
            exit = Exit(s.hand, s.sent, t)
            return end(s, t)
        }
        if (s.scroll && s.hand!!.fist) return end(s, t)

        val v = s.signal.value
        val speed = abs(s.signal.speed)
        s.top = max(s.top, speed)
        if (s.active) {
            if ((v - s.turn) * s.sign > 0) s.turn = v
            s.peak = max(s.peak, s.signal.speed * s.sign)
            emit(s)
            val back = (s.turn - v) * s.sign
            if (s.signal.speed * s.sign < 0.35 * s.peak) launch(s)
            if (back > T.REVERSE) {
                s.active = false
                s.turn = v
            }
        } else {
            if ((v - s.turn) * s.sign < 0) s.turn = v
            if ((s.origin - v) * s.sign > T.FLIP) {
                glide = 0.0
                s.sign = -s.sign
                s.active = true
                s.origin = v
                s.last = v
                s.turn = v
                s.peak = 0.0
                s.flicked = false
            } else if ((v - s.turn) * s.sign > T.REVERSE) {
                s.active = true
                s.origin = min(s.origin * s.sign, v * s.sign) * s.sign
                s.last = s.turn
                s.turn = v
                s.peak = 0.0
                s.flicked = false
                emit(s)
            }
        }
        s.quietSince = if (speed < T.SETTLE_SPEED) s.quietSince ?: t else null
        if (s.quietSince?.let { t - it >= T.SETTLE_MS } == true) end(s, t)
    }

    private fun gain(speed: Double) = T.SCROLL_GAIN * options.scrollSpeed * (1 + T.SCROLL_ACCEL * min(speed, T.MAX_SPEED))

    private fun emit(s: Stroke) {
        val d = (s.signal.value - s.last) * s.sign
        if (d <= 0) return
        s.last = s.signal.value
        if (s.scroll) {
            val px = d * s.boost * s.sign * direction() * gain(abs(s.signal.speed) * s.boost)
            pending += px
            s.sent += px
        } else pendingZoom += d * s.sign * ZOOM_GAIN.getValue(s.method) * options.zoomSpeed
    }

    private fun launch(s: Stroke) {
        if (!s.scroll || s.flicked || s.peak * s.boost < T.FLICK_SPEED) return
        s.flicked = true
        val v = min(s.peak * s.boost, T.MAX_SPEED)
        val add = v * gain(v) * s.sign * direction()
        val carry = if (glide * add > 0) glide * 0.6 else 0.0
        glide = (carry + add).coerceIn(-T.MAX_GLIDE, T.MAX_GLIDE)
        onFling?.invoke(glide)
    }
}
