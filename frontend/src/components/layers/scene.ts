import { blend } from '@/components/map/use-map-colors';
import { classify, colorFor, fullScale } from '@/lib/classify';
import type { BoundaryProps, FeatureCollection } from '@/lib/types';

/** The layers from the ground up. */
export const LAYERS = ['boundaries', 'population', 'facilities'] as const;
export type Layer = (typeof LAYERS)[number];

type Point = [number, number];
interface Block {
  path: Path2D;
  x: number;
  y: number;
  /** Share of the tallest block, and the color of its class. */
  level: number;
  fill: string;
}
export interface Island {
  /** All areas as one shape. Units: 1 is half of the longer side of the island, y runs south. */
  land: Path2D;
  blocks: Block[];
  facilities: Point[];
  /** Outermost points, for the lines that tie the layers together. */
  rim: Point[];
}

export interface IslandLook {
  land: string;
  edge: string;
  border: string;
  coast: string;
  shadow: string;
  sheet: string;
  side: string;
  sideShare: number;
  pin: string;
  pinEdge: string;
  stem: string;
  tie: string;
}
export const DAY: IslandLook = {
  land: '#fffefa',
  edge: '#b4c6c3',
  border: 'rgb(17 105 119 / 0.5)',
  coast: '#3d8891',
  shadow: 'rgb(22 67 74 / 0.10)',
  sheet: 'rgb(255 255 255 / 0.62)',
  side: '#06242a',
  sideShare: 0.34,
  pin: '#f5ae0a',
  pinEdge: '#7a5200',
  stem: '#45616a',
  tie: 'rgb(16 42 48 / 0.35)',
};
export const NIGHT: IslandLook = {
  land: '#12404a',
  edge: '#05262c',
  border: 'rgb(123 209 214 / 0.42)',
  coast: '#4fa6b0',
  shadow: 'rgb(0 6 8 / 0.35)',
  sheet: 'rgb(123 209 214 / 0.10)',
  side: '#02090b',
  sideShare: 0.5,
  pin: '#ffd24d',
  pinEdge: '#3a2a00',
  stem: '#86a9ab',
  tie: 'rgb(232 241 239 / 0.3)',
};

const ringsOf = (g: { type: string; coordinates: unknown }) => (g.type === 'Polygon' ? [g.coordinates as Point[][]] : (g.coordinates as Point[][][])).flat();

/** Corners of the convex hull (Andrew's monotone chain). */
function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Turns the boundaries and facilities of one place, as the API sends them, into what is drawn. */
export function islandOf(areas: FeatureCollection<BoundaryProps>, facilities: FeatureCollection, paint: (color: string) => string): Island | null {
  const shapes = areas.features.flatMap((f) => (f.geometry ? [{ properties: f.properties, rings: ringsOf(f.geometry) }] : []));
  const all = shapes.flatMap((s) => s.rings.flat());
  if (!all.length) return null;
  const [x0, y0, x1, y1] = all.reduce(([a, b, c, d], [x, y]) => [Math.min(a!, x), Math.min(b!, y), Math.max(c!, x), Math.max(d!, y)], [Infinity, Infinity, -Infinity, -Infinity]) as [number, number, number, number];
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  const size = Math.max((x1 - x0) * k, y1 - y0) / 2;
  const place = ([lon, lat]: Point): Point => [((lon - (x0 + x1) / 2) * k) / size, ((y0 + y1) / 2 - lat) / size];

  const density = shapes.map(({ properties: p }) => (p.population && p.area_km2 ? p.population / p.area_km2 : null));
  const classes = classify(density.filter((v): v is number => v !== null));
  const full = fullScale(density);
  const land = new Path2D();
  const outer: Point[] = [];
  const blocks = shapes.map(({ rings }, i) => {
    const path = new Path2D();
    let [sx, sy, n] = [0, 0, 0];
    for (const ring of rings) {
      let last: Point | null = null;
      for (const corner of ring.map(place)) {
        // Closer together than half a pixel: no difference to see.
        if (last && Math.hypot(corner[0] - last[0], corner[1] - last[1]) < 0.0025) continue;
        if (last) path.lineTo(...corner);
        else path.moveTo(...corner);
        last = corner;
        outer.push(corner);
        sx += corner[0];
        sy += corner[1];
        n += 1;
      }
      path.closePath();
    }
    land.addPath(path);
    return { path, x: sx / n, y: sy / n, level: density[i] ? Math.sqrt(Math.min(1, density[i]! / full)) : 0, fill: paint(colorFor(density[i]!, classes) ?? 'var(--no-data)') };
  });
  const points = facilities.features.flatMap((f) => (f.geometry?.type === 'Point' ? [place(f.geometry.coordinates as Point)] : []));
  return { land, blocks, facilities: points, rim: hull(outer) };
}

