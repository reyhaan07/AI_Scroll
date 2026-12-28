// Gesture engine: turns hand landmarks into scroll and zoom amounts.
//
// It looks at how the hand MOVES, not at one fixed pose, so several different
// actions reach the same result:
//   scroll  whole-hand swipe, or a flick of the fingers
//   zoom    thumb and index pinch, whole-hand open/close, or two hands apart/together
//
// Usage: call update() for every camera frame and tick() from a fast timer.
// tick() returns what to apply now, including the glide after a fast flick.
//
// Distances are in "hand units" (wrist to middle knuckle = about 1), so it works
// the same close to the camera and far away.
//
// android/.../GestureEngine.kt is a port of this file. Change both together;
// the shared cases in fixtures/ fail if they drift apart.

export const DEFAULTS = {
  sensitivity: 1, // lower the start thresholds
  scrollSpeed: 1,
  zoomSpeed: 1,
  natural: true, // true: content follows the hand, like a phone. false: hand up scrolls up
};

const T = {
  scrollStart: 0.22,
  pinchStart: 0.24,
  grabStart: 0.26,
  twoStart: 0.4,
  anchorTau: 500, // ms; slow drift under start/tau never triggers
  reverse: 0.15, // travel back that counts as a return stroke
  flip: 0.35, // travel past the start that counts as a real change of direction
  settleSpeed: 0.35,
  settleMs: 300,
  armSpeed: 1.2,
  armMs: 120,
  armMaxMs: 700,
  lostMs: 250,
  fistMs: 100,
  flickSpeed: 2.2, // hand units/s that starts a glide
  scrollGain: 180, // px per hand unit
  scrollAccel: 0.28,
  maxSpeed: 14,
  flickBoost: 2, // fingers alone travel less than a whole hand
  glideTau: 700,
  pendingTau: 35,
  maxGlide: 14000,
};
const ZOOM_GAIN = { pinch: 0.9, grab: 0.8, two: 0.35 };

const hyp = Math.hypot;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist2 = (a, b) => hyp(a.x - b.x, a.y - b.y);
const dist3 = (a, b) => hyp(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));

/** One Euro filter: steady when still, little lag when fast. */
class OneEuro {
  constructor(minCutoff, beta) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.x = null;
    this.dx = 0;
  }
  next(v, dt) {
    if (this.x === null) return (this.x = v);
    const alpha = (cutoff) => {
      const r = 2 * Math.PI * cutoff * dt;
      return r / (r + 1);
    };
    this.dx += alpha(1.5) * ((v - this.x) / dt - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx)) * (v - this.x);
    return this.x;
  }
}

/** A measured value plus the leaky anchor used to notice that it has moved. */
class Signal {
  constructor() {
    this.value = null;
    this.anchor = 0;
    this.speed = 0;
  }
  set(v, dt) {
    if (this.value === null) {
      this.value = this.anchor = v;
      return;
    }
    const raw = (v - this.value) / dt;
    this.speed += (1 - Math.exp((-dt * 1000) / 22)) * (raw - this.speed);
    this.value = v;
    this.anchor += (1 - Math.exp((-dt * 1000) / T.anchorTau)) * (v - this.anchor);
  }
  get moved() {
    return this.value === null ? 0 : this.value - this.anchor;
  }
  rest() {
    this.anchor = this.value;
  }
}

const SIGNALS = ['tipX', 'tipY', 'palmX', 'palmY', 'thumbX', 'thumbY', 'pinch', 'grab', 'flatPinch', 'flatGrab'];

class Hand {
  constructor(id, t) {
    this.id = id;
    this.born = t;
    this.seen = t;
    this.armed = false;
    this.quietSince = null;
    this.fistSince = null;
    this.fist = false;
    this.muted = false;
    this.scale = null;
    this.raw = null;
    this.palm = null;
    this.f = {};
    this.s = {};
    this.pos = {};
    for (const k of SIGNALS) {
      this.f[k] = new OneEuro(/pinch|grab/i.test(k) ? 1.6 : 2, 0.6);
      this.s[k] = new Signal();
      this.pos[k] = 0;
    }
  }

