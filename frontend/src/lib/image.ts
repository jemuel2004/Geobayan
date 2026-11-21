'use client';

/**
 * Browser-side image preparation for uploads (profile pictures, the logo).
 * Images are cropped and resized here with high-quality step-down scaling,
 * then encoded at high quality, so the API stores a crisp, reasonably small file.
 */

/**
 * Profile pictures are stored at the crop's real resolution, up to 1024 × 1024
 * (never enlarged: upscaling only blurs). 720 px and up is labelled HD.
 */
export const AVATAR_MAX = 1024;
export const AVATAR_HD = 720;
/** Below this the result may look soft on high-DPI screens; the UI warns. */
export const AVATAR_RECOMMENDED = 512;
/** Logos keep their aspect ratio with the longest side up to 1024 px. */
export const LOGO_MAX = 1024;
/** Facility photos: longest side up to 1600 px (sharp in the details card, small enough to load fast). */
export const PHOTO_MAX = 1600;
/** Shorter side the server requires for facility photos. */
export const PHOTO_MIN = 200;

export const AVATAR_ACCEPT = 'image/png,image/jpeg,image/webp';
export const LOGO_ACCEPT = 'image/png,image/jpeg,image/webp,image/svg+xml';
const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const MAX_INPUT_PIXELS = 50_000_000;

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  /** SVG: can be rendered at any size without losing sharpness. */
  vector: boolean;
  /** Object URL for previews (revoke with release()). */
  url: string;
  release: () => void;
}

/** Decodes an image file (EXIF orientation applied). SVGs are rasterized later at the target size. */
export async function decodeImage(file: File, { allowSvg = false } = {}): Promise<DecodedImage> {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  const allowed = ['image/png', 'image/jpeg', 'image/webp', ...(allowSvg ? ['image/svg+xml'] : [])];
  if (!allowed.includes(file.type) && !isSvg) {
    throw new Error(allowSvg ? 'Choose a PNG, JPG, WebP or SVG image.' : 'Choose a PNG, JPG or WebP image.');
  }
  if (isSvg && !allowSvg) throw new Error('Choose a PNG, JPG or WebP image.');
  if (file.size > MAX_INPUT_BYTES) throw new Error('That file is larger than 25 MB. Choose a smaller image.');

  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('This image could not be read. Try another file.');
  }
  // SVGs without an intrinsic size report 0; render them at the target size instead.
  const width = img.naturalWidth || (isSvg ? LOGO_MAX : 0);
  const height = img.naturalHeight || (isSvg ? LOGO_MAX : 0);
  if (!width || !height) {
    URL.revokeObjectURL(url);
    throw new Error('This image could not be read. Try another file.');
  }
  if (width * height > MAX_INPUT_PIXELS) {
    URL.revokeObjectURL(url);
    throw new Error('That image has too many pixels (over 50 megapixels). Choose a smaller one.');
  }
  return { source: img, width, height, vector: isSvg, url, release: () => URL.revokeObjectURL(url) };
}

/** Clockwise rotation in the editor. */
export type Rotation = 0 | 90 | 180 | 270;

/** Crop in pixels of the (rotated) source image. */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PreparedImage {
  blob: Blob;
  width: number;
  height: number;
}

/** Size of the image after rotation. */
export function rotatedSize(image: Pick<DecodedImage, 'width' | 'height'>, rotation: Rotation) {
  return rotation % 180 === 0 ? { w: image.width, h: image.height } : { w: image.height, h: image.width };
}

/** Vectors are rasterized at this size (longest side) before cropping, so crops stay sharp. */
const VECTOR_RASTER = 2048;
const vectorScale = (image: DecodedImage) => (image.vector ? VECTOR_RASTER / Math.max(image.width, image.height) : 1);

/**
 * Pixel size of the saved image: the crop's real resolution, limited to `max`
 * on the longest side and never enlarged (vectors have resolution to spare).
 */
