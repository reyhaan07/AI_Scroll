// Sends real input to the system. Run: node test/input.test.js
// Linux and Windows CI check the effect; elsewhere it checks that the calls load and run.
const loadInput = require('../src/input');
const { Steps } = require('../src/input/steps');
const assert = require('node:assert');
const s = new Steps(10);
assert.deepEqual([s.add(4), s.add(4), s.add(4), s.add(-25), s.add(25)], [0, 0, 1, -2, 2]);
const input = loadInput();
const sent = [input.scroll(500), input.zoom(0.5)];
if (process.platform === 'win32') assert.deepEqual(sent, [1, 3], 'SendInput rejected the events');
console.log('input ok', process.platform, sent);
