'use strict';
// Every theme must exist in the stylesheet and keep text readable (4.5:1 contrast).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { THEMES } = require('../src/core/themes');

const css = fs.readFileSync(path.join(__dirname, '../src/renderer/themes.css'), 'utf8');
const block = (start) => css.slice(css.indexOf(start), css.indexOf('}', css.indexOf(start)));
const vars = (text) => Object.fromEntries([...text.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

for (const [theme, scheme] of Object.entries(THEMES)) {
  if (scheme === 'system') continue;
  test(`${theme} theme is readable`, () => {
    const own = ['light', 'dark'].includes(theme) ? {} : vars(block(`:root[data-theme=${theme}]`));
    if (!['light', 'dark'].includes(theme)) assert.ok(own.bg && own.accent, 'colours are missing');
    const all = { ...vars(block(':root {')), ...own };
    const pick = (name) => {
      const pair = all[name].match(/light-dark\((#\w{6}), (#\w{6})\)/);
      return pair ? pair[scheme === 'light' ? 1 : 2] : all[name];
    };
    for (const [text, back] of [['ink', 'bg'], ['ink', 'surface'], ['muted', 'bg'], ['muted', 'surface'],
      ['alert', 'bg'], ['alert', 'surface'], ['on-accent', 'accent']]) {
      const ratio = contrast(pick(text), pick(back));
      assert.ok(ratio >= 4.5, `${text} on ${back} is only ${ratio.toFixed(2)}:1`);
    }
  });
}
