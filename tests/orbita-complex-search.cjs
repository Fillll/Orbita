'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
require('../www/orbita/physics.js');
require('../www/orbita/aim-search.js');

test('the complex preset keeps the most curved verified hit over successive searches', t => {
  const world = OrbitaPhysics.createRound({moving: false});
  let clock = 0;
  t.mock.method(performance, 'now', () => clock += 100);
  const exactTrials = [];
  const best = {hit: true, time: 14, curvature: 13};
  const longer = {hit: true, time: 34, curvature: 2};
  const miss = {hit: false, time: 54, curvature: 90, distance: 11};
  let expected;
  t.mock.method(OrbitaPhysics, 'checkAim', (_world, angle, power, mode, _horizon, accuracy) => {
    assert.equal(mode, 'complex');
    if (accuracy === 'scout') return {hit: true, time: 45, curvature: 140, distance: 0};
    exactTrials.push({angle, power});
    if (exactTrials.length === 2) expected = {angle, power, time: best.time, curvature: best.curvature};
    if (angle === expected?.angle && power === expected.power) return best;
    return exactTrials.length % 3 === 0 ? miss : longer;
  });

  const result = OrbitaAimSearch.find(world, 'complex');
  assert.ok(exactTrials.length >= 4);
  assert.deepEqual(result, expected);
  world.aimAngle = result.angle;
  world.aimPower = result.power;
  const previous = exactTrials.length;
  assert.deepEqual(OrbitaAimSearch.find(world, 'complex', undefined, 1), expected);
  assert.deepEqual(exactTrials[previous], {angle: result.angle, power: result.power});
  assert.ok(exactTrials.length > previous + 1);
});
