'use strict';
// Draws the app icon (a round yellow note with three lines) with no image dependencies.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

function pixel(u, v) {
  if (Math.hypot(u - 0.5, v - 0.5) > 0.48) return [0, 0, 0, 0];
  const line = [[0.36, 0.7], [0.5, 0.7], [0.64, 0.55]].some(
    ([y, end]) => Math.abs(v - y) < 0.035 && u > 0.3 && u < end
  );
  return line ? [35, 48, 74, 255] : [255, 201, 60, 255];
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return out;
}

function png(size) {
  const rows = Buffer.alloc(size * (size * 4 + 1));
  const S = 4; // supersampling for smooth edges
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0, 0];
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++) {
          const p = pixel((x + (i + 0.5) / S) / size, (y + (j + 0.5) / S) / size);
          for (let c = 0; c < 3; c++) sum[c] += p[c] * (p[3] / 255);
          sum[3] += p[3];
        }
      }
      const cover = sum[3] / 255;
      const at = y * (size * 4 + 1) + 1 + x * 4;
      for (let c = 0; c < 3; c++) rows[at + c] = cover ? Math.round(sum[c] / cover) : 0;
      rows[at + 3] = Math.round(sum[3] / (S * S));
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function ico(image) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); // icon
  head.writeUInt16LE(1, 4); // one image; width/height 0 means 256
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(image.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, image]);
}

const dir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'tray.png'), png(32));
fs.writeFileSync(path.join(dir, 'icon.png'), png(256));
fs.writeFileSync(path.join(dir, 'icon.ico'), ico(png(256)));
