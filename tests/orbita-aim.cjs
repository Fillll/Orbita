'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
for (const name of ['catalog', 'orbits', 'hierarchies', 'hour-orbits', 'motion-bank', 'large-bank',
  'motion-shapes', 'many-orbits', 'multi-orbits', 'physics']) require('../www/orbita/' + name + '.js');
require('../www/orbita/aim-search.js');

const P = OrbitaPhysics;

function staticMap(t) {
  let seed = 4;
  t.mock.method(Math, 'random', () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32));
  return P.createRound({moving: false, holes: false, fragments: 1, flightLimit: 0});
}

function replay(world, angle, power, horizon) {
  const model = structuredClone(world);
  P.fire(model, angle, power);
  for (let i = 0; i < horizon * 120 && model.phase === 'flight'; i++) P.step(model, 1 / 120);
  return model;
}

test('the time and reverse-direction shots win when fired manually with the same settings', t => {
  const world = staticMap(t);
  const before = structuredClone(world);
  for (const [mode, angle, power] of [['long', 267.21, 20.89], ['opposite', 145.17, 16.31]]) {
    const prediction = P.checkAim(world, angle, power, mode, 100);
    assert.ok(prediction.hit);
    const played = replay(world, angle, power, 100);
    assert.equal(played.winner, world.turn);
    assert.ok(Math.abs(prediction.time - played.flightTime) <= 1 / 120);
    if (mode === 'long') assert.ok(prediction.time > 60);
  }
  assert.deepEqual(world, before);
  assert.equal(P.checkAim(world, 353.84, 42.41, 'opposite', 10).hit, false);
  assert.equal(P.checkAim(world, 353.84, 42.41, 'min', 10).hit, true);
  assert.equal(P.checkAim(world, 353.84, 42.41, 'long', 100).hit, false);
  assert.equal(P.checkAim({...world, aimSeconds: 65}, 267.21, 20.89, 'long', 100).hit, true);
  assert.equal(P.checkAim({...world, aimSeconds: 70}, 267.21, 20.89, 'long', 100).hit, false);
  world.settings.flightLimit = 60;
  assert.equal(P.checkAim(world, 267.21, 20.89, 'long', 100).hit, false);
});

test('complex aim measures total turning up to the hit along the winning branch', t => {
  const world = staticMap(t);
  const before = structuredClone(world);
  const simple = P.checkAim(world, 12.48, 100, 'complex', 10);
  const winding = P.checkAim(world, 267.21, 20.89, 'complex', 100);
  assert.ok(simple.hit && simple.curvature < Math.PI / 2);
  assert.ok(winding.hit && winding.curvature > 6 * Math.PI);
  assert.equal(replay(world, 267.21, 20.89, 100).winner, world.turn);

  // On this map the parent turns by ~1.48 rad before contact. The winning
  // fragment adds ~0.39 rad, while the other two add ~2.13 rad between them.
  const split = P.checkAim(world, 27.68, 33.82, 'complex', 10);
  assert.ok(split.hit && split.curvature > 1.8 && split.curvature < 1.95);
  const played = replay(world, 27.68, 33.82, 10);
  assert.equal(played.winner, world.turn);
  assert.equal(played.impacts[0].kind, 'planet');
  assert.equal(played.impacts.at(-1).kind, 'ship');
  assert.deepEqual(world, before);
});

function cloudMap(generations) {
  const world = P.createRound({moving: false, holes: true, fragments: generations,
    fragmentCount: 2, holeTides: true, holeSpin: false, holePulse: false});
  world.ships = [{x: 100, y: 100, r: 10}, {x: 900, y: generations ? 159 : 100, r: 10}];
  world.bodies = [{kind: 'hole', x: 500, y: 80, r: 15, vx: 0, vy: 0, mass: .01, spin: 1, pulsePhase: 0}];
  return world;
}

test('a shot or its winning descendant must traverse the actual tidal cloud', () => {
  for (const generations of [0, 1]) {
    const world = cloudMap(generations);
    const prediction = P.checkAim(world, 0, 50, 'tidal', 4);
    assert.ok(prediction.hit && prediction.tidal);
    const played = replay(world, 0, 50, 4);
    assert.equal(played.winner, 0);
    assert.equal(played.impacts.some(i => i.kind === 'tide'), generations === 1);
    world.bodies[0].y -= 120;
    assert.equal(P.checkAim(world, 0, 50, 'tidal', 4).hit, false);
  }
});