  update(m, t) {
    const dt = clamp((t - this.seen) / 1000, 0.004, 0.5);
    this.seen = t;
    this.scale = this.scale === null ? m.scale : this.scale + (1 - Math.exp(-dt / 0.25)) * (m.scale - this.scale);
    if (this.raw) {
      // Add up movement in hand units, so a change of size alone is not movement.
      for (const k of ['tipX', 'tipY', 'palmX', 'palmY', 'thumbX', 'thumbY']) {
        this.pos[k] += (m[k] - this.raw[k]) / this.scale;
      }
    }
    this.pos.pinch = m.pinch;
    this.pos.grab = m.grab;
    this.pos.flatPinch = m.flatPinch / this.scale;
    this.pos.flatGrab = m.flatGrab / this.scale;
    this.raw = m;
    this.palm = { x: m.palmX, y: m.palmY };
    for (const k of SIGNALS) this.s[k].set(this.f[k].next(this.pos[k], dt), dt);

    if (m.fist) this.fistSince ??= t;
    else this.fistSince = null;
    this.fist = this.fistSince !== null && t - this.fistSince >= T.fistMs;

    const speed = hyp(this.s.palmX.speed, this.s.palmY.speed);
    const calm = speed < T.armSpeed && Math.abs(this.s.grab.speed) < T.armSpeed;
    if (calm) this.quietSince ??= t;
    else this.quietSince = null;
    const quiet = this.quietSince !== null && t - this.quietSince >= T.armMs;
    if (quiet) this.muted = false;
    if (!this.armed) {
      // A hand coming into view must steady itself first, so raising it does nothing.
      this.rest();
      if (t - this.born >= 150 && (quiet || t - this.born >= T.armMaxMs)) this.armed = true;
    }
  }

  rest() {
    for (const k of SIGNALS) this.s[k].rest();
  }

  /** Near the edge of the picture a hand is usually leaving, not gesturing. */
  leaving(aspect) {
    const m = 0.45 * this.scale;
    return this.palm.y > 1 - m || this.palm.y < m * 0.4 || this.palm.x < m * 0.6 || this.palm.x > aspect - m * 0.6;
  }
}

/** Reduce 21 landmarks to the few numbers the engine needs. */
export function measure(hand, aspect) {
  const p = hand.landmarks.map((q) => ({ x: q.x * aspect, y: q.y }));
  const w = hand.world && hand.world.length === 21 ? hand.world : p;
  const palm = { x: 0, y: 0 };
  for (const i of [0, 5, 9, 13, 17]) {
    palm.x += p[i].x / 5;
    palm.y += p[i].y / 5;
  }
  const scale = Math.max(dist2(p[0], p[9]), 1.55 * dist2(p[5], p[17]), 0.02);
  const size = Math.max(dist3(w[0], w[9]), 1.55 * dist3(w[5], w[17]), 1e-4);
  const curled = (tip, pip) => dist3(w[tip], w[0]) < dist3(w[pip], w[0]);
  const c = [curled(8, 6), curled(12, 10), curled(16, 14), curled(20, 18)];
  const tips = c[1] && !c[0] ? [8] : [8, 12];
  const tip = { x: 0, y: 0 };
  for (const i of tips) {
    tip.x += p[i].x / tips.length;
    tip.y += p[i].y / tips.length;
  }
  return {
    scale,
    palmX: palm.x,
    palmY: palm.y,
    tipX: tip.x,
    tipY: tip.y,
    thumbX: p[4].x,
    thumbY: p[4].y,
    pinch: dist3(w[4], w[8]) / size,
    grab: (dist3(w[4], w[8]) + dist3(w[4], w[12]) + dist3(w[4], w[16]) + dist3(w[4], w[20])) / 4 / size,
    flatPinch: dist2(p[4], p[8]),
    flatGrab: (dist2(p[4], p[8]) + dist2(p[4], p[12]) + dist2(p[4], p[16]) + dist2(p[4], p[20])) / 4,
    fist: c[0] && c[1] && c[2] && c[3],
    pointing: c[1] && !c[0],
  };
}

export class GestureEngine {
  constructor(options = {}) {
    this.options = { ...DEFAULTS, ...options };
    this.reset();
  }

  reset() {
    this.hands = [];
    this.nextId = 1;
    this.two = null;
    this.stroke = null;
    this.memory = null;
    this.exit = null;
    this.glide = 0;
    this.pending = 0;
    this.pendingZoom = 0;
    this.lastTick = null;
    this.lastAction = null;
  }

