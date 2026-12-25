import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BUILD_DIR = path.resolve(process.cwd(), 'build');

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <defs>
    <linearGradient id="bgGrad" x1="64" y1="32" x2="448" y2="480" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#191D23"/>
      <stop offset="100%" stop-color="#0B0D10"/>
    </linearGradient>
    <linearGradient id="goldNib" x1="170" y1="90" x2="342" y2="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#E5CA77"/>
      <stop offset="52%" stop-color="#C9A84C"/>
      <stop offset="100%" stop-color="#9A7A2B"/>
    </linearGradient>
    <linearGradient id="silverCollar" x1="184" y1="376" x2="328" y2="416" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#CDD5DA"/>
      <stop offset="50%" stop-color="#A7B1B7"/>
      <stop offset="100%" stop-color="#7C868E"/>
    </linearGradient>
  </defs>
  <rect x="20" y="20" width="472" height="472" rx="108" fill="url(#bgGrad)" stroke="#A7B1B7" stroke-opacity="0.24" stroke-width="6"/>
  <rect x="40" y="40" width="432" height="432" rx="90" stroke="#C9A84C" stroke-opacity="0.18" stroke-width="2"/>
  <path d="M256 88 L352 260 L306 360 L206 360 L160 260 Z" fill="url(#goldNib)"/>
  <rect x="249" y="92" width="14" height="162" fill="#0F1114"/>
  <circle cx="256" cy="260" r="22" fill="#0F1114" stroke="#A7B1B7" stroke-opacity="0.45" stroke-width="4"/>
  <rect x="194" y="378" width="124" height="34" rx="12" fill="url(#silverCollar)"/>
</svg>
`;

// Pure-JS CRC32 & PNG encoder (zero native deps)
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

function pointInNib(x, y) {
  // Normalized coords in [-1, 1] matching SVG coordinates (512 -> [-1, 1])
  // Tip: (0, -0.656), Shoulder: (+/-0.375, 0.0156), Waist: (+/-0.195, 0.406)
  if (y < -0.656 || y > 0.406) return false;
  const ax = Math.abs(x);
  if (y <= 0.0156) {
    const t = (y - -0.656) / (0.0156 - -0.656);
    return ax <= t * 0.375;
  }
  const t = (y - 0.0156) / (0.406 - 0.0156);
  const halfW = 0.375 + t * (0.195 - 0.375);
  return ax <= halfW;
}

function sampleIconPixel(nx, ny) {
  // Background rounded square: half-size 0.92, radius 0.42
  const bgDist = sdRoundedBox(nx, ny, 0.92, 0.92, 0.42);
  if (bgDist > 0) {
    return [0, 0, 0, 0];
  }

  // Deep matte obsidian gradient
  const gradT = Math.min(1, Math.max(0, (nx + ny + 1.6) / 3.2));
  let r = 25 * (1 - gradT) + 11 * gradT;
  let g = 29 * (1 - gradT) + 13 * gradT;
  let b = 35 * (1 - gradT) + 16 * gradT;
  const a = 255;

  // Outer silver hairline border
  if (bgDist > -0.025) {
    r = r * 0.74 + 167 * 0.26;
    g = g * 0.74 + 177 * 0.26;
    b = b * 0.74 + 183 * 0.26;
  }

  // Subtle inner gold accent ring
  const innerRing = Math.abs(sdRoundedBox(nx, ny, 0.84, 0.84, 0.35));
  if (innerRing < 0.008) {
    r = r * 0.82 + 201 * 0.18;
    g = g * 0.82 + 168 * 0.18;
    b = b * 0.82 + 76 * 0.18;
  }

  // Silver collar bar below nib
  const collarDist = sdRoundedBox(nx, ny - 0.542, 0.242, 0.066, 0.045);
  if (collarDist <= 0) {
    const st = Math.min(1, Math.max(0, (nx + 0.242) / 0.484));
    r = 206 * (1 - st) + 128 * st;
    g = 214 * (1 - st) + 138 * st;
    b = 220 * (1 - st) + 146 * st;
    return [r, g, b, a];
  }

  // Brushed Gold fountain pen nib
  if (pointInNib(nx, ny)) {
    const holeDist = Math.hypot(nx, ny - 0.0156);
    const inSlit = Math.abs(nx) < 0.028 && ny >= -0.64 && ny <= 0.0156;
    if (holeDist <= 0.085 || inSlit) {
      // Matte obsidian cutout
      r = 15;
      g = 17;
      b = 20;
      // Subtle silver rim around breather hole
      if (holeDist > 0.068 && holeDist <= 0.085) {
        r = 148;
        g = 156;
        b = 162;
      }
      return [r, g, b, a];
    }

    // Metallic brushed gold gradient (left bevel lighter, right bevel richer)
    const gt = Math.min(1, Math.max(0, (nx + 0.36) / 0.72));
    const bevel = nx < 0 ? 1.04 : 0.94;
    r = Math.min(255, (230 * (1 - gt) + 158 * gt) * bevel);
    g = Math.min(255, (202 * (1 - gt) + 125 * gt) * bevel);
    b = Math.min(255, (118 * (1 - gt) + 45 * gt) * bevel);
    return [r, g, b, a];
  }

  return [r, g, b, a];
}

function renderIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = size <= 64 ? 4 : 3;
  const invTotal = 1 / (samples * samples);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = x + (sx + 0.5) / samples;
          const py = y + (sy + 0.5) / samples;
          const nx = (px / size) * 2 - 1;
          const ny = (py / size) * 2 - 1;
          const [r, g, b, a] = sampleIconPixel(nx, ny);
          sr += r * (a / 255);
          sg += g * (a / 255);
          sb += b * (a / 255);
          sa += a;
        }
      }

      const avgA = sa * invTotal;
      const idx = (y * size + x) * 4;
      if (avgA > 0.5) {
        const alphaScale = 255 / avgA;
        rgba[idx] = Math.min(255, Math.round(sr * invTotal * alphaScale));
        rgba[idx + 1] = Math.min(255, Math.round(sg * invTotal * alphaScale));
        rgba[idx + 2] = Math.min(255, Math.round(sb * invTotal * alphaScale));
        rgba[idx + 3] = Math.min(255, Math.round(avgA));
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }

  return encodePng(size, size, rgba);
}

function encodeIco(frames) {
  // ICO header (6 bytes) + directory entries (16 bytes each) + PNG payloads
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(frames.length, 4);

  let offset = 6 + frames.length * 16;
  const entries = frames.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });

  return Buffer.concat([header, ...entries, ...frames.map((f) => f.png)]);
}

if (!fs.existsSync(BUILD_DIR)) {
  fs.mkdirSync(BUILD_DIR, { recursive: true });
}

fs.writeFileSync(path.join(BUILD_DIR, 'icon.svg'), ICON_SVG, 'utf8');

const png512 = renderIconPng(512);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), png512);

const icoSizes = [16, 32, 48, 64, 128, 256];
const icoFrames = icoSizes.map((size) => ({ size, png: renderIconPng(size) }));
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), encodeIco(icoFrames));

const linuxIconsDir = path.join(BUILD_DIR, 'icons');
if (!fs.existsSync(linuxIconsDir)) {
  fs.mkdirSync(linuxIconsDir, { recursive: true });
}
for (const { size, png } of icoFrames) {
  fs.writeFileSync(path.join(linuxIconsDir, `${size}x${size}.png`), png);
}
fs.writeFileSync(path.join(linuxIconsDir, '512x512.png'), png512);

console.log(
  'Generated minimalist fountain pen nib icons in build/ (icon.svg, icon.png, icon.ico, and build/icons/*.png).',
);
