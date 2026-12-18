// Rebuild with node tools/orbita-large-bank.cjs; add --check to verify the shipped data.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const game = path.join(__dirname, '../www/orbita');
for (const name of ['catalog', 'orbits', 'hierarchies', 'hour-orbits']) require(path.join(game, name + '.js'));

function randomFrom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function triple(seed, kind, rng, pace, length = 1) {
  let root;
  if (kind !== 'catalogue') {
    const previous = Math.random;
    try {
      Math.random = rng;
      root = OrbitaOrbits.create({orbit: kind});
    } finally {
      Math.random = previous;
    }
  } else {
    const sat3Records = [1, 185, 370, 554, 739, 923];
    root = OrbitaHierarchies.catalogueTriple(rng, ['sat3', sat3Records[seed % sat3Records.length]]);
  }
  // At fixed length, scaling v by k and m by k² preserves the Newtonian orbit.
  const scale = 1 / (pace ** 2 * length);
  const parents = root.bodies.map((p, i) => ({
    kind: 'planet', compact: true, r: kind === 'triangle' ? (i === 1 ? 7 : 5.1) :
      (kind === 'moon' && i === 0 ? 5.1 : 9 + i / 4),
    x: length === 1 ? p.x : 500 + (p.x - 500) * length,
    y: length === 1 ? p.y : 280 + (p.y - 280) * length,
    vx: p.vx * pace, vy: p.vy * pace, mass: p.mass * pace ** 2 * length
  }));
  return {orbit: {...root.orbit, projectileGravityScale: scale}, bodies: parents};
}

function pack(bodies) {
  // Canonical doubles avoid engine-specific differences in trigonometric functions.
  const bytes = Buffer.alloc(48 * bodies.length);
  for (const [i, p] of bodies.entries()) {
    [p.r, p.mass, p.x, p.y, p.vx, p.vy].forEach((value, k) => bytes.writeDoubleLE(value, 48 * i + 8 * k));
  }
  return bytes.toString('base64');
}

function record(candidate, host) {
  const handle = candidate.bodies[0].hourTrack;
  const proof = handle.track.proof;
  assert.equal(proof.windows, 1798);
  assert(proof.gap >= 1 && proof.individual >= OrbitaOrbits.minPlanetSpeed && proof.group >= OrbitaOrbits.minGroupSpeed);
  // Round lower bounds down and upper bounds up.
  const lower = v => Math.floor(v * 1000) / 1000;
  const upper = v => Math.ceil(v * 1000) / 1000;
  return {
    host, state: pack(candidate.bodies), rate: handle.rate, span: handle.span,
    bounds: [lower(proof.minX), upper(proof.maxX), lower(proof.minY), upper(proof.maxY)],
    speed: [lower(proof.individual), lower(proof.group)]
  };
}

function copyBodies(bodies) {
  return bodies.map(({x, y, vx, vy, mass, r}) => ({kind: 'planet', compact: true, x, y, vx, vy, mass, r}));
}

