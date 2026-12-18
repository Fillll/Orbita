'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
require('../www/orbita/catalog.js');
require('../www/orbita/orbits.js');
require('../www/orbita/hierarchies.js');
require('../www/orbita/hour-orbits.js');
require('../www/orbita/multi-orbits.js');
require('../www/orbita/physics.js');

function randomFrom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

test('failed candidates repeat the four- and five-body ladders from the beginning', t => {
  const calls = [];
  t.mock.method(OrbitaHierarchies, 'propose', strategy => { calls.push(strategy); return null; });
  const previousFour = {orbit: {}, bodies: Array(4)};
  for (const [count, expected] of [
    [4, ['catalogue-split', 'double-binary']],
    [5, ['four-split', 'catalogue-double-split', 'nested-binary']]
  ]) {
    const search = OrbitaMultiOrbits.createSearch(count, previousFour, () => .9);
    for (let attempt = 0; attempt < 2 * (expected.length + 1); attempt++) {
      const stage = attempt % (expected.length + 1);
      assert.equal(search.attempt, attempt + 1);
      assert.equal(search.next(), null); // The fixed draw also fails the independent generator.
      const logged = stage < expected.length ? [expected[stage]] : count === 5 ? ['independent'] : [];
      assert.deepEqual(calls.splice(0), logged);
    }
  }
});

test('starting at five obtains an accepted four before trying the first five-body candidate', t => {
  const calls = [];
  const base = {orbit: {strategy: 'double-binary'}, bodies: Array(4)};
  const five = {orbit: {strategy: 'four-split'}, bodies: Array(5)};
  t.mock.method(OrbitaHierarchies, 'propose', (strategy, rng, parent) => {
    calls.push(strategy);
    if (strategy === 'catalogue-split') return null;
    if (strategy === 'double-binary') return base;
    assert.equal(parent, base);
    assert.equal(parent.orbit.attempt, 2);
    return five;
  });
  const certified = [];
  t.mock.method(OrbitaHour, 'certify', candidate => { certified.push(candidate); return candidate; });
  const search = OrbitaMultiOrbits.createSearch(5);
  assert.equal(search.next(), null);
  assert.equal(search.next(), null);
  assert.equal(search.attempt, 1);
  assert.equal(search.next(), five);
  assert.deepEqual(calls, ['catalogue-split', 'double-binary', 'four-split']);
  assert.deepEqual(certified, [base, five]);
  assert.equal(five.orbit.attempt, 1);
});

function checkInitialBinary(bodies, [i, j]) {
  const a = bodies[i], b = bodies[j], mass = a.mass + b.mass;
  const dx = a.x - b.x, dy = a.y - b.y, vx = a.vx - b.vx, vy = a.vy - b.vy;
  assert.ok(Math.abs(dx * vx + dy * vy) < 1e-8, 'initial relative speed is tangential');
  assert.ok(Math.abs((vx * vx + vy * vy) * Math.hypot(dx, dy) / mass - 1) < 1e-8);
  const parent = {mass};
  for (const k of ['x', 'y', 'vx', 'vy']) parent[k] = (a.mass * a[k] + b.mass * b[k]) / mass;
  bodies[i] = parent;
  assert.equal(j, bodies.length - 1);
  bodies.pop();
}

// Follow the same coordinates a player sees. Short chords count a planet
// that makes a full revolution between the two-second window boundaries.
function checkPlayedHour(bodies, count, checkGeometry = () => {}) {
  const planets = bodies.slice(0, count);
  const hz = 64;
  const last = planets.map(p => [p.x, p.y]);
  const paths = new Float64Array(count);
  const history = [];
  for (let frame = 0; frame <= 3600 * hz; frame++) {
    if (frame) {
      OrbitaMultiOrbits.advance(bodies, 1 / hz);
      for (const [i, p] of planets.entries()) {
        paths[i] += Math.hypot(p.x - last[i][0], p.y - last[i][1]);
        last[i][0] = p.x;
        last[i][1] = p.y;
      }
    }
    if (frame % hz === 0) checkGeometry();
    if (frame % (2 * hz)) continue;
    history.push(paths.slice());
    if (history.length > 5) history.shift();
    if (frame !== 2 * hz && history.length < 5) continue;
    const seconds = 2 * (history.length - 1);
    const speeds = Array.from(paths, (path, i) => (path - history[0][i]) / seconds).sort((a, b) => a - b);
    const median = (speeds[(count - 1) >> 1] + speeds[count >> 1]) / 2;
    assert.ok(speeds[0] >= 75, 'slowest planet at ' + frame / hz + 's: ' + speeds[0]);
    assert.ok(median >= 130, 'median planet at ' + frame / hz + 's: ' + median);
  }
}

