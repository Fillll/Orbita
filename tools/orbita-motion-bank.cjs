// Rebuild: node tools/orbita-motion-bank.cjs
// Verify without changing the file: node tools/orbita-motion-bank.cjs --check
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const game = path.join(__dirname, '../www/orbita');
for (const module of ['catalog', 'orbits', 'hierarchies', 'hour-orbits']) {
  require(path.join(game, module + '.js'));
}

const groups = {};
const parentGroups = new Map();

function randomFrom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function seedAt(index, offset = 0) {
  return (Math.imul(index + 7527, 2654435761) + offset) >>> 0;
}

// JS trigonometric functions can differ by an ulp across engines. The
// runtime starts the deterministic WASM simulation at these exact doubles.
function pack(candidate) {
  const state = [];
  for (const body of candidate.bodies) {
    assert(!body.compact, 'The bank uses the normal ring extents');
    state.push(body.r, body.mass, body.x, body.y, body.vx, body.vy);
  }
  state.push(candidate.orbit.projectileGravityScale);
  const bytes = Buffer.alloc(state.length * 8);
  state.forEach((value, i) => bytes.writeDoubleLE(value, i * 8));
  return bytes.toString('base64');
}

function openingMedian(candidate) {
  const bodies = candidate.bodies.map(b => ({...b}));
  const distances = bodies.map(() => 0);
  const previous = bodies.map(b => [b.x, b.y]);
  for (let frame = 0; frame < 180; frame++) {
    OrbitaHour.advance(bodies, 1 / 60);
    for (const [i, b] of bodies.entries()) {
      distances[i] += Math.hypot(b.x - previous[i][0], b.y - previous[i][1]);
      previous[i][0] = b.x;
      previous[i][1] = b.y;
    }
  }
  distances.sort((a, b) => a - b);
  return (distances[(bodies.length - 1) >> 1] + distances[bodies.length >> 1]) / 6;
}

function certify(strategy, seed, parent = null) {
  const shape = OrbitaHierarchies.propose(strategy, randomFrom(seed), parent);
  if (!shape) return null;
  if (!parent) {
    // Newtonian time similarity at fixed length. A slower clock keeps the same
    // path, and the full hour is certified *after* setting that clock.
    const pace = [.66, .72, .76, .80, .82, .85, .90, .95][seed % 8];
    for (const b of shape.bodies) {
      b.mass *= pace * pace;
      b.vx *= pace;
      b.vy *= pace;
    }
    shape.orbit.projectileGravityScale /= pace * pace;
  }
  if (!OrbitaHour.certify(shape)) return null;
  // Measure three aiming seconds exactly as for the three-planet reference.
  // Its median was 130 and its 90th percentile was 227 world units/s.
  const speed = openingMedian(shape);
  if (speed < OrbitaOrbits.minGroupSpeed || speed > (parent ? 215 : 200)) return null;
  shape.opening = speed;
  return shape;
}

function record(candidate, seed, parentStrategy = null, parentIndex = null) {
  const {rate, span, track} = candidate.bodies[0].hourTrack;
  const proof = track.proof;
  assert.equal(proof.windows, 1798); // Opening two seconds, then 1,797 eight-second windows.
  assert(proof.individual >= OrbitaOrbits.minPlanetSpeed && proof.group >= OrbitaOrbits.minGroupSpeed);
  assert(proof.gap >= 1 && proof.minX > 220 && proof.maxX < 780 && proof.minY > 0 && proof.maxY < 560);
  const {projectileGravityScale, ...orbit} = candidate.orbit;
  // Round spatial envelopes outward and speed/gap lower bounds downward.
  const lo = x => Math.floor(x * 1000) / 1000;
  const hi = x => Math.ceil(x * 1000) / 1000;
  return [seed, lo(proof.minX), hi(proof.maxX), lo(proof.minY), hi(proof.maxY), pack(candidate),
    rate, span, orbit, parentStrategy, parentIndex,
    [hi(proof.reach), lo(proof.gap), lo(proof.individual), lo(proof.group), proof.windows]];
}

function collect(strategy, count, keepParents = false) {
  const rows = groups[strategy] = [];
  const parents = [];
  let typical = 0, faster = 0;
  for (let i = 0; rows.length < count && i < 20000; i++) {
    const seed = seedAt(i);
    const candidate = certify(strategy, seed);
    if (!candidate) continue;
    // Reserve three quarters of the starts for motion near the triple median.
    if (candidate.opening <= 165) {
      if (typical >= count * .75) continue;
      typical++;
    } else {
      if (faster >= count * .25) continue;
      faster++;
    }
    rows.push(record(candidate, seed));
    if (keepParents) {
      // propose('four-split') reads the parent's initial bodies and ancestry.
      // Drop the dense integration history before looking for more parents.
      delete candidate.bodies[0].hourTrack;
      delete candidate.bodies[0].hourTime;
      parents.push(candidate);
    }
  }
  console.error(strategy, rows.length, 'certified');
  assert.equal(rows.length, count, 'Insufficient certificates for ' + strategy);
  if (keepParents) parentGroups.set(strategy, parents);
}

function collectChildren() {
  const rows = groups['four-split'] = [];
  for (const [strategy, parents] of parentGroups) {
    for (const [index, parent] of parents.entries()) {
      const parentSeed = groups[strategy][index][0];
      // Some tight four-body systems have no room for a fifth visible body.
      // Other strategies are available when the true split does not fit.
      let children = 0;
      for (let i = 0; children < 2 && i < 192; i++) {
        const seed = seedAt(i, parentSeed);
        const candidate = certify('four-split', seed, parent);
        if (!candidate) continue;
        rows.push(record(candidate, seed, strategy, index));
        children++;
      }
    }
  }
  assert(rows.length >= 24, 'Insufficient certified splits of a previous four');
}

collect('catalogue-split', 48, true);
collect('double-binary', 24, true);
collect('catalogue-double-split', 32);
collect('nested-binary', 32);
collect('independent', 32);
collectChildren();

const header = '// Generated by tools/orbita-motion-bank.cjs. The hour solver verified each base shape.\n';
const sections = Object.entries(groups).map(([key, rows]) =>
  '  ' + JSON.stringify(key) + ': [\n    ' + rows.map(row => JSON.stringify(row)).join(',\n    ') + '\n  ]');
const output = header + 'globalThis.OrbitaMotionBank = {version: 1, groups: {\n' + sections.join(',\n') + '\n}};\n';
const destination = path.join(game, 'motion-bank.js');
if (process.argv.includes('--check')) {
  assert.equal(fs.readFileSync(destination, 'utf8'), output, 'Rebuild the orbit certificates');
} else {
  fs.writeFileSync(destination, output);
}
console.log(Object.entries(groups).map(([key, rows]) => key + ' ' + rows.length).join(', '));
console.log(Buffer.byteLength(output) + ' bytes');
