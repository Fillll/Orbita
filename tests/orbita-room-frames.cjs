'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {newMatch, restore} = require('../server/orbita-engine.cjs');
const {encode, decode} = require('../www/orbita/room-frames.js');
const wire = value => JSON.parse(JSON.stringify(value));
// Only presentation clocks and moving positions are quantized on delta frames.
function atDisplayPrecision(state) {
  const data = wire(state);
  const round = (obj, keys) => {
    for (const key of keys) if (key in obj) obj[key] = Math.round(obj[key] * 1000) / 1000 || 0;
  };
  round(data, ['quietSeconds', 'flightSeconds']);
  round(data.world, ['time', 'trailTime', 'flightTime']);
  for (const obj of [...data.world.bodies, ...data.world.shots]) round(obj, ['x', 'y', 'vx', 'vy', 'age']);
  return data;
}
const packet = (match, revision) => ({id: 'fixture', seat: 0, joined: true, revision, ...match.snapshot()});

test('deltas reproduce both seats, the aim forecast, flight, and fresh round across a missed update', async () => {
  const match = await newMatch({moving: true, bodyCount: 4, fragments: 1, holes: true, trails: true});
  let revision = 1;
  let state = packet(match, revision);
  let guest = wire({...encode(null, state), seat: 1});
  const initial = guest;
  const durations = [.025, .1, .17, .11, .05, .08, .5];
  for (let i = 0; i < 18; i++) {
    if (i === 12) assert.ok(match.fire(155, 33));
    match.advance(durations[i % durations.length]);
    const next = packet(match, ++revision);
    const update = wire(encode(state, next));
    assert.equal(update.base, state.revision);
    guest = decode(guest, update);
    assert.deepEqual(atDisplayPrecision(guest), atDisplayPrecision({...next, seat: 1}));
    assert.deepEqual(initial.revision, 1);
    if (i > 0) assert.equal(decode(initial, update), null);
    state = next;
  }
  const held = {...state, world: {...state.world, phase: 'aim', aimHeld: true}};
  assert.equal(encode(state, held), held);
  assert.equal(encode(held, state), state);
  const other = {...state, round: 2};
  assert.equal(encode(state, other), other);
  assert.equal(decode(null, other), other);
});

test('finished paths keep their identity; decimation, appends, dropping old paths and reconnect agree', async () => {
  const match = await newMatch({moving: false, trails: true, fragments: 0});
  const w = match.world;
  const points = n => Array.from({length: n}, (_, i) => ({x: 10.1 * i, y: Math.sin(i)}));
  for (let i = 0; i < 75; i++) {
    w.paths.push({id: match.nextPath++, owner: i % 2, turnNumber: i + 1, power: 34, depth: i % 3, points: points(201)});
    w.trailEnds[i] = i * 10;
  }
  let before = packet(match, 5), client = wire(before);
  const oldClient = client;
  w.trailTime++;
  const next = packet(match, 6);
  assert.equal(before.world.paths, next.world.paths);
  const clean = encode(before, next);
  assert(!('paths' in clean));
  client = decode(client, clean);
  assert.equal(client.world.paths, oldClient.world.paths);

  for (const op of [
    () => { w.paths[2].points.push({x: -200, y: 600}); },
    () => { w.paths[2].points = w.paths[2].points.filter((_, i) => i % 2 === 0); },
    () => {
      w.paths.splice(1, 1);
      delete w.trailEnds[1];
      w.paths.push({id: match.nextPath++, owner: 1, turnNumber: 76, power: 70, depth: 0, points: points(2)});
    }
  ]) {
    op();
    before = packet(match, client.revision + 1);
    const encoded = wire(encode(client, before));
    const stored = JSON.stringify(client);
    const decoded = decode(client, encoded);
    assert.equal(JSON.stringify(client), stored);
    assert.deepEqual(wire(decoded), wire(before));
    assert.deepEqual(wire(decode(null, encode(null, before))), wire(decoded));
    client = decoded;
  }
});

test('streamed flight preserves stable fragment IDs, impact events and escape notices', async () => {
  const match = await newMatch({moving: false, fragments: 2, fragmentCount: 3, trails: true});
  const w = match.world;
  w.ships.forEach(s => {s.y = 280;});
  w.bodies = [{kind: 'planet', x: 230, y: 280, r: 20, mass: 100, vx: 0, vy: 0}];
  w.escapeMass = 0;
  let server = packet(match, 1), client = wire(server);
  assert(match.fire(0, 80));
  let branched = false;
  for (let i = 0; i < 160 && w.phase === 'flight'; i++) {
    match.advance(.1);
    const next = packet(match, i + 2);
    client = decode(client, wire(encode(server, next)));
    assert.deepEqual(atDisplayPrecision(client), atDisplayPrecision(next));
    if (w.shots.length > 1) branched = true;
    server = next;
  }
  assert(branched);
  const restored = await restore(wire(match.save()));
  assert.deepEqual(wire(restored.snapshot()), wire(match.snapshot()));
});
