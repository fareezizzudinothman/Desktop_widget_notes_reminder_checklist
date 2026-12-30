'use strict';
// Pure screen geometry for the floating button and the panel.
const BUBBLE = 64;
const GAP = 8;

const clamp = (v, min, max) => Math.max(min, Math.min(v, Math.max(min, max)));

function clampBubble(pos, area) {
  return {
    x: Math.round(clamp(pos.x, area.x, area.x + area.width - BUBBLE)),
    y: Math.round(clamp(pos.y, area.y, area.y + area.height - BUBBLE)),
  };
}

function defaultBubble(area) {
  return { x: area.x + area.width - BUBBLE - 24, y: area.y + Math.round(area.height / 3) };
}

// Beside the button, on whichever side has more room, always fully on screen.
function placePanel(bubble, size, area) {
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, area.height);
  const roomLeft = bubble.x - area.x;
  const roomRight = area.x + area.width - (bubble.x + BUBBLE);
  const x = roomRight >= roomLeft ? bubble.x + BUBBLE + GAP : bubble.x - GAP - width;
  return {
    x: Math.round(clamp(x, area.x, area.x + area.width - width)),
    y: Math.round(clamp(bubble.y, area.y, area.y + area.height - height)),
    width: Math.round(width),
    height: Math.round(height),
  };
}

// The area the animation needs, and where the panel and the button are inside it.
function effectArea(panel, bubble) {
  const x = Math.min(panel.x, bubble.x);
  const y = Math.min(panel.y, bubble.y);
  const width = Math.max(panel.x + panel.width, bubble.x + BUBBLE) - x;
  const height = Math.max(panel.y + panel.height, bubble.y + BUBBLE) - y;
  const inset = 12; // ends well inside the round button, so the button covers it
  return {
    bounds: { x, y, width, height },
    panel: { ...panel, x: panel.x - x, y: panel.y - y },
    target: { x: bubble.x - x + inset, y: bubble.y - y + inset, width: BUBBLE - 2 * inset, height: BUBBLE - 2 * inset },
  };
}

module.exports = { BUBBLE, GAP, clampBubble, defaultBubble, effectArea, placePanel };
