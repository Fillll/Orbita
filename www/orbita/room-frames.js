(() => {
  'use strict';

  function equalArray(a, b) {
    return a === b || (a?.length === b?.length && a?.every((value, i) => value === b[i]));
  }

  // Send absolute visual measurements, with at most 0.0005 world units/seconds
  // of error. Keyframes, stationary map geometry and the authoritative engine
  // keep full precision. Absolute samples cannot accumulate rounding drift.
  const milli = n => Math.abs(n) < 1e12 ? Math.round(n * 1000) / 1000 : n;

  function changedFields(previous, current, keys) {
    const changes = {};
    for (const key of keys) {
      if (current[key] !== previous[key]) changes[key] = current[key];
    }
    return changes;
  }

  // Forecast positions are already rounded to tenths. Acknowledged overlapping
  // rows need no bytes; the rest use integer differences from the previous row.
  function packMotion(previous, rows) {
    const start = previous ? previous.indexOf(rows[0]) : -1;
    const reuse = start < 0 ? 0 : previous.length - start;
    const values = [reuse];
    for (let i = reuse; i < rows.length; i++) {
      for (let k = 0; k < rows[i].length; k++) {
        values.push(Math.round(rows[i][k] * 10) - (i ? Math.round(rows[i - 1][k] * 10) : 0));
      }
    }
    return values;
  }

  function unpackMotion(previous, packed, width) {
    const reuse = packed[0];
    const rows = reuse ? previous.slice(-reuse) : [];
    for (let offset = 1; offset < packed.length; offset += width) {
      const before = rows.at(-1), row = [];
      for (let k = 0; k < width; k++) {
        row.push((packed[offset + k] + (before ? Math.round(before[k] * 10) : 0)) / 10);
      }
      rows.push(row);
    }
    return rows;
  }

  function packPaths(previous, paths) {
    const old = new Map(previous.map(p => [p.id, p]));
    const put = [], edit = [];
    for (const path of paths) {
      const before = old.get(path.id);
      old.delete(path.id);
      if (before === path) continue;
      if (!before) {
        put.push(path);
        continue;
      }
      // Ordinary flight appends. After thinning, replace only the changed suffix.
      let keep = 0;
      while (keep < path.points.length && keep < before.points.length) {
        const a = path.points[keep], b = before.points[keep];
        if (a.x !== b.x || a.y !== b.y) break;
        keep++;
      }
      if (keep === before.points.length && keep === path.points.length) continue;
      const tail = [path.id, keep];
      for (let i = keep; i < path.points.length; i++) tail.push(path.points[i].x, path.points[i].y);
      edit.push(tail);
    }
    return {put, edit, remove: [...old.keys()]};
  }

  function unpackPaths(previous, {put, edit, remove}) {
    const byId = new Map(previous.map(p => [p.id, p]));
    for (const id of remove) byId.delete(id);
    for (const tail of edit) {
      const path = byId.get(tail[0]);
      const points = path.points.slice(0, tail[1]);
      for (let i = 2; i < tail.length; i += 2) points.push({x: tail[i], y: tail[i + 1]});
      byId.set(path.id, {...path, points});
    }
    // The engine assigns monotonically increasing path IDs even when older trails retire.
    for (const p of put) byId.set(p.id, p);
    return [...byId.values()];
  }

  function encode(previous, state) {
    // At a held launch both seats should see the authoritative positions and
    // clock, including the precision normally omitted from animation deltas.
    if (!previous || previous.id !== state.id || previous.round !== state.round ||
        previous.world.aimHeld !== state.world.aimHeld) return state;
    const old = previous.world, w = state.world;
    const packet = {id: state.id, round: state.round, base: previous.revision, revision: state.revision};
    const update = changedFields(previous, state, ['joined', 'speed']);
    for (const key of ['quietSeconds', 'flightSeconds']) {
      if (state[key] !== previous[key]) update[key] = milli(state[key]);
    }
    for (const key of ['angles', 'powers', 'score']) {
      if (!equalArray(previous[key], state[key])) update[key] = state[key];
    }
    if (Object.keys(update).length) packet.state = update;
    const changes = changedFields(old, w, ['turn', 'turnNumber', 'phase', 'winner', 'lastEvent',
      'lastTrailEnd', 'escapeChecksArmed', 'escapeNoticeUntil']);
    for (const key of ['time', 'flightTime', 'trailTime']) {
      if (w[key] !== old[key]) changes[key] = milli(w[key]);
    }
    if (w.ships?.some((ship, i) => ship.r !== old.ships[i].r)) changes.ships = w.ships;
    if (!equalArray(old.impacts, w.impacts)) changes.impacts = w.impacts;
    if (old.trailEnds && w.trailEnds && old.trailEnds !== w.trailEnds &&
        (Object.keys(w.trailEnds).length !== Object.keys(old.trailEnds).length ||
         Object.keys(w.trailEnds).some(k => old.trailEnds[k] !== w.trailEnds[k]))) changes.trailEnds = w.trailEnds;
    if (Object.keys(changes).length) packet.fields = changes;

    const positions = [];
    for (const [i, b] of (w.bodies || []).entries()) {
      const a = old.bodies[i];
      if (a.x !== b.x || a.y !== b.y || a.vx !== b.vx || a.vy !== b.vy || a.r !== b.r) {
        positions.push(i, milli(b.x), milli(b.y), milli(b.vx), milli(b.vy), b.r);
      }
    }
    if (positions.length) packet.bodies = positions;
    if (w.shots?.length || old.shots?.length) {
      const oldShots = new Map(old.shots.map(s => [s.id, s]));
      packet.shots = w.shots.map(s => {
        const before = oldShots.get(s.id);
        if (!before) return s;
        const row = [s.id, milli(s.x), milli(s.y), milli(s.vx), milli(s.vy), milli(s.age)];
        if (s.leavingSince !== before.leavingSince || s.tideLocked !== before.tideLocked) {
          row.push(s.leavingSince ?? null, s.tideLocked ?? null);
        }
        return row;
      });
    }
    if (w.paths && w.paths !== old.paths) {
      const patches = packPaths(old.paths, w.paths);
      if (patches.put.length || patches.edit.length || patches.remove.length) packet.paths = patches;
    }
    if (!equalArray(old.aimMotion, w.aimMotion)) packet.motion = w.aimMotion ? packMotion(old.aimMotion, w.aimMotion) : null;
    return packet;
  }

  function decode(previous, packet) {
    if (packet.base === undefined) return packet.world ? packet : null;
    if (!previous || previous.id !== packet.id || previous.round !== packet.round || previous.revision !== packet.base) return null;
    const world = {...previous.world, ...packet.fields};
    if (packet.bodies) {
      world.bodies = world.bodies.slice();
      const positions = packet.bodies;
      for (let k = 0; k < positions.length; k += 6) {
        const i = positions[k];
        world.bodies[i] = {...world.bodies[i], x: positions[k + 1], y: positions[k + 2],
          vx: positions[k + 3], vy: positions[k + 4], r: positions[k + 5]};
      }
    }
    if (packet.shots) {
      const byId = new Map(world.shots.map(s => [s.id, s]));
      world.shots = packet.shots.map(row => {
        if (!Array.isArray(row)) return row;
        const [id, x, y, vx, vy, age, leavingSince, tideLocked] = row;
        const shot = {...byId.get(id), x, y, vx, vy, age};
        if (leavingSince != null) shot.leavingSince = leavingSince;
        if (tideLocked != null) shot.tideLocked = tideLocked;
        return shot;
      });
    }
    if (packet.paths) world.paths = unpackPaths(world.paths, packet.paths);
    if (packet.motion === null) delete world.aimMotion;
    else if (packet.motion) {
      const width = 2 * world.bodies.filter(b => b.kind === 'planet').length;
      world.aimMotion = unpackMotion(world.aimMotion, packet.motion, width);
    }
    return {...previous, ...packet.state, world, revision: packet.revision};
  }

  if (typeof module !== 'undefined') module.exports = {encode, decode};
  else globalThis.OrbitaRoomFrames = {encode, decode};
})();
