import { test, expect, describe } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { GestureEngine } from '../src/engine.js';
import { run } from './hand.js';
import { cases } from './cases.js';

const within = (v, [lo, hi], what) => {
  expect(v, what).toBeGreaterThanOrEqual(lo);
  expect(v, what).toBeLessThanOrEqual(hi);
};

for (const opts of [{ fps: 30 }, { fps: 15 }, { fps: 60 }, { fps: 30, noise: 0.002 }]) {
  describe(JSON.stringify(opts), () => {
    for (const c of cases) {
      test(c.name, () => {
        const out = run(new GestureEngine(), c.steps, opts);
        const info = JSON.stringify(out);
        const slack = opts.noise ? 1 + opts.noise * 10 : 1;
        within(out.scroll, c.scroll.map((v) => v * slack), info);
        within(out.zoom, c.zoom, info);
        if (c.up !== undefined) expect(out.up, info).toBeLessThanOrEqual(c.up);
      });
    }
  });
}

const flick = (ms) => {
  const h = (y) => ({ r: { x: 0.8, y, size: 0.16, open: 1, pinch: 0, bend: 0 } });
  return run(new GestureEngine(), [[600, h(0.6)], [ms, h(0.38)], [3000, h(0.38)]]).scroll;
};

test('the faster the flick, the further it scrolls', () => {
  const d = [800, 400, 200, 130].map(flick);
  for (let i = 1; i < d.length; i++) expect(d[i], d.join()).toBeGreaterThan(d[i - 1] * 1.25);
});

test('losing the hand in a blurred flick still glides', () => {
  const h = (y) => ({ r: { x: 0.8, y, size: 0.16, open: 1, pinch: 0, bend: 0 } });
  const out = run(new GestureEngine(), [[600, h(0.6)], [130, h(0.4)], [2500, { r: null }]]);
  expect(out.scroll).toBeGreaterThan(2000);
});

test('a fist stops the glide', () => {
  const h = (y, fist = false) => ({ r: { x: 0.8, y, size: 0.16, open: 1, pinch: 0, bend: 0, fist } });
  const steps = [[600, h(0.6)], [130, h(0.4)], [200, h(0.4)]];
  const free = run(new GestureEngine(), [...steps, [2500, h(0.4)]]);
  const held = run(new GestureEngine(), [...steps, [2500, h(0.4, true)]]);
  expect(held.scroll).toBeLessThan(free.scroll * 0.7);
  expect(Math.abs(held.zoom)).toBeLessThan(0.05);
});

test('direction can be switched', () => {
  const c = cases.find((x) => x.name === 'swipe up scrolls down');
  expect(run(new GestureEngine({ natural: false }), c.steps).scroll).toBeLessThan(-200);
});

// Landmarks the real model found in photos of hands moved across the picture.
describe('recorded hands', () => {
  const recorded = JSON.parse(gunzipSync(readFileSync(new URL('../../fixtures/recorded.json.gz', import.meta.url))));
  const pts = (a) => Array.from({ length: 21 }, (_, i) => ({ x: a[i * 3], y: a[i * 3 + 1], z: a[i * 3 + 2] }));
  const replay = (name, step, phase) => {
    const engine = new GestureEngine();
    let scroll = 0, zoom = 0, t = 0;
    const add = (o) => { scroll += o.scroll; zoom += Math.log(o.zoom); };
    recorded.find((r) => r.name.includes(name)).frames.filter((_, i) => i % step === phase).forEach((f) => {
      engine.update({ t: f.t, aspect: 4 / 3, hands: f.hands.map(([l, w]) => ({ landmarks: pts(l), world: pts(w) })) });
      for (let i = 0; i < 4; i++) add(engine.tick((t = f.t + i * 8)));
    });
    for (let i = 0; i < 300; i++) add(engine.tick((t += 12)));
    return { scroll, zoom };
  };
  for (const [step, phase] of [[1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [3, 2]]) {
    test(`every ${step} frames from ${phase}`, () => {
      const slow = replay('slow', step, phase);
      const flicked = replay('flick', step, phase);
      const apart = replay('apart', step, phase);
      expect(slow.scroll).toBeGreaterThan(500);
      expect(flicked.scroll).toBeGreaterThan(slow.scroll * 2);
      expect(Math.abs(slow.zoom) + Math.abs(flicked.zoom)).toBeLessThan(0.05);
      expect(apart.zoom).toBeGreaterThan(0.5);
      expect(Math.abs(apart.scroll)).toBeLessThan(5);
    });
  }
});
