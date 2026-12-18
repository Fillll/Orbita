(() => {
  'use strict';

  // Central configurations satisfy q_i + sum(m_j (q_j-q_i)/r³) = 0.
  // Start near a regular polygon and solve for the actual positions after
  // drawing the masses. Fixing y_0 removes the arbitrary overall rotation.
  const maxSize = 20;
  const matrix = new Float64Array(maxSize * (maxSize + 1));
  const delta = new Float64Array(maxSize);

  function centralShape(count, rng, solve) {
    if (!Number.isInteger(count) || count < 6 || count > 10) return null;
    const size = 2 * count, stride = size + 1;
    // In an even polygon two alternating mass groups give Newton's solver
    // a well-conditioned starting shape. Draw each individual mass anew.
    // An odd polygon can start closer to equal mass, or use the broader draw.
    const nearSymmetry = rng() < .72;
    const alternating = nearSymmetry && count % 2 === 0;
    const spread = nearSymmetry && !alternating ? .03 + .1 * rng() : .12 + .43 * rng();
    let attraction = 0;
    const points = Array.from({length: count}, (_, i) => {
      const angle = 2 * Math.PI * i / count;
      const x = Math.cos(angle), y = Math.sin(angle);
      if (i) attraction += (1 - x) / ((1 - x) ** 2 + y * y) ** 1.5;
      const variation = 2 * rng() - 1;
      const weight = alternating ? (i % 2 === 0 ? -1 : 1) + .04 * variation : variation;
      return {x, y, mass: 1 + spread * weight};
    });
    const radius = Math.cbrt(attraction);
    for (const p of points) { p.x *= radius; p.y *= radius; }

    for (let iteration = 0; iteration < 9; iteration++) {
      matrix.fill(0, 0, size * stride);
      for (let i = 0; i < count; i++) {
        const p = points[i], x = 2 * i, y = x + 1;
        const rx = stride * x, ry = stride * y;
        matrix[rx + x] = matrix[ry + y] = 1;
        let fx = p.x, fy = p.y;
        for (let j = 0; j < count; j++) {
          if (j === i) continue;
          const q = points[j], dx = q.x - p.x, dy = q.y - p.y;
          const d2 = dx * dx + dy * dy, force = q.mass / (d2 * Math.sqrt(d2));
          fx += force * dx;
          fy += force * dy;
          const xx = force * (1 - 3 * dx * dx / d2);
          const xy = -force * 3 * dx * dy / d2;
          const yy = force * (1 - 3 * dy * dy / d2);
          const jx = 2 * j, jy = jx + 1;
          matrix[rx + x] -= xx; matrix[rx + y] -= xy;
          matrix[ry + x] -= xy; matrix[ry + y] -= yy;
          matrix[rx + jx] = xx; matrix[rx + jy] = xy;
          matrix[ry + jx] = xy; matrix[ry + jy] = yy;
        }
        matrix[rx + size] = -fx;
        matrix[ry + size] = -fy;
      }
      // Check every original force equation, including the one replaced by
      // the orientation constraint below. Only converged shapes are playable.
      let residual = 0;
      for (let i = 0; i < size; i++) residual = Math.max(residual, Math.abs(matrix[i * stride + size]));
      if (residual < 5e-12) return points;
      matrix.fill(0, stride, 2 * stride);
      matrix[stride + 1] = 1;
      if (!solve(matrix, size, delta)) return null;
      let largest = 0;
      for (let i = 0; i < size; i++) largest = Math.max(largest, Math.abs(delta[i]));
      const fraction = Math.min(1, .2 * radius / largest);
      for (let i = 0; i < count; i++) {
        points[i].x += fraction * delta[2 * i];
        points[i].y += fraction * delta[2 * i + 1];
      }
    }
    return null;
  }

  globalThis.OrbitaManyOrbits = {centralShape};
})();
