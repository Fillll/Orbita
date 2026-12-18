'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {once} = require('node:events');
const {createServer} = require('../server/orbita-server.cjs');

const token = () => randomBytes(32).toString('hex');
// Deterministic short flight isolates the HTTP/turn protocol from wall-clock gameplay.
// First shot misses, second wins. The real integrator has its own flight and restore tests.
function match(saved) {
  return {
    ...saved,
    advance() {
      const w = this.world;
      if (w.phase !== 'flight') return;
      if (w.turnNumber === 2) {
        w.phase = 'won';
        w.winner = w.turn;
        this.score[w.winner]++;
      } else {
        w.phase = 'aim';
        w.turn = 1 - w.turn;
        w.turnNumber++;
      }
    },
    fire(angle, power) {
      if (this.world.phase !== 'aim') return false;
      this.world.phase = 'flight';
      this.angles[this.world.turn] = angle;
      this.powers[this.world.turn] = power;
      return true;
    },
    snapshot() {
      return {world: this.world, round: this.round, score: this.score, angles: this.angles, powers: this.powers};
    },
    save() { return this.snapshot(); }
  };
}
const engines = {
  async newMatch(settings, round, score) {
    return match({world: {settings, phase: 'aim', turn: (round - 1) % 2, turnNumber: 1},
      round, score, angles: [0, 180], powers: [33, 33]});
  },
  async restore(saved) { return match(saved); }
};

async function setup(t, engineModule = engines) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'orbita-server-'));
  const webroot = path.join(dir, 'www'), stateDir = path.join(dir, 'rooms');
  await fs.mkdir(webroot);
  let server;
  const fixture = {
    dir, webroot, stateDir,
    async start() {
      server = await createServer({webroot, stateDir, engines: engineModule});
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      this.url = 'http://127.0.0.1:' + server.address().port;
    },
    async stop() {
      if (!server?.listening) return;
      server.closeFeeds();
      await new Promise(resolve => server.close(resolve));
    },
    async api(endpoint, key, data) {
      const response = await fetch(this.url + '/api/orbita/rooms' + endpoint, {
        method: data === undefined ? 'GET' : 'POST',
        headers: {'Content-Type': 'application/json', ...(key ? {Authorization: 'Bearer ' + key} : {})},
        body: data === undefined ? undefined : JSON.stringify(data)
      });
      const payload = await response.json();
      assert.match(response.headers.get('cache-control'), /no-store/);
      return {status: response.status, ...payload};
    }
  };
  t.after(async () => { await fixture.stop(); await fs.rm(dir, {recursive: true, force: true}); });
  await fixture.start();
  return fixture;
}

test('two occupied seats, fixed rules, retries and recovery across rounds and service restarts', async t => {
  const f = await setup(t);
  const host = token(), a = token(), b = token();
  const request = {token: host, settings: {moving: false}};
  const [first, retry] = await Promise.all([f.api('', null, request), f.api('', null, request)]);
  assert.equal(first.id, retry.id);
  assert.equal(first.seat, 0);
  assert.equal(first.joined, false);
  assert.match(first.id, /^[a-f0-9]{32}$/);
  const room = '/' + first.id;
  const shot = {round: 1, turnNumber: 1, angle: 14.32, power: 43.21};
  assert.equal((await f.api(room + '/fire', host, shot)).code, 'waiting');
  assert.equal((await f.api(room)).code, 'unauthorized');
  const [joinA, joinB] = await Promise.all([a, b].map(key => f.api(room + '/join', null, {token: key})));
  assert.deepEqual([joinA.status, joinB.status].sort(), [200, 409]);
  const guest = joinA.status === 200 ? a : b, third = guest === a ? b : a;
  assert.equal((await f.api(room + '/join', null, {token: third})).code, 'full');
  assert.equal((await f.api(room + '/join', null, {token: host})).seat, 0);
  assert.equal((await f.api(room + '/join', null, {token: guest})).seat, 1);
  assert.equal((await f.api(room + '/fire', third, shot)).status, 401);
  assert.equal((await f.api(room + '/fire', guest, shot)).code, 'wrong_turn');
  assert.equal((await f.api(room + '/next', guest, {round: 1})).code, 'round_active');
  assert.equal((await f.api(room + '/fire', host, {...shot, settings: {moving: true}})).status, 400);
  assert.equal((await f.api(room + '/fire', host, shot)).world.phase, 'flight');
  assert.equal((await f.api(room + '/fire', host, shot)).world.turnNumber, 2);
  assert.equal((await f.api(room + '/fire', host, {...shot, power: 60})).code, 'stale');
  await f.stop();
  await f.start();
  const resume = await f.api(room, guest);
  assert.equal(resume.world.turn, 1);
  assert.equal(resume.world.turnNumber, 2);
  assert.equal(resume.world.settings.moving, false);
  assert.equal(resume.powers[0], 43.21);
  const winning = {...shot, turnNumber: 2};
  assert.equal((await f.api(room + '/fire', guest, winning)).world.phase, 'flight');
  // The winning impact occurs while the server processes an obsolete command.
  assert.equal((await f.api(room + '/next', guest, {round: 23})).code, 'stale');
  const savedWin = JSON.parse(await fs.readFile(path.join(f.stateDir, first.id + '.json'), 'utf8'));
  assert.deepEqual(savedWin.match.score, [0, 1]);
  const end = await f.api(room, host);
  assert.deepEqual(end.score, [0, 1]);
  assert.equal(end.world.winner, 1);
  const [next, again] = await Promise.all([guest, host].map(key => f.api(room + '/next', key, {round: 1})));
  assert.equal(next.round, 2);
  assert.equal(again.round, 2);
  assert.equal(next.world.turn, 1);
  assert.deepEqual(again.score, [0, 1]);
  assert.deepEqual(next.world.settings, first.world.settings);
  await f.stop();
  await f.start();
  assert.equal((await f.api(room, host)).round, 2);
  assert.equal((await f.api(room + '/fire', guest, winning)).code, 'stale');
  const checkpoint = await fs.readFile(path.join(f.stateDir, first.id + '.json'), 'utf8');
  for (const secret of [host, guest]) assert.ok(!checkpoint.includes(secret));
});