  /** frame: { t (ms), aspect (width / height), hands: [{ landmarks, world }] } */
  update({ t, aspect, hands }) {
    const found = [];
    for (const h of hands) {
      const m = measure(h, aspect);
      // The model sometimes reports one hand twice.
      if (!found.some((o) => hyp(o.palmX - m.palmX, o.palmY - m.palmY) < 0.5 * Math.max(o.scale, m.scale))) found.push(m);
    }
    this.#track(found, t);
    this.#trackPair(t);
    if (this.glide && this.hands.some((h) => h.fist)) this.glide = 0;

    if (this.stroke) this.#follow(t, aspect);
    if (!this.stroke || (this.stroke.kind === 'scroll' && t - this.stroke.start < 250)) this.#detect(t, aspect);
    return this.status(t);
  }

  /** Advance the output to time t (ms). scroll: px, positive = further down the page. zoom: factor. */
  tick(t) {
    const dt = this.lastTick === null ? 0 : clamp(t - this.lastTick, 0, 100);
    this.lastTick = t;
    const share = 1 - Math.exp(-dt / T.pendingTau);
    let scroll = this.pending * share;
    this.pending -= scroll;
    const zoom = this.pendingZoom * share;
    this.pendingZoom -= zoom;
    if (this.glide) {
      const decay = Math.exp(-dt / T.glideTau);
      scroll += (this.glide * (1 - decay) * T.glideTau) / 1000;
      this.glide *= decay;
      if (Math.abs(this.glide) < 25) this.glide = 0;
    }
    return { scroll, zoom: Math.exp(zoom) };
  }

  /** What the "how it works" window shows. */
  status(t) {
    const s = this.stroke;
    let action = this.hands.length ? 'ready' : 'none';
    if (this.hands.length && this.hands.every((h) => !h.armed)) action = 'steady';
    else if (this.hands.length && this.hands.every((h) => h.fist)) action = 'fist';
    if (s && s.phase === 'active') {
      const out = s.kind === 'scroll' ? s.sign * this.#direction() : s.sign;
      action = s.kind === 'scroll' ? (out > 0 ? 'scroll-down' : 'scroll-up') : out > 0 ? 'zoom-in' : 'zoom-out';
    } else if (this.glide) action = this.glide > 0 ? 'glide-down' : 'glide-up';
    else if (s) action = 'return';
    return {
      action,
      method: s ? s.method : null,
      speed: s ? Math.abs(s.signal.speed) : 0,
      evidence: this.#evidence(),
      hands: this.hands.map((h) => ({ id: h.id, armed: h.armed, fist: h.fist, x: h.palm.x, y: h.palm.y, active: !!s && (!s.hand || s.hand === h) })),
    };
  }