export function outputSize(image: DecodedImage, crop: CropRect, max: number, minSide = 1) {
  const k = vectorScale(image);
  const w = crop.w * k;
  const h = crop.h * k;
  const s = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(minSide, Math.round(w * s)), height: Math.max(minSide, Math.round(h * s)) };
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function context(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Your browser cannot process images.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/**
 * Draws the source rectangle into a dw × dh canvas, halving the size in steps
 * when shrinking a lot (a single large downscale looks jagged).
 */
export function drawResized(
  source: CanvasImageSource,
  rect: { x: number; y: number; w: number; h: number },
  dw: number,
  dh: number,
): HTMLCanvasElement {
  let current: CanvasImageSource = source;
  let { x, y, w, h } = rect;
  while (w / 2 >= dw && h / 2 >= dh) {
    const step = canvas(Math.round(w / 2), Math.round(h / 2));
    context(step).drawImage(current, x, y, w, h, 0, 0, step.width, step.height);
    current = step;
    x = 0;
    y = 0;
    w = step.width;
    h = step.height;
  }
  const out = canvas(dw, dh);
  context(out).drawImage(current, x, y, w, h, 0, 0, dw, dh);
  return out;
}

function toBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => c.toBlob(resolve, type, quality));
}

/** The full-resolution source turned by `rotation` (vectors are rasterized large first). */
function orientedSource(image: DecodedImage, rotation: Rotation): { source: CanvasImageSource; k: number } {
  const k = vectorScale(image);
  let source: CanvasImageSource = image.source;
  let w = image.width;
  let h = image.height;
  if (image.vector) {
    const raster = canvas(Math.round(w * k), Math.round(h * k));
    context(raster).drawImage(source, 0, 0, raster.width, raster.height);
    source = raster;
    w = raster.width;
    h = raster.height;
  }
  if (rotation === 0) return { source, k };
  const turned = rotation % 180 === 0 ? canvas(w, h) : canvas(h, w);
  const ctx = context(turned);
  ctx.translate(turned.width / 2, turned.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(source, -w / 2, -h / 2, w, h);
  return { source: turned, k };
}

function renderCrop(image: DecodedImage, rotation: Rotation, crop: CropRect, width: number, height: number): HTMLCanvasElement {
  const { source, k } = orientedSource(image, rotation);
  return drawResized(source, { x: crop.x * k, y: crop.y * k, w: crop.w * k, h: crop.h * k }, width, height);
}

/** Square profile picture: the crop at its real resolution (64 to 1024 px), WebP at high quality (JPEG fallback). */
export async function renderAvatar(image: DecodedImage, rotation: Rotation, crop: CropRect): Promise<PreparedImage> {
  const { width: side } = outputSize(image, crop, AVATAR_MAX, 64);
  const out = renderCrop(image, rotation, crop, side, side);
  const webp = await toBlob(out, 'image/webp', 0.92);
  if (webp && webp.type === 'image/webp') return { blob: webp, width: side, height: side };
  // Browsers without WebP encoding: JPEG on white (JPEG has no transparency).
  const flat = canvas(side, side);
  const ctx = context(flat);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, side, side);
  ctx.drawImage(out, 0, 0);
  const jpeg = await toBlob(flat, 'image/jpeg', 0.92);
  if (!jpeg) throw new Error('Could not prepare the image.');
  return { blob: jpeg, width: side, height: side };
}

/** Logo: the crop as a lossless PNG with transparency, longest side up to 1024 px. */
export async function renderLogo(image: DecodedImage, rotation: Rotation, crop: CropRect): Promise<PreparedImage> {
  const { width, height } = outputSize(image, crop, LOGO_MAX);
  const out = renderCrop(image, rotation, crop, width, height);
  const blob = await toBlob(out, 'image/png');
  if (!blob) throw new Error('Could not prepare the image.');
  return { blob, width, height };
}

/** Facility photo: the crop at up to 1600 px on the longest side, WebP (JPEG fallback); no transparency. */
export async function renderPhoto(image: DecodedImage, rotation: Rotation, crop: CropRect): Promise<PreparedImage> {
  const { width, height } = outputSize(image, crop, PHOTO_MAX);
  const out = renderCrop(image, rotation, crop, width, height);
  const webp = await toBlob(out, 'image/webp', 0.86);
  if (webp && webp.type === 'image/webp') return { blob: webp, width, height };
  const flat = canvas(width, height);
  const ctx = context(flat);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(out, 0, 0);
  const jpeg = await toBlob(flat, 'image/jpeg', 0.88);
  if (!jpeg) throw new Error('Could not prepare the image.');
  return { blob: jpeg, width, height };
}

export function fileFromBlob(blob: Blob, name: string): File {
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
  return new File([blob], `${name}.${ext}`, { type: blob.type });
}