test('only the aiming seat can hold an exact launch, renew it, and fire before it expires', async t => {
  const f = await setup(t, require('../server/orbita-engine.cjs'));
  const host = token(), guest = token(), holdId = token();
  const created = await f.api('', null, {token: host, settings: {moving: true, holes: true, holePulse: true,
    orbit: 'li', orbitIndex: 5000}});
  const room = '/' + created.id, command = {round: 1, turnNumber: 1, holdId};
  const hold = (key, extra) => f.api(room + '/aim-hold', key, {...command, ...extra});
  const release = id => f.api(room + '/aim-release', host, {...command, holdId: id});
  assert.equal((await hold(host)).code, 'waiting');
  await f.api(room + '/join', null, {token: guest});
  assert.equal((await hold(guest)).code, 'wrong_turn');
  assert.equal((await hold(token())).code, 'unauthorized');
  assert.equal((await hold(host, {turnNumber: 2})).code, 'stale');
  const now = performance.now.bind(performance);
  let offset = 0;
  t.mock.method(performance, 'now', () => offset + now());
  const frozen = await hold(host);
  assert.equal(frozen.world.aimHeld, true);
  assert.equal(frozen.aimWorld.time, frozen.world.time);
  assert.equal(frozen.aimWorld.bodies[0].recordIndex, 5000);
  assert.ok(frozen.aimWorld.catalogRecord.period > 0);
  assert.equal(frozen.aimWorld.bodies[0].catalogTrack, undefined);
  assert.equal(frozen.world.bodies[0].recordIndex, undefined);
  assert.ok(!JSON.stringify(frozen).includes(holdId));
  assert.equal((await hold(host, {holdId: token()})).code, 'aim_lost');
  offset += 14000;
  assert.equal((await hold(host, {renew: true})).aimWorld, undefined);
  offset += 10000;
  const peer = await f.api(room, guest);
  assert.ok(peer.world.aimHeld);
  assert.equal(peer.aimWorld, undefined);
  assert.equal(peer.world.time, frozen.aimWorld.time);
  assert.deepEqual(peer.world.bodies, frozen.world.bodies);
  assert.equal((await release(token())).world.aimHeld, true);
  offset += 11000;
  const expired = await f.api(room, guest);
  assert.equal(expired.world.aimHeld, false);
  assert.equal((await hold(host, {renew: true})).code, 'aim_lost');
  const fire = id => f.api(room + '/fire', host, {...command, holdId: id, angle: 0, power: 100});
  assert.equal((await fire(holdId)).code, 'aim_lost');
  const nextId = token();
  await hold(host, {holdId: nextId});
  assert.equal((await release(nextId)).world.aimHeld, false);
  offset += 300;
  const launch = await hold(host, {holdId: nextId});
  assert.ok(launch.world.time > frozen.world.time);
  const fired = await fire(nextId);
  assert.equal(fired.world.phase, 'flight');
  assert.equal(fired.world.aimHeld, false);
  assert.equal(fired.world.time, launch.aimWorld.time);
  assert.deepEqual(fired.world.bodies, launch.world.bodies);
  assert.ok(!JSON.stringify(fired).includes(nextId));
  assert.equal((await release(nextId)).status, 200);
});

