type Ring = number[][];

/** More corners than this do not change where the middle is. */
const CORNERS = 240;
const thin = (ring: Ring): Ring => {
  const step = Math.ceil(ring.length / CORNERS);
  return step > 1 ? ring.filter((_, i) => i % step === 0) : ring;
};

/**
 * Where the name of an area stands: the middle of the largest circle that fits into it, so a name never ends up in the
 * sea beside a curved island (as a center of gravity does). After Mapbox's polylabel: squares over the area are split
 * as long as one of them could still hold a better point.
 */
export function labelPoint(polygon: Ring[]): [number, number] {
  const rings = polygon.map(thin);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of rings[0] as [number, number][]) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const middle: [number, number] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const size = Math.min(x1 - x0, y1 - y0);
  if (!(size > 0)) return middle;

  /** Distance to the nearest border, negative outside. */
  const roomAt = (px: number, py: number): number => {
    let inside = false;
    let nearest = Infinity;
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
        const [ax, ay] = ring[i] as [number, number];
        const [bx, by] = ring[j] as [number, number];
        if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
        const [dx, dy] = [bx - ax, by - ay];
        const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
        nearest = Math.min(nearest, (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2);
      }
    }
    return (inside ? 1 : -1) * Math.sqrt(nearest);
  };
  const cell = (x: number, y: number, half: number) => {
    const room = roomAt(x, y);
    return { x, y, half, room, best: room + half * Math.SQRT2 };
  };

  const open: ReturnType<typeof cell>[] = [];
  for (let x = x0; x < x1; x += size) for (let y = y0; y < y1; y += size) open.push(cell(x + size / 2, y + size / 2, size / 2));
  let found = cell(...middle, 0);
  for (let tries = 0; open.length && tries < 200; tries += 1) {
    let next = 0;
    for (let i = 1; i < open.length; i += 1) if (open[i]!.best > open[next]!.best) next = i;
    const c = open.splice(next, 1)[0]!;
    if (c.room > found.room) found = c;
    if (c.best - found.room <= size * 0.02) break;
    const h = c.half / 2;
    open.push(cell(c.x - h, c.y - h, h), cell(c.x + h, c.y - h, h), cell(c.x - h, c.y + h, h), cell(c.x + h, c.y + h, h));
  }
  return [found.x, found.y];
}