test('all heuristics can produce a playable hour, preserving the parents and the visual clearance', async () => {
  await OrbitaHour.ready;
  const rng = randomFrom(20261208);
  let previousFour;
  for (const [strategy, splitCount, count] of [
    ['catalogue-split', 1, 4], ['double-binary', 2, 4], ['four-split', 1, 5],
    ['catalogue-double-split', 2, 5], ['nested-binary', 3, 5], ['independent', 0, 5]
  ]) {
    let candidate = null;
    for (let i = 0; i < 96 && !candidate; i++) {
      if (strategy === 'four-split' && i > 0 && i % 8 === 0) {
        // A tight four-body round may have no room to split a planet. Sample a
        // different accepted round, exactly as a player can by starting again.
        let nextFour = null;
        for (let draw = 0; draw < 96 && !nextFour; draw++) {
          const seed = OrbitaHierarchies.propose('catalogue-split', rng);
          if (seed) nextFour = OrbitaHour.certify(seed);
        }
        assert.ok(nextFour, 'expected a fresh, accepted parent');
        previousFour = nextFour;
      }
      const seed = OrbitaHierarchies.propose(strategy, rng, previousFour);
      if (seed) candidate = OrbitaHour.certify(seed);
    }
    assert.ok(candidate, strategy + ' produced no playable configuration');
    assert.equal(candidate.orbit.strategy, strategy);
    assert.equal(candidate.bodies.length, count);
    assert.equal(candidate.orbit.splits.length, splitCount);
    const reconstructed = candidate.bodies.slice();
    for (const pair of candidate.orbit.splits.slice().reverse()) checkInitialBinary(reconstructed, pair);
    if (strategy === 'four-split') {
      for (const [i, p] of reconstructed.entries()) for (const k of ['mass', 'x', 'y', 'vx', 'vy']) {
        assert.ok(Math.abs(p[k] - previousFour.bodies[i][k]) < 1e-8 * (1 + Math.abs(p[k])));
      }
    }
    if (strategy.startsWith('catalogue')) {
      const {family, index} = candidate.orbit.catalogue;
      const record = OrbitaCatalog.get(family, index - 1);
      // Newtonian translation, rotation and similarity scaling preserve these ratios.
      for (let i = 1; i < 3; i++) {
        assert.ok(Math.abs(reconstructed[i].mass / reconstructed[0].mass - record.masses[i] / record.masses[0]) < 1e-8);
      }
      const distance = (i, j) => Math.hypot(reconstructed[i].x - reconstructed[j].x, reconstructed[i].y - reconstructed[j].y);
      const ratio = Math.abs((record.positions[1][0] - record.positions[0][0]) / (record.positions[2][0] - record.positions[0][0]));
      assert.ok(Math.abs(distance(1, 0) / distance(2, 0) - ratio) < 1e-8);
    }
    if (count === 4) previousFour = candidate;
    const world = OrbitaPhysics.createRound({moving: true, bodyCount: count, holes: true}, candidate);
    const planets = world.bodies.slice(0, count), hole = world.bodies[count];
    const pull = world.escapeMass - 1.45 * hole.mass;
    assert.ok(pull >= 7.3e6 && pull <= 9.1e6, 'projectiles feel the usual planetary gravity');
    const snapshot = planets.map(p => [p.x, p.y, p.vx, p.vy, p.hourTime]);
    OrbitaPhysics.preview(world, 30, 60);
    assert.deepEqual(planets.map(p => [p.x, p.y, p.vx, p.vy, p.hourTime]), snapshot);
    checkPlayedHour(world.bodies, count, checkGeometry);
    OrbitaMultiOrbits.advance(world.bodies, 1);
    checkGeometry();

    function checkGeometry() {
      for (const [i, p] of planets.entries()) {
        const r = p.r * OrbitaOrbits.visualExtent(i, p);
        assert.ok(p.r >= 5 && p.x > r && p.x + r < 1000 && p.y > r && p.y + r < 560);
        assert.ok(Math.hypot(p.x - hole.x, p.y - hole.y) > r + 2.5 * hole.r);
        for (let j = 0; j < i; j++) {
          const q = planets[j];
          assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > r + q.r * OrbitaOrbits.visualExtent(j, q));
        }
      }
    }
  }
});

test('a saved round recovers the planetary positions after more than one forecast hour', () => {
  const search = OrbitaMultiOrbits.createSearch(5, null, randomFrom(4720));
  let candidate;
  for (let i = 0; i < 200 && !candidate; i++) candidate = search.next();
  assert.ok(candidate);
  const live = candidate.bodies;
  OrbitaMultiOrbits.advance(live, 3712);
  const saved = JSON.parse(JSON.stringify(live));
  OrbitaMultiOrbits.advance(live, 4105);
  OrbitaMultiOrbits.advance(saved, 4105);
  for (const [i, p] of live.entries()) {
    for (const key of ['x', 'y', 'vx', 'vy']) assert.equal(saved[i][key], p[key]);
  }
});

