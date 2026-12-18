'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
require('../www/orbita/physics.js');

function start(kind, settings) {
  const world = OrbitaPhysics.createRound({ moving: false, holes: false, ...settings });
  world.bodies = [{ kind, x: 500, y: 280, r: 20, mass: 20, vx: 0, vy: 0, spin: 1, pulsePhase: 0 }];
  assert.ok(OrbitaPhysics.fire(world, 0, 33));
  assert.equal(world.shots[0].mass, 1);
  return world;
}

// Aim every current branch at the same encounter to exercise an entire generation.
function encounter(world) {
  const body = world.bodies[0];
  const graze = body.kind === 'hole';
  for (const shot of world.shots) {
    Object.assign(shot, {
      x: graze ? body.x - 4 * body.r : body.x - body.r - 2.1,
      y: graze ? body.y + 1.6 * body.r : body.y,
      vx: 150, vy: 0
    });
  }
  OrbitaPhysics.step(world, graze ? .6 : 1 / 120);
}

for (const [kind, automatic] of [['planet', 3], ['hole', 2]]) {
  test(kind + ' honours automatic and explicit fragment counts', () => {
    // Start with defaults, then try the old settings shape and the new count choices.
    const choices = [{}, { fragments: 1 }, ...[0, 1, 4, 10].map(fragmentCount => ({ fragments: 1, fragmentCount }))];
    for (const settings of choices) {
      const world = start(kind, settings);
      encounter(world);
      const count = settings.fragmentCount || automatic;
      assert.equal(world.shots.length, count);
      assert.ok(world.shots.every(s => s.mass === 1 / count));
      assert.equal(world.lastEvent, kind === 'hole' ? 'tide' : 'planet');
      assert.ok(world.shots.every(s => s.depth === 1 && s.owner === 0 && s.power === 33));
      assert.ok(world.shots.every(s => [s.x, s.y, s.vx, s.vy].every(Number.isFinite)));
      assert.equal(new Set(world.shots.map(s => Math.atan2(s.vy, s.vx))).size, count);

      encounter(world);
      assert.equal(world.paths.length, 1 + count, 'children cannot split past the selected generation');
      assert.equal(world.shots.length, kind === 'hole' ? count : 0);
    }
  });

  test(kind + ' creates no fragments when zero generations are selected', () => {
    const world = start(kind, { fragments: 0, fragmentCount: 10 });
    encounter(world);
    assert.equal(world.paths.length, 1);
    assert.equal(world.shots.length, kind === 'hole' ? 1 : 0);
  });

  test(kind + ' reaches ten generations within the active branch budget', () => {
    const world = start(kind, { fragments: 10, fragmentCount: 10 });
    for (let generation = 1; generation <= 10; generation++) {
      const parents = world.shots.slice();
      encounter(world);
      assert.equal(world.phase, 'flight');
      assert.ok(world.shots.every(s => s.depth === generation));
      assert.equal(world.shots.length, Math.min(10 ** generation, 128));
      // All parents hit on the same step, so siblings are contiguous in creation order.
      let offset = 0;
      for (const parent of parents) {
        const count = Math.min(parent.branchSlots, 10);
        for (const child of world.shots.slice(offset, offset + count)) {
          assert.equal(child.mass, parent.mass / count, 'divide by the number of children actually created');
        }
        offset += count;
      }
      assert.equal(offset, world.shots.length);
      const totalMass = world.shots.reduce((sum, child) => sum + child.mass, 0);
      assert.ok(Math.abs(totalMass - 1) < 1e-12, 'splitting conserves mass across the whole generation');
    }
    const paths = world.paths.length;
    encounter(world);
    assert.equal(world.paths.length, paths, 'there must be no eleventh generation');
    if (kind === 'hole') {
      // At the depth limit, a grazing pass survives; hitting the core ends it.
      const hole = world.bodies[0];
      for (const shot of world.shots) Object.assign(shot, { x: hole.x, y: hole.y });
      OrbitaPhysics.step(world, 1 / 120);
    }
    assert.equal(world.shots.length, 0);
    assert.equal(world.phase, 'aim');
    assert.equal(world.turn, 1);

    assert.ok(OrbitaPhysics.fire(world, 180, 33));
    assert.equal(world.shots[0].mass, 1);
    encounter(world);
    assert.equal(world.shots.length, 10, 'the next player gets a fresh branch budget');
    assert.ok(world.shots.every(s => s.owner === 1 && s.depth === 1));
  });
}
