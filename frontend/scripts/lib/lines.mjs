// Lines for the drawings that are built from real shapes (build-coast.mjs, build-access.mjs).

/** The lines along which a field of w x h values has this level (marching squares), in pixels of the field. */
export function contours(values, w, h, level) {
  const next = new Map(); // edge → edges
  const points = new Map();
  const edge = (x, y, down) => (y * w + x) * 2 + (down ? 1 : 0);
  const cross = (x, y, down) => {
    const key = edge(x, y, down);
    if (!points.has(key)) {
      const a = values[y * w + x] - level;
      const b = values[(down ? y + 1 : y) * w + (down ? x : x + 1)] - level;
      const t = a / (a - b);
      points.set(key, [down ? x : x + t, down ? y + t : y]);
    }
    return key;
  };
  const link = (a, b) => {
    next.set(a, [...(next.get(a) ?? []), b]);
    next.set(b, [...(next.get(b) ?? []), a]);
  };
  for (let y = 0; y < h - 1; y += 1) {
    for (let x = 0; x < w - 1; x += 1) {
      const i = y * w + x;
      const code = (values[i] >= level ? 1 : 0) | (values[i + 1] >= level ? 2 : 0) | (values[i + w + 1] >= level ? 4 : 0) | (values[i + w] >= level ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const top = () => cross(x, y, false);
      const left = () => cross(x, y, true);
      const right = () => cross(x + 1, y, true);
      const bottom = () => cross(x, y + 1, false);
      if (code === 1 || code === 14) link(top(), left());
      else if (code === 2 || code === 13) link(top(), right());
      else if (code === 4 || code === 11) link(right(), bottom());
      else if (code === 8 || code === 7) link(left(), bottom());
      else if (code === 3 || code === 12) link(left(), right());
      else if (code === 6 || code === 9) link(top(), bottom());
      else if (code === 5) (link(top(), right()), link(left(), bottom()));
      else (link(top(), left()), link(right(), bottom()));
    }
  }
  const seen = new Set();
  const walk = (start) => {
    const line = [];
    for (let at = start; at !== undefined; at = next.get(at).find((key) => !seen.has(key))) {
      seen.add(at);
      line.push(points.get(at));
    }
    return line;
  };
  // Lines that end at the edge of the field first, then the rings.
  const lines = [];
  for (const key of next.keys()) if (next.get(key).length === 1 && !seen.has(key)) lines.push({ line: walk(key), ring: false });
  for (const key of next.keys()) if (!seen.has(key)) lines.push({ line: walk(key), ring: true });
  return lines;
}

/** Douglas and Peucker: leaves out the points that lie within the tolerance of the line through the others. */
export function simplify(line, tolerance) {
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = line[a];
    const [dx, dy] = [line[b][0] - ax, line[b][1] - ay];
    const len = Math.hypot(dx, dy) || 1;
    let far = 0;
    let at = -1;
    for (let i = a + 1; i < b; i += 1) {
      const off = Math.abs((line[i][0] - ax) * dy - (line[i][1] - ay) * dx) / len;
      if (off > far) [far, at] = [off, i];
    }
    if (far > tolerance) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return line.filter((_, i) => keep[i]);
}

/** The same for a closed ring (first point = last point), as two lines between its start and the point farthest from it. */
export function simplifyRing(ring, tolerance) {
  const off = ring.map(([x, y]) => Math.hypot(x - ring[0][0], y - ring[0][1]));
  const far = off.indexOf(Math.max(...off));
  return [...simplify(ring.slice(0, far + 1), tolerance), ...simplify(ring.slice(far), tolerance).slice(1)];
}

/** A line as an SVG path in relative steps, the shortest way to write it, with one decimal or none. */
export function linePath(line, decimals = 1) {
  const k = 10 ** decimals;
  let [px, py] = line[0].map((v) => Math.round(v * k));
  let out = `M${px / k} ${py / k}l`;
  line.slice(1).forEach(([x, y], i) => {
    const [qx, qy] = [Math.round(x * k), Math.round(y * k)];
    const [a, b] = [(qx - px) / k, (qy - py) / k].map((v) => String(v).replace(/^(-?)0\./, '$1.'));
    out += `${i && !a.startsWith('-') ? ' ' : ''}${a}${b.startsWith('-') ? '' : ' '}${b}`;
    [px, py] = [qx, qy];
  });
  return out;
}