test('a sibling visiting the cloud cannot qualify another fragment as a tidal hit', () => {
  const world = cloudMap(1);
  Object.assign(world.ships[1], {x: 126, y: 243});
  Object.assign(world.bodies[0], {x: 176, y: 51, r: 10});
  world.bodies.push({kind: 'planet', x: 250, y: 100, r: 15, mass: .01, vx: 0, vy: 0});
  assert.equal(P.checkAim(world, 0, 50, 'max', 5).hit, true);
  const prediction = P.checkAim(world, 0, 50, 'tidal', 5);
  assert.equal(prediction.cloudDistance, 0);
  assert.equal(prediction.hit, false);
  assert.equal(prediction.tidal, false);
});

test('prediction follows the actual pulse phase at launch, including legacy settings', () => {
  const world = cloudMap(0);
  Object.assign(world.bodies[0], {y: 200, r: 20, mass: 500000});
  for (const pulse of [true, undefined]) {
    world.settings.holePulse = pulse;
    for (const [time, hit] of [[0, false], [4, true]]) {
      world.time = time;
      assert.equal(replay(world, 1, 50, 4).winner === world.turn, hit);
      for (const mode of ['min', 'max', 'complex']) assert.equal(P.checkAim(world, 1, 50, mode, 4).hit, hit);
    }
  }

  // This straight shot misses the contracted luminous ring, but enters the
  // expanded ring. It reaches the same ship in both cases.
  world.bodies[0].mass = .01;
  world.bodies[0].y = 66;
  world.bodies[0].r = 15;
  for (const [time, ringHit] of [[.8, true], [4.8, false]]) {
    world.time = time;
    assert.equal(replay(world, 0, 50, 4).winner, world.turn);
    assert.equal(P.checkAim(world, 0, 50, 'tidal', 4).hit, ringHit);
  }
});

test('only moving planets or changing gravity require a fixed launch phase', () => {
  for (const moving of [false, true]) {
    for (const holes of [false, true]) {
      for (const holePulse of [false, true, undefined]) {
        assert.equal(P.dynamicAim({moving, holes, holePulse, holeSpin: true, holeTides: true}),
          moving || (holes && holePulse !== false));
      }
    }
  }
  const world = cloudMap(1);
  world.settings.holeSpin = true;
  assert.ok(P.checkAim(world, 0, 50, 'tidal', 4).hit);
  world.time = 17;
  assert.ok(P.checkAim(world, 0, 50, 'tidal', 4).hit);
});

test('the finder preserves a verified absolute power extremum on a repeat search', t => {
  const world = staticMap(t);
  for (const [mode, angle, power] of [['min', 27.09, 1], ['max', 12.48, 100]]) {
    world.aimAngle = angle;
    world.aimPower = power;
    const result = OrbitaAimSearch.find(world, mode, undefined, 1);
    assert.deepEqual([result.angle, result.power], [angle, power]);
    assert.equal(replay(world, angle, power, 10).winner, world.turn);
  }
  assert.equal(world.phase, 'aim');
  assert.deepEqual(world.shots, []);
  assert.equal(OrbitaAimSearch.find(world, 'tidal'), null);
  world.aimSeconds = world.settings.flightLimit = 180;
  assert.equal(OrbitaAimSearch.find(world, 'long'), null);
});

for (const [orbit, angle] of [['triangle', 346.37], ['bhh1', 338.71], ['generated', 351.28]]) {
  test('a moving ' + orbit + ' round with a pulsing hole reproduces the winning search shot', async t => {
    let seed = 73;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    t.mock.method(Math, 'random', random);
    const settings = {moving: true, holes: true, holePulse: true, orbit, orbitIndex: 1, fragments: 1, flightLimit: 0};
    let map;
    if (orbit === 'generated') {
      settings.bodyCount = 10;
      const search = OrbitaMultiOrbits.createSearch(10, null, random, Infinity);
      for (let i = 0; i < 5000 && !map; i++) map = search.next();
      assert.ok(map?.bodies[0].hourTrack);
    } else Object.assign(settings, await OrbitaOrbits.prepare(settings));
    const world = P.createRound(settings, map);
    for (let i = 0; i < 85; i++) P.step(world, 1 / 120);
    const before = structuredClone(world);
    const snapshot = structuredClone(world);
    if (snapshot.bodies[0].family) snapshot.catalogRecord = OrbitaCatalog.get(orbit, 0);
    for (const accuracy of ['scout', 'exact']) P.checkAim(snapshot, 0, 5, 'complex', 8, accuracy);
    snapshot.aimAngle = angle;
    snapshot.aimPower = 100;
    const result = OrbitaAimSearch.find(snapshot, 'max');
    assert.ok(result);
    assert.deepEqual([result.angle, result.power], [angle, 100]);
    const played = replay(world, result.angle, result.power, 4);
    assert.equal(played.winner, world.turn);
    assert.ok(Math.abs(result.time - played.flightTime) <= 1 / 120);
    assert.deepEqual(snapshot.bodies, before.bodies);
    assert.deepEqual(snapshot.ships, before.ships);
    assert.deepEqual(world, before);
  });
}
