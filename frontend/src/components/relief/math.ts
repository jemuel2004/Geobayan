/** The little linear algebra the 3D model needs. Matrices are column-major, as WebGL reads them. */
export type Mat4 = Float32Array;
export type Vec3 = [number, number, number];

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

/** Perspective with the picture moved by (shiftX, shiftY), in halves of the canvas, without distorting it. */
export function perspective(focal: number, aspect: number, near: number, far: number, shiftX: number, shiftY: number): Mat4 {
  const d = near - far;
  // prettier-ignore
  return new Float32Array([
    focal / aspect, 0, 0, 0,
    0, focal, 0, 0,
    -shiftX, -shiftY, (far + near) / d, -1,
    0, 0, (2 * far * near) / d, 0,
  ]);
}

/** Camera at target + back * distance; right, up and back are its axes. */
export function viewFrom(target: Vec3, right: Vec3, up: Vec3, back: Vec3, distance: number): Mat4 {
  // prettier-ignore
  return new Float32Array([
    right[0], up[0], back[0], 0,
    right[1], up[1], back[1], 0,
    right[2], up[2], back[2], 0,
    -dot(right, target), -dot(up, target), -dot(back, target) - distance, 1,
  ]);
}

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** "#0f5560" as three numbers from 0 to 1. */
export function rgb(hex: string): Vec3 {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
