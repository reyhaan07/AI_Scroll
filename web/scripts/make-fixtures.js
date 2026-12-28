// Writes fixtures/parity.json.gz: movements and what engine.js makes of them.
// The Android port is tested against it. Run `npm run fixtures` after changing engine.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { GestureEngine } from '../src/engine.js';
import { play } from '../test/hand.js';
import { cases } from '../test/cases.js';

const dir = new URL('../../fixtures/', import.meta.url);
const round = (v) => Math.round(v * 1e5) / 1e5;
const flat = (pts) => pts.flatMap((p) => [round(p.x), round(p.y), round(p.z || 0)]);
const unflat = (a) => Array.from({ length: 21 }, (_, i) => ({ x: a[i * 3], y: a[i * 3 + 1], z: a[i * 3 + 2] }));

const recorded = JSON.parse(gunzipSync(readFileSync(new URL('recorded.json.gz', dir))));
const inputs = [
  ...cases.map((c) => ({
    name: c.name,
    frames: [...play(c.steps, { noise: 0.001 })].map((f) => ({ t: round(f.t), hands: f.hands.map((h) => [flat(h.landmarks), flat(h.world)]) })),
  })),
  ...recorded,
];
const out = inputs.map(({ name, frames }) => {
  const engine = new GestureEngine();
  const expected = frames.map((f) => {
    const s = engine.update({ t: f.t, aspect: 4 / 3, hands: f.hands.map(([l, w]) => ({ landmarks: unflat(l), world: unflat(w) })) });
    let scroll = 0, zoom = 0;
    for (const d of [0, 11, 22]) {
      const o = engine.tick(f.t + d);
      scroll += o.scroll;
      zoom += Math.log(o.zoom);
    }
    return [s.action, round(scroll), round(zoom)];
  });
  return { name, frames, expected };
});
writeFileSync(new URL('parity.json.gz', dir), gzipSync(JSON.stringify(out), { level: 9 }));
console.log(`${out.length} cases`);
