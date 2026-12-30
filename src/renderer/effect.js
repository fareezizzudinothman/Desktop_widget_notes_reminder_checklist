'use strict';
// Plays the open and close animation with a picture of the panel. The main process shows this window
// just before `play`, swaps the real panel on `ready` (first frame drawn) and hides it after `done`.
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const CORNER = 8; // Windows 11 rounds the real panel's corners
let current = 0;

const frame = () => new Promise(requestAnimationFrame);
const clear = () => ctx.clearRect(0, 0, canvas.width, canvas.height);

function rounded(image, width, height, scale) {
  const copy = document.createElement('canvas');
  copy.width = Math.round(width * scale);
  copy.height = Math.round(height * scale);
  const c = copy.getContext('2d');
  c.beginPath();
  c.roundRect(0, 0, copy.width, copy.height, CORNER * scale);
  c.clip();
  c.drawImage(image, 0, 0, copy.width, copy.height);
  return copy;
}

window.widget.onPlay(async ({ run, opening, picture, size, panel, target }) => {
  current = run;
  clear();
  const image = new Image();
  image.src = picture;
  await image.decode();
  if (run !== current) return;

  const scale = window.devicePixelRatio;
  canvas.width = Math.round(size.width * scale);
  canvas.height = Math.round(size.height * scale);
  canvas.style.width = `${size.width}px`;
  canvas.style.height = `${size.height}px`;
  const sheet = rounded(image, panel.width, panel.height, scale);
  const step = 1 / scale; // one screen pixel

  const draw = (amount) => {
    clear();
    if (amount === 0) { // exactly the real panel, so the swap cannot be seen
      ctx.drawImage(sheet, Math.round(panel.x * scale), Math.round(panel.y * scale));
      return;
    }
    for (const s of genieSlices(amount, panel, target, step)) {
      ctx.drawImage(sheet, Math.min(sheet.width - 1, Math.floor(s.from * sheet.width)), 0, 1, sheet.height,
        Math.round(s.x * scale), s.top * scale, 1, (s.bottom - s.top) * scale);
    }
  };

  draw(opening ? 1 : 0);
  await frame();
  await frame(); // the first frame is on screen now
  if (run !== current) return;
  window.widget.effect(run, 'ready');

  const start = performance.now();
  for (let t = 0; t < 1;) {
    const now = await frame();
    if (run !== current) return;
    t = Math.min(1, Math.max(0, (now - start) / GENIE_MS));
    draw(opening ? 1 - t : t);
  }
  await frame();
  if (run !== current) return;
  window.widget.effect(run, 'done');
  setTimeout(() => { if (run === current) clear(); }, 150); // leave nothing behind for next time
});
