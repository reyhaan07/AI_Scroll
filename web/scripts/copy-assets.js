// Puts the hand model and its runtime next to the app, so it works offline.
import { cpSync, mkdirSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const out = new URL('public/mp/', root);
mkdirSync(out, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  cpSync(new URL(`node_modules/@mediapipe/tasks-vision/wasm/${f}`, root), new URL(f, out));
}
cpSync(new URL('../assets/hand_landmarker.task', root), new URL('hand_landmarker.task', out));
