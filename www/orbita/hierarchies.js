//# allFunctionsCalledOnLoad
(() => {
  'use strict';

  const tau = 2 * Math.PI;
  // Bundled catalogue records with generous measured close-approach distances.
  // These families contain records classified as stable by their authors.
  const catalogueSeeds = [
    ['broucke', 10234], ['broucke', 30701], ['broucke', 40935], ['broucke', 51168],
    ['henon', 44378], ['henon', 59171], ['henon', 73963],
    ['sat3', 1], ['sat3', 185], ['sat3', 370], ['sat3', 554], ['sat3', 739], ['sat3', 923],
    ['sat5', 1], ['sat5', 6989]
  ];
  const names = {
    'catalogue-split': 'Двойная планета на каталожной орбите',
    'double-binary': 'Две двойные планеты',
    'four-split': 'Двойная планета в четвёрке',
    'catalogue-double-split': 'Две двойные планеты на каталожной орбите',
    'nested-binary': 'Пара и тройная система',
    'independent': 'Независимые орбиты'
  };

  function fromCatalogue(random, recordSeed) {
    const [family, index] = recordSeed ?? catalogueSeeds[Math.floor(random(0, catalogueSeeds.length))];
    const record = OrbitaCatalog.get(family, index - 1);
    const sum = record.masses.reduce((a, b) => a + b, 0);
    const length = random(214, 238) / record.extent;
    const totalMass = random(7.3e6, 9.1e6);
    const velocity = Math.sqrt(totalMass / (sum * length)) * (random(0, 1) < .5 ? -1 : 1);
    const angle = random(0, tau), cos = Math.cos(angle), sin = Math.sin(angle);
    const cx = random(489, 511), cy = random(273, 287);
    // Every record starts on the x axis with purely transverse velocities.
    let meanX = 0, meanVy = 0;
    for (let i = 0; i < 3; i++) {
      meanX += record.positions[i][0] * record.masses[i] / sum;
      meanVy += record.velocities[i][1] * record.masses[i] / sum;
    }
    const bodies = record.masses.map((m, i) => {
      const x = (record.positions[i][0] - meanX) * length;
      const vy = (record.velocities[i][1] - meanVy) * velocity;
      return {kind: 'planet', r: random(14, 20) + 5 * m / sum, mass: totalMass * m / sum,
        x: cx + x * cos, y: cy + x * sin, vx: -vy * sin, vy: vy * cos};
    });
    const [ab, ac, bc] = record.pairDistances;
    const clearance = [Math.min(ab, ac), Math.min(ab, bc), Math.min(ac, bc)].map(d => d * length);
    const maxExtent = Math.min(cx - 220, 780 - cx, cy, 560 - cy) - length * record.extent - 1;
    return {bodies, clearance, maxExtent, catalogue: {family, index}};
  }

  function fromBinary(random, nested) {
    const distance = nested ? random(200, 230) : random(334, 377);
    const total = random(7.3e6, 9.1e6);
    const share = nested ? random(.965, .978) : random(.38, .62);
    const angle = random(0, tau), speedFactor = random(.97, 1.01);
    const direction = random(0, 1) < .5 ? -1 : 1;
    const relative = OrbitaOrbits.kepler(total, distance, 0, 0, angle, direction);
    relative.vx *= speedFactor;
    relative.vy *= speedFactor;
    const center = {x: random(491, 509), y: random(276, 284), vx: 0, vy: 0};
    const bodies = [share, 1 - share].map(fraction => ({kind: 'planet', mass: total * fraction, r: 21}));
    OrbitaOrbits.pair(bodies[1], bodies[0], relative, center);
    return {bodies, clearance: [distance, distance], direction};
  }

  // At each replacement the original slot becomes the first component and the
  // second is appended. Other parents keep their indices across multiple splits.
  function splitBody(bodies, i, distance, angle, fraction, direction, radii) {
    const parent = bodies[i], j = bodies.length;
    const relative = OrbitaOrbits.kepler(parent.mass, distance, 0, 0, angle, direction);
    bodies[i] = {kind: 'planet', r: radii[0], mass: (1 - fraction) * parent.mass};
    bodies[j] = {kind: 'planet', r: radii[1], mass: fraction * parent.mass};
    OrbitaOrbits.pair(bodies[i], bodies[j], relative, parent);
    return [i, j];
  }

  function split(bodies, i, distance, splits, random, fraction = random(.34, .50), direction) {
    const angle = random(0, tau);
    direction ??= random(0, 1) < .5 ? -1 : 1;
    const radii = [1 - fraction, fraction].map(share =>
      Math.max(OrbitaOrbits.minRadius, Math.min(21, distance * random(.15, .20) + 3 * share)));
    splits.push(splitBody(bodies, i, distance, angle, fraction, direction, radii));
  }

  // Prefer a parent with room for a bound binary even at a close approach.
  function room(bodies, i, clearance) {
    const p = bodies[i];
    let hill = Infinity;
    for (const q of bodies) {
      if (p === q) continue;
      const d = Math.min(clearance, Math.hypot(q.x - p.x, q.y - p.y));
      hill = Math.min(hill, d * Math.cbrt(p.mass / (p.mass + q.mass)));
    }
    return hill;
  }

  function setOrbitalPace(bodies) {
    // Uniform Newtonian similarity changes the clock, preserving the shape,
    // centre of mass and internal binary orbits. Allow for the slow phases;
    // the predictor still measures the actual motion over the full hour.
    const speeds = bodies.map(b => Math.hypot(b.vx, b.vy)).sort((a, b) => a - b);
    const median = (speeds[(speeds.length - 1) >> 1] + speeds[speeds.length >> 1]) / 2;
    const scale = Math.max(1.42 * OrbitaOrbits.minGroupSpeed / median,
      1.18 * OrbitaOrbits.minPlanetSpeed / speeds[0]);
    for (const b of bodies) { b.mass *= scale * scale; b.vx *= scale; b.vy *= scale; }
    return 1 / (scale * scale);
  }

  function independent(random) {
    const total = random(7.3e6, 9.1e6);
    // Two comparably massive inner planets both travel visibly. Each outer
    // planet draws independent orbital elements around the interior barycentre.
    const wide = random(0, 1) < .7;
    const weights = wide
      ? [1, random(.76, .96), random(.00001, .00015), random(.00001, .00015), random(.00005, .0002)]
      : [1, random(.55, .85), random(.0001, .001), random(.0001, .0011), random(.0005, .002)];
    const massUnit = total / weights.reduce((sum, weight) => sum + weight, 0);
    const bodies = [{kind: 'planet', mass: massUnit, r: random(7, 9), x: 0, y: 0, vx: 0, vy: 0}];
    const center = {x: 0, y: 0, vx: 0, vy: 0};
    const axes = wide ? [58, 144, 180, 218] : [35, 104, 151, 212];
    const sharedDirection = wide ? (random(0, 1) < .5 ? -1 : 1) : 0;
    let interiorMass = massUnit;
    for (const [i, axis] of axes.entries()) {
      const mass = massUnit * weights[i + 1];
      const a = axis * random(.98, 1.02), e = random(.002, .015);
      const phase = random(0, tau), orientation = random(0, tau);
      const direction = sharedDirection || (random(0, 1) < .5 ? -1 : 1);
      const combined = interiorMass + mass;
      const relative = OrbitaOrbits.kepler(combined, a, e, phase, orientation, direction);
      const body = {kind: 'planet', mass, r: random(5, 7)};
      for (const k of ['x', 'y', 'vx', 'vy']) {
        body[k] = center[k] + relative[k];
        center[k] += relative[k] * mass / combined;
      }
      bodies.push(body);
      interiorMass = combined;
    }
    OrbitaOrbits.recenter(bodies, {x: random(489, 511), y: random(273, 287), vx: 0, vy: 0});
    const projectileGravityScale = setOrbitalPace(bodies);
    return {orbit: {id: 'generated', strategy: 'independent', name: names.independent, splits: [], projectileGravityScale}, bodies};
  }

  function propose(strategy, rng = Math.random, parent = null) {
    const random = (lo, hi) => lo + (hi - lo) * rng();
    if (strategy === 'independent') return independent(random);
    let source;
    if (strategy === 'catalogue-split' || strategy === 'catalogue-double-split') source = fromCatalogue(random);
    else if (strategy === 'double-binary' || strategy === 'nested-binary') source = fromBinary(random, strategy === 'nested-binary');
    else if (strategy === 'four-split' && parent?.bodies.length === 4) {
      const bodies = parent.bodies.map(({kind, r, mass, x, y, vx, vy, compact}) => ({kind, r, mass, x, y, vx, vy, compact}));
      source = {bodies, clearance: Array(4).fill(Infinity), catalogue: parent.orbit.catalogue};
    } else return null;

    const {bodies, clearance} = source;
    const splits = [];
    if (strategy === 'nested-binary') {
      // Split both outer partners. The more massive one receives a moon, then
      // its primary splits into two substantial planets. The lighter partner
      // becomes a pair of moons travelling together around the central triple.
      const outer = clearance[0], moonAxis = outer * random(.45, .54);
      const retrograde = -source.direction;
      split(bodies, 0, moonAxis, splits, random, random(.0003, .002), retrograde);
      split(bodies, 1, outer * random(.085, .11), splits, random, random(.36, .49), retrograde);
      split(bodies, 0, moonAxis * random(.29, .36), splits, random, random(.35, .48), source.direction);
    } else if (strategy === 'double-binary') {
      for (let i = 0; i < 2; i++) {
        split(bodies, i, clearance[i] * random(.16, .22), splits, random);
      }
    } else {
      const inherited = strategy === 'four-split';
      const firstPair = parent?.orbit.strategy === 'catalogue-split' ? parent.orbit.splits[0] : [];
      // In a catalogue four, the other two original planets still have room
      // for companions; dividing the tight pair again rarely fits the hour.
      const ranked = bodies.map((p, i) => {
        const space = room(bodies, i, clearance[i]);
        return {i, space, score: random(.6, 1.5) * space / Math.cbrt(p.mass)};
      }).filter(({i}) => !inherited || !firstPair.includes(i)).sort((a, b) => b.score - a.score);
      const count = strategy === 'catalogue-double-split' ? 2 : 1;
      for (const {i, space} of ranked.slice(0, count)) {
        const p = bodies[i];
        const separation = b => Math.hypot(b.x - p.x, b.y - p.y);
        const q = bodies.filter(b => b !== p).reduce((a, b) => separation(a) < separation(b) ? a : b);
        const distance = inherited
          ? separation(q) * Math.cbrt(p.mass / (p.mass + q.mass)) * random(.21, .31)
          : space * random(.26, .35);
        if (distance < 18) return null;
        // A retrograde internal pair tolerates a wider separation and a faster
        // outer orbit near its closest neighbour.
        const spin = Math.sign((q.x - p.x) * (q.vy - p.vy) - (q.y - p.y) * (q.vx - p.vx)) || 1;
        const fraction = inherited ? random(.15, .5) : random(.34, .50);
        split(bodies, i, distance, splits, random, fraction, -spin);
      }
    }
    let projectileGravityScale = parent?.orbit.projectileGravityScale ?? 1;
    if (strategy !== 'four-split') {
      projectileGravityScale = setOrbitalPace(bodies);
    }
    const orbit = {id: 'generated', name: names[strategy], strategy, splits, projectileGravityScale};
    if (source.catalogue) orbit.catalogue = source.catalogue;
    if (strategy === 'four-split') orbit.parentStrategy = parent.orbit.strategy ?? parent.orbit.id;
    return {orbit, bodies};
  }

  function catalogueTriple(rng = Math.random, recordSeed) {
    const source = fromCatalogue((low, high) => low + (high - low) * rng(), recordSeed);
    const {bodies, clearance, catalogue, maxExtent} = source;
    for (let i = 0; i < 3; i++) {
      bodies[i].r = Math.min(bodies[i].r, maxExtent / OrbitaOrbits.visualExtent(i));
    }
    for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) {
      OrbitaOrbits.fitPair(bodies, i, j, Math.min(clearance[i], clearance[j]));
    }
    return {bodies, orbit: {id: catalogue.family, index: catalogue.index, catalogue}};
  }

  // Pick a trial binary inside the tidal limit imposed by the other major
  // planets. A light, already-bound moon can have its own neighbouring orbit:
  // reserve its periapsis-to-apoapsis band rather than cutting off all outer radii.
  function binaryRoom(bodies, i, random) {
    const planet = bodies[i], moons = [];
    let maxAxis = 125, strongestTide = 0, spin = 1;
    for (const other of bodies) {
      if (other === planet) continue;
      const dx = other.x - planet.x, dy = other.y - planet.y;
      const vx = other.vx - planet.vx, vy = other.vy - planet.vy;
      const d = Math.hypot(dx, dy), tide = other.mass / d ** 3;
      if (tide > strongestTide) {
        strongestTide = tide;
        spin = Math.sign(dx * vy - dy * vx) || 1;
      }
      if (other.mass > .02 * planet.mass) {
        maxAxis = Math.min(maxAxis, .47 * d * Math.cbrt(planet.mass / (planet.mass + other.mass)));
      } else {
        const mu = planet.mass + other.mass, h = dx * vy - dy * vx;
        const inverseAxis = 2 / d - (vx * vx + vy * vy) / mu;
        if (inverseAxis > 0) {
          const e = Math.sqrt(Math.max(0, 1 - h * h * inverseAxis / mu));
          const margin = 9 + 1.72 * other.r;
          moons.push({distance: d, inner: (1 - e) / inverseAxis - margin, outer: (1 + e) / inverseAxis + margin});
        }
      }
    }
    // The final full-hour calculation decides whether the perturbed system
    // survives. These trial intervals only steer it away from immediate failures.
    const minAxis = 17;
    const free = [];
    let low = minAxis;
    moons.sort((a, b) => a.inner - b.inner);
    for (const {distance, inner, outer} of moons) {
      // A distant circumbinary planet is not a satellite of either primary.
      if (distance > 1.5 * maxAxis) continue;
      if (inner > low) free.push([low, Math.min(maxAxis, inner)]);
      low = Math.max(low, outer);
      if (low >= maxAxis) break;
    }
    if (low < maxAxis) free.push([low, maxAxis]);
    const intervals = free.filter(([a, b]) => b - a > 1);
    if (!intervals.length) return null;
    const [a, b] = intervals[Math.floor(random(0, intervals.length))];
    const axis = random(a, b);
    return {i, axis, spin, score: axis * random(.5, 1.5)};
  }

  function splitParent(parent, targetCount, rng = Math.random) {
    const baseCount = parent?.bodies.length;
    if (!Number.isInteger(targetCount) || !(baseCount >= 3 && baseCount < targetCount && targetCount <= 10)) return null;
    const random = (low, high) => low + (high - low) * rng();
    const bodies = parent.bodies.map(({kind, mass, x, y, vx, vy, r, compact}) =>
      ({kind, mass, x, y, vx, vy, r, compact}));
    const splits = [];
    let eligible = [];
    while (bodies.length < targetCount) {
      // In one pass each starting planet may be replaced only once. The next
      // pass can split members of the newly formed pairs when more are needed.
      if (!eligible.length) eligible = bodies.map((_, i) => i);
      let best;
      for (const i of eligible) {
        const option = binaryRoom(bodies, i, random);
        if (option && (!best || option.score > best.score)) best = option;
      }
      if (!best) return null;
      const {i, axis, spin} = best;
      eligible.splice(eligible.indexOf(i), 1);
      // If another splitting pass is due, give the descendants enough mass
      // to form their own pairs. A final pass can add much lighter moons.
      const satellite = rng() < (targetCount > 2 * baseCount ? .3 : .75);
      const fraction = satellite ? random(.000015, .0002) : random(.23, .49);
      const primaryRadius = Math.max(OrbitaOrbits.minRadius, Math.min(16, .21 * axis));
      const secondRadius = Math.max(OrbitaOrbits.minRadius, Math.min(satellite ? 7 : 13, .17 * axis));
      const pair = splitBody(bodies, i, axis, random(0, tau), fraction, -spin, [primaryRadius, secondRadius]);
      splits.push(pair);
    }
    const pairs = splits.length;
    const word = pairs === 1 ? 'пара' : pairs < 5 ? 'пары' : 'пар';
    const orbit = {id: 'generated', name: 'Из ' + baseCount + ' тел · ' + pairs + ' ' + word,
      strategy: 'split-' + baseCount, parentCount: baseCount,
      parentStrategy: parent.orbit.strategy ?? parent.orbit.id,
      projectileGravityScale: parent.orbit.projectileGravityScale ?? 1, splits};
    if (parent.orbit.catalogue) orbit.catalogue = parent.orbit.catalogue;
    return {orbit, bodies};
  }

  globalThis.OrbitaHierarchies = {propose, splitBody, splitParent, catalogueTriple};
})();
