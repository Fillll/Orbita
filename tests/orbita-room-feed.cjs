'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
globalThis.OrbitaRoomFrames = require('../www/orbita/room-frames.js');
require('../www/orbita/physics.js');
const {readFeed, canRetryFeed} = require('../www/orbita/rooms.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
const id = '0'.repeat(32);

function state(phase, moving = false, joined = true) {
  return {id, round: 1, revision: 10, joined, world: {phase, trailTime: 0, settings: {moving}}};
}

function change(revision, trailTime, phase) {
  return {id, round: 1, base: revision - 1, revision, fields: phase ? {trailTime, phase} : {trailTime}};
}

function open(t, knownState) {
  t.mock.timers.enable({apis: ['setTimeout']});
  const control = new AbortController();
  let writer;
  t.mock.method(globalThis, 'fetch', async () => {
    const stream = new ReadableStream({start(controller) { writer = controller; }});
    control.signal.addEventListener('abort', () => writer.error(control.signal.reason), {once: true});
    return new Response(stream, {headers: {'Content-Type': 'text/event-stream'}});
  });
  const frames = [];
  const finished = readFeed('/stream', '', control, frame => frames.push(frame), knownState).catch(error => error);
  t.after(() => control.abort());
  return {frames, finished, signal: control.signal, send(...events) {
    const bytes = events.map(event => typeof event === 'string' ? event : 'data: ' + JSON.stringify(event)).join('\n\n');
    writer.enqueue(new TextEncoder().encode(bytes + '\n\n'));
    return flush();
  }};
}

test('a moving stream falls back after six missing frames even when heartbeats and duplicate positions arrive', async t => {
  const feed = open(t);
  await feed.send(state('aim', true));
  t.mock.timers.tick(400);
  await feed.send(change(11, .1));
  t.mock.timers.tick(400);
  await feed.send(': ping', change(12, .1));
  t.mock.timers.tick(199);
  assert.equal(feed.signal.aborted, false);
  t.mock.timers.tick(2);
  await feed.finished;
  assert.equal(feed.signal.aborted, true);
  assert.equal(feed.frames.at(-1).revision, 12);
});

test('a buffered flight batch delivers the newest authoritative frame before changing transport', async t => {
  const feed = open(t);
  const events = [state('flight')];
  for (let i = 1; i <= 9; i++) events.push(change(10 + i, i / 10));
  await feed.send(...events);
  assert.equal(feed.signal.aborted, true);
  assert.equal(feed.frames.length, 1);
  assert.equal(feed.frames[0].revision, 19);
  assert.match((await feed.finished).message, /задержкой/);
});

test('the fast watchdog also covers an already moving room while the stream handshake is pending', async t => {
  const feed = open(t, state('flight'));
  t.mock.timers.tick(601);
  await feed.finished;
  assert.equal(feed.signal.aborted, true);
  assert.equal(feed.frames.length, 0);
});

test('waiting rooms, stationary aim and round-end screens keep their normal heartbeat timeout', async t => {
  const feed = open(t);
  await feed.send(state('aim', true, false));
  t.mock.timers.tick(2200);
  assert.equal(feed.signal.aborted, false);
  await feed.send(': ping');
  t.mock.timers.tick(2200);
  await feed.send(state('flight'));
  t.mock.timers.tick(400);
  await feed.send(change(11, .1, 'aim'));
  t.mock.timers.tick(2200);
  assert.equal(feed.signal.aborted, false);
  await feed.send(change(12, .2, 'won'));
  t.mock.timers.tick(6000);
  await feed.send(': ping');
  t.mock.timers.tick(6499);
  assert.equal(feed.signal.aborted, false);
  t.mock.timers.tick(2);
  await feed.finished;
  assert.equal(feed.signal.aborted, true);
});

test('healthy fallback polling keeps the flight smooth and retries the stream on a fresh turn or after reconnect', () => {
  const snapshot = state('aim', true);
  snapshot.world.turnNumber = 1;
  const retry = {after: 20000, round: 1, turn: 1};
  assert.equal(canRetryFeed(snapshot, true, retry, 21000), false);
  snapshot.world.phase = 'flight';
  assert.equal(canRetryFeed(snapshot, true, retry, 32000), false);
  assert.equal(canRetryFeed(snapshot, false, retry, 32000), true);
  assert.equal(canRetryFeed(snapshot, true, null, 32000), true);
  snapshot.world.phase = 'aim';
  snapshot.world.turnNumber++;
  assert.equal(canRetryFeed(snapshot, true, retry, 10000), false);
  assert.equal(canRetryFeed(snapshot, true, retry, 21000), true);
  snapshot.world.phase = 'won';
  assert.equal(canRetryFeed(snapshot, true, retry, 21000), true);
});
