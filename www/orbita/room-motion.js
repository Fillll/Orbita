(() => {
  'use strict';

  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const lerp = (a, b, t) => a + (b - a) * t;

  function position(out, a, b, t, gameSeconds) {
    // Endpoint velocities recover curved flight at normal speed. Fast time warp may span
    // entire revolutions, so do not project those tangents across an unresolved interval.
    const u = 1 - t;
    const bend = gameSeconds <= .5 ? t * u * gameSeconds : 0;
    const fraction = bend ? t * t * (3 - 2 * t) : t;
    out.x = lerp(a.x, b.x, fraction) + bend * (u * a.vx - t * b.vx);
    out.y = lerp(a.y, b.y, fraction) + bend * (u * a.vy - t * b.vy);
    out.vx = lerp(a.vx, b.vx, t);
    out.vy = lerp(a.vy, b.vy, t);
  }

  function clearPlanets(bodies, extents) {
    for (let i = 0; i < extents.length; i++) {
      const a = bodies[i];
      if (a.x < extents[i] || a.x > 1000 - extents[i] || a.y < extents[i] || a.y > 560 - extents[i]) return false;
      for (let j = 0; j < i; j++) {
        const b = bodies[j], gap = extents[i] + extents[j];
        if ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 < gap * gap) return false;
      }
    }
    return true;
  }

  class RoomMotion {
    constructor() { this.clear(); }

    clear() {
      this.samples = [];
      this.display = null;
      this.lastReceive = 0;
      this.lastDraw = 0;
      this.delay = .12;
    }

    receive(state, now) {
      const w = state.world, prev = this.samples.at(-1);
      const ids = new Map(w.shots.map(s => [s.id, s]));
      const event = !prev || now - this.lastReceive > 750 || state.round !== prev.round ||
        state.joined !== prev.joined || w.aimHeld !== prev.world.aimHeld || w.turnNumber !== prev.world.turnNumber || w.phase !== prev.world.phase ||
        w.shots.length !== prev.world.shots.length || w.shots.some(s => !prev.shots.has(s.id)) ||
        w.escapeNoticeUntil !== prev.world.escapeNoticeUntil || w.trailTime < prev.world.trailTime;
      if (event) {
        this.clear();
        this.clock = w.trailTime;
        this.lastDraw = now;
      } else if (w.trailTime === prev.world.trailTime) {
        // A shared room frame can reach one browser twice. Keep its original clock anchor.
        return;
      } else {
        const interval = clamp((now - this.lastReceive) / 1000, .045, .35);
        this.delay = .75 * this.delay + .25 * Math.min(.35, 1.15 * interval);
      }
      this.lastReceive = now;
      this.samples.push({world: w, round: state.round, joined: state.joined, shots: ids, flightSeconds: state.flightSeconds});
      if (this.samples.length > 8) this.samples.shift();
      // Retain the planet identities used by the renderer’s short wake history.
      const bodies = w.bodies.map((b, i) => Object.assign(this.display?.bodies[i] || {}, b));
      this.display = {...w, bodies, shots: w.shots.map(s => ({...s}))};
      this.display.shotTails = new Map(this.display.shots.map(s => [s.id, s]));
      this.extents = w.bodies.filter(b => b.kind === 'planet').map((b, i) => OrbitaOrbits.visualExtent(i, b) * b.r);
      this.flightSeconds = state.flightSeconds;
    }

    active(now) {
      const sample = this.samples.at(-1);
      return sample?.joined && !sample.world.aimHeld && sample.world.phase !== 'won' && now - this.lastReceive < 450 &&
        (sample.world.phase === 'flight' || sample.world.settings.moving || OrbitaPhysics.animatesHole(sample.world.settings));
    }

    sample(now) {
      const latest = this.samples.at(-1);
      if (!latest) return null;
      const w = latest.world, out = this.display;
      if (!latest.joined || w.aimHeld || w.phase === 'won') return out;
      const age = Math.max(0, (now - this.lastReceive) / 1000);
      const dt = clamp((now - this.lastDraw) / 1000, 0, .1);
      this.lastDraw = Math.max(this.lastDraw, now);
      // During aim the server supplies 0.4 s of real future planetary positions.
      // During flight play between confirmed samples, keeping collisions and turn changes authoritative.
      const aiming = w.phase === 'aim';
      const lookAhead = aiming ? (w.aimMotion ? (w.aimMotion.length - 1) / 30 : w.settings.moving ? 0 : .4) : 0;
      const delay = lookAhead ? 0 : this.delay;
      const target = w.trailTime + age - delay;
      const step = dt * clamp(1 + 3 * (target - this.clock - dt), .7, 1.6);
      this.clock = clamp(this.clock + step, this.samples[0].world.trailTime, w.trailTime + lookAhead);
      while (this.samples.length > 1 && this.clock >= this.samples[1].world.trailTime) this.samples.shift();
      const a = this.samples[0], b = this.samples[1] || a;
      const span = b.world.trailTime - a.world.trailTime;
      const t = span > 0 ? clamp((this.clock - a.world.trailTime) / span, 0, 1) : 1;
      const gameSeconds = b.world.time - a.world.time;
      const extra = Math.max(0, this.clock - w.trailTime);
      out.time = lerp(a.world.time, b.world.time, t) + extra;
      out.trailTime = this.clock;
      this.flightSeconds = lerp(a.flightSeconds, b.flightSeconds, t);
      out.paths = a.world.paths;
      if (w.settings.moving) {
        const forecast = a.world.aimMotion;
        const phase = (out.time - a.world.time) * 30;
        if (aiming && forecast && phase >= 0 && phase < forecast.length - 1 + 1e-8) {
          const i = Math.min(forecast.length - 2, Math.floor(phase));
          for (let n = 0; n < this.extents.length; n++) {
            const current = forecast[i], next = forecast[i + 1], k = 2 * n;
            const planet = out.bodies[n];
            planet.x = lerp(current[k], next[k], phase - i);
            planet.y = lerp(current[k + 1], next[k + 1], phase - i);
            planet.vx = 30 * (next[k] - current[k]);
            planet.vy = 30 * (next[k + 1] - current[k + 1]);
          }
        } else {
          for (let i = 0; i < this.extents.length; i++) position(out.bodies[i], a.world.bodies[i], b.world.bodies[i], t, gameSeconds);
        }
        // Two fast planets can swap sides between samples. Use a verified whole formation
        // when an interpolated disc or ring would clip another or leave the arena.
        if (!clearPlanets(out.bodies, this.extents)) {
          const safe = t < .5 ? a.world.bodies : b.world.bodies;
          for (let i = 0; i < this.extents.length; i++) {
            out.bodies[i].x = safe[i].x;
            out.bodies[i].y = safe[i].y;
          }
        }
      }
      for (const shot of out.shots) position(shot, a.shots.get(shot.id), b.shots.get(shot.id), t, gameSeconds);
      return out;
    }
  }

  globalThis.OrbitaRoomMotion = RoomMotion;
})();
