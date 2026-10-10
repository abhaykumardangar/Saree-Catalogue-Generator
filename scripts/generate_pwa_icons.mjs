import * as fs from 'fs';
import * as zlib from 'zlib';

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[i] = c;
}
function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}
function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'binary');
  const crcBuf = Buffer.alloc(4);
  const toCrc = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(toCrc), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generateSareeIconPng(size, maskable = false) {
  const rowSize = size * 4 + 1;
  const raw = Buffer.alloc(rowSize * size);

  const cx = size / 2;
  const cy = size / 2;
  const radius = maskable ? size / 2 : size * 0.44;

  for (let y = 0; y < size; y++) {
    raw[y * rowSize] = 0; // Filter: None
    for (let x = 0; x < size; x++) {
      const idx = y * rowSize + 1 + x * 4;

      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Background gradient (Deep Indigo to Slate)
      const gradT = y / size;
      let r = Math.round(30 + gradT * (-15));
      let g = Math.round(27 + gradT * (-4));
      let b = Math.round(75 + gradT * (-33));
      let a = 255;

      // Outer circular frame / mask
      if (!maskable && dist > radius) {
        a = 0;
      } else {
        // Gold border ring
        if (!maskable && dist > radius - 6 && dist <= radius) {
          r = 245; g = 158; b = 11; // Gold
        }

        // Saree Drapery Swirl / Waves
        const angle = Math.atan2(dy, dx);
        const wave1 = Math.sin(angle * 3 + dist * 0.08);
        const wave2 = Math.cos(dist * 0.05 - y * 0.04);

        if (dist > radius * 0.25 && dist < radius * 0.85) {
          if (Math.abs(wave1) < 0.25 || Math.abs(wave2) < 0.20) {
            // Golden silk zari threads
            r = 251; g = 191; b = 36;
          } else if (Math.abs(wave1) < 0.45) {
            // Indigo silk sheen
            r = 99; g = 102; b = 241;
          }
        }

        // Center medallion sparkle
        if (dist < radius * 0.2) {
          r = 254; g = 240; b = 138; // Bright silk gold
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const idatData = zlib.deflateSync(raw, { level: 9 });

  const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;  // 8-bit
  ihdr[9] = 6;  // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', idatData);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([header, ihdrChunk, idatChunk, iendChunk]);
}

console.log('Generating PWA Icons for Saree Catalogue Generator...');
fs.writeFileSync('public/icon-192.png', generateSareeIconPng(192, false));
fs.writeFileSync('public/icon-192-maskable.png', generateSareeIconPng(192, true));
fs.writeFileSync('public/apple-touch-icon.png', generateSareeIconPng(192, false));
fs.writeFileSync('public/icon-512.png', generateSareeIconPng(512, false));
fs.writeFileSync('public/icon-512-maskable.png', generateSareeIconPng(512, true));
console.log('✓ All PWA icons generated successfully in public/');
