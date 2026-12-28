// Shared movements. expect: ranges for total scroll (px) and zoom (natural log).
const R = (o = {}) => ({ x: 0.85, y: 0.55, size: 0.16, open: 1, pinch: 0, bend: 0, ...o });
const L = (o = {}) => R({ x: 0.45, ...o });
const still = [600, { r: R() }];
const none = 1; // px or log units treated as "nothing happened"
export const cases = [
  { name: 'still hand does nothing', steps: [[3000, { r: R() }]], scroll: [-none, none], zoom: [-0.01, 0.01] },
  { name: 'raising a hand into view does nothing', steps: [[30, { r: R({ y: 0.95 }) }], [350, { r: R({ y: 0.5 }) }], [800, { r: R({ y: 0.5 }) }]], scroll: [-none, none], zoom: [-0.01, 0.01] },
  { name: 'dropping the hand out of view barely scrolls', steps: [still, [350, { r: R({ y: 1.0 }) }], [1200, { r: null }]], scroll: [-60, 60], zoom: [-0.05, 0.05] },
  { name: 'swipe up scrolls down', steps: [still, [500, { r: R({ y: 0.35 }) }], [500, { r: R({ y: 0.35 }) }]], scroll: [200, 2500], zoom: [-0.05, 0.05] },
  { name: 'swipe down scrolls up', steps: [[600, { r: R({ y: 0.35 }) }], [500, { r: R({ y: 0.55 }) }], [500, { r: R({ y: 0.55 }) }]], scroll: [-2500, -200], zoom: [-0.05, 0.05] },
  { name: 'fast flick glides much further', steps: [still, [130, { r: R({ y: 0.35 }) }], [2500, { r: R({ y: 0.35 }) }]], scroll: [3000, 14000], zoom: [-0.05, 0.05] },
  { name: 'finger flick with a still palm scrolls', steps: [[600, { r: R({ bend: 0.6 }) }], [150, { r: R({ bend: 0 }) }], [1500, { r: R({ bend: 0 }) }]], scroll: [200, 9000], zoom: [-0.05, 0.05] },
  { name: 'return stroke does not scroll back', steps: [still, [250, { r: R({ y: 0.35 }) }], [450, { r: R({ y: 0.55 }) }], [250, { r: R({ y: 0.35 }) }], [450, { r: R({ y: 0.55 }) }], [1500, { r: R({ y: 0.55 }) }]], scroll: [2000, 16000], up: 5, zoom: [-0.05, 0.05] },
  { name: 'horizontal wave does nothing', steps: [still, [400, { r: R({ x: 0.6 }) }], [400, { r: R({ x: 0.9 }) }], [400, { r: R() }]], scroll: [-20, 20], zoom: [-0.05, 0.05] },
  { name: 'thumb and index apart zooms in', steps: [[600, { r: R({ pinch: 1 }) }], [400, { r: R({ pinch: 0 }) }], [500, { r: R({ pinch: 0 }) }]], scroll: [-none, none], zoom: [0.4, 2] },
  { name: 'thumb and index together zooms out', steps: [still, [400, { r: R({ pinch: 1 }) }], [500, { r: R({ pinch: 1 }) }]], scroll: [-none, none], zoom: [-2, -0.4] },
  { name: 'whole hand opening zooms in', steps: [[600, { r: R({ open: 0 }) }], [400, { r: R({ open: 1 }) }], [500, { r: R() }]], scroll: [-none, none], zoom: [0.4, 2] },
  { name: 'whole hand closing zooms out', steps: [still, [400, { r: R({ open: 0 }) }], [500, { r: R({ open: 0 }) }]], scroll: [-none, none], zoom: [-2, -0.4] },
  { name: 'repeated pinch out keeps zooming in', steps: [[600, { r: R({ pinch: 1 }) }], [300, { r: R({ pinch: 0 }) }], [300, { r: R({ pinch: 1 }) }], [300, { r: R({ pinch: 0 }) }], [600, { r: R({ pinch: 0 }) }]], scroll: [-none, none], zoom: [1, 4] },
  { name: 'two hands apart zooms in', steps: [[600, { l: L({ x: 0.52 }), r: R({ x: 0.8 }) }], [500, { l: L({ x: 0.25 }), r: R({ x: 1.08 }) }], [500, { l: L({ x: 0.25 }), r: R({ x: 1.08 }) }]], scroll: [-none, none], zoom: [0.4, 2.5] },
  { name: 'two hands together zooms out', steps: [[600, { l: L({ x: 0.25 }), r: R({ x: 1.08 }) }], [500, { l: L({ x: 0.52 }), r: R({ x: 0.8 }) }], [500, { l: L({ x: 0.52 }), r: R({ x: 0.8 }) }]], scroll: [-none, none], zoom: [-2.5, -0.4] },
  { name: 'one hand scrolls while the other rests', steps: [[600, { l: L(), r: R() }], [400, { l: L(), r: R({ y: 0.35 }) }], [500, { l: L(), r: R({ y: 0.35 }) }]], scroll: [200, 3500], zoom: [-0.05, 0.05] },
  { name: 'left hand alone works too', steps: [[600, { l: L() }], [400, { l: L({ y: 0.35 }) }], [500, { l: L({ y: 0.35 }) }]], scroll: [200, 3500], zoom: [-0.05, 0.05] },
  { name: 'moving a fist does nothing', steps: [[600, { r: R({ fist: true }) }], [400, { r: R({ fist: true, y: 0.35 }) }], [400, { r: R({ fist: true, y: 0.35 }) }]], scroll: [-none, none], zoom: [-0.01, 0.01] },
];
