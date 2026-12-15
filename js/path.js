// Grid A* (4-neighbour + diagonals that don't cut corners). Cells are 1 m.
export function findPath(walkable, sx, sz, goals, maxIter = 4000) {
  // goals: array of {x,z}; returns array of cells from start (exclusive) to the reached goal, or null
  const key = (x, z) => x * 1000 + z;
  const goalSet = new Set(goals.map(g => key(g.x, g.z)));
  if (goalSet.has(key(sx, sz))) return [];
  const h = (x, z) => Math.min(...goals.map(g => Math.hypot(g.x - x, g.z - z)));
  const open = [{ x: sx, z: sz, g: 0, f: h(sx, sz) }];
  const came = new Map(), gScore = new Map([[key(sx, sz), 0]]);
  let iter = 0;
  while (open.length && iter++ < maxIter) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    const ck = key(cur.x, cur.z);
    if (goalSet.has(ck)) {
      const out = [];
      let k = ck;
      while (k !== key(sx, sz)) { out.push({ x: Math.floor(k / 1000), z: k % 1000 }); k = came.get(k); }
      return out.reverse();
    }
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) continue;
      const nx = cur.x + dx, nz = cur.z + dz;
      if (!walkable(nx, nz)) continue;
      if (dx && dz && (!walkable(cur.x + dx, cur.z) || !walkable(cur.x, cur.z + dz))) continue;
      const ng = cur.g + (dx && dz ? 1.414 : 1);
      const nk = key(nx, nz);
      if (ng < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, ng);
        came.set(nk, ck);
        open.push({ x: nx, z: nz, g: ng, f: ng + h(nx, nz) });
      }
    }
  }
  return null;
}
