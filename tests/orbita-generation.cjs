'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
require('../www/orbita/orbits.js');
require('../www/orbita/hierarchies.js');
require('../www/orbita/hour-orbits.js');
require('../www/orbita/multi-orbits.js');
require('../www/orbita/physics.js');

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function checkClearance(world) {
  const planets = world.bodies.filter(b => b.kind === 'planet');
  const hole = world.bodies.find(b => b.kind === 'hole');
  const sizes = planets.map((p, i) => p.r * OrbitaOrbits.visualExtent(i, p));
  for (const [i, p] of planets.entries()) {
    const r = sizes[i];
    assert.ok(p.r >= 5 && p.x > r && p.x < 1000 - r && p.y > r && p.y < 560 - r);
    for (let j = 0; j < i; j++) {
      assert.ok(Math.hypot(planets[j].x - p.x, planets[j].y - p.y) > r + sizes[j]);
    }
    for (const ship of world.ships) {
      const shipExtent = ship.r * 37.65 / 22;
      assert.ok(shipExtent < p.r && Math.hypot(ship.x - p.x, ship.y - p.y) > r + shipExtent);
    }
    assert.ok(Math.hypot(hole.x - p.x, hole.y - p.y) > r + 2.5 * hole.r);
  }
}

test('a black hole pulls shots ten times as strongly as the strongest planet at equal distance', t => {
  const rng = seeded(8505);
  t.mock.method(Math, 'random', seeded(782));
  const settings = {holes: true, holePulse: false, holeSpin: false};
  const worlds = [
    OrbitaPhysics.createRound({...settings, moving: false}),
    OrbitaPhysics.createRound({...settings, moving: true, orbit: 'triangle'})
  ];
  // Also exercise a generated system whose heaviest planet has a smaller
  // visible radius than a neighbour and whose projectile masses are rescaled.
  for (let attempt = 0; attempt < 100; attempt++) {
    const map = OrbitaMultiOrbits.tryCandidate(4, rng);
    if (!map || map.orbit.projectileGravityScale === 1) continue;
    const heaviest = map.bodies.reduce((a, b) => a.mass > b.mass ? a : b);
    if (map.bodies.some(p => p.r > heaviest.r)) {
      worlds.push(OrbitaPhysics.createRound({...settings, moving: true, bodyCount: 4}, map));
      break;
    }
  }
  assert.equal(worlds.length, 3);
  for (const world of worlds) {
    const planets = world.bodies.filter(p => p.kind === 'planet');
    const hole = world.bodies.find(p => p.kind === 'hole');
    const scale = world.orbit?.projectileGravityScale ?? 1;
    const mass = Math.max(...planets.map(p => p.mass * scale));
    const distance = 200, dt = .001;
    const x = hole.x, y = hole.y - distance;
    OrbitaPhysics.fire(world, 0, 33);
    const shot = world.shots[0];
    Object.assign(shot, {x, y, vx: 0, vy: 0});
    OrbitaPhysics.step(world, dt);
    const planetPull = planets.reduce((sum, p) => sum +
      p.mass * scale * (p.y - y) / Math.hypot(p.x - x, p.y - y) ** 3, 0);
    const holePull = shot.vy / dt - planetPull;
    assert.ok(Math.abs(holePull / (mass / distance ** 2) - 10) < 1e-10);
  }
});

for (const count of [4, 5]) {
  test(count + ' planets fit for a game hour, including their rings and the hole', () => {
    const rng = seeded(34071 + count);
    let accepted = 0, rejected = 0;
    for (let attempt = 0; attempt < 384 && (accepted < 12 || !rejected); attempt++) {
      const candidate = OrbitaMultiOrbits.tryCandidate(count, rng);
      if (!candidate) {
        rejected++;
        continue;
      }
      accepted++;
      const world = OrbitaPhysics.createRound({ moving: true, holes: true, bodyCount: count }, candidate);
      assert.equal(world.orbit.id, 'generated');
      assert.equal(world.bodies.length, count + 1);
      const hole = { ...world.bodies[count] };
      const positions = structuredClone(world.bodies);
      OrbitaPhysics.preview(world, 30, 55);
      assert.deepEqual(world.bodies, positions, 'aiming must not advance the live orbit');
      OrbitaPhysics.step(world, .25);
      for (let i = 0; i < count; i++) {
        assert.ok(Math.hypot(world.bodies[i].x - positions[i].x, world.bodies[i].y - positions[i].y) > .01);
      }
      // The flight engine uses this same propagator. Vary the sample times so
      // the checks cover many phases of each independently generated round.
      let elapsed = .25;
      while (elapsed < 3600) {
        checkClearance(world);
        const dt = Math.min(.5 + rng() * 8, 3600 - elapsed);
        OrbitaMultiOrbits.advance(world.bodies, dt);
        elapsed += dt;
      }
      checkClearance(world);
      assert.deepEqual(world.bodies[count], hole, 'the extra planets must never move the black hole');
      assert.deepEqual(candidate.bodies, positions.slice(0, count), 'rounds own their planet state');
    }
    assert.ok(accepted >= 12 && rejected > 0, 'exercise accepted and rejected candidates');
  });

  test(count + '-body motion agrees with the mutual Newtonian forces of the generated masses', () => {
    const rng = seeded(92771 + count);
    let tested = 0;
    for (let i = 0; i < 2048 && tested < 24; i++) {
      const orbit = OrbitaMultiOrbits.tryCandidate(count, rng);
      if (!orbit) continue;
      tested++;
      const b = orbit.bodies, h = .0001;
      OrbitaMultiOrbits.advance(b, 3600 * rng());
      const left = b.map(p => [p.vx, p.vy]);
      OrbitaMultiOrbits.advance(b, h);
      const acceleration = b.map(p => {
        let x = 0, y = 0;
        for (const q of b) {
          if (q === p) continue;
          const dx = q.x - p.x, dy = q.y - p.y;
          const force = q.mass / Math.hypot(dx, dy) ** 3;
          x += dx * force;
          y += dy * force;
        }
        return [x, y];
      });
      OrbitaMultiOrbits.advance(b, h);
      for (const [j, p] of b.entries()) {
        const [ax, ay] = acceleration[j];
        const error = Math.hypot((p.vx - left[j][0]) / (2 * h) - ax, (p.vy - left[j][1]) / (2 * h) - ay);
        assert.ok(error < 1e-5 * (1 + Math.hypot(ax, ay)), 'acceleration differs by ' + error);
      }
    }
    assert.equal(tested, 24);
  });
}
