// A simple synthetic hand, for driving the engine without a camera.
const lerp = (a, b, k) => a + (b - a) * k;
const KNUCKLES = [[-0.32, -0.92], [-0.02, -1], [0.24, -0.92], [0.46, -0.76]];
const LENGTHS = [0.85, 0.95, 0.88, 0.7];

/** o: x, y (palm), size, open 0..1 (all fingers), pinch 0..1 (index to thumb), bend 0..1 (fingers forward), fist */
export function makeHand(o = {}) {
  const { x = 0.65, y = 0.5, size = 0.18, open = 1, pinch = 0, bend = 0, fist = false, aspect = 4 / 3 } = o;
  const p = [];
  p[0] = [0, 0];
  p[1] = [-0.25, -0.15];
  p[2] = [-0.5, -0.4];
  p[3] = [-0.7, -0.65];
  const meet = [-0.5, -1.35];
  const thumbOpen = [-0.95, -0.9];
  const closeT = Math.max(pinch, 1 - open);
  p[4] = [lerp(thumbOpen[0], meet[0], closeT), lerp(thumbOpen[1], meet[1], closeT)];
  KNUCKLES.forEach(([kx, ky], f) => {
    const i = 5 + f * 4;
    const len = LENGTHS[f] * (1 - 0.9 * bend);
    const tip = [kx * 1.4, ky - len];
    const c = f === 0 ? Math.max(pinch, 1 - open) : 1 - open;
    const end = [lerp(tip[0], meet[0] + f * 0.03, c), lerp(tip[1], meet[1], c)];
    p[i] = [kx, ky];
    for (let j = 1; j <= 3; j++) p[i + j] = [lerp(kx, end[0], j / 3), lerp(ky, end[1], j / 3)];
    if (fist) {
      p[i + 1] = [kx, ky - 0.3];
      p[i + 2] = [kx, ky + 0.05];
      p[i + 3] = [kx, ky + 0.35];
    }
  });
  if (fist) p[4] = [-0.1, -0.65];
  const cy = (0 - 0.92 - 1 - 0.92 - 0.76) / 5;
  return {
    landmarks: p.map(([a, b]) => ({ x: (x + a * size) / aspect, y: y + (b - cy) * size, z: 0 })),
    world: p.map(([a, b]) => ({ x: a * 0.09, y: b * 0.09, z: 0 })),
  };
}

const ease = (k) => k * k * (3 - 2 * k);

/** steps: [ms, {left?, right?}] where each hand holds target params, or null for not visible. */
export function* play(steps, { fps = 30, start = 1000, noise = 0 } = {}) {
  let t = start;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  let from = {};
  for (const [ms, target] of steps) {
    const n = Math.max(1, Math.round((ms / 1000) * fps));
    for (let i = 1; i <= n; i++) {
      t += 1000 / fps;
      const hands = [];
      for (const side of Object.keys(target)) {
        const b = target[side];
        if (!b) continue;
        const a = from[side] || b;
        const mix = { ...b };
        for (const k of Object.keys(b)) if (typeof b[k] === 'number') mix[k] = lerp(a[k] ?? b[k], b[k], ease(i / n));
        const h = makeHand(mix);
        if (noise) for (const q of h.landmarks) { q.x += rnd() * noise; q.y += rnd() * noise; }
        if (noise) for (const q of h.world) { q.x += rnd() * noise * 0.5; q.y += rnd() * noise * 0.5; q.z += rnd() * noise * 0.5; }
        hands.push(h);
      }
      yield { t, aspect: 4 / 3, hands };
    }
    from = { ...from, ...target };
  }
}

/** Run frames through an engine, ticking between them, and total the output. */
export function run(engine, steps, opts) {
  let scroll = 0, zoom = 0, up = 0, down = 0, last = 0;
  const actions = new Set(), methods = new Set();
  for (const f of play(steps, opts)) {
    const s = engine.update(f);
    actions.add(s.action);
    if (s.method) methods.add(s.method);
    for (let i = 0; i < 4; i++) {
      const o = engine.tick(f.t + i * 8);
      scroll += o.scroll;
      zoom += Math.log(o.zoom);
      if (o.scroll > 0) down += o.scroll; else up -= o.scroll;
    }
    last = f.t;
  }
  return { scroll, zoom, up, down, actions: [...actions], methods: [...methods], last };
}
