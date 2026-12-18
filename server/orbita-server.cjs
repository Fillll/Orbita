'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {createHash, randomUUID} = require('node:crypto');
const gzip = require('node:util').promisify(require('node:zlib').gzip);
const {serveFile} = require('./static.cjs');
const {createFeeds} = require('./room-feed.cjs');
require('../www/orbita/catalog.js');
require('../www/orbita/orbits.js');

const defaults = {
  trails: true, gradient: true, fragments: 1, fragmentCount: 0, holes: false,
  holeSpin: true, holePulse: true, holeTides: true, moving: true, bodyCount: 3,
  flightLimit: 0, keepFragmentSpeed: false, orbit: 'random', orbitIndex: 0
};
const base = '/api/orbita/rooms';
const roomPath = /^\/api\/orbita\/rooms\/([a-f0-9]{32})(?:\/(join|fire|next|stream|aim-hold|aim-release))?$/;
const month = 30 * 24 * 3600 * 1000;
const cachedFor = 60_000;
const holdLifetime = 20_000;
const hash = value => createHash('sha256').update(value).digest('hex');
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validToken = token => typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);

function fail(status, code, message) {
  throw Object.assign(new Error(message), {status, code});
}
function invalidRequest() { fail(400, 'invalid_request', 'Не удалось прочитать команду.'); }
function invalidSettings() { fail(422, 'invalid_settings', 'Проверь настройки комнаты.'); }
function notFound() { fail(404, 'not_found', 'Комната не найдена.'); }
function wrongSeat() { fail(401, 'unauthorized', 'Открой приглашение в том браузере, где ты занял место.'); }
function stale() { fail(409, 'stale', 'Этот ход уже завершён.'); }
function busy() { fail(503, 'busy', 'Сейчас сервер занят. Попробуй ещё раз чуть позже.'); }

function validateSettings(input) {
  if (!isObject(input) || Object.keys(input).some(key => !Object.hasOwn(defaults, key))) invalidSettings();
  const settings = {...defaults, ...input};
  for (const [key, sample] of Object.entries(defaults)) {
    if (typeof settings[key] !== typeof sample) invalidSettings();
  }
  const inRange = (key, lo, hi) => Number.isInteger(settings[key]) && settings[key] >= lo && settings[key] <= hi;
  if (!inRange('fragments', 0, 10) || !inRange('fragmentCount', 0, 10) ||
      !inRange('bodyCount', 3, 10) || ![0, 60, 180, 600].includes(settings.flightLimit)) invalidSettings();
  const option = OrbitaOrbits.options.find(o => o.id === settings.orbit);
  if ((!option && settings.orbit !== 'random') || !inRange('orbitIndex', 0, option?.count || 0)) invalidSettings();
  return settings;
}

