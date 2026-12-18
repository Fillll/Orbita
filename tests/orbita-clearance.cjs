'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
require('../www/orbita/catalog.js');
require('../www/orbita/orbits.js');
require('../www/orbita/physics.js');

// Ring, atmosphere or bare sphere, in units of the physical surface radius.
function visibleRadius(body, index) {
  return body.r * (body.compact ? 1.02 : index === 0 ? 1.72 : 1.45);
}

function checkMap(world) {
  const planets = world.bodies.slice(0, 3);
  const hole = world.bodies[3];
  for (const [i, planet] of planets.entries()) {
    assert.ok(planet.r >= 5, 'planet diameter fell below ten units');
    assert.ok(world.ships.every(ship => ship.r / 22 * 37.65 < planet.r), 'ship exceeds planet');
    const radius = visibleRadius(planet, i);
    assert.ok(Math.hypot(planet.x - hole.x, planet.y - hole.y) > radius + 2.5 * hole.r);
    for (let j = 0; j < i; j++) {
      const other = planets[j];
      assert.ok(Math.hypot(planet.x - other.x, planet.y - other.y) > radius + visibleRadius(other, j),
        'visible planet envelopes overlap in ' + world.orbit.id);
    }
  }
}

test('catalogue maps respect the size floor and clearance across the period boundary', async () => {
  // Both records are bundled, so this also runs offline.
  for (const [id, index, compact] of [['li', 6502, true], ['bhh1', 1, false]]) {
    const settings = await OrbitaOrbits.prepare({ moving: true, holes: true, orbit: id, orbitIndex: index });
    const world = OrbitaPhysics.createRound(settings);
    const map = world.bodies[0];
    assert.equal(map.compact, compact);
    const period = OrbitaCatalog.get(id, index - 1).period;
    map.orbitTime = 0;
    for (let i = 0; i < 2 * 1024; i++) {
      OrbitaOrbits.advanceCatalog(world.bodies, period * map.timeUnit / 1024);
      checkMap(world);
    }
  }
});

test('three-body maps start with two visibly moving planets, including orbits with a heavy centre', t => {
  let seed = 7755;
  t.mock.method(Math, 'random', () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  const choices = OrbitaOrbits.options.filter(o => !o.count).map(o => ({orbit: o.id}));
  choices.push({orbit: 'li', orbitIndex: 6502}, {orbit: 'bhh1', orbitIndex: 1});
  for (const settings of choices) {
    for (let i = 0; i < 8; i++) {
      const world = OrbitaPhysics.createRound({...settings, moving: true});
      assert.equal(world.orbit.id, settings.orbit);
      if (settings.orbitIndex) assert.equal(world.orbit.index, settings.orbitIndex);
      const speeds = world.bodies.map(p => Math.hypot(p.vx, p.vy));
      assert.ok(speeds.filter(v => v >= 8).length >= 2);
      if (settings.orbit === 'concentric') {
        // The central planet keeps the recoil implied by its actual mass.
        assert.ok(speeds[1] < 4);
      }
      const before = world.bodies.map(p => ({x: p.x, y: p.y}));
      OrbitaPhysics.step(world, .25);
      const moving = world.bodies.filter((p, j) =>
        Math.hypot(p.x - before[j].x, p.y - before[j].y) >= .25 * 8);
      assert.ok(moving.length >= 2);
    }
  }
});

test('a requested record that cannot fit is identified, including its original number', async () => {
  await assert.rejects(OrbitaOrbits.prepare({ moving: true, orbit: 'sat58', orbitIndex: 1 }),
    error => error.code === 'ORBIT_TOO_TIGHT' && error.message.includes('№ 1'));
});

test('native close approaches preserve clearance and aiming does not alter the map', t => {
  let seed = 771292;
  t.mock.method(Math, 'random', () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  for (const {id} of OrbitaOrbits.options.filter(option => !option.count)) {
    const world = OrbitaPhysics.createRound({ moving: true, holes: true, orbit: id, fragments: 1 });
    const before = structuredClone(world.bodies);
    OrbitaPhysics.preview(world, 0, 70);
    assert.deepEqual(world.bodies, before);
    for (let i = 0; i < 600; i++) {
      OrbitaPhysics.step(world, .05);
      checkMap(world);
    }
  }
});
