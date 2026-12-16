import { mix, rgb, type Vec3 } from './math';

/** Every color and light of the 3D model at one time of the day. */
export interface Look {
  /** The page behind the model (the same as --color-sea in globals.css). */
  sky: Vec3;
  line: Vec3;
  shadow: Vec3;
  /** Strength of the coastal lines, the degree grid, the land's shadow and the shallow water. */
  seaInk: number[];
  land: Vec3;
  landHigh: Vec3;
  landShade: Vec3;
  edgeLow: Vec3;
  edgeHigh: Vec3;
  rim: Vec3;
  rimInk: number;
  /** Columns from the lowest to the tallest. */
  ramp: Vec3[];
  hot: Vec3;
  /** Light on a column's shaded side, on its sunny side and on its top. */
  light: Vec3;
  shadowInk: number;
  /** How much the columns shine, and the color of their light on the ground. */
  glow: number;
  glowColor: Vec3;
  /** Direction of the sun as seen by the viewer: right, away, up. */
  sun: Vec3;
}

const DAY: Look = {
  sky: rgb('#e4edea'),
  line: rgb('#4f979e'),
  shadow: rgb('#16434a'),
  seaInk: [0.34, 0.13, 0.2, 0.1],
  land: rgb('#fffefa'),
  landHigh: rgb('#f3efe4'),
  landShade: rgb('#b9c8c5'),
  edgeLow: rgb('#a9bdba'),
  edgeHigh: rgb('#dbe4e1'),
  rim: rgb('#8fb3b3'),
  rimInk: 0.55,
  ramp: [rgb('#93c9cc'), rgb('#2f98a2'), rgb('#116977'), rgb('#0b3d46')],
  hot: rgb('#f0a800'),
  light: [0.8, 1.06, 1.2],
  shadowInk: 0.2,
  glow: 0,
  glowColor: rgb('#ffc21a'),
  sun: [-0.62, 0.42, 0.95],
};

const DUSK: Look = {
  sky: rgb('#54727b'),
  line: rgb('#c9c3b4'),
  shadow: rgb('#0c2a33'),
  seaInk: [0.3, 0.12, 0.34, 0.1],
  land: rgb('#e9cdb4'),
  landHigh: rgb('#f6d9bb'),
  landShade: rgb('#5d6d77'),
  edgeLow: rgb('#38525c'),
  edgeHigh: rgb('#b59a8a'),
  rim: rgb('#d9b79c'),
  rimInk: 0.5,
  ramp: [rgb('#4b8d96'), rgb('#2f8a94'), rgb('#b98f5c'), rgb('#f0a24a')],
  hot: rgb('#ffd24d'),
  light: [0.62, 1.14, 1.16],
  shadowInk: 0.3,
  glow: 0.4,
  glowColor: rgb('#ff9a3d'),
  sun: [-1.5, 0.5, 0.6],
};

const NIGHT: Look = {
  sky: rgb('#061f24'),
  line: rgb('#2f7f8b'),
  shadow: rgb('#010c0f'),
  seaInk: [0.4, 0.16, 0.5, 0.1],
  land: rgb('#12404a'),
  landHigh: rgb('#1d535e'),
  landShade: rgb('#0a2a31'),
  edgeLow: rgb('#072328'),
  edgeHigh: rgb('#175059'),
  rim: rgb('#3b8d98'),
  rimInk: 0.6,
  ramp: [rgb('#23727d'), rgb('#6cc0c2'), rgb('#ffe3a1'), rgb('#ffc62e')],
  hot: rgb('#fff7de'),
  light: [0.78, 1, 1.12],
  shadowInk: 0,
  glow: 1,
  glowColor: rgb('#2f9ba3'),
  sun: [-0.62, 0.42, 0.95],
};

function between(a: Look, b: Look, t: number): Look {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(a) as (keyof Look)[]) {
    const from = a[key];
    const to = b[key];
    if (typeof from === 'number') out[key] = mix(from, to as number, t);
    else if (key === 'ramp') out[key] = (from as Vec3[]).map((c, i) => c.map((v, j) => mix(v, (to as Vec3[])[i][j], t)));
    else out[key] = (from as number[]).map((v, i) => mix(v, (to as number[])[i], t));
  }
  return out as unknown as Look;
}

/** The look at a moment between day (0) and night (1); the sun goes down in between. */
export function lookBetween(night: number): Look {
  if (night <= 0) return DAY;
  if (night >= 1) return NIGHT;
  return night < 0.5 ? between(DAY, DUSK, night * 2) : between(DUSK, NIGHT, night * 2 - 1);
}

export const css = (c: Vec3) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`;
