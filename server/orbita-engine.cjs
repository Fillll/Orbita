'use strict';

const {setImmediate: yieldTurn} = require('node:timers/promises');
for (const name of ['catalog', 'orbits', 'hierarchies', 'hour-orbits', 'motion-bank', 'large-bank',
  'motion-shapes', 'many-orbits', 'multi-orbits', 'physics']) require('../www/orbita/' + name + '.js');

const step = 1 / 120;
const retainedPaths = 256;
const wirePointBudget = 1536;
const roundTenth = n => Math.round(n * 10) / 10;

async function newMatch(settings, round = 1, score = [0, 0]) {
  let resolved = settings, candidate;
  if (settings.moving && settings.bodyCount > 3) {
    const search = OrbitaMultiOrbits.createSearch(settings.bodyCount, null, Math.random, 4);
    while (!(candidate = search.next())) await yieldTurn();
  } else if (settings.moving) {
    resolved = await OrbitaOrbits.prepare(settings);
  }
  const world = OrbitaPhysics.createRound(resolved, candidate);
  // The public settings always describe the host's selection, including “random”.
  // The selected configuration for this round is separately available as world.orbit.
  world.settings = {...world.settings, ...settings};
  world.trailEnds = {};
  world.turn = (round - 1) % 2;
  const angles = world.ships.map((ship, i) => {
    const other = world.ships[1 - i];
    const bearing = Math.round(Math.atan2(ship.y - other.y, other.x - ship.x) * 180 / Math.PI);
    return (bearing + (i === 0 ? 8 : -8) + 360) % 360;
  });
  return new Match({world, round, score: [...score], angles, powers: [33, 33],
    speed: 1, flightSeconds: 0, quietSeconds: 0, pending: 0, nextPath: 1});
}

async function restore(saved) {
  const state = structuredClone(saved);
  const {world} = state;
  const body = world.bodies[0];
  if (body?.family) await OrbitaCatalog.load(body.family, body.recordIndex - 1);
  const paths = new Map(world.paths.map(path => [path.id, path]));
  for (const shot of world.shots) {
    shot.path = paths.get(shot.id);
    if (!shot.path) throw Error('Не удалось восстановить траекторию снаряда.');
  }
  return new Match(state);
}

// Only drawing positions cross the wire. Keep full-precision live state for collisions and resuming.
function trailPoints(points, limit) {
  const count = Math.min(points.length, limit);
  const result = [];
  for (let i = 0; i < count; i++) {
    const index = count < 2 ? 0 : Math.round(i * (points.length - 1) / (count - 1));
    const {x, y} = points[index];
    result.push({x: roundTenth(x), y: roundTenth(y)});
  }
  return result;
}

// Forecast rows are spaced by the physics tick. Successive snapshots usually need
// only the new far end of the same 0.4-second window. Nothing here is persisted.
function forecastPositions(match) {
  const w = match.world;
  const horizon = 48;
  let forecast = match.forecast;
  const offset = forecast ? Math.round((w.time - forecast.start) / step) : -1;
  if (!forecast || forecast.turn !== w.turnNumber || offset < 0 || offset > horizon) {
    const model = {...w, bodies: w.bodies.map(b => ({...b})), ships: w.ships.map(s => ({...s}))};
    if (w.bodies[0].catalogTrack) {
      Object.defineProperty(model.bodies[0], 'catalogTrack', {value: w.bodies[0].catalogTrack});
    }
    forecast = match.forecast = {model, planets: model.bodies.filter(b => b.kind === 'planet'),
      turn: w.turnNumber, rows: []};
  } else if (offset) {
    forecast.rows.splice(0, offset);
  }
  forecast.start = w.time;
  while (forecast.rows.length <= horizon) {
    if (forecast.rows.length) OrbitaPhysics.step(forecast.model, step);
    const row = [];
    for (const p of forecast.planets) row.push(roundTenth(p.x), roundTenth(p.y));
    forecast.rows.push(row);
  }
  return forecast.rows.filter((_, i) => i % 4 === 0);
}

// Physics only appends points, replacing the entire array when it thins a trace.
// Pinned samples are immutable so both stream subscribers can reuse their history.
function visiblePaths(match) {
  const w = match.world;
  if (!w.settings.trails) return [];
  const limit = Math.min(192, Math.max(3, Math.floor(wirePointBudget / Math.max(1, w.paths.length))));
  const paths = w.paths.map(path => {
    const points = path.points;
    const count = Math.min(points.length, limit);
    const cached = match.traces.get(path);
    if (cached && cached.source === points && cached.length === points.length && cached.count === count) return cached.view;
    const {id, owner, power, depth, turnNumber} = path;
    const view = {id, owner, power, depth, turnNumber, points: trailPoints(points, limit)};
    match.traces.set(path, {source: points, length: points.length, count, view});
    return view;
  });
  const old = match.lastPaths;
  if (old && paths.length === old.length && paths.every((p, i) => p === old[i])) return old;
  match.lastPaths = paths;
  return paths;
}

class Match {
  constructor(state) {
    Object.assign(this, state);
    this.traces = new WeakMap();
    if (this.world.bodies[0]?.family) OrbitaOrbits.advanceCatalog(this.world.bodies, 0);
  }

