import { drawHands, fit, LABELS } from './draw.js';
const canvas = document.getElementById('c');
const label = document.getElementById('a');
window.aiscroll?.onHands(({ hands, status, aspect }) => {
  const ctx = fit(canvas);
  drawHands(ctx, hands, status, aspect);
  label.textContent = LABELS[status.action];
});
