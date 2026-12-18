'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
for (const name of ['catalog', 'orbits', 'hierarchies', 'hour-orbits', 'large-bank',
  'motion-shapes', 'many-orbits', 'multi-orbits', 'physics']) {
  require('../www/orbita/' + name + '.js');
}

function randomFrom(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test('ten builds from three, tries every smaller parent in order, then starts a fresh cycle', t => {
  let roots = 0;
  const events = [];
  const system = n => ({bodies: Array(n), orbit: {}});
  t.mock.method(OrbitaMotionShapes, 'largeTriple', () => { roots++; return system(3); });
  t.mock.method(OrbitaMotionShapes, 'largeSplit', (parent, count) => {
    events.push([parent.bodies.length, count]);
    return count < 10 ? system(count) : null;
  });
  t.mock.method(OrbitaHierarchies, 'splitParent', () => null);
  t.mock.method(OrbitaManyOrbits, 'centralShape', n => { events.push(['all', n]); return null; });
  const search = OrbitaMultiOrbits.createSearch(10, null, () => .4);
  for (let steps = 0; search.attempt <= 16 && steps < 100; steps++) assert.equal(search.next(), null);
  const ladder = [[3,4],[4,5],[5,6],[6,7],[7,8],[8,9],[9,10],[8,10],[7,10],
    [6,10],[5,10],[4,10],[3,10],['all',10]];
  assert.equal(search.attempt, 17);
  assert.deepEqual(events, [...ladder, ...ladder]);
  assert.equal(roots, 2);
});

function checkGeometry(planets, hole) {
  const extents = planets.map((p, i) => p.r * OrbitaOrbits.visualExtent(i, p));
  for (const [i, p] of planets.entries()) {
    const r = extents[i];
    assert.ok(p.r >= 5 && p.x > 220 + r && p.x < 780 - r && p.y > r && p.y < 560 - r);
    assert.ok(Math.hypot(p.x - hole.x, p.y - hole.y) > r + 2.5 * hole.r);
    for (let j = 0; j < i; j++) {
      assert.ok(Math.hypot(planets[j].x - p.x, planets[j].y - p.y) > extents[j] + r);
    }
  }
}

function checkMotion(world, count) {
  const paths = new Float64Array(count);
  const planets = world.bodies.slice(0, count);
  const last = planets.map(p => [p.x, p.y]);
  for (let frame = 0; frame < 120; frame++) {
    OrbitaPhysics.step(world, 1 / 60);
    for (const [i, p] of planets.entries()) {
      paths[i] += Math.hypot(p.x - last[i][0], p.y - last[i][1]);
      last[i] = [p.x, p.y];
    }
  }
  paths.sort();
  assert.ok(paths[0] / 2 >= 75);
  assert.ok((paths[(count - 1) >> 1] + paths[count >> 1]) / 4 >= 130);
}

test('simultaneously generated systems from six through ten follow gravity and fit for the hour', () => {
  const rng = randomFrom(117098);
  for (let count = 6; count <= 10; count++) {
    let accepted = 0;
    for (let attempt = 0; attempt < 100 && accepted < 5; attempt++) {
      const candidate = OrbitaMultiOrbits.tryCandidate(count, rng);
      if (!candidate) continue;
      accepted++;
      const world = OrbitaPhysics.createRound({bodyCount: count, moving: true, holes: true}, candidate);
      const planets = world.bodies.slice(0, count), hole = world.bodies[count];
      const shotPull = world.escapeMass - 1.45 * hole.mass;
      assert.ok(shotPull >= 7.3e6 && shotPull <= 9.1e6);
      const initialHole = {...hole};
      checkMotion(world, count);
      const h = 1e-5;
      OrbitaMultiOrbits.advance(world.bodies, 60 * rng());
      const before = planets.map(p => [p.vx, p.vy]);
      OrbitaMultiOrbits.advance(world.bodies, h);
      const pull = planets.map(p => planets.reduce(([ax, ay], q) => {
        if (p === q) return [ax, ay];
        const dx = q.x - p.x, dy = q.y - p.y;
        const g = q.mass / Math.hypot(dx, dy) ** 3;
        return [ax + g * dx, ay + g * dy];
      }, [0, 0]));
      OrbitaMultiOrbits.advance(world.bodies, h);
      for (const [i, p] of planets.entries()) {
        assert.ok(Math.hypot((p.vx - before[i][0]) / (2*h) - pull[i][0],
          (p.vy - before[i][1]) / (2*h) - pull[i][1]) < 1e-5);
      }
      for (let sample = 0; sample < 600; sample++) {
        OrbitaMultiOrbits.advance(world.bodies, 6);
        checkGeometry(planets, hole);
      }
      assert.deepEqual(hole, initialHole);
    }
    assert.equal(accepted, 5);
  }
});

function checkSplit(parent, candidate) {
  const reconstructed = candidate.bodies.slice();
  const pairs = candidate.orbit.splits;
  assert.equal(pairs.length, reconstructed.length - parent.bodies.length);
  const originalSplits = pairs.slice(0, parent.bodies.length).map(([i]) => i);
  assert.equal(new Set(originalSplits).size, originalSplits.length);
  assert.ok(originalSplits.every(i => i < parent.bodies.length));
  for (const [i, j] of pairs.slice().reverse()) {
    const a = reconstructed[i], b = reconstructed.pop();
    assert.equal(j, reconstructed.length);
    const dx = b.x - a.x, dy = b.y - a.y;
    const vx = b.vx - a.vx, vy = b.vy - a.vy;
    const mass = a.mass + b.mass;
    assert.ok(Math.abs(dx * vx + dy * vy) < 1e-7);
    assert.ok(Math.abs((vx*vx + vy*vy) * Math.hypot(dx,dy) / mass - 1) < 1e-7);
    const combined = {mass};
    for (const key of ['x','y','vx','vy']) combined[key] = (a.mass*a[key] + b.mass*b[key]) / mass;
    reconstructed[i] = combined;
  }
  for (const [i, original] of parent.bodies.entries()) {
    for (const k of ['mass','x','y','vx','vy']) {
      assert.ok(Math.abs(reconstructed[i][k] - original[k]) < 1e-8 * (1 + Math.abs(original[k])));
    }
  }
}

test('fresh proposals can split every original and then split descendants', () => {
  const rng = randomFrom(90063);
  let checked = false;
  for (let i = 0; i < 800 && !checked; i++) {
    const base = OrbitaHierarchies.catalogueTriple(rng);
    const before = structuredClone(base);
    const candidate = OrbitaHierarchies.splitParent(base, 10, rng);
    if (!candidate) continue;
    checkSplit(base, candidate);
    assert.deepEqual(base, before);
    checked = true;
  }
  assert.ok(checked, 'a three-to-ten proposal must actually construct all seven binaries');
});

test('a trusted parent chain can reach ten, keep clearances, and restore its complete motion', () => {
  const rng = randomFrom(61208);
  let completed = false;
  for (let draw = 0; draw < 80 && !completed; draw++) {
    let current = OrbitaMotionShapes.largeTriple(rng);
    for (let n = 4; n <= 10; n++) {
      const next = OrbitaMotionShapes.largeSplit(current, n, rng);
      if (!next) break;
      checkSplit(current, next);
      assert.equal(OrbitaMotionShapes.largeSplit(structuredClone(current), n, rng), null);
      current = next;
      if (n !== 10) continue;
      const world = OrbitaPhysics.createRound({bodyCount: n, moving: true, holes: true}, current);
      checkMotion(world, n);
      for (let step = 0; step < 900; step++) {
        checkGeometry(world.bodies.slice(0, n), world.bodies[n]);
        OrbitaMultiOrbits.advance(world.bodies, 4);
      }
      const restored = JSON.parse(JSON.stringify(world.bodies));
      OrbitaMultiOrbits.advance(restored, .25);
      OrbitaMultiOrbits.advance(world.bodies, .25);
      for (let i = 0; i < n; i++) {
        for (const key of ['x','y','vx','vy']) assert.equal(world.bodies[i][key], restored[i][key]);
      }
      completed = true;
    }
  }
  assert.ok(completed, 'there is a playable nine-to-ten split with a real three-body ancestor');
});

test('the second ten-planet heuristic can replace two different planets of an accepted eight', () => {
  const rng = randomFrom(6707);
  for (let draw = 0; draw < 80; draw++) {
    let parent = OrbitaMotionShapes.largeTriple(rng);
    for (let count = 4; count <= 8 && parent; count++) {
      parent = OrbitaMotionShapes.largeSplit(parent, count);
    }
    if (!parent) continue;
    const ten = OrbitaMotionShapes.largeSplit(parent, 10);
    if (!ten) continue;
    assert.equal(ten.orbit.strategy, 'split-8');
    checkSplit(parent, ten);
    return;
  }
  assert.fail('no accepted eight-to-ten replacement found');
});
