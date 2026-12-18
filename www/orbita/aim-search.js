(() => {
  'use strict';
  const radians = Math.PI / 180;
  const unit = n => n - Math.floor(n);
  const round = n => Math.round(n * 100) / 100;

  function find(world, mode, progress, pass = 0) {
    if (!['min', 'max', 'tidal', 'opposite', 'long', 'complex'].includes(mode)) return null;
    const ship = world.ships[world.turn], enemy = world.ships[1 - world.turn];
    const hole = world.bodies.find(b => b.kind === 'hole');
    const minTime = Math.max(60, world.aimSeconds || 60);
    if (mode === 'tidal' && !hole) return null;
    if (mode === 'long' && world.settings.flightLimit && world.settings.flightLimit <= minTime) return null;
    const direction = b => Math.atan2(ship.y - b.y, b.x - ship.x) / radians;
    const heading = direction(enemy);
    const extremum = mode === 'min' || mode === 'max';
    const complex = mode === 'complex';
    const endpoint = mode === 'min' ? 1 : 100;
    // An excursion lasting roughly one Kepler period is a useful initial
    // energy guess. The actual calculation includes every planet separately.
    const mass = b => b.kind === 'planet' ? b.mass * (world.orbit?.projectileGravityScale ?? 1)
      : b.mass * OrbitaPhysics.holeField(b, world.time, world.settings).gravityFactor;
    const potential = world.bodies.reduce((sum, b) => sum + mass(b) / Math.hypot(b.x - ship.x, b.y - ship.y), 0);
    const totalMass = world.bodies.reduce((sum, b) => sum + mass(b), 0);
    const horizon = Math.min(world.settings.flightLimit || Infinity,
      mode === 'long' ? minTime + Math.max(160, minTime) + 100 * Math.min(pass, 8) : 55 + 35 * Math.min(pass, 8));
    const shortlist = [], visited = new Set();
    let best = null, trials = 0, lastUpdate = performance.now();
    const budget = mode === 'long' || mode === 'tidal' || complex ? 6000 : 3000;
    const deadline = lastUpdate + budget;

    function retainHit(angle, power, exact) {
      if (best && (mode === 'min' && power >= best.power || mode === 'max' && power <= best.power ||
          complex && exact.curvature <= best.curvature)) return;
      best = {angle, power, time: exact.time};
      if (complex) best.curvature = exact.curvature;
    }

    // The player may already have a winning setting. Keep it as the bound
    // when a second search explores different directions on the same turn.
    if ((extremum || complex) && Number.isFinite(world.aimAngle) && world.aimPower >= 1 && world.aimPower <= 100) {
      const angle = round(world.aimAngle), power = round(world.aimPower);
      const current = OrbitaPhysics.checkAim(world, angle, power, mode, horizon, 'exact', deadline);
      trials++;
      if (current.hit) retainHit(angle, power, current);
    }

    function trial(angle, power) {
      angle = round(((angle % 360) + 360) % 360) % 360;
      power = round(Math.max(1, Math.min(100, power)));
      if (mode === 'opposite' && Math.cos((angle - heading) * radians) > -Math.SQRT1_2) return;
      const key = Math.round(angle * 100) * 10001 + Math.round(power * 100);
      if (visited.has(key)) return;
      visited.add(key);
      trials++;
      const now = performance.now();
      if (progress && now - lastUpdate >= 120) { progress(trials); lastUpdate = now; }
      const scout = OrbitaPhysics.checkAim(world, angle, power, mode, horizon, 'scout', Math.min(deadline, now + 400));
      let approach = scout;
      if (scout.hit || scout.distance < enemy.r * 2 + 4) {
        const exact = OrbitaPhysics.checkAim(world, angle, power, mode, horizon, 'exact', deadline);
        if (exact.hit && (mode !== 'long' || exact.time > minTime)) {
          retainHit(angle, power, exact);
          return;
        }
        approach = exact;
      }
      let score = approach.distance;
      // Prefer near misses that have already curved on their way to the target.
      if (complex) score /= 1 + Math.min(4, approach.curvature / (2 * Math.PI));
      if (!Number.isFinite(score) && mode === 'tidal') score = 2000 + scout.cloudDistance;
      if (!Number.isFinite(score)) return;
      // Retain distinct approaches. A cluster of near-identical misses makes
      // a poor starting set for maps with multiple gravity wells.
      const same = shortlist.findIndex(c => Math.abs(c.power - power) < 4 &&
        Math.abs(((c.angle - angle + 540) % 360) - 180) < 5);
      if (same >= 0 && shortlist[same].score <= score) return;
      if (same >= 0) shortlist.splice(same, 1);
      shortlist.push({angle, power, score});
      shortlist.sort((a, b) => a.score - b.score);
      if (shortlist.length > 12) shortlist.pop();
    }

    // Maps where the shooter is deep in the hole's well reject most weak
    // launches almost immediately. Spend that saved time on other candidates.
    const deepWell = hole && Math.sqrt(2 * potential) > 520;
    const loops = 30000;
    for (let i = 0; i < loops && performance.now() < deadline; i++) {
      const j = i + pass * loops + 1;
      const a = unit(j * .618033988749895), b = unit(j * .754877666246693);
      const c = unit(j * .569840290998053), d = unit(j * .414213562373095);
      if (best && !complex && (!extremum || best.power === endpoint)) break;
      let angle = heading + 360 * (a - .5);
      let power = 1 + 99 * b;
      if (mode === 'opposite') angle = heading + 135 + 90 * a;
      if (extremum && (i < 180 || i % 4 === 0)) {
        if (i % 3 === 1) angle = heading + (a - .5) * 90;
        if (i % 3 === 2 && shortlist.length) {
          const near = shortlist[Math.floor(c * shortlist.length)];
          angle = near.angle + (a - .5) * (.1 + 12 * b);
        }
        trial(angle, endpoint);
        continue;
      }
      if (extremum) {
        // Check the true playable endpoint first. If it misses, sample away
        // from it, then tighten the bound until reaching HUD precision.
        if (i < 280 && !best) power = 101 - endpoint;
        else {
          const range = best ? Math.abs(best.power - endpoint) : 99;
          power = endpoint + (mode === 'min' ? 1 : -1) * range * b * b;
        }
      } else if (mode === 'long' && i % 3 !== 0) {
        const period = minTime + 2 + Math.max(125, minTime) * b;
        const axis = Math.cbrt(totalMass * (period / (2 * Math.PI)) ** 2);
        const speed = Math.sqrt(Math.max(0, 2 * potential - totalMass / axis));
        power = (speed - 110) / 4.6 + (c - .5) * 8;
        if (power > 100 || power < 1) power = 100 - 99 * b ** 2;
      } else if (complex && i % 4 === 0) {
        // A bound launch can make several passes before reaching the other ship.
        const speed = (.5 + .52 * b) * Math.sqrt(2 * potential);
        power = (speed - 110) / 4.6;
      } else if (mode === 'tidal' && i % 3 !== 0) {
        angle = direction(hole) + (a - .5) * (i % 3 === 1 ? 90 : 210);
      }
      if (!extremum && deepWell && i % 5 < 3) power = 100 - 60 * b ** 2;
      if (shortlist.length && i > 48 && i % 3 !== 0) {
        const near = shortlist[Math.floor(c ** 2 * shortlist.length)];
        const width = .03 * 500 ** b;
        angle = near.angle + (2 * a - 1) * width;
        power = near.power + (2 * d - 1) * width;
      }
      if (best && extremum && i % 3 !== 0) {
        const range = Math.abs(endpoint - best.power);
        const toward = mode === 'min' ? -1 : 1;
        power = best.power + toward * Math.max(.01, range * b ** 2);
        angle = best.angle + (a - .5) * (i % 2 ? 2 : 18) * d;
      } else if (best && complex && i % 5 === 1) {
        // Explore nearby launches as well as new approaches on the next pass.
        const width = .1 * 100 ** b;
        angle = best.angle + (2 * a - 1) * width;
        power = best.power + (2 * d - 1) * width;
      }
      trial(angle, power);
    }
    return best;
  }

  globalThis.OrbitaAimSearch = {find};
  if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    self.onmessage = ({data}) => {
      if (data.hourModule) OrbitaHour.useModule(data.hourModule);
      const result = find(data.world, data.mode, tried => self.postMessage({tried}), data.pass);
      self.postMessage({result});
    };
  }
})();
