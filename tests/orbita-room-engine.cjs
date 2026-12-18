'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {newMatch, restore} = require('../server/orbita-engine.cjs');
const staticMap = {trails: true, moving: false, fragments: 1, fragmentCount: 3};
const wire = value => JSON.parse(JSON.stringify(value));

function clearField(match) {
  match.world.bodies = [];
  match.world.ships.forEach(ship => { ship.y = 280; ship.r = 20; });
  match.world.escapeMass = 0;
}

test('a branch checkpoint restores live path references, trajectories and flight clocks', async () => {
  const match = await newMatch(staticMap);
  clearField(match);
  match.world.bodies.push({kind: 'planet', x: 180, y: 280, r: 20, mass: 100, vx: 0, vy: 0});
  assert.equal(match.fire(360, 50), false);
  assert.equal(match.fire(0, 101), false);
  assert.ok(match.fire(0, 33));
  for (let i = 0; i < 100 && match.world.shots.length === 1; i++) match.advance(1 / 120);
  assert.equal(match.world.shots.length, 3);
  const snapshot = match.snapshot();
  assert.equal(snapshot.world.paths.length, 4);
  assert.equal(new Set(snapshot.world.shots.map(s => s.id)).size, 3);
  assert.ok(snapshot.world.shots.every(s => s.depth === 1 && !('path' in s)));
  const copy = await restore(wire(match.save()));
  for (const shot of copy.world.shots) assert.ok(copy.world.paths.includes(shot.path));
  for (let i = 0; i < 50; i++) { match.advance(1 / 120); copy.advance(1 / 120); }
  assert.deepEqual(wire(copy.snapshot()), wire(match.snapshot()));
});

test('a fixed shared escape view gives both seats one handoff and score survives the next round', async () => {
  const match = await newMatch(staticMap, 1, [6, 2]);
  clearField(match);
  assert.ok(match.fire(180, 100));
  let notifiedAt;
  for (let i = 0; i < 400 && match.world.phase === 'flight'; i++) {
    match.advance(1 / 60);
    if (match.world.escapeNoticeUntil !== null) notifiedAt ??= match.world.trailTime;
  }
  assert.ok(notifiedAt > 0);
  assert.ok(match.world.trailTime - notifiedAt >= 2 - 1e-10);
  assert.equal(match.world.turn, 1);
  assert.equal(match.world.turnNumber, 2);
  assert.deepEqual(match.score, [6, 2]);
  assert.ok(match.fire(180, 100));
  for (let i = 0; i < 200 && match.world.phase === 'flight'; i++) match.advance(1 / 60);
  assert.equal(match.world.phase, 'won');
  assert.deepEqual(match.score, [6, 3]);
  const next = await newMatch(staticMap, match.round + 1, match.score);
  assert.equal(next.world.turn, 1);
  assert.deepEqual(next.score, [6, 3]);
  assert.deepEqual(next.powers, [33, 33]);
  assert.deepEqual(next.world.paths, []);
});

test('sparse and frequent active requests count the same real time across acceleration boundaries', async () => {
  const frequent = await newMatch(staticMap);
  clearField(frequent);
  frequent.world.gravityReach = 1e12;
  assert.ok(frequent.fire(180, 50));
  const sparse = await restore(wire(frequent.save()));
  for (let i = 0; i < 180; i++) frequent.advance(.125);
  for (const dt of [3.5, 5, 2, 5, 2, 5]) sparse.advance(dt);
  for (const match of [frequent, sparse]) {
    assert.equal(match.flightSeconds, 22.5);
    assert.equal(match.quietSeconds, 2.5);
    assert.equal(match.speed, 4);
    // Work beyond a frame's CPU budget carries over at exactly the simulation rate.
    assert.ok(Math.abs(match.world.flightTime + match.pending - 40) < 1e-8);
  }
});

test('network previews and restart work for exact catalogue records and generated 4/10-body systems', async () => {
  for (const settings of [
    {moving: true, bodyCount: 3, orbit: 'li', orbitIndex: 5000},
    {moving: true, bodyCount: 4, orbit: 'random'},
    {moving: true, bodyCount: 10, orbit: 'random'}
  ]) {
    const match = await newMatch({...settings, holes: true, trails: true});
    assert.equal(match.world.bodies.length, settings.bodyCount + 1);
    if (settings.orbitIndex) assert.equal(match.world.orbit.index, settings.orbitIndex);
    const launch = wire(match.aimWorld());
    assert.deepEqual(launch.bodies, wire(match.world.bodies));
    assert.deepEqual(launch.orbit, match.world.orbit);
    assert.equal(launch.time, match.world.time);
    if (settings.orbitIndex) assert.ok(launch.catalogRecord.period > 0);
    const w = wire(match.snapshot().world);
    assert.equal(w.settings.orbit, settings.orbit);
    assert.equal(w.aimMotion.length, 13);
    assert.ok(w.bodies.every(b => !('hourTrack' in b) && !('catalogTrack' in b)));
    const measured = OrbitaPhysics.preview(match.world, 30, 33);
    const preview = OrbitaPhysics.preview(w, 30, 33);
    assert.equal(preview.length, measured.length);
    for (let i = 0; i < preview.length; i++) {
      assert.ok(Math.hypot(preview[i].x - measured[i].x, preview[i].y - measured[i].y) < .1);
    }
    const copy = await restore(wire(match.save()));
    for (let i = 0; i < 10; i++) { match.advance(1 / 120); copy.advance(1 / 120); }
    assert.deepEqual(wire(match.snapshot()), wire(copy.snapshot()));
  }
});

test('old traces have bounded wire size while keeping the first shot and active descendants', async () => {
  const match = await newMatch(staticMap);
  const w = match.world;
  const points = Array.from({length: 510}, (_, i) => ({x: i, y: i * 2}));
  for (let i = 1; i <= 400; i++) {
    w.paths.push({turnNumber: i, depth: 0, owner: i % 2, power: 50, maxPoints: 512, points});
    w.trailEnds[i - 1] = i;
  }
  w.turnNumber = 401;
  assert.ok(match.fire(10, 33));
  const net = match.snapshot().world;
  assert.equal(net.paths[0].turnNumber, 1);
  assert.equal(net.paths.at(-1).id, net.shots[0].id);
  assert.ok(net.paths.length <= 256);
  assert.ok(net.paths.reduce((sum, p) => sum + p.points.length, 0) <= 1536);
  assert.ok(Object.keys(net.trailEnds).length <= 256);
});
