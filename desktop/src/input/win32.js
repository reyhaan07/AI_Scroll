const koffi = require('koffi');
const { Steps } = require('./steps');

module.exports = () => {
  const user32 = koffi.load('user32.dll');
  const MOUSE = koffi.struct('MOUSEINPUT', { dx: 'int32', dy: 'int32', mouseData: 'int32', dwFlags: 'uint32', time: 'uint32', extra: 'uintptr_t' });
  const KEY = koffi.struct('KEYBDINPUT', { wVk: 'uint16', wScan: 'uint16', dwFlags: 'uint32', time: 'uint32', extra: 'uintptr_t' });
  const INPUT = koffi.struct('INPUT', { type: 'uint32', u: koffi.union({ mi: MOUSE, ki: KEY }) });
  const SendInput = user32.func('uint32 __stdcall SendInput(uint32 count, INPUT *inputs, int size)');
  const wheel = (delta) => ({ type: 0, u: { mi: { dx: 0, dy: 0, mouseData: delta, dwFlags: 0x0800, time: 0, extra: 0 } } });
  const ctrl = (up) => ({ type: 1, u: { ki: { wVk: 0x11, wScan: 0, dwFlags: up ? 2 : 0, time: 0, extra: 0 } } });
  const send = (list) => SendInput(list.length, list, koffi.sizeof(INPUT));

  // One wheel notch is 120 and scrolls about 100 px. Quarter notches keep it smooth, as a touchpad does.
  const scroll = new Steps(25);
  const zoom = new Steps(0.13, 3);
  return {
    scroll(px) {
      const n = scroll.add(px);
      return n ? send([wheel(-30 * n)]) : 0;
    },
    zoom(k) {
      const n = zoom.add(k);
      return n ? send([ctrl(false), wheel(120 * n), ctrl(true)]) : 0;
    },
  };
};