const PITCH = (31 * Math.PI) / 180;
const TILT = Math.sin(PITCH);
/** Thickness of the ground, and the length of a pin, in pixels. */
const GROUND = 7;
const PIN = 10;
const START = (-26 * Math.PI) / 180;

const ease = (t: number) => 1 - (1 - t) ** 4;

/**
 * A place taken apart into the layers of its map: the ground with its borders, people as blocks, facilities as pins.
 * Parallel lines stay parallel (no vanishing point), so each flat layer is one shape under one transformation. Each
 * layer is kept as a picture; it is painted again only when the island turns, not while it moves up or fades.
 */
export class LayeredIsland {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pictures = LAYERS.map(() => document.createElement('canvas'));
  private island: Island | null = null;
  private look = DAY;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private angle = START;
  private stale = true;
  private frame = 0;
  /** When the layers started to move apart (-1 = not yet). */
  private openedAt = -1;
  private active: Layer | null = null;
  private strength = [1, 1, 1];
  private drawnAt = 0;
  /** Called after each drawing with the eastern end of every layer, where its name stands, in CSS pixels. */
  onDraw: ((at: { x: number; y: number; /** How far it has moved to its place, 0 to 1. */ open: number }[]) => void) | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly still: boolean,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  show(island: Island, look: IslandLook): void {
    this.island = island;
    this.look = look;
    this.stale = true;
    if (this.openedAt < 0) this.openedAt = this.still ? -1e9 : performance.now() + 150;
    this.draw();
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.stale = true;
    this.draw();
  }

  point(layer: Layer | null): void {
    if (this.active === layer) return;
    this.active = layer;
    this.request();
  }

  turn(degrees: number): void {
    this.angle += (degrees * Math.PI) / 180;
    this.stale = true;
    this.request();
  }

  turnBack(): void {
    this.angle = START;
    this.stale = true;
    this.request();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.onDraw = null;
  }

