const koffi = require('koffi');
const { Steps } = require('./steps');

module.exports = () => {
  const x11 = koffi.load('libX11.so.6');
  const xtst = koffi.load('libXtst.so.6');
  const open = x11.func('void *XOpenDisplay(const char *name)');
  const flush = x11.func('int XFlush(void *display)');
  const keycode = x11.func('uint8_t XKeysymToKeycode(void *display, unsigned long keysym)');
  const button = xtst.func('int XTestFakeButtonEvent(void *display, unsigned int button, int press, unsigned long delay)');
  const key = xtst.func('int XTestFakeKeyEvent(void *display, unsigned int key, int press, unsigned long delay)');
  const display = open(null);
  if (!display) throw new Error('No X display was found, so other apps cannot be controlled.');
  const ctrl = keycode(display, 0xffe3);
  const click = (b, n) => {
    for (let i = 0; i < n; i++) {
      button(display, b, 1, 0);
      button(display, b, 0, 0);
    }
  };

  const scroll = new Steps(53, 20);
  const zoom = new Steps(0.13, 3);
  return {
    note: process.env.XDG_SESSION_TYPE === 'wayland' ? 'On Wayland only some apps can be controlled. Log in with an X11 session for all of them.' : '',
    scroll(px) {
      const n = scroll.add(px);
      if (!n) return;
      click(n > 0 ? 5 : 4, Math.abs(n));
      flush(display);
    },
    zoom(k) {
      const n = zoom.add(k);
      if (!n) return;
      key(display, ctrl, 1, 0);
      click(n > 0 ? 4 : 5, Math.abs(n));
      key(display, ctrl, 0, 0);
      flush(display);
    },
  };
};
