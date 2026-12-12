// A mesh as a signed distance field: the triangles of a bank object baked into an n×n×n grid of distances, so a
// ray-marched scene can draw it (a 3D texture, sampled by sdMesh in scene.js). The mesh is centred and scaled to fit
// inside [-FIT, FIT]³; distances are in that space (the grid spans [-1, 1]³). Sign: cells the outside can reach
// without crossing the surface are outside, the rest inside; an open mesh (nothing inside) becomes a thin shell.

const FIT = 0.85;
const BAND = 2;   // cells around each triangle measured exactly; the rest is propagated

// Closest point on triangle abc to p (Ericson, Real-Time Collision Detection 5.1.5); returns the squared distance.
export function triangleDistance2(p, a, b, c) {
  const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  let q;
  if (d1 <= 0 && d2 <= 0) q = a;
  else {
    const bp = sub(p, b);
    const d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) q = b;
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); q = [a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]]; }
      else {
        const cp = sub(p, c);
        const d5 = dot(ab, cp), d6 = dot(ac, cp);
        if (d6 >= 0 && d5 <= d6) q = c;
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); q = [a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]]; }
          else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
              q = [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])];
            } else {
              const denom = 1 / (va + vb + vc);
              const v = vb * denom, w = vc * denom;
              q = [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
            }
          }
        }
      }
    }
  }
  const d = sub(p, q);
  return dot(d, d);
}

// corners: a flat list of triangle corners (x, y, z, x, y, z, …), as obj.js objTriangles gives. Returns
// { n, data: Float32Array(n³) (x fastest, then y, then z), closed }.
export function bake(corners, n = 48) {
  const count = Math.floor(corners.length / 9);
  if (!count) throw new Error('The object has no triangles.');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count * 9; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], corners[i + k]);
      max[k] = Math.max(max[k], corners[i + k]);
    }
  }
  const centre = min.map((v, k) => (v + max[k]) / 2);
  const extent = Math.max(...max.map((v, k) => v - min[k]), 1e-6);
  const s = (2 * FIT) / extent;
  const tri = new Float32Array(count * 9);
  for (let i = 0; i < count * 9; i++) tri[i] = (corners[i] - centre[i % 3]) * s;

  const h = 2 / n;   // cell size
  const at = (i) => -1 + (i + 0.5) * h;
  const cell = (x) => Math.floor((x + 1) / h - 0.5);
  const dist = new Float32Array(n * n * n).fill(Infinity);
  const idx = (x, y, z) => x + n * (y + n * z);

  // 1. Exact distances in a band around each triangle.
  for (let t = 0; t < count; t++) {
    const o = t * 9;
    const a = [tri[o], tri[o + 1], tri[o + 2]], b = [tri[o + 3], tri[o + 4], tri[o + 5]], c = [tri[o + 6], tri[o + 7], tri[o + 8]];
    const lo = [0, 1, 2].map((k) => Math.max(0, cell(Math.min(a[k], b[k], c[k])) - BAND));
    const hi = [0, 1, 2].map((k) => Math.min(n - 1, cell(Math.max(a[k], b[k], c[k])) + BAND + 1));
    for (let z = lo[2]; z <= hi[2]; z++) {
      for (let y = lo[1]; y <= hi[1]; y++) {
        for (let x = lo[0]; x <= hi[0]; x++) {
          const d = Math.sqrt(triangleDistance2([at(x), at(y), at(z)], a, b, c));
          const i = idx(x, y, z);
          if (d < dist[i]) dist[i] = d;
        }
      }
    }
  }

  // 2. Everywhere else: a chamfer distance transform (two sweeps over the 26 neighbours).
  const steps = [];
  for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (dx || dy || dz) steps.push([dx, dy, dz, h * Math.hypot(dx, dy, dz)]);
  }
  const forward = steps.filter(([dx, dy, dz]) => dz < 0 || (dz === 0 && (dy < 0 || (dy === 0 && dx < 0))));
  const backward = forward.map(([dx, dy, dz, w]) => [-dx, -dy, -dz, w]);
  const sweep = (list, dir) => {
    const range = (f) => (dir > 0 ? [...Array(n).keys()] : [...Array(n).keys()].reverse()).forEach(f);
    range((z) => range((y) => range((x) => {
      const i = idx(x, y, z);
      let d = dist[i];
      for (const [dx, dy, dz, w] of list) {
        const X = x + dx, Y = y + dy, Z = z + dz;
        if (X < 0 || Y < 0 || Z < 0 || X >= n || Y >= n || Z >= n) continue;
        const v = dist[idx(X, Y, Z)] + w;
        if (v < d) d = v;
      }
      dist[i] = d;
    })));
  };
  sweep(forward, 1);
  sweep(backward, -1);

  // 3. Sign: flood from the grid's faces through cells clear of the surface.
  const outside = new Uint8Array(n * n * n);
  const clear = h * 0.6;
  const stack = [];
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (x && y && z && x < n - 1 && y < n - 1 && z < n - 1) continue;
    const i = idx(x, y, z);
    if (dist[i] > clear) { outside[i] = 1; stack.push(i); }
  }
  while (stack.length) {
    const i = stack.pop();
    const x = i % n, y = Math.floor(i / n) % n, z = Math.floor(i / (n * n));
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const X = x + dx, Y = y + dy, Z = z + dz;
      if (X < 0 || Y < 0 || Z < 0 || X >= n || Y >= n || Z >= n) continue;
      const j = idx(X, Y, Z);
      if (!outside[j] && dist[j] > clear) { outside[j] = 1; stack.push(j); }
    }
  }
  let inside = 0;
  for (let i = 0; i < dist.length; i++) {
    if (!outside[i] && dist[i] > clear) inside++;
  }
  const closed = inside > 0;
  // Near the surface, a cell takes the side most of the clear cells around it (5×5×5) are on: winding isn't trusted,
  // generators and OBJ files get it backwards often enough.
  const side = (i) => {
    const x = i % n, y = Math.floor(i / n) % n, z = Math.floor(i / (n * n));
    let vote = 0;
    for (let dz = -2; dz <= 2; dz++) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = x + dx, Y = y + dy, Z = z + dz;
      if (X < 0 || Y < 0 || Z < 0 || X >= n || Y >= n || Z >= n) { vote++; continue; }
      const j = idx(X, Y, Z);
      if (dist[j] > clear) vote += outside[j] ? 1 : -1;
    }
    return vote >= 0 ? 1 : -1;
  };
  const signs = new Int8Array(dist.length);
  if (closed) for (let i = 0; i < dist.length; i++) signs[i] = dist[i] > clear ? (outside[i] ? 1 : -1) : side(i);
  for (let i = 0; i < dist.length; i++) {
    if (!closed) dist[i] -= h * 0.5;   // an open mesh: a thin shell
    else dist[i] *= signs[i];
  }
  return { n, data: dist, closed };
}
