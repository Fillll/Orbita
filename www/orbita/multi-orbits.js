//# allFunctionsCalledOnLoad
(() => {
  'use strict';

  const tau = Math.PI * 2;

  // The search handles one candidate at a time. Only accepted planets are
  // copied out; the next attempt reuses the small geometry and solve buffers.
  const points = Array.from({length: 5}, () => ({x: 0, y: 0, column: 0, mass: 0, radius: 0, extent: 0}));
  const matrix = new Float64Array(30), result = new Float64Array(5);
  const pullX = new Float64Array(25), pullY = new Float64Array(25);

  // Solve the linear system for masses and the centre of mass in place. The last column is the right-hand side.
  function solve(matrix, size, result) {
    const stride = size + 1;
    for (let column = 0; column < size; column++) {
      let pivot = column;
      for (let row = column + 1; row < size; row++) {
        if (Math.abs(matrix[row * stride + column]) > Math.abs(matrix[pivot * stride + column])) pivot = row;
      }
      if (Math.abs(matrix[pivot * stride + column]) < 1e-12) return false;
      const current = column * stride, selected = pivot * stride;
      if (pivot !== column) {
        for (let k = column; k <= size; k++) {
          const value = matrix[current + k];
          matrix[current + k] = matrix[selected + k];
          matrix[selected + k] = value;
        }
      }
      for (let row = column + 1; row < size; row++) {
        const start = row * stride;
        const factor = matrix[start + column] / matrix[current + column];
        for (let k = column + 1; k <= size; k++) matrix[start + k] -= factor * matrix[current + k];
      }
    }
    for (let row = size - 1; row >= 0; row--) {
      const start = row * stride;
      let value = matrix[start + size];
      for (let k = row + 1; k < size; k++) value -= matrix[start + k] * result[k];
      result[row] = value / matrix[start + row];
    }
    return true;
  }

  // Generate a geometry first. In normalized units the central-configuration
  // equation sum(m_j * (q_j-q_i) / d^3) = centre-q_i is LINEAR in the masses
  // and centre. One small solve finds them directly, or rejects the geometry.
  function centralConfiguration(count, random, collinear) {
    const fixed = collinear ? Math.floor(random(0, count)) : -1;
    const fixedMass = collinear ? random(.12, .28) : 0;
    for (let i = 0; i < count; i++) {
      points[i].column = i;
      points[i].y = 0;
    }
    if (collinear) {
      // Axial positions each give one equation. Fix one mass for the one
      // remaining degree of freedom and solve for the others and centre x.
      for (let i = 0; i < count; i++) {
        points[i].x = 2 * i / (count - 1) - 1 + random(-.07, .07);
        points[i].column = i === fixed ? -1 : (i < fixed ? i : i - 1);
      }
    } else {
      points[0].x = random(-1.4, -.65);
      points[1].x = random(.7, 1.4);
      const upper = points[count - 2], lower = points[count - 1];
      // Mirror symmetry gives a pair of equal masses. The upper planet has
      // two independent force components; the lower planet follows by symmetry.
      if (count === 5) {
        // The third axial planet sits on either side of the centre. Solving
        // for all five masses leaves every planet travelling around it.
        const left = points[0].x, width = points[1].x - left;
        const fraction = random(.30, .37);
        points[2].x = left + width * (random(0, 1) < .5 ? fraction : 1 - fraction);
        upper.x = lower.x = left + width * random(.43, .57);
        upper.y = width * random(.43, .56);
      } else {
        upper.x = lower.x = random(-.25, .25);
        upper.y = random(.65, 1.4);
      }
      lower.y = -upper.y;
      lower.column = upper.column;
    }

    // Each pair supplies opposite specific forces to the two corresponding
    // rows. Reuse the coefficients when checking the eliminated equations.
    for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
      const dx = points[j].x - points[i].x, dy = points[j].y - points[i].y;
      const d2 = dx * dx + dy * dy, inv3 = 1 / (d2 * Math.sqrt(d2));
      pullX[i * count + j] = dx * inv3;
      pullX[j * count + i] = -dx * inv3;
      pullY[i * count + j] = dy * inv3;
      pullY[j * count + i] = -dy * inv3;
    }
    const stride = count + 1;
    matrix.fill(0);
    let row = 0;
    for (let i = 0; i < count; i++) {
      const point = points[i];
      if (point.y < 0) continue;
      const xRow = row++ * stride, yRow = point.y ? row++ * stride : -1;
      matrix[xRow + count - 1] = -1;
      matrix[xRow + count] = -point.x;
      if (yRow >= 0) matrix[yRow + count] = -point.y;
      for (let j = 0; j < count; j++) {
        if (j === i) continue;
        const column = points[j].column, pair = i * count + j;
        if (column === -1) {
          matrix[xRow + count] -= fixedMass * pullX[pair];
        } else {
          matrix[xRow + column] += pullX[pair];
          if (yRow >= 0) matrix[yRow + column] += pullY[pair];
        }
      }
    }
    if (!solve(matrix, count, result)) return null;
    const centre = result[count - 1];
    let lightest = Infinity, heaviest = 0;
    let massSum = 0;
    for (let i = 0; i < count; i++) {
      const p = points[i];
      p.x -= centre;
      p.mass = p.column === -1 ? fixedMass : result[p.column];
      massSum += p.mass;
      lightest = Math.min(lightest, p.mass);
      heaviest = Math.max(heaviest, p.mass);
    }
    if (!(lightest > 0 && heaviest < 35 * lightest)) return null;

    // Verify every original force equation, including the eliminated components.
    for (let i = 0; i < count; i++) {
      let ax = 0, ay = 0;
      for (let j = 0; j < count; j++) {
        if (j === i) continue;
        ax += pullX[i * count + j] * points[j].mass;
        ay += pullY[i * count + j] * points[j].mass;
      }
      if (!(Math.abs(ax + points[i].x) < 1e-10 && Math.abs(ay + points[i].y) < 1e-10)) return null;
    }
    return massSum;
  }

  function advance(bodies, dt) {
    const orbit = bodies[0];
    if (orbit.hourTime !== undefined) {
      OrbitaHour.advance(bodies, dt);
      return;
    }
    const mean = (orbit.meanAnomaly + (dt * orbit.meanMotion) % tau) % tau;
    orbit.meanAnomaly = mean;
    const e = orbit.eccentricity;
    let anomaly = mean;
    for (let i = 0; i < 6; i++) {
      const correction = (anomaly - e * Math.sin(anomaly) - mean) / (1 - e * Math.cos(anomaly));
      anomaly -= correction;
      if (Math.abs(correction) < 1e-13) break;
    }
    const c = Math.cos(anomaly), s = Math.sin(anomaly);
    const real = c - e, imag = orbit.minorRatio * s;
    const rate = orbit.meanMotion / (1 - e * c);
    const dr = -s * rate, di = orbit.minorRatio * c * rate;
    for (let i = 0; i < orbit.planetCount; i++) {
      const b = bodies[i], x = b.orbitX, y = b.orbitY;
      b.x = orbit.centerX + x * real - y * imag;
      b.y = orbit.centerY + y * real + x * imag;
      b.vx = x * dr - y * di;
      b.vy = y * dr + x * di;
    }
  }

  function tryCandidate(count, rng = Math.random, startedAt = performance.now()) {
    if (count === 5) {
      const seed = OrbitaHierarchies.propose('independent', rng);
      return seed && OrbitaHour.certify(seed, startedAt);
    }
    return Number.isInteger(count) && count >= 4 && count <= 10 ? centralCandidate(count, rng) : null;
  }

  function centralCandidate(count, rng) {
    const random = (low, high) => low + rng() * (high - low);
    const collinear = count === 4 && rng() < .27;
    const shape = count > 5 ? OrbitaManyOrbits.centralShape(count, rng, solve) : points;
    if (!shape) return null;
    const massSum = count > 5 ? shape.reduce((sum, point) => sum + point.mass, 0)
      : centralConfiguration(count, random, collinear);
    if (!massSum) return null;
    const totalMass = random(7.3e6, 9.1e6);
    const centerX = random(482, 518), centerY = random(265, 295);
    const boundary = Math.min(centerX - 220, 780 - centerX, centerY, 560 - centerY) - 2;
    const eccentricity = random(.04, count >= 5 ? .15 : collinear ? .30 : .42);
    const orientation = random(0, tau), c = Math.cos(orientation), s = Math.sin(orientation);
    let farthestSquared = 0;
    for (let i = 0; i < count; i++) {
      const p = shape[i];
      farthestSquared = Math.max(farthestSquared, p.x * p.x + p.y * p.y);
    }
    const outerRadius = count > 5 ? random(164, 205) : count === 5 ? random(184, 213) : random(132, 218);
    const unit = outerRadius / Math.sqrt(farthestSquared);
    const minScale = unit * (1 - eccentricity), maxScale = unit * (1 + eccentricity);

    // Every body is multiplied by the same complex Kepler factor. Its absolute
    // value is 1 - e*cos(E), in [1-e, 1+e] throughout every orbit. The two
    // extrema bound every pair and every surface continuously over the full hour.
    for (let i = 0; i < count; i++) {
      const p = shape[i], distance = Math.sqrt(p.x * p.x + p.y * p.y);
      p.radius = count > 5 ? random(11, 17) + p.mass / massSum * 8
        : Math.max(OrbitaOrbits.minRadius, random(collinear ? 12 : 15, 23) + p.mass / massSum * 24);
      p.extent = p.radius * OrbitaOrbits.visualExtent(i);
      if (distance * unit < p.radius || distance * maxScale + p.extent > boundary) return null;
      for (let j = 0; j < i; j++) {
        const q = shape[j], dx = p.x - q.x, dy = p.y - q.y;
        const needed = p.extent + q.extent + 2;
        if ((dx * dx + dy * dy) * minScale * minScale < needed * needed) return null;
      }
    }
    const bodies = [];
    for (let i = 0; i < count; i++) {
      const p = shape[i];
      bodies.push({kind: 'planet', r: p.radius, mass: totalMass * p.mass / massSum,
        orbitX: unit * (p.x * c - p.y * s), orbitY: unit * (p.y * c + p.x * s)});
    }
    let meanMotion = Math.sqrt((totalMass / massSum) / (unit * unit * unit)) * (rng() < .5 ? -1 : 1);
    const minorRatio = Math.sqrt(1 - eccentricity * eccentricity);
    // All planets share the same Kepler anomaly. At apoapsis each body's
    // speed reaches its global minimum, so the lower bounds hold at all times.
    const minimum = bodies.map(b => Math.hypot(b.orbitX, b.orbitY) *
      Math.abs(meanMotion) * minorRatio / (1 + eccentricity)).sort((a, b) => a - b);
    const median = (minimum[(count - 1) >> 1] + minimum[count >> 1]) / 2;
    const scale = Math.max(1.04 * OrbitaOrbits.minPlanetSpeed / minimum[0],
      1.08 * OrbitaOrbits.minGroupSpeed / median);
    if (scale > 2.6) return null;
    meanMotion *= scale;
    for (const b of bodies) b.mass *= scale * scale;
    Object.assign(bodies[0], {planetCount: count, centerX, centerY, eccentricity,
      minorRatio, meanMotion, meanAnomaly: random(0, tau)});
    advance(bodies, 0);
    const name = count > 5 ? 'Общая эллиптическая орбита' : collinear ? 'Орбита на одной прямой' : 'Зеркальная орбита';
    return {orbit: {id: 'generated', name, strategy: 'independent', projectileGravityScale: 1 / (scale * scale)}, bodies};
  }

  const strategies = {
    4: ['catalogue-split', 'double-binary', 'independent'],
    5: ['four-split', 'catalogue-double-split', 'nested-binary', 'independent']
  };

  // One call works on at most one proposal, even when ten planets need
  // several smaller systems first. Accepted parents belong to this search.
  function recursiveSearch(count, rng, parents, linkedRoot, budget) {
    const lastParent = count <= 5 ? 2 : 3;
    const stages = count - lastParent + 1;
    let attempt = 1, building = null;
    return {
      get attempt() { return attempt; },
      next() {
        const startedAt = performance.now();
        const stage = (attempt - 1) % stages;
        const parentCount = count - 1 - stage;
        let candidate;
        if (stage === stages - 1) {
          candidate = centralCandidate(count, rng);
        } else if (parentCount === 2) {
          // Existing binary-root heuristics for intermediate fours and fives.
          const strategy = count === 4 ? 'double-binary' : 'nested-binary';
          const seed = OrbitaHierarchies.propose(strategy, rng);
          candidate = seed && OrbitaHour.certify(seed, startedAt, budget);
        } else {
          let parent = parents.get(parentCount);
          if (!parent && parentCount === 3) {
            parent = (linkedRoot && OrbitaMotionShapes.largeTriple(rng)) || OrbitaHierarchies.catalogueTriple(rng);
            parents.set(3, parent);
          }
          if (!parent && parentCount > 3) {
            building ??= recursiveSearch(parentCount, rng, parents, linkedRoot, budget);
            const result = building.next();
            if (result) {
              parents.set(parentCount, result);
              building = null;
            }
            return null;
          }
          if (parent) {
            // Draw both fresh binary orientations and known full-hour ones.
            if (rng() < .8) candidate = OrbitaMotionShapes.largeSplit(parent, count, rng);
            if (!candidate) {
              const seed = OrbitaHierarchies.splitParent(parent, count, rng);
              candidate = seed && OrbitaHour.certify(seed, startedAt, budget);
            }
          }
        }
        if (candidate) candidate.orbit.attempt = attempt;
        else if (stage === stages - 1) parents.clear();
        attempt++;
        return candidate ?? null;
      }
    };
  }

  function createSearch(count, previousFour = null, rng = Math.random, budget) {
    if (Number.isInteger(count) && count >= 6 && count <= 10) {
      // Choose a distribution of starting triples once for this round. Deeper
      // retries should not bias every large system toward the fastest moons.
      return recursiveSearch(count, rng, new Map(), rng() < .48, budget);
    }
    const order = strategies[count];
    let attempt = 1;
    let parentSearch, parent;
    return {
      get attempt() { return attempt; },
      next() {
        const startedAt = performance.now();
        const strategy = order[(attempt - 1) % order.length];
        if (strategy === 'four-split' && !previousFour && !parent) {
          // Starting directly with five planets still requires an accepted four.
          // Give the frame loop a chance to yield after each parent candidate.
          parentSearch ??= createSearch(4, null, rng, budget);
          parent = parentSearch.next();
          return null;
        }
        const source = strategy === 'four-split' ? previousFour || parent : null;
        let candidate;
        if (strategy === 'independent' && (count === 4 || (globalThis.OrbitaMotionShapes && rng() < .5))) {
          candidate = centralCandidate(count, rng);
        } else if (globalThis.OrbitaMotionShapes && rng() < .35) {
          // The same split can start from a certified shape. Each draw picks
          // its scale and placement and checks the transformed hour envelope.
          candidate = OrbitaMotionShapes.propose(strategy, rng, source);
        } else {
          const seed = OrbitaHierarchies.propose(strategy, rng, source);
          candidate = seed && OrbitaHour.certify(seed, startedAt, budget);
        }
        if (candidate) candidate.orbit.attempt = attempt;
        attempt++;
        parentSearch = null;
        parent = null;
        return candidate ?? null;
      }
    };
  }

  globalThis.OrbitaMultiOrbits = {tryCandidate, createSearch, advance};
})();
