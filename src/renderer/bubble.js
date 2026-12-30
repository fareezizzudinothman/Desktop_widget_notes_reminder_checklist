'use strict';
// The main process moves the window; this page only reports the pointer.
const button = document.getElementById('bubble');
const badge = document.getElementById('badge');
let dragging = false;

button.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  button.setPointerCapture(e.pointerId);
  window.widget.dragBubble('start');
});
button.addEventListener('pointermove', () => {
  if (dragging) window.widget.dragBubble('move');
});
function finish(phase) {
  if (!dragging) return;
  dragging = false;
  window.widget.dragBubble(phase);
}
button.addEventListener('pointerup', () => finish('end'));
button.addEventListener('pointercancel', () => finish('cancel'));

window.widget.onRinging((count) => {
  badge.textContent = count > 9 ? '9+' : String(count);
  badge.hidden = count === 0;
  document.body.classList.toggle('ringing', count > 0);
});

window.widget.onTheme((theme) => {
  document.documentElement.dataset.theme = theme;
});

window.widget.onIcon(({ name, picture }) => {
  const own = name === 'custom';
  const [svg, img] = [button.querySelector('svg'), button.querySelector('img')];
  if (own) img.src = picture;
  else svg.firstElementChild.setAttribute('d', ICONS[name].path);
  img.hidden = !own;
  svg.toggleAttribute('hidden', own);
});
