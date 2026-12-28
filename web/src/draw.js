// Draws the 21 tracked points and the bones between them.
const FINGERS = [
  { name: 'thumb', path: [0, 1, 2, 3, 4], color: '#ff8a5c' },
  { name: 'index', path: [0, 5, 6, 7, 8], color: '#ffd166' },
  { name: 'middle', path: [9, 10, 11, 12], color: '#7bdcb5' },
  { name: 'ring', path: [13, 14, 15, 16], color: '#6cc5f0' },
  { name: 'little', path: [0, 17, 18, 19, 20], color: '#c7a6ff' },
];
const PALM = [5, 9, 13, 17];

export const LABELS = {
  none: 'Show your hand', steady: 'Hold still a moment', ready: 'Ready', fist: 'Hand closed', return: 'Moving back',
  'scroll-down': 'Scrolling down', 'scroll-up': 'Scrolling up', 'glide-down': 'Gliding down', 'glide-up': 'Gliding up',
  'zoom-in': 'Zooming in', 'zoom-out': 'Zooming out',
};

/** Size the canvas for the screen and return a cleared context in CSS pixels. */
export function fit(canvas) {
  const r = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) {
    canvas.width = Math.round(w * r);
    canvas.height = Math.round(h * r);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(r, 0, 0, r, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.view = { w, h };
  return ctx;
}

/** Hands are drawn mirrored, filling the canvas the way object-fit: cover does. */
export function drawHands(ctx, hands, status, aspect) {
  const { w, h } = ctx.view;
  const vh = Math.max(h, w / aspect);
  const vw = vh * aspect;
  const at = (p) => [w / 2 - (p.x - 0.5) * vw, h / 2 + (p.y - 0.5) * vh];
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const hand of hands) {
    const p = hand.landmarks.map(at);
    const size = Math.hypot(p[0][0] - p[9][0], p[0][1] - p[9][1]);
    const line = Math.min(6, Math.max(2, size * 0.045));
    const stroke = (ids, color, width) => {
      ctx.beginPath();
      ids.forEach((i, n) => (n ? ctx.lineTo(...p[i]) : ctx.moveTo(...p[i])));
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    stroke(PALM, '#f4f1e8', line);
    for (const f of FINGERS) stroke(f.path, f.color, line);
    // The gap the pinch measures.
    if (status.method === 'pinch') {
      ctx.setLineDash([line * 1.5, line * 2]);
      stroke([4, 8], '#ffffff', line * 0.8);
      ctx.setLineDash([]);
    }
    p.forEach(([x, y], i) => {
      ctx.beginPath();
      ctx.arc(x, y, i % 4 === 0 && i ? line * 1.5 : line, 0, 7);
      ctx.fillStyle = '#10202b';
      ctx.fill();
      ctx.strokeStyle = '#f4f1e8';
      ctx.lineWidth = Math.max(1.5, line * 0.4);
      ctx.stroke();
    });
  }
  if (status.method === 'two' && hands.length === 2) {
    const c = hands.map((x) => at(x.landmarks[9]));
    ctx.setLineDash([8, 10]);
    ctx.beginPath();
    ctx.moveTo(...c[0]);
    ctx.lineTo(...c[1]);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