async function readCommand(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') invalidRequest();
  if (Number(req.headers['content-length']) > 4096) fail(413, 'too_large', 'Команда слишком длинная.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) fail(413, 'too_large', 'Команда слишком длинная.');
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { invalidRequest(); }
  if (!isObject(data)) invalidRequest();
  return data;
}

async function createServer({
  webroot = path.join(__dirname, '../www'),
  stateDir = process.env.ORBITA_STATE_DIR || path.join(os.homedir(), '.local/state/orbita/rooms'),
  engines = require('./orbita-engine.cjs')
} = {}) {
  webroot = await fs.realpath(webroot);
  stateDir = path.resolve(stateDir);
  if (stateDir === webroot || stateDir.startsWith(webroot + path.sep)) throw Error('Room data must be outside www');
  await fs.mkdir(stateDir, {recursive: true, mode: 0o700});
  stateDir = await fs.realpath(stateDir);
  if (stateDir === webroot || stateDir.startsWith(webroot + path.sep)) throw Error('Room data must be outside www');
  const instance = randomUUID();
  const rooms = new Map();
  const locks = new Map();
  let generating = 0, coldLoads = 0, pendingRequests = 0;

  // Active turns keep their place. Save an idle match before yielding its cached orbit to another pair.
  async function withRoom(id, action, task) {
    if (rooms.has(id)) return task();
    if (rooms.size + coldLoads >= 32) {
      if (action !== 'create') {
        try { await fs.access(path.join(stateDir, id + '.json')); }
        catch (error) { if (error.code === 'ENOENT') notFound(); throw error; }
      }
      const cutoff = Date.now() - 5000;
      const idle = [...rooms.values()].filter(r => r.lastUsed < cutoff && !locks.has(r.id))
        .sort((a, b) => a.lastUsed - b.lastUsed)[0];
      if (!idle) busy();
      await locked(idle.id, async () => {
        await save(idle);
        rooms.delete(idle.id);
      });
      if (rooms.size + coldLoads >= 32) busy();
    }
    coldLoads++;
    try { return await task(); }
    finally { coldLoads--; }
  }

  // Serialize creation, persistence and turn checks across both devices and retried requests.
  async function locked(id, run) {
    const previous = locks.get(id) || Promise.resolve();
    const next = previous.catch(() => {}).then(run);
    locks.set(id, next);
    try { return await next; }
    finally { if (locks.get(id) === next) locks.delete(id); }
  }

  function working(id, saved, engine) {
    const now = Date.now();
    return {id, seats: saved.seats, settings: saved.settings, shots: saved.shots,
      revision: saved.revision, engine, lastUsed: now, lastSave: now, clock: performance.now()};
  }
  async function load(id) {
    if (rooms.has(id)) return rooms.get(id);
    const filename = path.join(stateDir, id + '.json');
    let data;
    try {
      const stat = await fs.stat(filename);
      if (Date.now() - stat.mtimeMs > month) { await fs.unlink(filename); return null; }
      data = JSON.parse(await fs.readFile(filename, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    const room = working(id, data, await engines.restore(data.match));
    rooms.set(id, room);
    return room;
  }
  async function save(room) {
    const filename = path.join(stateDir, room.id + '.json');
    // Atomic replacement keeps the previous complete checkpoint on disk until the new one is ready.
    try {
      const data = {settings: room.settings, seats: room.seats, shots: room.shots,
        revision: room.revision, match: room.engine.save()};
      await fs.writeFile(filename + '.tmp', JSON.stringify(data), {mode: 0o600, flush: true});
      await fs.rename(filename + '.tmp', filename);
      room.lastSave = Date.now();
    } catch (error) {
      rooms.delete(room.id);
      throw error;
    }
  }
  async function generate(settings, round, score) {
    if (generating >= 4) busy();
    generating++;
    try { return await engines.newMatch(settings, round, score); }
    catch (error) {
      if (error.code === 'ORBIT_TOO_TIGHT') fail(422, 'invalid_settings', error.message);
      throw error;
    } finally { generating--; }
  }

  function advance(room, polling) {
    const now = performance.now();
    const elapsed = (now - room.clock) / 1000;
    room.lastUsed = Date.now();
    // An absent owner cannot leave the other seat watching a frozen map. Holds
    // are ephemeral and are never restored from a disk checkpoint.
    if (room.aimHold) {
      room.clock = now;
      if (now < room.aimHold.until) return false;
      room.aimHold = null;
      room.revision++;
      return false;
    }
    // Polls from both players can share the same authoritative render frame.
    if (polling && now - (room.lastPoll ?? -Infinity) < 65) return false;
    room.lastPoll = polling ? now : -Infinity;
    room.clock = now;
    // No absent player is required to keep a tab alive. Resume at the saved position
    // after a long pause, without fast-forwarding a shot through hours of absence.
    if (!room.seats[1] || elapsed > 5 || room.engine.world.phase === 'won') return false;
    const phase = room.engine.world.phase;
    room.engine.advance(elapsed);
    room.revision++;
    return phase !== room.engine.world.phase;
  }
  function publicState(room, seat) {
    if (room.renderRevision !== room.revision) {
      room.render = room.engine.snapshot();
      room.render.world = {...room.render.world, aimHeld: !!room.aimHold};
      room.renderRevision = room.revision;
    }
    return {id: room.id, instance, seat, joined: Boolean(room.seats[1]), revision: room.revision, ...room.render};
  }
  const feeds = createFeeds(id => locked(id, async () => {
    const room = rooms.get(id);
    if (!room) notFound();
    const ended = advance(room, true);
    if (ended || Date.now() - room.lastSave >= (room.engine.world.phase === 'flight' ? 3000 : 15000)) await save(room);
    return publicState(room, 0);
  }));
  async function act(id, action, body, token) {
    let room = await load(id);
    if (action === 'create' && !room) {
      if ((await fs.readdir(stateDir)).length >= 2048) {
        fail(503, 'busy', 'Сейчас все комнаты заняты. Попробуй ещё раз позже.');
      }
      const settings = validateSettings(body.settings);
      const engine = await generate(settings, 1, [0, 0]);
      room = working(id, {settings, seats: [hash(token), null], shots: [null, null], revision: 1}, engine);
      await save(room);
      rooms.set(id, room);
      return publicState(room, 0);
    }
    if (!room) notFound();
    let seat = room.seats.indexOf(hash(token));
    if (action === 'join' && seat < 0 && room.seats[1]) fail(409, 'full', 'Оба места в этой комнате заняты.');
    if (seat < 0 && action !== 'join') wrongSeat();
    // The shot can end on this poll even when the command that arrived with it is stale.
    if (advance(room, action === 'get')) await save(room);
    let dirty = false;
    if (action === 'join' && seat < 0) {
      room.seats[1] = hash(token);
      seat = 1;
      dirty = true;
      room.revision++;
    }
    const engine = room.engine;
    function checkTurn() {
      if (!room.seats[1]) fail(409, 'waiting', 'Подожди второго игрока.');
      if (body.round !== engine.round || body.turnNumber !== engine.world.turnNumber) stale();
      if (seat !== engine.world.turn) fail(409, 'wrong_turn', 'Сейчас ход соперника.');
    }
    if (action === 'aim-hold' || action === 'aim-release') {
      if (!Number.isSafeInteger(body.round) || !Number.isSafeInteger(body.turnNumber) || !validToken(body.holdId) ||
          body.renew !== undefined && typeof body.renew !== 'boolean') invalidRequest();
      if (action === 'aim-release') {
        // A cancellation can arrive after a manual shot or after another hold was acquired.
        if (room.aimHold?.id === body.holdId) {
          checkTurn();
          room.aimHold = null;
          room.revision++;
        }
      } else {
        checkTurn();
        if (engine.world.phase !== 'aim') fail(409, 'in_flight', 'Сейчас нельзя прицелиться.');
        if ((body.renew && !room.aimHold) || (room.aimHold && room.aimHold.id !== body.holdId)) {
          fail(409, 'aim_lost', 'Момент выстрела изменился. Запусти подбор ещё раз.');
        }
        if (!room.aimHold) room.revision++;
        room.aimHold = {id: body.holdId, until: performance.now() + holdLifetime};
      }
    } else if (action === 'fire') {
      const {round, turnNumber, angle, power} = body;
      if (!Number.isSafeInteger(round) || !Number.isSafeInteger(turnNumber) ||
          !Number.isFinite(angle) || angle < 0 || angle >= 360 ||
          !Number.isFinite(power) || power < 1 || power > 100 ||
          body.holdId !== undefined && !validToken(body.holdId)) invalidRequest();
      const shot = [round, turnNumber, angle, power].join('/');
      if (room.shots[seat] !== shot) {
        checkTurn();
        if (body.holdId !== undefined && body.holdId !== room.aimHold?.id) {
          fail(409, 'aim_lost', 'Момент выстрела изменился. Запусти подбор ещё раз.');
        }
        if (!engine.fire(angle, power)) fail(409, 'in_flight', 'Сейчас нельзя выстрелить.');
        room.aimHold = null;
        room.shots[seat] = shot;
        room.revision++;
        dirty = true;
      }
    } else if (action === 'next') {
      if (!Number.isSafeInteger(body.round)) invalidRequest();
      if (body.round !== engine.round - 1 || engine.round === 1) {
        if (body.round !== engine.round) stale();
        if (engine.world.phase !== 'won') fail(409, 'round_active', 'Следующий раунд откроется после победы.');
        room.engine = await generate(room.settings, engine.round + 1, engine.score);
        room.shots = [null, null];
        room.clock = performance.now();
        room.revision++;
        dirty = true;
      }
    }
    if (dirty || Date.now() - room.lastSave >= (engine.world.phase === 'flight' ? 3000 : 15_000)) await save(room);
    return publicState(room, seat);
  }

  async function clean() {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.lastUsed < now - cachedFor && !locks.has(room.id)) {
        await locked(room.id, async () => {
          if (room.lastUsed < now - cachedFor) { await save(room); rooms.delete(room.id); }
        });
      }
    }
    // Room files are the only user state. Retire only abandoned invitations and matches.
    for (const name of await fs.readdir(stateDir)) {
      if (!/^[a-f0-9]{32}\.json(?:\.tmp)?$/.test(name)) continue;
      const id = name.slice(0, 32);
      if (rooms.has(id) || locks.has(id)) continue;
      const file = path.join(stateDir, name);
      try {
        if (now - (await fs.stat(file)).mtimeMs > month && !locks.has(id) && !rooms.has(id)) await fs.unlink(file);
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
  await clean();
  const timer = setInterval(() => clean().catch(() => console.error('Could not clean up idle rooms')), cachedFor);
  timer.unref();

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    try {
      if (!req.url.startsWith('/') || req.url.startsWith('//')) invalidRequest();
      const url = new URL(req.url, 'http://localhost');
      if (!url.pathname.startsWith('/api/')) { await serveFile(req, res, url, webroot); return; }
      res.setHeader('Cache-Control', 'private, no-store');
      const match = roomPath.exec(url.pathname);
      if (url.pathname !== base && !match) notFound();
      const action = match ? match[2] || 'get' : 'create';
      const method = action === 'get' || action === 'stream' ? 'GET' : 'POST';
      if (req.method !== method) {
        res.setHeader('Allow', method);
        fail(405, 'method', 'Команда недоступна.');
      }
      const origin = req.headers.origin;
      if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) {
        fail(403, 'forbidden', 'Открой игру на её сайте.');
      }
      const body = method === 'POST' ? await readCommand(req) : {};
      const fields = {create: ['settings', 'token'], join: ['token'], fire: ['round', 'turnNumber', 'angle', 'power', 'holdId'],
        'aim-hold': ['round', 'turnNumber', 'holdId', 'renew'], 'aim-release': ['round', 'turnNumber', 'holdId'], next: ['round'], get: [], stream: []};
      if (Object.keys(body).some(key => !fields[action].includes(key))) invalidRequest();
      const token = action === 'join' || action === 'create' ? body.token : /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization)?.[1];
      if (!validToken(token)) wrongSeat();
      // Deterministic one-way derivation lets a host retry creation after a lost response.
      // The public room id cannot be used to recover either player's secret.
      const id = match?.[1] || hash('orbita invitation ' + token).slice(0, 32);
      if (pendingRequests >= 128) busy();
      pendingRequests++;
      let state;
      try {
        state = await locked(id, () => withRoom(id, action, async () => {
          const current = await act(id, action === 'stream' ? 'get' : action, body, token);
          if (action === 'stream') feeds.subscribe(current, res);
          else if (method === 'POST') feeds.publish(current);
          // Only the requesting seat needs the complete orbital initial conditions.
          if (action === 'aim-hold' && !body.renew) return {...current, aimWorld: rooms.get(id).engine.aimWorld()};
          return current;
        }));
      }
      finally { pendingRequests--; }
      if (action === 'stream') return;
      let payload = JSON.stringify(state);
      if (payload.length > 2048 && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding'])) {
        payload = await gzip(payload, {level: 1});
        res.setHeader('Content-Encoding', 'gzip');
      }
      res.writeHead(200, {'Content-Type': 'application/json; charset=utf-8', Vary: 'Accept-Encoding'}).end(payload);
    } catch (error) {
      if (res.destroyed || res.headersSent) return;
      if (!error.status) console.error('Orbita request failed:', error.name, error.code || '');
      res.writeHead(error.status || 500, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'})
        .end(JSON.stringify({error: error.status ? error.message : 'Сервер временно недоступен.', code: error.status ? error.code : 'unavailable'}));
    }
  });
  server.closeFeeds = feeds.closeAll;
  server.on('close', () => { clearInterval(timer); feeds.closeAll(); });
  server.flushRooms = async () => {
    for (const room of rooms.values()) await locked(room.id, () => save(room));
  };
  return server;
}

if (require.main === module) {
  createServer().then(server => {
    server.listen(Number(process.env.PORT || 8080), '127.0.0.1');
    function shutdown() {
      server.closeFeeds();
      server.close(async () => {
        try { await server.flushRooms(); } catch { process.exitCode = 1; }
      });
    }
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
  }).catch(error => { console.error('Не удалось запустить Орбиту:', error.message); process.exitCode = 1; });
}
module.exports = {createServer};
