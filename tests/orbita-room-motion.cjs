'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
require('../www/orbita/catalog.js');
require('../www/orbita/orbits.js');
require('../www/orbita/physics.js');
require('../www/orbita/room-motion.js');

function frame(time, bodies, shots = [], aimMotion) {
  return {round: 1, joined: true, flightSeconds: time, world: {phase: shots.length ? 'flight' : 'aim',
    turnNumber: 1, settings: {moving: bodies.length > 0}, escapeNoticeUntil: null, time, trailTime: time,
    bodies, shots, aimMotion, paths: shots.map(s => ({id: s.id, points: [{x: s.x, y: s.y}]}))}};
}
const planet = (x, vx) => ({kind: 'planet', compact: true, r: 6, x, y: 280, vx, vy: 0});
const shot = (id, y) => ({id, x: 150, y, vx: 0, vy: 100});

test('room aiming follows the short forecast smoothly, then holds the last known positions', () => {
  const motion = new OrbitaRoomMotion();
  const forecast = Array.from({length: 13}, (_, i) => [300 + 60 * i / 30, 280]);
  const state = frame(8, [planet(300, 60)], [], forecast);
  const original = structuredClone(state);
  motion.receive(state, 1000);
  for (let i = 0; i <= 24; i++) {
    const ms = 1000 + i * 1000 / 60;
    assert.ok(Math.abs(motion.sample(ms).bodies[0].x - (300 + i)) < .01);
  }
  assert.equal(motion.active(1600), false);
  assert.ok(Math.abs(motion.sample(2000).bodies[0].x - 324) < .01);
  assert.deepEqual(state, original);
});

test('a held aim stops the visual forecast and resumes from the same phase on release', () => {
  const motion = new OrbitaRoomMotion();
  const forecast = Array.from({length: 13}, (_, i) => [300 + i, 280]);
  const base = frame(8, [planet(300, 30)], [], forecast);
  motion.receive(base, 1000);
  assert.ok(motion.sample(1100).bodies[0].x > 300);
  motion.receive({...base, world: {...base.world, aimHeld: true}}, 1100);
  assert.equal(motion.active(1120), false);
  assert.equal(motion.sample(4000).bodies[0].x, 300);
  assert.equal(motion.sample(4010).time, 8);
  motion.receive({...base, world: {...base.world, aimHeld: false}}, 4010);
  assert.ok(motion.active(4020));
  assert.ok(motion.sample(4040).bodies[0].x > 300);
});

test('room flight interpolates matched fragments and the active clock without crossing shot generations', () => {
  const motion = new OrbitaRoomMotion();
  const a = frame(2, [], [shot(10, 100), shot(12, 200)]);
  const b = frame(2.2, [], [shot(12, 220), shot(10, 120)]);
  motion.receive(a, 1000);
  motion.sample(1195);
  motion.receive(b, 1200);
  const seen = new Set();
  for (let t = 1200; t < 1380; t += 1000 / 60) {
    const view = motion.sample(t);
    const s = view.shots.find(p => p.id === 10);
    seen.add(s.y);
    assert.ok(s.y >= 100 && s.y <= 120 && view.shots[0].y - s.y > 99);
    assert.equal(view.paths, a.world.paths);
    assert.ok(Math.abs(s.y - (100 + (motion.flightSeconds - 2) * 100)) < 1e-8);
  }
  assert.ok(seen.size >= 9);
  assert.deepEqual(b.world.shots.map(p => p.y), [220, 120]);
  const fragments = frame(2.25, [], [shot(13, 270)]);
  motion.receive(fragments, 1385);
  assert.deepEqual(motion.sample(1385).shots.map(s => [s.id, s.y]), [[13, 270]]);
  assert.equal(motion.flightSeconds, 2.25);
  const won = frame(2.27, []); won.world.phase = 'won';
  motion.receive(won, 1400);
  assert.equal(motion.sample(1460).phase, 'won');
  assert.equal(motion.active(1460), false);
  motion.clear();
  assert.equal(motion.sample(1500), null);
});

test('a binary cannot visually overlap while its endpoints swap between network frames', () => {
  const motion = new OrbitaRoomMotion();
  const a = frame(0, [planet(450, 0), planet(470, 0)], [shot(1, 30)]);
  const b = frame(.2, [planet(470, 0), planet(450, 0)], [shot(1, 50)]);
  motion.receive(a, 0);
  motion.sample(190);
  motion.receive(b, 200);
  for (let t = 200; t <= 430; t += 5) {
    const [left, right] = motion.sample(t).bodies;
    assert.ok(Math.abs(right.x - left.x) >= 12.24);
  }
});
