// Draws the app's PNG icons (for installing it as an app) from the same
// shape as client/public/favicon.svg: an ink tile with a white cross.
// No dependencies; run it again only if the mark changes:
//
//   node scripts/icons.mjs

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const OUT = join(import.meta.dirname, "..", "client", "public");
const INK = [0x14, 0x14, 0x14];
const WHITE = [0xff, 0xff, 0xff];

// the favicon's geometry, in its 32-unit box
const CROSS = [
  [11, 11, 21, 21],
  [21, 11, 11, 21],
];
const STROKE = 3;
const RADIUS = 9;

/**
 * full: the tile fills the image with square corners (the platform rounds or
 * masks it), and the cross shrinks by `scale` to stay inside the safe zone.
 * Otherwise the tile keeps the favicon's rounded corners, on transparency.
 */
function draw(size, { full, scale = 1 }) {
  const u = size / 32;
  const px = Buffer.alloc(size * size * 4);
  const N = 4; // samples per side, per pixel
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let tile = 0;
      let mark = 0;
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const X = (x + (sx + 0.5) / N) / u;
          const Y = (y + (sy + 0.5) / N) / u;
          if (full || inRoundRect(X, Y)) {
            tile++;
            // the cross, scaled about the centre
            const cx = 16 + (X - 16) / scale;
            const cy = 16 + (Y - 16) / scale;
            if (CROSS.some((s) => distToSegment(cx, cy, s) <= STROKE / 2))
              mark++;
          }
        }
      }
      const a = tile / (N * N);
      const m = tile ? mark / tile : 0;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++)
        px[i + c] = Math.round(INK[c] * (1 - m) + WHITE[c] * m);
      px[i + 3] = Math.round(a * 255);
    }
  }
  return png(size, px);
}

function inRoundRect(x, y) {
  if (x < 0 || y < 0 || x > 32 || y > 32) return false;
  const dx = Math.max(RADIUS - x, x - (32 - RADIUS), 0);
  const dy = Math.max(RADIUS - y, y - (32 - RADIUS), 0);
  return dx * dx + dy * dy <= RADIUS * RADIUS;
}

function distToSegment(x, y, [x1, y1, x2, y2]) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * vx + (y - y1) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(x - (x1 + t * vx), y - (y1 + t * vy));
}

// --- PNG, RGBA, 8 bits

function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // no filter
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// --- the icons

const icons = {
  "icon-192.png": draw(192, { full: false }),
  "icon-512.png": draw(512, { full: false }),
  // Android crops maskable icons to a circle of 80% the width: the cross
  // already fits in it at full size, but a little smaller looks less cramped
  "icon-maskable-512.png": draw(512, { full: true, scale: 0.8 }),
  // iOS rounds the corners itself and would show transparency as black
  "apple-touch-icon.png": draw(180, { full: true, scale: 0.9 }),
};

for (const [name, data] of Object.entries(icons)) {
  writeFileSync(join(OUT, name), data);
  console.log(name, data.length, "bytes");
}