  /** How close each kind of movement is to triggering: 1 means it does. */
  #evidence() {
    const k = this.options.sensitivity;
    const e = { scroll: 0, pinch: 0, grab: 0, two: 0 };
    for (const h of this.hands) {
      e.scroll = Math.max(e.scroll, (Math.abs(h.s.tipY.moved) * k) / T.scrollStart);
      e.pinch = Math.max(e.pinch, (Math.abs(h.s.pinch.moved) * k) / T.pinchStart);
      e.grab = Math.max(e.grab, (Math.abs(h.s.grab.moved) * k) / T.grabStart);
    }
    if (this.two) e.two = (Math.abs(this.two.signal.moved) * k) / T.twoStart;
    return e;
  }

  #direction() {
    // Image y grows downwards. Phone style: hand up moves the content up, so the page goes down.
    return this.options.natural ? -1 : 1;
  }

  #track(measures, t) {
    const free = new Set(measures);
    const pairs = [];
    for (const h of this.hands) {
      for (const m of measures) pairs.push([hyp(h.palm.x - m.palmX, h.palm.y - m.palmY), h, m]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    const done = new Set();
    for (const [d, h, m] of pairs) {
      if (done.has(h) || !free.has(m) || d > Math.max(0.25, 4 * h.scale)) continue;
      done.add(h);
      free.delete(m);
      h.update(m, t);
    }
    for (const m of free) {
      const h = new Hand(this.nextId++, t);
      h.update(m, t);
      this.hands.push(h);
    }
    this.hands = this.hands.filter((h) => t - h.seen <= T.lostMs);
    const x = this.exit;
    if (x && !this.hands.includes(x.hand)) {
      // The hand was simply being taken away, so give back what that scrolled.
      this.pending -= x.sent;
      this.exit = null;
    } else if (x && t - x.t > 700) this.exit = null;
  }

  #trackPair(t) {
    const [a, b] = this.hands;
    if (this.hands.length !== 2 || a.seen !== t || b.seen !== t) {
      if (this.hands.length !== 2) this.two = null;
      return;
    }
    const scale = (a.scale + b.scale) / 2;
    const gap = dist2(a.palm, b.palm);
    if (!this.two || this.two.a !== a || this.two.b !== b) {
      this.two = { a, b, gap, sum: 0, seen: t, filter: new OneEuro(2, 0.6), signal: new Signal() };
      return;
    }
    const p = this.two;
    const dt = clamp((t - p.seen) / 1000, 0.004, 0.5);
    p.seen = t;
    p.sum += (gap - p.gap) / scale;
    p.gap = gap;
    p.signal.set(p.filter.next(p.sum, dt), dt);
    if (!a.armed || !b.armed) p.signal.rest();
  }

  /** Look for the clearest movement and start a stroke from it. */
  #detect(t, aspect) {
    const k = 1 / this.options.sensitivity;
    const two = this.#twoHands(k);
    if (two && this.#begin(two, t)) return;
    if (this.stroke) return;
    let best = null;
    for (const h of this.hands) {
      if (!h.armed || h.muted || h.seen !== t || h.leaving(aspect)) continue;
      const c = this.#oneHand(h, k);
      if (c && (!best || c.score > best.score)) best = c;
    }
    if (best) this.#begin(best, t);
  }

  #twoHands(k) {
    const p = this.two;
    if (!p || p.signal.value === null || p.a.fist !== p.b.fist) return null;
    if (this.stroke && this.stroke.kind !== 'scroll') return null;
    const score = Math.abs(p.signal.moved) / (T.twoStart * k);
    if (score < 1) return null;
    // Both hands must take part, moving opposite ways along the line between them.
    const d = Math.max(p.gap, 1e-6);
    const ux = (p.b.palm.x - p.a.palm.x) / d;
    const uy = (p.b.palm.y - p.a.palm.y) / d;
    const along = (h) => h.s.palmX.moved * ux + h.s.palmY.moved * uy;
    const ma = along(p.a);
    const mb = along(p.b);
    if (ma * mb >= 0 || Math.min(Math.abs(ma), Math.abs(mb)) < 0.2 * (Math.abs(ma) + Math.abs(mb))) return null;
    return { kind: 'zoom', method: 'two', signal: p.signal, hand: null, score };
  }

  #oneHand(h, k) {
    const s = h.s;
    const tip = Math.abs(s.tipY.moved);
    const palm = s.palmY.moved * Math.sign(s.tipY.moved);
    const vertical = tip > 1.2 * Math.abs(s.tipX.moved);
    const withPalm = palm > 0.35 * tip && Math.abs(s.palmY.moved) > 1.1 * Math.abs(s.palmX.moved);
    // Fingers moving while palm and thumb stay put is a flick. If the thumb joins in, it is a pinch.
    const thumb = hyp(s.thumbX.moved - s.palmX.moved, s.thumbY.moved - s.palmY.moved);
    const flick = !withPalm && vertical && thumb < 0.25 * tip && (h.raw.pointing || h.raw.pinch > 0.45);
    const list = [];
    if (!h.fist && vertical && (withPalm || flick)) {
      list.push({ kind: 'scroll', method: flick ? 'flick' : 'swipe', signal: s.tipY, hand: h, score: tip / (T.scrollStart * k) });
    }
    if (!flick) {
      // Depth is a guess and wobbles when a hand is first found, so the flat picture must show the same change.
      const seen = (a, b) => (a.moved * b.moved > 0 ? Math.min(Math.abs(a.moved), 2 * Math.abs(b.moved)) : 0);
      list.push({ kind: 'zoom', method: 'pinch', signal: s.pinch, hand: h, score: seen(s.pinch, s.flatPinch) / (T.pinchStart * k) });
      list.push({ kind: 'zoom', method: 'grab', signal: s.grab, hand: h, score: seen(s.grab, s.flatGrab) / (T.grabStart * k) });
    }
    let best = null;
    for (const c of list) if (c.score >= 1 && (!best || c.score > best.score)) best = c;
    return best;
  }

  #begin(c, t) {
    const sign = Math.sign(c.signal.moved);
    const m = this.memory;
    if (m && t < m.until && m.kind === c.kind && sign === -m.sign && Math.abs(c.signal.speed) < m.speed) {
      // An unhurried move back to where the last stroke began: just resetting the hand.
      this.#restAll();
      return false;
    }
    if (c.kind === 'zoom' && this.glide) {
      // Closing the hand during a glide means "stop", as touching a gliding page does.
      this.glide = 0;
      if (c.hand) {
        c.hand.muted = true;
        c.hand.quietSince = null;
        this.#restAll();
        return false;
      }
    }
    this.memory = null;
    this.stroke = {
      kind: c.kind, method: c.method, signal: c.signal, hand: c.hand, sign,
      phase: 'active', start: t, origin: c.signal.anchor, last: c.signal.anchor, turn: c.signal.value,
      peak: Math.abs(c.signal.speed), top: 0, flicked: false, quietSince: null, sent: 0, boost: c.method === 'flick' ? T.flickBoost : 1,
    };
    if (c.kind === 'scroll' && this.glide * sign * this.#direction() < 0) this.glide = 0;
    this.#emit(this.stroke);
    return true;
  }

  #restAll() {
    for (const h of this.hands) h.rest();
    if (this.two && this.two.signal.value !== null) this.two.signal.rest();
  }

  #end(t) {
    const s = this.stroke;
    this.memory = { kind: s.kind, sign: s.sign, speed: 0.5 * s.top, until: t + (s.kind === 'scroll' ? 1500 : 800) };
    this.stroke = null;
    this.#restAll();
  }

  #follow(t, aspect) {
    const s = this.stroke;
    const owners = s.hand ? [s.hand] : [this.two?.a, this.two?.b];
    if (owners.some((h) => !h || !this.hands.includes(h))) {
      // Lost. A very fast flick blurs the picture, so let the page fly on unless the hand was leaving.
      if (s.hand && !s.hand.leaving(aspect)) this.#launch(s);
      return this.#end(t);
    }
    if (owners.some((h) => h.seen !== t)) return;
    if (s.kind === 'scroll' && s.hand.leaving(aspect)) {
      this.exit = { hand: s.hand, sent: s.sent, t };
      return this.#end(t);
    }
    if (s.kind === 'scroll' && s.hand.fist) return this.#end(t);

    const v = s.signal.value;
    const speed = Math.abs(s.signal.speed);
    s.top = Math.max(s.top, speed);
    if (s.phase === 'active') {
      if ((v - s.turn) * s.sign > 0) s.turn = v;
      s.peak = Math.max(s.peak, s.signal.speed * s.sign);
      this.#emit(s);
      const back = (s.turn - v) * s.sign;
      if (s.signal.speed * s.sign < 0.35 * s.peak) this.#launch(s);
      if (back > T.reverse) {
        s.phase = 'return';
        s.turn = v;
      }
    } else {
      if ((v - s.turn) * s.sign < 0) s.turn = v;
      if ((s.origin - v) * s.sign > T.flip) {
        // Went well past the start: they really want the other direction.
        this.glide = 0;
        Object.assign(s, { sign: -s.sign, phase: 'active', origin: v, last: v, turn: v, peak: 0, flicked: false });
      } else if ((v - s.turn) * s.sign > T.reverse) {
        Object.assign(s, { phase: 'active', origin: Math.min(s.origin * s.sign, v * s.sign) * s.sign, last: s.turn, turn: v, peak: 0, flicked: false });
        this.#emit(s);
      }
    }

    if (speed < T.settleSpeed) s.quietSince ??= t;
    else s.quietSince = null;
    if (s.quietSince !== null && t - s.quietSince >= T.settleMs) this.#end(t);
  }

  #gain(speed) {
    return T.scrollGain * this.options.scrollSpeed * (1 + T.scrollAccel * Math.min(speed, T.maxSpeed));
  }

  /** Output the part of the movement that goes further than before. */
  #emit(s) {
    const d = (s.signal.value - s.last) * s.sign;
    if (d <= 0) return;
    s.last = s.signal.value;
    if (s.kind === 'scroll') {
      const px = d * s.boost * s.sign * this.#direction() * this.#gain(Math.abs(s.signal.speed) * s.boost);
      this.pending += px;
      s.sent += px;
    } else this.pendingZoom += d * s.sign * ZOOM_GAIN[s.method] * this.options.zoomSpeed;
  }

  /** Start the glide: the faster the flick, the faster and further it goes. */
  #launch(s) {
    if (s.kind !== 'scroll' || s.flicked || s.peak * s.boost < T.flickSpeed) return;
    s.flicked = true;
    const v = Math.min(s.peak * s.boost, T.maxSpeed);
    const add = v * this.#gain(v) * s.sign * this.#direction();
    // Repeated flicks the same way build up speed.
    const carry = this.glide * add > 0 ? this.glide * 0.6 : 0;
    this.glide = clamp(carry + add, -T.maxGlide, T.maxGlide);
  }
}
