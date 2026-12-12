// The object generator's presets: each is a script (plain JavaScript) that returns { vertices, faces }.

export const PRESETS = [
  {
    name: 'Sphere',
    script: `// Sphere: rings from pole to pole, each ring a circle of points.
const radius = 0.5;
const rings = 16;
const segments = 24;
const vertices = [];
const faces = [];
for (let r = 0; r <= rings; r++) {
const phi = Math.PI * r / rings;
for (let s = 0; s <= segments; s++) {
  const theta = 2 * Math.PI * s / segments;
  vertices.push([
    radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  ]);
}
}
for (let r = 0; r < rings; r++) {
for (let s = 0; s < segments; s++) {
  const a = r * (segments + 1) + s + 1;
  const b = a + segments + 1;
  faces.push([a, b, a + 1]);
  faces.push([a + 1, b, b + 1]);
}
}
return { vertices, faces };`
  },
  {
    name: 'Cube',
    script: `// Cube: six square sides of equal size, centred on the origin.
const size = 1;
const h = size / 2;
const vertices = [
[-h, -h, -h], [h, -h, -h], [h, h, -h], [-h, h, -h],
[-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]
];
const faces = [
[1, 3, 2], [1, 4, 3],
[5, 6, 7], [5, 7, 8],
[1, 5, 8], [1, 8, 4],
[2, 3, 7], [2, 7, 6],
[4, 8, 7], [4, 7, 3],
[1, 2, 6], [1, 6, 5]
];
return { vertices, faces };`
  },
  {
    name: 'Box',
    script: `// Box: a block of any width, height and depth, centred on the origin.
const width = 1;
const height = 0.5;
const depth = 2;
const hx = width / 2;
const hy = height / 2;
const hz = depth / 2;
const vertices = [
[-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]
];
const faces = [
[1, 3, 2], [1, 4, 3],
[5, 6, 7], [5, 7, 8],
[1, 5, 8], [1, 8, 4],
[2, 3, 7], [2, 7, 6],
[4, 8, 7], [4, 7, 3],
[1, 2, 6], [1, 6, 5]
];
return { vertices, faces };`
  },
  {
    name: 'Cylinder',
    script: `// Cylinder: two circles of points joined by side faces, with a cap on each end.
const radius = 0.5;
const height = 1;
const segments = 24;
const vertices = [];
const faces = [];
for (let i = 0; i < segments; i++) {
const a = 2 * Math.PI * i / segments;
vertices.push([radius * Math.cos(a), -height / 2, radius * Math.sin(a)]);
}
for (let i = 0; i < segments; i++) {
const a = 2 * Math.PI * i / segments;
vertices.push([radius * Math.cos(a), height / 2, radius * Math.sin(a)]);
}
vertices.push([0, -height / 2, 0]);
vertices.push([0, height / 2, 0]);
const bottomCentre = 2 * segments + 1;
const topCentre = 2 * segments + 2;
for (let i = 0; i < segments; i++) {
const j = (i + 1) % segments;
const b0 = i + 1, b1 = j + 1;
const t0 = segments + i + 1, t1 = segments + j + 1;
faces.push([b0, b1, t1]);
faces.push([b0, t1, t0]);
faces.push([bottomCentre, b1, b0]);
faces.push([topCentre, t0, t1]);
}
return { vertices, faces };`
  },
  {
    name: 'Cone',
    script: `// Cone: a circle of points on the bottom, one point at the top, and a cap on the bottom.
const radius = 0.5;
const height = 1;
const segments = 24;
const vertices = [];
const faces = [];
for (let i = 0; i < segments; i++) {
const a = 2 * Math.PI * i / segments;
vertices.push([radius * Math.cos(a), -height / 2, radius * Math.sin(a)]);
}
vertices.push([0, height / 2, 0]);
vertices.push([0, -height / 2, 0]);
const apex = segments + 1;
const baseCentre = segments + 2;
for (let i = 0; i < segments; i++) {
const j = (i + 1) % segments;
faces.push([i + 1, j + 1, apex]);
faces.push([baseCentre, j + 1, i + 1]);
}
return { vertices, faces };`
  },
  {
    name: 'Torus',
    script: `// Torus: a ring of circles around the Y axis (a doughnut).
const majorRadius = 0.5;
const minorRadius = 0.2;
const segments = 24;
const rings = 12;
const vertices = [];
const faces = [];
for (let i = 0; i < segments; i++) {
const u = 2 * Math.PI * i / segments;
for (let j = 0; j < rings; j++) {
  const v = 2 * Math.PI * j / rings;
  const r = majorRadius + minorRadius * Math.cos(v);
  vertices.push([r * Math.cos(u), minorRadius * Math.sin(v), r * Math.sin(u)]);
}
}
const index = (i, j) => (i % segments) * rings + (j % rings) + 1;
for (let i = 0; i < segments; i++) {
for (let j = 0; j < rings; j++) {
  const a = index(i, j), b = index(i + 1, j), c = index(i + 1, j + 1), d = index(i, j + 1);
  faces.push([a, b, c]);
  faces.push([a, c, d]);
}
}
return { vertices, faces };`
  },
  {
    name: 'Plane',
    script: `// Plane: a flat square on the XZ plane, split into a grid of quads.
const width = 1;
const depth = 1;
const divisions = 4;
const vertices = [];
const faces = [];
for (let i = 0; i <= divisions; i++) {
for (let j = 0; j <= divisions; j++) {
  vertices.push([-width / 2 + width * i / divisions, 0, -depth / 2 + depth * j / divisions]);
}
}
const index = (i, j) => i * (divisions + 1) + j + 1;
for (let i = 0; i < divisions; i++) {
for (let j = 0; j < divisions; j++) {
  const a = index(i, j), b = index(i + 1, j), c = index(i + 1, j + 1), d = index(i, j + 1);
  faces.push([a, b, c]);
  faces.push([a, c, d]);
}
}
return { vertices, faces };`
  },
  {
    name: 'Torus knot',
    script: `// Torus knot: a tube that winds p times around the axis and q times through the hole.
const p = 2, q = 3;
const radius = 0.32, tube = 0.09;
const steps = 160, sides = 12;
const at = (t) => {
  const r = radius * (2 + Math.cos(q * t)) / 3;
  return [r * Math.cos(p * t), radius * Math.sin(q * t) / 3 * 2, r * Math.sin(p * t)];
};
const vertices = [];
const faces = [];
for (let i = 0; i < steps; i++) {
  const t = 2 * Math.PI * i / steps;
  const a = at(t), b = at(t + 0.01);
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const dl = Math.hypot(...d);
  const T = d.map((v) => v / dl);
  // a side vector: T crossed with up, then the third
  let N = [T[2], 0, -T[0]];
  const nl = Math.hypot(...N) || 1;
  N = N.map((v) => v / nl);
  const B = [T[1] * N[2] - T[2] * N[1], T[2] * N[0] - T[0] * N[2], T[0] * N[1] - T[1] * N[0]];
  for (let j = 0; j < sides; j++) {
    const u = 2 * Math.PI * j / sides;
    const c = Math.cos(u) * tube, s = Math.sin(u) * tube;
    vertices.push([a[0] + N[0] * c + B[0] * s, a[1] + N[1] * c + B[1] * s, a[2] + N[2] * c + B[2] * s]);
  }
}
for (let i = 0; i < steps; i++) {
  for (let j = 0; j < sides; j++) {
    const a = i * sides + j + 1;
    const b = ((i + 1) % steps) * sides + j + 1;
    const c = ((i + 1) % steps) * sides + (j + 1) % sides + 1;
    const d = i * sides + (j + 1) % sides + 1;
    faces.push([a, b, c], [a, c, d]);
  }
}
return { vertices, faces };`
  },
  {
    name: 'Rock',
    script: `// Rock: a sphere pushed in and out by a few random bumps.
const rings = 20, segments = 28;
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const bumps = Array.from({ length: 9 }, () => {
  const z = rand() * 2 - 1, a = rand() * Math.PI * 2, r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), z, r * Math.sin(a), (rand() - 0.4) * 0.35];
});
const vertices = [];
const faces = [];
for (let r = 0; r <= rings; r++) {
  const phi = Math.PI * r / rings;
  for (let s = 0; s <= segments; s++) {
    const theta = 2 * Math.PI * s / segments;
    const d = [Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)];
    let k = 0.5;
    for (const [x, y, z, w] of bumps) k += w * Math.max(0, d[0] * x + d[1] * y + d[2] * z) ** 3;
    vertices.push([d[0] * k, d[1] * k * 0.8, d[2] * k]);
  }
}
for (let r = 0; r < rings; r++) {
  for (let s = 0; s < segments; s++) {
    const a = r * (segments + 1) + s + 1;
    const b = a + segments + 1;
    faces.push([a, b, a + 1], [a + 1, b, b + 1]);
  }
}
return { vertices, faces };`
  },
];