  fire(angle, power) {
    const {world} = this;
    if (!Number.isFinite(angle) || angle < 0 || angle >= 360 || !Number.isFinite(power) || power < 1 || power > 100) return false;
    if (!OrbitaPhysics.fire(world, angle, power)) return false;
    this.angles[world.turn] = angle;
    this.powers[world.turn] = power;
    this.flightSeconds = 0;
    this.resetSpeed();
    this.collectTraces();
    return true;
  }

  resetSpeed() {
    this.quietSeconds = 0;
    this.speed = 1;
    this.pending = 0;
  }

  advance(seconds) {
    if (!(Number.isFinite(seconds) && seconds > 0)) return;
    const w = this.world;
    if (w.phase === 'won') return;
    // A delayed callback must not replay time while the service or both browsers slept.
    seconds = Math.min(seconds, 5);
    w.trailTime += seconds;
    const phase = w.phase;
    if (phase === 'flight') {
      this.flightSeconds += seconds;
      if (this.quietSeconds + seconds >= 10) {
        const untilDouble = 10 - this.quietSeconds;
        this.pending += untilDouble * this.speed;
        seconds -= untilDouble;
        this.quietSeconds = 0;
        this.speed = Math.min(Number.MAX_VALUE, 2 * this.speed);
      }
      this.quietSeconds += seconds;
    } else if (!w.settings.moving && !OrbitaPhysics.animatesHole(w.settings)) {
      return;
    }
    this.pending = Math.min(Number.MAX_VALUE, this.pending + seconds * this.speed);
    const deadline = performance.now() + 4;
    const checkEvery = Math.max(1, Math.floor(24 / Math.max(1, w.shots.length)));
    for (let steps = 0; this.pending + 1e-12 >= step; steps++) {
      if (steps > 0 && steps % checkEvery === 0 && performance.now() >= deadline) break;
      if (phase === 'flight' && !w.escapeChecksArmed) {
        // A fixed 1000×560 view gives all screens one authoritative escape threshold.
        w.escapeChecksArmed = w.shots.some(s =>
          Math.min(460 / Math.abs(s.x - 500), 257.6 / Math.abs(s.y - 280)) < .505);
      }
      const impacts = w.impacts.length, shots = w.shots.length;
      OrbitaPhysics.step(w, step);
      this.pending = Math.max(0, this.pending - step);
      if (w.phase !== phase) {
        if (w.phase === 'won') this.score[w.winner]++;
        w.lastTrailEnd = w.trailTime;
        this.resetSpeed();
        break;
      }
      if (w.impacts.length !== impacts || w.shots.length !== shots) {
        this.collectTraces();
        if (!w.settings.keepFragmentSpeed) this.resetSpeed();
        break;
      }
    }
    if (phase === 'flight') this.collectTraces();
  }

  collectTraces() {
    const w = this.world;
    for (const path of w.paths) {
      if (path.id !== undefined) continue;
      path.id = this.nextPath++;
      path.maxPoints = Math.min(512, path.maxPoints);
    }
    if (w.paths.length > retainedPaths) {
      const keep = new Set(w.shots.map(s => s.path));
      keep.add(w.paths[0]);
      const cutoff = w.paths.length - retainedPaths + 1;
      w.paths = w.paths.filter((path, i) => i >= cutoff || keep.has(path));
      const ends = {};
      for (const path of w.paths) {
        const turn = path.turnNumber - 1;
        if (w.trailEnds[turn] !== undefined) ends[turn] = w.trailEnds[turn];
      }
      w.trailEnds = ends;
    }
    // Contact flashes last .36 game seconds. Retain the most recent collision as context.
    while (w.impacts.length > 1 && w.time - w.impacts[0].time > .36) w.impacts.shift();
  }

  save() {
    const world = {...this.world, shots: this.world.shots.map(({path, ...shot}) => ({...shot, id: path.id}))};
    return structuredClone({world, round: this.round, score: this.score, angles: this.angles,
      powers: this.powers, speed: this.speed, flightSeconds: this.flightSeconds, quietSeconds: this.quietSeconds,
      pending: this.pending, nextPath: this.nextPath});
  }

  aimWorld() {
    const {time, bodies, ships, orbit, turn, settings, escapeMass, gravityReach} = this.world;
    const snapshot = {time, bodies, ships, orbit, turn, settings, escapeMass, gravityReach};
    if (bodies[0].family) snapshot.catalogRecord = OrbitaCatalog.get(bodies[0].family, bodies[0].recordIndex - 1);
    return structuredClone(snapshot);
  }

  snapshot() {
    const w = this.world;
    const world = {
      ...w,
      bodies: w.bodies.map(({kind, x, y, r, mass, vx, vy, compact, spin, pulsePhase}) =>
        ({kind, x, y, r, mass, vx, vy, compact, spin, pulsePhase})),
      shots: w.shots.map(({path, ...shot}) => ({...shot, id: path.id})),
      paths: visiblePaths(this),
      ships: w.ships.map(ship => ({...ship})), impacts: w.impacts.slice(), trailEnds: {...w.trailEnds}
    };
    if (w.settings.moving && w.phase === 'aim') world.aimMotion = forecastPositions(this);
    return {world, round: this.round, score: [...this.score], angles: [...this.angles], powers: [...this.powers],
      speed: this.speed, quietSeconds: this.quietSeconds, flightSeconds: this.flightSeconds};
  }
}

module.exports = {newMatch, restore};