test('room API rejects unsupported settings and cross-origin commands', async t => {
  const f = await setup(t), key = token();
  for (const settings of [{fragments: 11}, {holePulse: 1}, {orbit: 'unknown'}, {orbit: 'li', orbitIndex: 40000}, {chat: 'x'}]) {
    assert.equal((await f.api('', null, {token: key, settings})).status, 422);
  }
  const reply = await fetch(f.url + '/api/orbita/rooms', {method: 'POST', headers: {
    Origin: 'https://example.org', 'Content-Type': 'application/json'
  }, body: JSON.stringify({token: key, settings: {}})});
  assert.equal(reply.status, 403);
  assert.deepEqual(await fs.readdir(f.stateDir), []);
});

test('static origin keeps navigation, content types, cache validators and audio ranges', async t => {
  const f = await setup(t);
  await fs.mkdir(path.join(f.webroot, 'orbita'));
  await fs.writeFile(path.join(f.webroot, 'orbita/index.html'), 'Открыть орбиту');
  await fs.writeFile(path.join(f.webroot, 'sound.mp3'), '12345678');
  await fs.writeFile(path.join(f.webroot, 'track.bin.gz'), 'compressed');
  await fs.symlink(f.stateDir, path.join(f.webroot, 'outside'));
  const page = await fetch(f.url + '/orbita?seed=1', {redirect: 'manual'});
  assert.equal(page.status, 301);
  assert.equal(page.headers.get('location'), '/orbita/?seed=1');
  const html = await fetch(f.url + '/orbita/');
  assert.match(html.headers.get('content-type'), /text\/html/);
  assert.equal(await html.text(), 'Открыть орбиту');
  assert.equal((await fetch(f.url + '/orbita/', {headers: {'If-None-Match': html.headers.get('etag')}})).status, 304);
  const range = await fetch(f.url + '/sound.mp3', {headers: {Range: 'bytes=2-4'}});
  assert.equal(range.status, 206);
  assert.equal(range.headers.get('content-range'), 'bytes 2-4/8');
  assert.equal(await range.text(), '345');
  assert.equal((await fetch(f.url + '/sound.mp3', {headers: {Range: 'bytes=8-'}})).status, 416);
  const gz = await fetch(f.url + '/track.bin.gz', {method: 'HEAD'});
  assert.equal(gz.headers.get('content-type'), 'application/gzip');
  assert.equal(gz.headers.get('content-encoding'), null);
  for (const url of ['/outside/', '/.git/HEAD', '/README.md', '/server/orbita-server.cjs']) {
    assert.equal((await fetch(f.url + url)).status, 404);
  }
});

test('both seats receive ordered room frames and shot updates without polling', {timeout: 9000}, async t => {
  const f = await setup(t, require('../server/orbita-engine.cjs'));
  const frames = require('../www/orbita/room-frames.js');
  const keys = [token(), token()], abort = new AbortController();
  const first = await f.api('', null, {token: keys[0], settings: {moving: false, fragments: 0}});
  const room = '/' + first.id;
  assert.equal((await f.api(room + '/stream', token())).status, 401);

  async function watch(seat) {
    const response = await fetch(f.url + '/api/orbita/rooms' + room + '/stream',
      {headers: {Authorization: 'Bearer ' + keys[seat]}, signal: abort.signal});
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    assert.match(response.headers.get('cache-control'), /no-store/);
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = '', state = null;
    return async predicate => {
      while (true) {
        const boundary = buffer.indexOf('\n\n');
        if (boundary < 0) {
          const {done, value} = await reader.read();
          assert.equal(done, false);
          buffer += decoder.decode(value, {stream: true});
          continue;
        }
        const line = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (line.startsWith(':')) continue;
        const packet = JSON.parse(line.slice(6));
        const next = frames.decode(state, packet);
        assert.ok(next);
        assert.equal(next.seat, seat);
        if (state) assert.ok(next.revision > state.revision);
        state = next;
        if (predicate(state)) return {state, packet};
      }
    };
  }
  try {
    const host = await watch(0);
    assert.equal((await host(() => true)).state.joined, false);
    await f.api(room + '/join', null, {token: keys[1]});
    assert.ok((await host(s => s.joined)).packet.base);
    const guest = await watch(1);
    await guest(s => s.joined);
    const fired = await f.api(room + '/fire', keys[0], {round: 1, turnNumber: 1, angle: 180, power: 75});
    assert.equal(fired.world.phase, 'flight');
    const [a, b] = await Promise.all([host, guest].map(read => read(s => s.world.phase === 'flight')));
    assert.deepEqual(a.state.world.shots, b.state.world.shots);
    const moved = await guest(s => s.world.flightTime > .1);
    assert.ok(moved.state.world.shots[0].x < b.state.world.shots[0].x);
    assert.equal(moved.packet.world, undefined);
    const reconnected = await watch(0);
    assert.equal((await reconnected(s => s.world.phase === 'flight')).packet.base, undefined);
  } finally { abort.abort(); }
});
