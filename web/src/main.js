import { GestureEngine, DEFAULTS } from './engine.js';
import { createTracker, openCamera } from './tracker.js';
import { drawHands, fit, LABELS } from './draw.js';
import { createPractice } from './practice.js';

const $ = (id) => document.getElementById(id);
const desktop = window.aiscroll; // present only inside the desktop app
const video = $('video');
const stored = (() => {
  try { return JSON.parse(localStorage.getItem('settings')) || {}; } catch { return {}; }
})();
const settings = { ...DEFAULTS, showVideo: true, ...stored };
const engine = new GestureEngine(settings);
const practice = createPractice($('practice'), $('sea'), $('depth'));
let controlling = false;
let tracker = null;

// Settings
const form = $('settings');
for (const el of form.elements) {
  if (!(el.name in settings)) continue;
  if (el.type === 'checkbox') el.checked = settings[el.name];
  else el.value = settings[el.name];
}
const applySettings = () => {
  Object.assign(engine.options, settings);
  $('stage').classList.toggle('no-video', !settings.showVideo);
};
form.addEventListener('input', (e) => {
  const el = e.target;
  if (!(el.name in settings)) return;
  settings[el.name] = el.type === 'checkbox' ? el.checked : Number(el.value);
  localStorage.setItem('settings', JSON.stringify(settings));
  applySettings();
});
form.addEventListener('submit', (e) => e.preventDefault());
applySettings();
$('settings-btn').onclick = () => {
  form.hidden = !form.hidden;
  $('settings-btn').setAttribute('aria-expanded', String(!form.hidden));
};

// Camera
const FAILURES = {
  NotAllowedError: 'The camera is blocked. Allow it for this app in your browser or system settings, then try again.',
  NotFoundError: 'No camera was found. Connect one, then try again.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
};
async function start(deviceId) {
  $('start').disabled = true;
  $('start').textContent = 'Starting…';
  try {
    if (!navigator.mediaDevices) throw new Error('The camera only works on a secure (https) page.');
    await openCamera(video, deviceId);
    tracker ??= await createTracker();
    $('intro').hidden = true;
    $('action').hidden = false;
    await listCameras();
  } catch (e) {
    console.error(e);
    $('intro').hidden = false;
    $('intro-text').textContent = FAILURES[e.name] || e.message || 'The camera could not start.';
  }
  $('start').disabled = false;
  $('start').textContent = 'Turn on camera';
}
async function listCameras() {
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  const current = video.srcObject.getVideoTracks()[0].getSettings().deviceId;
  $('camera').replaceChildren(...cams.map((c, i) => new Option(c.label || `Camera ${i + 1}`, c.deviceId, false, c.deviceId === current)));
  $('camera-row').hidden = cams.length < 2;
}
$('camera').onchange = (e) => start(e.target.value);
$('start').onclick = () => start();

// Desktop control
if (desktop) {
  document.documentElement.classList.add('desktop');
  $('control-row').hidden = false;
  const show = (s) => {
    controlling = s.on;
    $('control').checked = s.on;
    $('control-note').textContent = s.note;
  };
  desktop.onControl(show);
  $('control').onchange = (e) => desktop.setControl(e.target.checked);
  desktop.setControl(false);
}

// Tracking: one pass per new camera frame.
const bars = Object.fromEntries([...document.querySelectorAll('[data-e]')].map((d) => [d.dataset.e, d]));
let lastFrame = -1;
let frames = 0;
let fpsSince = performance.now();
let status = { action: 'none' };
function track() {
  const now = performance.now();
  if (tracker && video.readyState >= 2 && video.currentTime !== lastFrame && $('intro').hidden) {
    lastFrame = video.currentTime;
    const aspect = video.videoWidth / video.videoHeight;
    let hands;
    try {
      hands = tracker.detect(video, now);
    } catch (e) {
      console.error(e);
      tracker = null;
      engine.reset();
      $('intro').hidden = false;
      $('intro-text').textContent = 'Hand tracking stopped working. Turn the camera on again. If it keeps happening, update your graphics driver.';
      return setTimeout(track, 100);
    }
    status = engine.update({ t: now, aspect, hands });
    drawHands(fit($('skeleton')), hands, status, aspect);
    $('action').textContent = LABELS[status.action];
    $('action').dataset.kind = status.action.split('-')[0];
    for (const [k, el] of Object.entries(bars)) {
      const v = Math.min(1, status.evidence[k]);
      el.querySelector('i').style.transform = `scaleX(${v.toFixed(3)})`;
      el.classList.toggle('full', v >= 1);
    }
    desktop?.sendHands({ hands: hands.map((h) => ({ landmarks: h.landmarks })), status, aspect });
    frames++;
  }
  if (now - fpsSince > 1000) {
    if (tracker) $('fps').textContent = `${Math.round((frames * 1000) / (now - fpsSince))} camera frames a second, ${status.hands?.length || 0} ${status.hands?.length === 1 ? 'hand' : 'hands'}`;
    frames = 0;
    fpsSince = now;
  }
  setTimeout(track, 4);
}
track();

// Output runs faster than the camera, so movement looks smooth.
setInterval(() => {
  const o = engine.tick(performance.now());
  if (Math.abs(o.scroll) < 0.01 && Math.abs(o.zoom - 1) < 1e-5) return;
  if (controlling) return desktop.act(o);
  if (o.scroll) practice.scroll(o.scroll);
  if (o.zoom !== 1) practice.zoom(o.zoom);
}, 12);

window.__aiscroll = { engine, practice, status: () => status, createTracker }; // for tests
if (!desktop && 'serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js');
