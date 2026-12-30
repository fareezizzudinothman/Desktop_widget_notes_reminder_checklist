'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const { effectArea } = require('../src/core/placement');
const { genieSlices } = require('../src/renderer/genie');

const near = (a, b, by = 1.5) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);
const layouts = {
  'button on the right': effectArea({ x: 100, y: 50, width: 360, height: 540 }, { x: 468, y: 50 }),
  'button on the left': effectArea({ x: 172, y: 50, width: 360, height: 540 }, { x: 100, y: 400 }),
  'button over the panel': effectArea({ x: 0, y: 0, width: 360, height: 540 }, { x: 250, y: 300 }),
};

for (const [name, { bounds, panel, target }] of Object.entries(layouts)) {
  test(`animation shape: ${name}`, () => {
    const full = genieSlices(0, panel, target);
    assert.equal(full.length, panel.width);
    assert.ok(full.every((s) => s.top === panel.y && s.bottom === panel.y + panel.height));
    near(Math.min(...full.map((s) => s.x)), panel.x);
    assert.equal(genieSlices(1, panel, target).length, 0); // gone
    let before = Infinity;
    for (let a = 0; a <= 1.0001; a += 0.05) {
      const slices = genieSlices(a, panel, target);
      let area = 0;
      for (const s of slices) {
        area += s.bottom - s.top;
        assert.ok(s.from >= 0 && s.from <= 1);
        assert.ok(s.x >= -1 && s.x <= bounds.width && s.top >= 0 && s.bottom <= bounds.height);
      }
      assert.ok(area <= before + 1); // only ever shrinks
      before = area;
    }
    const last = genieSlices(0.97, panel, target);
    const closest = last.reduce((x, s) => (Math.abs(s.x - target.x) < Math.abs(x.x - target.x) ? s : x));
    near(closest.bottom - closest.top, target.height, 12);
  });
}

test('animation page draws, then reports ready and done once; a newer run replaces an older one', async (t) => {
  const file = (name) => fs.readFileSync(path.join(__dirname, '../src/renderer', name), 'utf8');
  const dom = new JSDOM(file('effect.html'), { runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  t.after(() => window.close());
  let draws = 0;
  const ctx = new Proxy({}, { get: (_o, k) => () => { if (k === 'drawImage') draws++; } });
  window.HTMLCanvasElement.prototype.getContext = () => ctx;
  window.HTMLImageElement.prototype.decode = async () => {};
  const sent = [];
  let play;
  Object.defineProperty(window, 'widget', { enumerable: true, value: {
    onPlay: (fn) => { play = fn; }, effect: (...a) => sent.push(a) } });
  for (const name of ['genie.js', 'effect.js']) {
    new vm.Script(file(name), { filename: name }).runInContext(dom.getInternalVMContext());
  }
  const { bounds: size, panel, target } = layouts['button on the right'];
  const options = { opening: false, picture: 'data:image/png;base64,AAAA', size, panel, target };
  await Promise.all([play({ run: 1, ...options }), play({ run: 2, ...options })]);
  assert.deepEqual(sent, [[2, 'ready'], [2, 'done']]);
  assert.ok(draws > 100);
});
