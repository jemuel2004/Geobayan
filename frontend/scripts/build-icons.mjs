/**
 * The icons of phones and older browsers, drawn from the logo (src/app/icon.svg). Run it again after changing the logo:
 *
 *   node scripts/build-icons.mjs
 *
 * Writes public/icons/{192,512,maskable}.png (src/app/manifest.ts), src/app/apple-icon.png and src/app/favicon.ico.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const NIGHT = '#061f24'; // the dark sea of the site (lib/theme-script.ts)
const logo = readFileSync('src/app/icon.svg');

/** The logo in a square of `size` pixels, taking `share` of it. */
async function icon(size, share = 1, background = { r: 0, g: 0, b: 0, alpha: 0 }) {
  const inner = Math.round(size * share);
  const drawn = await sharp(logo, { density: (72 * inner) / 64 }).resize(inner, inner).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: drawn }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** An .ico file is a short directory followed by ordinary PNG pictures. */
function ico(pictures) {
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2); // kind: icon
  head.writeUInt16LE(pictures.length, 4);
  let offset = head.length;
  pictures.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4); // color planes
    head.writeUInt16LE(32, at + 6); // bits per pixel
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...pictures.map((p) => p.png)]);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/192.png', await icon(192));
writeFileSync('public/icons/512.png', await icon(512));
// Phones cut this one into their own shape: the logo stays inside the middle.
writeFileSync('public/icons/maskable.png', await icon(512, 0.62, NIGHT));
writeFileSync('src/app/apple-icon.png', await icon(180, 0.74, NIGHT));
writeFileSync('src/app/favicon.ico', ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, png: await icon(size) })))));
console.log('icons written');