test('the analytical four-body fallback also meets the motion floors for a full hour', () => {
  const random = randomFrom(99141);
  let candidate;
  for (let i = 0; i < 200 && !candidate; i++) candidate = OrbitaMultiOrbits.tryCandidate(4, random);
  assert.ok(candidate);
  checkPlayedHour(candidate.bodies, 4);
});

test('the speed floor rejects a new slow map and preserves the flight of an older saved map', () => {
  const random = randomFrom(78291);
  let candidate;
  for (let i = 0; i < 200 && !candidate; i++) candidate = OrbitaMultiOrbits.tryCandidate(5, random);
  assert.ok(candidate);
  // Newtonian similarity: an hour at this pace traces only the first 3.6
  // seconds of an already accepted orbit, with exactly the same clearance.
  const factor = .001;
  const bodies = candidate.bodies.map(p => ({
    x: p.x, y: p.y, vx: p.vx * factor, vy: p.vy * factor,
    mass: p.mass * factor ** 2, r: p.r, compact: p.compact
  }));
  assert.equal(OrbitaHour.certify({bodies}), null);

  // A serialized round can predate the speed rule. Continue its original
  // trajectory even beyond hour one, where the next forecast starts.
  const saved = structuredClone(candidate.bodies[0].hourTrack);
  for (let i = 0; i < bodies.length; i++) {
    saved.start[4 * i + 2] *= factor;
    saved.start[4 * i + 3] *= factor;
    saved.props[2 * i] *= factor ** 2;
  }
  Object.assign(bodies[0], {hourTrack: saved, hourTime: 0});
  OrbitaMultiOrbits.advance(bodies, 7200);
  OrbitaMultiOrbits.advance(candidate.bodies, 7200 * factor);
  for (const [i, p] of bodies.entries()) {
    const expected = candidate.bodies[i];
    assert.ok(Math.hypot(p.x - expected.x, p.y - expected.y) < .02);
  }
});

test('certified shapes retain their measured speed, swept bounds and parent after placement', () => {
  require('../www/orbita/motion-bank.js');
  require('../www/orbita/motion-shapes.js');
  const rng = randomFrom(7020105);
  function draw(strategy, parent) {
    for (let i = 0; i < 128; i++) {
      const candidate = OrbitaMotionShapes.propose(strategy, rng, parent);
      if (candidate) return candidate;
    }
    return null;
  }
  let parent, child;
  for (let i = 0; i < 128 && !child; i++) {
    parent = draw('catalogue-split');
    if (parent) child = draw('four-split', parent);
  }
  assert.ok(child, 'a certified child of the selected four can be placed');
  const reduced = child.bodies.slice();
  checkInitialBinary(reduced, child.orbit.splits[0]);
  for (const [i, original] of parent.bodies.entries()) {
    for (const key of ['mass', 'x', 'y', 'vx', 'vy']) {
      assert.ok(Math.abs(reduced[i][key] - original[key]) < 1e-8 * (1 + Math.abs(original[key])));
    }
  }
  assert.equal(OrbitaMotionShapes.propose('four-split', rng, structuredClone(parent)), null);
  for (const candidate of [parent, child, ...['double-binary', 'catalogue-double-split',
    'nested-binary', 'independent'].map(strategy => draw(strategy))]) {
    assert.ok(candidate);
    const count = candidate.bodies.length;
    const world = OrbitaPhysics.createRound({moving: true, bodyCount: count}, candidate);
    assert.ok(world.escapeMass >= 7.3e6 && world.escapeMass <= 9.1e6);
    checkPlayedHour(world.bodies, count, () => {
      const extents = world.bodies.map((p, i) => p.r * OrbitaOrbits.visualExtent(i, p));
      for (const [i, p] of world.bodies.entries()) {
        const r = extents[i];
        assert.ok(p.r >= 5 && p.x > 220 + r && p.x < 780 - r && p.y > r && p.y < 560 - r);
        for (let j = 0; j < i; j++) {
          const q = world.bodies[j];
          assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > r + extents[j]);
        }
      }
    });
    const saved = JSON.parse(JSON.stringify(world.bodies));
    OrbitaMultiOrbits.advance(world.bodies, 7);
    OrbitaMultiOrbits.advance(saved, 7);
    for (const [i, p] of world.bodies.entries()) {
      for (const k of ['x', 'y', 'vx', 'vy']) assert.equal(saved[i][k], p[k]);
    }
  }
});
