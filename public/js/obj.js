// Wavefront OBJ text (v and f lines) → the corners of its triangles, three floats (x, y, z) each.
// Faces with more than three corners are fanned from their first corner; "1/2/3" and negative indices are understood.

export function objTriangles(text) {
  const positions = [];
  const corners = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts[0] === 'v') {
      positions.push(parts.slice(1, 4).map(Number));
    } else if (parts[0] === 'f') {
      const ids = parts.slice(1).map((part) => {
        const id = parseInt(part, 10);
        return id < 0 ? positions.length + id + 1 : id;
      });
      for (let k = 1; k + 1 < ids.length; k++) {
        for (const id of [ids[0], ids[k], ids[k + 1]]) {
          const vertex = positions[id - 1];
          if (!vertex) throw new Error('A face uses vertex ' + id + ', which is not in the file.');
          corners.push(vertex[0], vertex[1], vertex[2]);
        }
      }
    }
  }
  return new Float32Array(corners);
}

// { vertices: [[x,y,z]…], faces: [[1,2,3]…] } → OBJ text. Throws a readable error when the model isn't one.
export function modelToObj(model) {
  if (!model || !Array.isArray(model.vertices) || !Array.isArray(model.faces)) {
    throw new Error('The script must return { vertices, faces }.');
  }
  for (const vertex of model.vertices) {
    if (!Array.isArray(vertex) || vertex.length !== 3 || !vertex.every(Number.isFinite)) {
      throw new Error('Each vertex needs three numbers, such as [0, 1, 0].');
    }
  }
  const count = model.vertices.length;
  for (const face of model.faces) {
    if (!Array.isArray(face) || face.length < 3 || !face.every((i) => Number.isInteger(i) && i >= 1 && i <= count)) {
      throw new Error('Each face needs at least three vertex numbers from 1 to ' + count + '.');
    }
  }
  const lines = ['# Made in xe-shader'];
  for (const v of model.vertices) lines.push('v ' + v.map((n) => n.toFixed(6)).join(' '));
  for (const f of model.faces) lines.push('f ' + f.join(' '));
  return lines.join('\n') + '\n';
}

export const CUBE_OBJ = [
  'v -0.5 -0.5 -0.5', 'v 0.5 -0.5 -0.5', 'v 0.5 0.5 -0.5', 'v -0.5 0.5 -0.5',
  'v -0.5 -0.5 0.5', 'v 0.5 -0.5 0.5', 'v 0.5 0.5 0.5', 'v -0.5 0.5 0.5',
  'f 1 4 3 2', 'f 5 6 7 8', 'f 1 5 8 4', 'f 2 3 7 6', 'f 4 8 7 3', 'f 1 2 6 5',
].join('\n');
