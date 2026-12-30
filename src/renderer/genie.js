'use strict';
// The shape of the open and close animation, like minimising on a Mac: the panel's edges bend towards
// the button, then the panel is pulled along them. Pure, so it can be tested without a page.
const GENIE_MS = 420;

const mix = (a, b, t) => a + (b - a) * t;
const limit = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);

// `amount` is 0 for the open panel and 1 for fully inside the button. `step` is the slice width.
// Returns upright slices: draw picture column `from` (0 to 1) at `x`, between `top` and `bottom`.
function genieSlices(amount, panel, target, step = 1) {
  const middle = target.x + target.width / 2;
  const right = middle > panel.x + panel.width / 2; // the button is to the right
  const far = right ? panel.x : panel.x + panel.width;
  const reach = Math.abs(middle - far);
  const bend = smooth(limit(amount / 0.55));
  const pull = limit((amount - 0.2) / 0.8) ** 2 * reach;
  const end = mix(Math.max(panel.width, reach), reach, bend); // nothing is drawn past the button

  const slices = [];
  for (let d = pull; d < Math.min(pull + panel.width, end); d += step) {
    const k = smooth(limit(d / reach)) * bend;
    const column = (d - pull) / panel.width;
    slices.push({
      from: right ? column : 1 - column,
      x: right ? far + d : far - d - step,
      top: mix(panel.y, target.y, k),
      bottom: mix(panel.y + panel.height, target.y + target.height, k),
    });
  }
  return slices;
}

if (typeof module !== 'undefined') module.exports = { GENIE_MS, genieSlices };
