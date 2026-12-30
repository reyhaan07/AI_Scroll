// Drives the real desktop app from a video of a hand, and checks that a different app scrolls and zooms.
// Usage (Linux): xvfb-run -s "-screen 0 1900x900x24" node test/e2e.js <scroll|zoom> <hand-video.mjpeg>
const { _electron, chromium } = require('playwright');
const path = require('node:path');
const [kind, clip] = process.argv.slice(2);

(async () => {
  // The other app: a normal browser window with a long page, on the right half of the screen.
  const browser = await chromium.launch({ headless: false, args: ['--window-position=1200,0', '--window-size=650,700'] });
  const page = await browser.newPage({ viewport: null });
  await page.setContent('<body style="margin:0;height:60000px;background:linear-gradient(red,blue)">');
  const app = await _electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${path.resolve(clip)}`, path.join(__dirname, '..')],
  });
  const win = await app.firstWindow();
  win.on('pageerror', (e) => console.log('page error', e.message));
  const koffi = require('koffi');
  const x11 = koffi.load('libX11.so.6');
  const xtst = koffi.load('libXtst.so.6');
  const display = x11.func('void *XOpenDisplay(const char *)')(null);
  xtst.func('int XTestFakeMotionEvent(void *, int, int, int, unsigned long)')(display, -1, 1600, 400, 0);
  x11.func('int XFlush(void *)')(display);

  await win.click('#start');
  await win.waitForFunction(() => document.getElementById('intro').hidden, null, { timeout: 60000 });
  await win.check('#control');
  const read = () => page.evaluate(() => ({ y: Math.round(scrollY), ratio: devicePixelRatio }));
  const seen = [];
  let max = 0;
  let ratio = 1;
  for (let i = 0; i < 90; i++) {
    const r = await read();
    if (JSON.stringify(r) !== seen.at(-1)) seen.push(JSON.stringify(r));
    max = Math.max(max, r.y);
    ratio = Math.max(ratio, r.ratio);
    if (kind === 'scroll' ? max > 1000 : ratio > 1.2) break;
    await page.waitForTimeout(100);
  }
  if (process.env.SHOT) require('node:child_process').execSync(`ffmpeg -y -loglevel error -f x11grab -video_size 1900x900 -i ${process.env.DISPLAY} -frames:v 1 ${process.env.SHOT}`);
  console.log(kind, 'other app reached', { max, ratio }, 'note:', await win.textContent('#control-note'));
  await win.uncheck('#control');
  await app.close();
  await browser.close();
  process.exit(kind === 'scroll' ? (max > 1000 ? 0 : 1) : ratio > 1.2 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
