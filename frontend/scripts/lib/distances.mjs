/**
 * Exact squared distance from every pixel to the nearest one for which isSet is true (Felzenszwalb and Huttenlocher),
 * in pixels. mask: one value per pixel, row by row.
 */
export function distances(mask, w, h, isSet) {
  const INF = 1e12;
  const grid = new Float64Array(w * h);
  for (let i = 0; i < grid.length; i += 1) grid[i] = isSet(mask[i]) ? 0 : INF;
  const pass = (n, read, write) => {
    const f = new Float64Array(n);
    const v = new Int32Array(n);
    const z = new Float64Array(n + 1);
    for (let i = 0; i < n; i += 1) f[i] = read(i);
    let k = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q += 1) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k -= 1;
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k += 1;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q += 1) {
      while (z[k + 1] < q) k += 1;
      write(q, (q - v[k]) ** 2 + f[v[k]]);
    }
  };
  for (let x = 0; x < w; x += 1) pass(h, (i) => grid[i * w + x], (i, d) => (grid[i * w + x] = d));
  for (let y = 0; y < h; y += 1) pass(w, (i) => grid[y * w + i], (i, d) => (grid[y * w + i] = d));
  return grid;
}