  private request(): void {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  /** Half the island in pixels, its middle, and the distance between the layers. */
  private measure() {
    const names = Math.min(150, this.width * 0.34);
    const half = Math.max(40, Math.min((this.height - 44) / 3.06, (this.width - names) / 2.16));
    const left = (this.width - (2.16 * half + names)) / 2;
    return { half, x: left + 1.08 * half, ground: this.height - 0.56 * half - 18, step: half * 0.95 };
  }

  private draw(): void {
    const { ctx, island, dpr } = this;
    if (!island || !this.width || !this.height) return;
    const now = performance.now();
    const passed = Math.min(64, now - (this.drawnAt || now));
    this.drawnAt = now;
    const { half, x, ground, step } = this.measure();
    if (this.stale) {
      this.paint(island, half, x);
      this.stale = false;
    }

    // The outermost points of the island on its left and right, however it is turned.
    const sides = island.rim.map(([px, py]): Point => [half * (px * Math.cos(this.angle) - py * Math.sin(this.angle)), half * TILT * (px * Math.sin(this.angle) + py * Math.cos(this.angle))]);
    const west = sides.reduce((a, b) => (b[0] < a[0] ? b : a));
    const east = sides.reduce((a, b) => (b[0] > a[0] ? b : a));

    let moving = false;
    const at = LAYERS.map((layer, i) => {
      const target = this.active === null || this.active === layer ? 1 : 0;
      const before = this.strength[i]!;
      const after = this.still ? target : before + (target - before) * (1 - Math.exp(-passed / 90));
      this.strength[i] = Math.abs(after - target) < 0.004 ? target : after;
      moving ||= this.strength[i] !== target;
      // The upper layers leave first.
      const t = Math.max(0, Math.min(1, (now - this.openedAt - (2 - i) * 90) / 1150));
      moving ||= t < 1;
      return { y: ground - i * step * ease(t) - (this.active === layer ? 6 * this.strength[i]! : 0), open: ease(t) };
    });

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    // Lines tie the layers together.
    ctx.strokeStyle = this.look.tie;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    for (const [px, py] of [west, east]) {
      ctx.moveTo(x + px, at[0]!.y + py);
      ctx.lineTo(x + px, at[2]!.y + py);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    this.pictures.forEach((picture, i) => {
      ctx.globalAlpha = 0.26 + 0.74 * this.strength[i]!;
      ctx.drawImage(picture, 0, at[i]!.y - this.baseline(half), this.width, picture.height / dpr);
    });
    ctx.globalAlpha = 1;
    this.onDraw?.(at.map(({ y, open }) => ({ x: x + east[0], y: y + east[1], open })));
    if (moving) this.request();
    else this.drawnAt = 0;
  }

  /** Where the middle of the island lies in the picture of a layer, from its top. */
  private baseline(half: number): number {
    return 0.58 * half + 0.3 * half + PIN;
  }

  private paint(island: Island, half: number, x: number): void {
    const { look, dpr } = this;
    const [cos, sin] = [Math.cos(this.angle), Math.sin(this.angle)];
    const base = this.baseline(half);
    const flat = new DOMMatrix([half * cos, half * sin * TILT, -half * sin, half * cos * TILT, x, base]);
    const onGround = (path: Path2D) => {
      const out = new Path2D();
      out.addPath(path, flat);
      return out;
    };
    const land = onGround(island.land);
    const begin = (i: number) => {
      const picture = this.pictures[i]!;
      picture.width = Math.round(this.width * dpr);
      picture.height = Math.round((base + 0.58 * half + GROUND + 24) * dpr);
      const c = picture.getContext('2d')!;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.lineJoin = 'round';
      return c;
    };
    const fillAt = (c: CanvasRenderingContext2D, path: Path2D, color: string, dx: number, dy: number) => {
      c.save();
      c.translate(dx, dy);
      c.fillStyle = color;
      c.fill(path);
      c.restore();
    };

    const ground = begin(0);
    for (const s of [16, 11]) fillAt(ground, land, look.shadow, -s * 0.5, GROUND + s * 0.8);
    for (let d = GROUND; d > 0; d -= 1) fillAt(ground, land, look.edge, 0, d);
    ground.strokeStyle = look.coast;
    ground.lineWidth = 2.2;
    ground.stroke(land);
    ground.fillStyle = look.land;
    ground.fill(land);
    ground.strokeStyle = look.border;
    ground.lineWidth = 0.6;
    ground.stroke(land);

    // From the back to the front, so that a block hides what stands behind it.
    const people = begin(1);
    const depth = (p: { x: number; y: number }) => p.x * sin + p.y * cos;
    const tallest = 0.26 * half;
    for (const block of [...island.blocks].sort((a, b) => depth(a) - depth(b))) {
      const path = onGround(block.path);
      const height = 2 + block.level * tallest;
      const side = blend(block.fill, look.side, look.sideShare);
      for (let d = 0; d < height; d += 1.2) fillAt(people, path, side, 0, -d);
      fillAt(people, path, block.fill, 0, -height);
      people.save();
      people.translate(0, -height);
      people.strokeStyle = side;
      people.lineWidth = 0.5;
      people.stroke(path);
      people.restore();
    }

    const pins = begin(2);
    pins.strokeStyle = look.coast;
    pins.lineWidth = 2;
    pins.stroke(land);
    pins.globalCompositeOperation = 'destination-out';
    pins.fill(land);
    pins.globalCompositeOperation = 'source-over';
    pins.fillStyle = look.sheet;
    pins.fill(land);
    const head = Math.max(1.9, half / 72);
    const stem = Math.max(5, PIN * Math.min(1, half / 170));
    const feet = island.facilities.map(([px, py]): Point => [x + half * (px * cos - py * sin), base + half * TILT * (px * sin + py * cos)]).sort((a, b) => a[1] - b[1]);
    for (const [px, py] of feet) {
      pins.strokeStyle = look.stem;
      pins.lineWidth = 0.9;
      pins.beginPath();
      pins.moveTo(px, py);
      pins.lineTo(px, py - stem);
      pins.stroke();
      pins.beginPath();
      pins.arc(px, py - stem, head, 0, 2 * Math.PI);
      pins.fillStyle = look.pin;
      pins.fill();
      pins.strokeStyle = look.pinEdge;
      pins.lineWidth = 0.7;
      pins.stroke();
    }
  }
}
