'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { BUBBLE, clampBubble, defaultBubble, placePanel } = require('../src/core/placement');

const size = { width: 360, height: 540 };
const areas = [
  { x: 0, y: 0, width: 1920, height: 1040 },
  { x: -1280, y: 100, width: 1280, height: 680 },
  { x: 0, y: 0, width: 320, height: 400 },
];

test('panel is always fully on screen, wherever the button is', () => {
  for (const a of areas) {
    for (let x = a.x - 50; x <= a.x + a.width; x += 97) {
      for (let y = a.y - 50; y <= a.y + a.height; y += 83) {
        const b = clampBubble({ x, y }, a);
        assert.ok(b.x >= a.x && b.x + BUBBLE <= a.x + a.width);
        const p = placePanel(b, size, a);
        assert.ok(p.x >= a.x && p.x + p.width <= a.x + a.width);
        assert.ok(p.y >= a.y && p.y + p.height <= a.y + a.height);
      }
    }
  }
});

test('panel never covers the button on a normal screen', () => {
  const a = areas[0];
  for (let x = 0; x <= a.width - BUBBLE; x += 50) {
    const p = placePanel({ x, y: 300 }, size, a);
    assert.ok(p.x >= x + BUBBLE || p.x + p.width <= x);
  }
});

test('default position is on screen', () => {
  for (const a of areas) assert.deepEqual(clampBubble(defaultBubble(a), a), defaultBubble(a));
});