function family(seed, kind) {
  const rng = randomFrom(seed);
  const root = triple(seed, kind, rng, kind === 'moon' ? 1.12 : 1.2);
  const initial = root.bodies;
  let current = initial;
  const levels = [];
  // The binary has room for several tiny moons at distinct radii. For a
  // catalogue triple each original planet in turn acquires its own pair.
  const binaryPlan = seed % 2
    ? [[2, 27], [1, 27], [2, 46], [2, 65], [1, 46], [2, 84], [2, 102]]
    : [[2, 27], [1, 27], [2, 46], [2, 65], [2, 84], [1, 46], [2, 102]];
  const cataloguePlan = [[0, 23], [1, 24], [2, 25], [0, 40], [1, 41], [2, 42], [seed % 3, 56]];
  const plan = kind === 'moon' ? binaryPlan : cataloguePlan;
  for (const [plannedHost, axis] of plan) {
    let child;
    for (let attempt = 0; attempt < 20 && !child; attempt++) {
      const host = kind !== 'moon' && levels.length === 6 ? (plannedHost + attempt % 3) % 3 : plannedHost;
      const bodies = copyBodies(current);
      const planet = initial[host];
      const distance = other => Math.hypot(other.x - planet.x, other.y - planet.y);
      const neighbor = kind === 'moon' ? initial[host === 1 ? 2 : 1] :
        initial.filter(p => p !== planet).sort((a, b) => distance(a) - distance(b))[0];
      const spin = Math.sign((neighbor.x - planet.x) * (neighbor.vy - planet.vy) -
        (neighbor.y - planet.y) * (neighbor.vx - planet.vx)) || 1;
      const separation = axis * (.98 + .04 * rng()), angle = 2 * Math.PI * rng();
      OrbitaHierarchies.splitBody(bodies, host, separation, angle, (1 + rng()) * 1e-7, -spin, [bodies[host].r, 5.05]);
      bodies[host].compact = bodies.at(-1).compact = true;
      const candidate = OrbitaHour.certify({bodies});
      if (candidate) {
        levels.push(record(candidate, host));
        current = bodies;
        child = true;
      }
    }
    if (!child) break;
  }
  const first = {state: pack(initial), orbit: root.orbit};
  return {seed, root: first, levels};
}

// Splitting the dominant member of a Lagrange triangle into two substantial
// partners gives a gentler family. Its two original outer planets then split.
function triangleFamily(seed, pace, length) {
  const rng = randomFrom(seed);
  const root = triple(seed, 'triangle', rng, pace, length);
  const [outer, central] = root.bodies;
  const spin = Math.sign((outer.x - central.x) * (outer.vy - central.vy) -
    (outer.y - central.y) * (outer.vx - central.vx));
  const innerSpin = rng() < .5 ? spin : -spin;
  const plan = [[1, 46, .45, innerSpin], [0, 15.3, 1e-6, -spin], [2, 14, 1e-6, -spin]];
  const levels = [];
  let current = root.bodies;
  for (const [host, axis, share, direction] of plan) {
    let level;
    for (let attempt = 0; !level && attempt < 35; attempt++) {
      const bodies = copyBodies(current);
      const separation = axis * (.97 + .06 * rng()), phase = 2 * Math.PI * rng();
      OrbitaHierarchies.splitBody(bodies, host, separation, phase, share, direction, [bodies[host].r, levels.length ? 5 : 6.8]);
      bodies[host].compact = bodies.at(-1).compact = true;
      const candidate = OrbitaHour.certify({bodies});
      if (candidate) {
        level = record(candidate, host);
        current = bodies;
      }
    }
    assert(level);
    levels.push(level);
  }
  return {seed, root: {state: pack(root.bodies), orbit: root.orbit}, levels};
}

const destination = path.join(game, 'large-bank.js');
const rows = [];
// Retain multiple distinct phase/axis/mass draws of each accepted family.
const nativeSeeds = [918, 1876, 7721, 2881, 2387, 7001];
const catalogueSeeds = [3111, 2842, 197, 425, 4997, 623];
for (const [kind, seeds, minimum] of [['moon', nativeSeeds, 7], ['catalogue', catalogueSeeds, 6]]) {
  for (const seed of seeds) {
    const row = family(seed, kind);
    assert(row.levels.length >= minimum, 'Incomplete ' + kind + ' family ' + seed);
    rows.push(row);
  }
}
for (const settings of [[733, .82, 1.15], [197, .87, 1.12], [1989, .73, 1.15], [229, .77, 1.16]])
  rows.push(triangleFamily(...settings));
const contents = '// Generated by tools/orbita-large-bank.cjs\n' +
  'globalThis.OrbitaLargeBank = {version:1,families:[\n' + rows.map(row => JSON.stringify(row)).join(',\n') + '\n]};\n';
if (process.argv.includes('--check')) assert.equal(fs.readFileSync(destination, 'utf8'), contents);
else fs.writeFileSync(destination, contents);
