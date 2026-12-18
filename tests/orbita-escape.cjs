'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
require('../www/orbita/physics.js');

const tick = 1 / 120;

function shoot(t, power = 100, settings = {}) {
  let seed = 82;
  t.mock.method(Math, 'random', () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  const world = OrbitaPhysics.createRound({ moving: false, holes: false, fragments: 0, flightLimit: 0, ...settings });
  assert.ok(OrbitaPhysics.fire(world, 180, power));
  return world;
}

test('escape checks wait for the camera and must be armed anew for the next shot', t => {
  const world = shoot(t);
  const shot = world.shots[0];
  Object.assign(shot, { x: -60000, y: 280, vx: -500, vy: 0 });
  assert.equal(world.escapeChecksArmed, false);
  OrbitaPhysics.step(world, 2);
  assert.equal(world.phase, 'flight');
  assert.equal(shot.leavingSince, undefined);

  world.escapeChecksArmed = true;
  OrbitaPhysics.step(world, tick);
  assert.equal(shot.leavingSince, 0);
  assert.equal(world.escapeNoticeUntil, 2);
  world.trailTime = 2;
  OrbitaPhysics.step(world, tick);
  assert.equal(world.phase, 'aim');
  assert.equal(world.turnNumber, 2);
  assert.ok(OrbitaPhysics.fire(world, 0, 100));
  assert.equal(world.escapeChecksArmed, false);
  assert.equal(world.escapeNoticeUntil, null);
  assert.equal(world.shots[0].leavingSince, undefined);
  world.escapeChecksArmed = true;
  Object.assign(world.shots[0], { x: -60000, y: 280, vx: -500, vy: 0 });
  OrbitaPhysics.step(world, tick);
  assert.equal(world.escapeNoticeUntil, 4, 'the next shot gets two seconds for its first confirmation');
});

test('seed 82 is confirmed before 1% zoom and leaves after two active seconds even at high warp', t => {
  const world = shoot(t, 25);
  const shot = world.shots[0];
  // On this shot the horizontal camera span reaches 50% at an offset of 920.
  OrbitaPhysics.step(world, 3);
  assert.ok(500 - shot.x > 920 && 500 - shot.x < 1000);
  world.escapeChecksArmed = true;
  OrbitaPhysics.step(world, 447);
  assert.equal(shot.leavingSince, undefined, 'gravity can still turn this shot around');

  world.trailTime = 54.5;
  OrbitaPhysics.step(world, 6);
  assert.equal(shot.leavingSince, 54.5);
  assert.equal(world.escapeNoticeUntil, 56.5);
  const atConfirmation = shot.x;
  world.trailTime += 1.99;
  OrbitaPhysics.step(world, 96);
  assert.equal(world.phase, 'flight');
  assert.equal(world.shots[0], shot);
  assert.equal(world.escapeNoticeUntil, 56.5);
  assert.ok(shot.x < atConfirmation, 'the shot continues along its trajectory while announced');

  world.trailTime = 56.5;
  OrbitaPhysics.step(world, tick);
  assert.equal(world.phase, 'aim');
  assert.equal(world.lastEvent, 'miss');
  assert.equal(world.shots.length, 0);
  assert.equal(world.turn, 1);
  assert.deepEqual(shot.path.points.at(-1), { x: shot.x, y: shot.y });
  assert.ok(500 - shot.x < 46000, 'the camera has not reached its 1% floor');
});

test('the escape proof uses outward radial speed outside the entire gravitational envelope', t => {
  const world = shoot(t, 100, { holes: true });
  const shot = world.shots[0];
  world.escapeChecksArmed = true;
  const radius = 5000;
  const mass = world.bodies.reduce((sum, body) => sum + body.mass, 0);
  const hole = world.bodies.find(body => body.kind === 'hole');
  const peakMass = mass + .45 * hole.mass;
  const conservative = Math.sqrt(2 * peakMass / (radius - world.gravityReach));
  const withoutMargins = Math.max(Math.sqrt(2 * peakMass / radius), Math.sqrt(2 * mass / (radius - world.gravityReach)));
  const insufficient = (conservative + withoutMargins) / 2;
  for (const [x, y, vx, vy] of [
    [500, 680, 0, 700],                           // Inside the source envelope.
    [500 + radius, 280, -2 * conservative, 0],    // Inward, even above escape speed.
    [500 + radius, 280, 1, 3 * conservative],     // Mostly tangential.
    [500 + radius, 280, insufficient, 0]          // Unweighted or centre-only mass would release it.
  ]) {
    Object.assign(shot, { x, y, vx, vy });
    OrbitaPhysics.step(world, tick);
    assert.equal(shot.leavingSince, undefined);
  }
  Object.assign(shot, { x: 500 + radius, y: 280, vx: conservative + 1, vy: 0 });
  OrbitaPhysics.step(world, tick);
  assert.equal(shot.leavingSince, 0);
});

test('a slightly weaker shot on seed 82 flies beyond the 1% view and returns', t => {
  const world = shoot(t, 24.82);
  const shot = world.shots[0];
  OrbitaPhysics.step(world, 3);
  assert.ok(500 - shot.x > 920 && 500 - shot.x < 1000);
  world.escapeChecksArmed = true;

  world.trailTime = 75;
  OrbitaPhysics.step(world, 3597);
  assert.ok(shot.x < -49500 && shot.vx < 0, 'the outbound shot crossed the 1% viewport edge');
  assert.equal(shot.leavingSince, undefined);
  world.trailTime = 90;
  OrbitaPhysics.step(world, 2750);
  assert.equal(world.phase, 'flight');
  assert.equal(world.shots[0], shot);
  assert.equal(shot.leavingSince, undefined);
  assert.ok(shot.x > -45500 && shot.vx > 0, 'the returning shot has moved back above 1% zoom');
});

function hitPlanet(world, shot) {
  const planet = world.bodies[0];
  Object.assign(shot, { x: planet.x - planet.r - 2.1, y: planet.y, vx: 200, vy: 0 });
  OrbitaPhysics.step(world, tick);
}

function splitForEscape(t, count) {
  const world = shoot(t, 100, { fragments: 1, fragmentCount: count });
  hitPlanet(world, world.shots[0]);
  assert.equal(world.shots.length, count);
  for (const [i, shot] of world.shots.entries()) {
    Object.assign(shot, { x: 6500 + i * 100, y: 280, vx: -8, vy: 0 });
  }
  world.escapeChecksArmed = true;
  return world;
}

for (const [count, duration] of [[1, 2], [2, 4], [3, 6], [4, 8], [5, 10], [6, 10]]) {
  test(count + ' simultaneous confirmation(s) leave together after ' + duration + ' active seconds', t => {
    const world = splitForEscape(t, count);
    const all = world.shots.slice();
    for (const shot of all) shot.vx = 250;
    world.trailTime = 20;
    OrbitaPhysics.step(world, tick);
    assert.ok(all.every(shot => shot.leavingSince === 20));
    const deadline = 20 + duration;
    assert.equal(world.escapeNoticeUntil, deadline);

    world.trailTime = deadline - .01;
    OrbitaPhysics.step(world, 2);
    assert.deepEqual(world.shots, all);
    assert.equal(world.escapeNoticeUntil, deadline, 'later steps cannot charge for the same objects again');
    world.trailTime = deadline;
    OrbitaPhysics.step(world, tick);
    assert.equal(world.shots.length, 0);
    assert.equal(world.escapeNoticeUntil, null);
    assert.equal(world.lastEvent, 'miss');
    assert.equal(world.turnNumber, 2);
  });
}

test('a new confirmation with one second remaining leaves three seconds for both fragments', t => {
  const world = splitForEscape(t, 3);
  const [first, second, returning] = world.shots;
  first.vx = 250;
  OrbitaPhysics.step(world, tick);
  assert.equal(first.leavingSince, 0);
  assert.equal(second.leavingSince, undefined);
  assert.equal(world.escapeNoticeUntil, 2);
  world.trailTime = 1;
  second.vx = 250;
  OrbitaPhysics.step(world, tick);
  assert.equal(second.leavingSince, 1);
  assert.equal(world.escapeNoticeUntil, 4);

  world.trailTime = 3.99;
  OrbitaPhysics.step(world, tick);
  assert.deepEqual(world.shots, [first, second, returning]);
  world.trailTime = 4;
  OrbitaPhysics.step(world, tick);
  assert.deepEqual(world.shots, [returning]);
  assert.equal(world.escapeNoticeUntil, null);
  assert.equal(world.phase, 'flight');
  assert.equal(world.turnNumber, 1);
  assert.equal(returning.leavingSince, undefined);
  hitPlanet(world, returning);
  assert.equal(world.lastEvent, 'planet');
  assert.equal(world.phase, 'aim');
  assert.equal(world.turnNumber, 2);
});

test('the ten-second cap applies to time remaining when another fragment qualifies', t => {
  const world = splitForEscape(t, 6);
  for (const shot of world.shots.slice(0, 5)) shot.vx = 250;
  world.trailTime = 10;
  OrbitaPhysics.step(world, tick);
  assert.equal(world.escapeNoticeUntil, 20);
  world.trailTime = 11;
  world.shots[5].vx = 250;
  OrbitaPhysics.step(world, tick);
  assert.equal(world.escapeNoticeUntil, 21);
  world.trailTime = 20;
  OrbitaPhysics.step(world, tick);
  assert.equal(world.shots.length, 6);
  world.trailTime = 21;
  OrbitaPhysics.step(world, tick);
  assert.equal(world.phase, 'aim');
});

for (const newIndex of [0, 1]) {
  test('a new confirmation at expiry extends the group before removal (index ' + newIndex + ')', t => {
    const world = splitForEscape(t, 2);
    const all = world.shots.slice();
    all[1 - newIndex].vx = 250;
    OrbitaPhysics.step(world, tick);
    assert.equal(world.escapeNoticeUntil, 2);
    world.trailTime = 2;
    all[newIndex].vx = 250;
    OrbitaPhysics.step(world, tick);
    assert.equal(world.escapeNoticeUntil, 4);
    assert.deepEqual(world.shots, all);
    world.trailTime = 4;
    OrbitaPhysics.step(world, tick);
    assert.equal(world.shots.length, 0);
    assert.equal(world.turnNumber, 2);
  });
}

test('a chosen flight limit still ends unconfirmed shots and allows an existing notice to finish', t => {
  const world = shoot(t, 100, { flightLimit: 60 });
  world.escapeChecksArmed = true;
  world.flightTime = 60 - tick / 2;
  OrbitaPhysics.step(world, tick);
  assert.equal(world.phase, 'aim');
  assert.equal(world.lastEvent, 'timeout');

  assert.ok(OrbitaPhysics.fire(world, 0, 100));
  world.escapeChecksArmed = true;
  Object.assign(world.shots[0], { x: 6500, y: 280, vx: 250, vy: 0 });
  world.flightTime = 59.5;
  OrbitaPhysics.step(world, 1);
  assert.equal(world.phase, 'flight');
  assert.equal(world.shots[0].leavingSince, 0);
  world.trailTime = 2;
  OrbitaPhysics.step(world, tick);
  assert.equal(world.phase, 'aim');
  assert.equal(world.lastEvent, 'miss');
});
