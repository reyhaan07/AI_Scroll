const koffi = require('koffi');
const { Steps } = require('./steps');

module.exports = () => {
  const cg = koffi.load('/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices');
  const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation');
  const wheelEvent = cg.func('void *CGEventCreateScrollWheelEvent2(void *source, uint32_t units, uint32_t count, int32_t y, int32_t x, int32_t z)');
  const keyEvent = cg.func('void *CGEventCreateKeyboardEvent(void *source, uint16_t key, bool down)');
  const setFlags = cg.func('void CGEventSetFlags(void *event, uint64_t flags)');
  const post = cg.func('void CGEventPost(uint32_t tap, void *event)');
  const release = cf.func('void CFRelease(void *ref)');
  const fire = (event) => {
    post(0, event);
    release(event);
  };
  const COMMAND = 0x100000;
  const [EQUALS, MINUS] = [24, 27];

  const scroll = new Steps(1);
  const zoom = new Steps(0.18, 2);
  return {
    scroll(px) {
      const n = scroll.add(px);
      if (n) fire(wheelEvent(null, 0, 1, -n, 0, 0));
    },
    // macOS keeps trackpad pinches private, so this uses the zoom shortcut that most apps share.
    zoom(k) {
      const n = zoom.add(k);
      for (let i = 0; i < Math.abs(n); i++) {
        for (const down of [true, false]) {
          const e = keyEvent(null, n > 0 ? EQUALS : MINUS, down);
          setFlags(e, COMMAND);
          fire(e);
        }
      }
    },
  };
};
