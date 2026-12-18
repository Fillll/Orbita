(() => {
  'use strict';

  const width = 1000;
  const height = 560;
  const minZoom = 0.01;
  const maxFragmentBranches = 128;
  const maxTrailPoints = 16384;
  const radians = Math.PI / 180;
  const maxStep = 1 / 120;
  const gravityScale = 7;
  const random = (min, max) => min + Math.random() * (max - min);

  function body(kind, x, y, r, mass) {
    return { kind, x, y, r, mass, vx: 0, vy: 0 };
  }

  function stillPlanets(ships, side) {
    function planet(x, r, offset) {
      const t = (x - ships[0].x) / (ships[1].x - ships[0].x);
      const centerLine = ships[0].y + (ships[1].y - ships[0].y) * t;
      const y = Math.max(r + 34, Math.min(height - r - 34, centerLine + offset));
      return body('planet', x, y, r, r * r * 260 * gravityScale);
    }

    // The middle planet covers the straight line for every pair of ship heights.
    const left = random(36, 44), middle = random(48, 61), right = random(30, 34);
    return [
      planet(random(255, 320), left, side * (left + random(48, 115))),
      planet(random(468, 542), middle, random(-.35, .35) * middle),
      planet(random(680, 750), right, side * (right + random(47, 126)))
    ];
  }

  function fragmentSetting(value, fallback) {
    return Number.isInteger(value) && value >= 0 && value <= 10 ? value : fallback;
  }

  function projectileMass(body, orbit) {
    // Compensate the planets' common orbital time scaling so shots keep their
    // usual deflection. The fixed black hole has its own gravity.
    return body.kind === 'planet' ? body.mass * (orbit?.projectileGravityScale ?? 1) : body.mass;
  }

  function createRound(settings, candidate) {
    const ships = [96, 904].map(x => ({ x, y: random(240, 320), r: 22 }));
    const side = Math.random() < 0.5 ? -1 : 1;
    if (settings.moving && settings.bodyCount > 3 && candidate?.bodies.length !== settings.bodyCount) {
      throw new Error('Для раунда нужна проверенная орбита с выбранным числом планет.');
    }
    const moving = settings.moving ? (candidate || OrbitaOrbits.create(settings)) : null;
    const bodies = moving ? moving.bodies.map(b => ({ ...b })) : stillPlanets(ships, side);
    if (moving && moving.orbit.id !== 'generated' && !bodies[0].family) protectNativeGeometry(bodies);
    sizeShips(ships, bodies);
    if (settings.holes) {
      const r = random(18, 24);
      // Reserve a corner outside the full planetary envelope, including the
      // hole's 2.5r halo and planet rings. The ships stay near mid-height.
      const left = Math.random() < .5;
      const x = left ? random(96, 110) : random(890, 904);
      const halo = 2.5 * r;
      const top = 82 + halo + random(0, 12);
      const bottom = height - 103 - halo - random(0, 12);
      let y = side < 0 ? top : bottom;
      const ship = ships[left ? 0 : 1];
      if (Math.hypot(x - ship.x, y - ship.y) < halo + ship.r + 6) y = side < 0 ? bottom : top;
      const strongestPlanet = Math.max(...bodies.map(planet => projectileMass(planet, moving?.orbit)));
      const hole = body('hole', x, y, r, 10 * strongestPlanet);
      hole.spin = Math.random() < .5 ? -1 : 1;
      hole.pulsePhase = random(0, Math.PI * 2);
      bodies.push(hole);
    }

    return {
      orbit: moving?.orbit || null,
      ships, bodies, totalMass: bodies.reduce((sum, body) => sum + body.mass, 0),
      escapeMass: bodies.reduce((sum, b) => sum + projectileMass(b, moving?.orbit) * (b.kind === 'hole' ? 1.45 : 1), 0),
      escapeChecksArmed: false, escapeNoticeUntil: null,
      // All planetary tracks fit inside this conservative gravity envelope.
      gravityReach: bodies.reduce((reach, b) => Math.max(reach, Math.hypot(b.x - width / 2, b.y - height / 2)), 420),
      settings: {
        ...settings, fragments: fragmentSetting(settings.fragments, 1),
        fragmentCount: fragmentSetting(settings.fragmentCount, 0)
      },
      turn: 0, turnNumber: 1, winner: null,
      phase: 'aim', lastEvent: null, paths: [], shots: [], impacts: [], time: 0, flightTime: 0,
      trailTime: 0, trailEnds: []
    };
  }

  function sizeShips(ships, planets) {
    // At the original scale the engine plume reaches 37.65 from the centre
    // of a ship with collision radius 22. Keep even the plume smaller than a planet.
    let radius = 22;
    for (const p of planets) {
      if (p.kind === 'planet') radius = Math.min(radius, .56 * p.r);
    }
    ships[0].r = ships[1].r = radius;
  }

  function launch(world, angle, power) {
    const ship = world.ships[world.turn];
    const dx = Math.cos(angle * radians);
    const dy = -Math.sin(angle * radians);
    const speed = 110 + power * 4.6;
    const muzzle = ship.r + Math.max(2.5, 5 * ship.r / 22);
    return {
      x: ship.x + dx * muzzle, y: ship.y + dy * muzzle,
      vx: speed * dx, vy: speed * dy, owner: world.turn, power, depth: 0, age: 0,
      mass: 1, branchSlots: maxFragmentBranches
    };
  }

  function addShot(world, shot) {
    if (world.probe) {
      world.shots.push(shot);
      return;
    }
    // In dense cascades, divide trail storage between the branches in each generation.
    const dense = shot.depth > 2 || world.settings.fragmentCount > 3;
    shot.path = {
      owner: shot.owner, power: shot.power, depth: shot.depth, turnNumber: world.turnNumber,
      maxPoints: dense ? Math.min(maxTrailPoints, 256 * shot.branchSlots) : maxTrailPoints,
      points: [{ x: shot.x, y: shot.y }]
    };
    world.paths.push(shot.path);
    world.shots.push(shot);
  }

  function fire(world, angle, power) {
    if (world.phase !== 'aim' || !Number.isFinite(angle) || !Number.isFinite(power)) return false;
    addShot(world, launch(world, angle, Math.max(1, Math.min(100, power))));
    world.flightTime = 0;
    world.escapeChecksArmed = false;
    world.escapeNoticeUntil = null;
    world.lastEvent = null;
    world.phase = 'flight';
    return true;
  }

  // Velocity Verlet for the built-in three-body configurations. The optional
  // black hole is a fixed map feature whose gravity acts on projectiles.
  function kickPlanets(planets, halfStep) {
    for (let i = 0; i < 2; i++) {
      const a = planets[i];
      for (let j = i + 1; j < 3; j++) {
        const b = planets[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        // A point-mass singularity is outside the rendered finite spheres.
        // The floor is reached only on a numerically degenerate native orbit.
        const d2 = Math.max(1, dx * dx + dy * dy);
        const scale = halfStep / (d2 * Math.sqrt(d2));
        a.vx += dx * scale * b.mass;
        a.vy += dy * scale * b.mass;
        b.vx -= dx * scale * a.mass;
        b.vy -= dy * scale * a.mass;
      }
    }
  }

  function protectNativeGeometry(planets, dt = 0, x0 = 0, x1 = 0, x2 = 0) {
    let separate = false;
    for (let i = 0; i < 2; i++) {
      const a = planets[i], fa = OrbitaOrbits.visualExtent(i, a);
      for (let j = i + 1; j < 3; j++) {
        const b = planets[j], fb = OrbitaOrbits.visualExtent(j, b);
        const d2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
        const envelope = fa * a.r + fb * b.r;
        if (d2 >= (envelope + .1) ** 2) continue;
        const d = Math.sqrt(d2);
        // A new closest approach can lower the permanent sizes once. The
        // spare margin prevents tiny changes every frame on the same pass.
        const floor = OrbitaOrbits.minRadius * (fa + fb);
        OrbitaOrbits.fitPair(planets, i, j, d);
        if (d < floor + .1) separate = true;
      }
    }
    if (!separate) return;

    // Below the five-unit floor there is no further size to give up. Solve
    // all three circular separation constraints on one display axis. The
    // untouched dynamical positions are restored before the next force step.
    const previous = [x0, x1, x2];
    const row = planets.slice(0, 3).map((p, i) => ({
      p, extent: p.r * OrbitaOrbits.visualExtent(i, p), lastX: previous[i]
    })).sort((a, b) => a.p.x - b.p.x);
    const gap = (a, b) => Math.sqrt(Math.max(0, (a.extent + b.extent + .2) ** 2 - (a.p.y - b.p.y) ** 2));
    const ab = gap(row[0], row[1]), ac = gap(row[0], row[2]), bc = gap(row[1], row[2]);
    const right = planets[0].centerX + 277;
    const maxC = right - row[2].p.r;
    const maxB = Math.min(right - row[1].p.r, maxC - bc);
    const maxA = Math.min(right - row[0].p.r, maxB - ab, maxC - ac);
    const shift = Math.max(0, ab - (row[1].p.x - row[0].p.x), ac - (row[2].p.x - row[0].p.x)) / 2;
    const ax = Math.min(maxA, Math.max(planets[0].centerX - 277 + row[0].p.r, row[0].p.x - shift));
    const bx = Math.min(maxB, Math.max(ax + ab, row[1].p.x));
    const cx = Math.max(ax + ac, bx + bc, row[2].p.x);
    const display = [ax, bx, cx];
    for (let i = 0; i < 3; i++) {
      const { p, lastX } = row[i];
      if (display[i] === p.x) continue;
      if (p.rawX === undefined) {
        p.rawX = p.x;
        p.rawVx = p.vx;
      }
      p.x = display[i];
      if (dt > 0) p.vx = (p.x - lastX) / dt;
    }
  }

  function moveNativePlanets(planets, dt) {
    const x0 = planets[0].x, x1 = planets[1].x, x2 = planets[2].x;
    OrbitaOrbits.restoreNative(planets);
    kickPlanets(planets, dt / 2);
    for (let i = 0; i < 3; i++) {
      planets[i].x += dt * planets[i].vx;
      planets[i].y += dt * planets[i].vy;
    }
    kickPlanets(planets, dt / 2);
    OrbitaOrbits.confineNative(planets);
    protectNativeGeometry(planets, dt, x0, x1, x2);
  }

  // The illuminated ring marks the outer edge of the tidal zone. Its radius
  // and the pull reach their maxima together, once every eight game seconds.
  function holeField(hole, time, settings) {
    const wave = settings.holePulse === false ? 0 : Math.sin(time * Math.PI / 4 + hole.pulsePhase);
    return { ringRadius: hole.r * (2.1 + .4 * wave), gravityFactor: 1 + .45 * wave };
  }

  function dynamicAim(settings) {
    return !!(settings.moving || (settings.holes && settings.holePulse !== false));
  }

  function animatesHole(settings) {
    return settings.holes && (settings.holeSpin !== false || settings.holePulse !== false);
  }

  function moveShot(shot, world, dt, time) {
    const settings = world.settings;
    for (const body of world.bodies) {
      const dx = body.x - shot.x;
      const dy = body.y - shot.y;
      const distance2 = Math.max(dx * dx + dy * dy, body.r * body.r);
      const distance = Math.sqrt(distance2);
      let gravity = projectileMass(body, world.orbit) / (distance2 * distance);
      if (body.kind === 'hole') {
        gravity *= holeField(body, time, settings).gravityFactor;
        if (settings.holeSpin !== false && distance < 4 * body.r) {
          const spin = body.spin * gravity * .8 * (1 - distance / (4 * body.r));
          shot.vx += dy * spin * dt;
          shot.vy -= dx * spin * dt;
        }
      }
      shot.vx += dx * gravity * dt;
      shot.vy += dy * gravity * dt;
    }
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    shot.age += dt;
  }

  // Fraction of a step at first contact, in the moving target's frame.
  function contact(x, y, shot, target, start) {
    const sx = x - start.x, sy = y - start.y;
    const dx = shot.x - target.x - sx, dy = shot.y - target.y - sy;
    const r = target.r + 2;
    const gap = sx * sx + sy * sy - r * r;
    if (gap <= 0) return 0;
    const along = sx * dx + sy * dy;
    if (along >= 0) return Infinity;
    const travel2 = dx * dx + dy * dy;
    const disc = along * along - travel2 * gap;
    if (disc < 0) return Infinity;
    const t = gap / (-along + Math.sqrt(disc));
    return t <= 1 ? t : Infinity;
  }

  function recordPoint(shot, end) {
    const path = shot.path;
    if (!path) return;
    // Unlimited bound flights can retrace an orbit indefinitely. Keep both ends and
    // thin old samples, leaving the newest arc at normal resolution.
    if (path.points.length >= (path.maxPoints ?? maxTrailPoints)) {
      path.points = path.points.filter((_, i) => i % 2 === 0 || i === path.points.length - 1);
    }
    const points = path.points;
    const last = points[points.length - 1];
    if (end || (last.x - shot.x) ** 2 + (last.y - shot.y) ** 2 >= 25) {
      points.push({ x: shot.x, y: shot.y });
    }
  }

  function addFragments(world, shot, autoCount, trajectory) {
    if (shot.depth >= world.settings.fragments) return;
    // Share the parent's slots among its children. A single remaining slot still
    // carries its own physical trajectory into subsequent generations.
    const slots = shot.branchSlots ?? maxFragmentBranches;
    const count = Math.min(slots, world.settings.fragmentCount || autoCount);
    const slotsPerChild = Math.floor(slots / count);
    const extraSlots = slots % count;
    for (let i = 0; i < count; i++) {
      const offset = count === 1 ? 0 : 2 * i / (count - 1) - 1;
      const child = {
        ...trajectory(offset), owner: shot.owner, power: shot.power, depth: shot.depth + 1, age: 0,
        mass: shot.mass / count, branchSlots: slotsPerChild + (i < extraSlots ? 1 : 0)
      };
      if (shot.throughCloud) child.throughCloud = true;
      if (shot.curvature !== undefined) child.curvature = shot.curvature;
      addShot(world, child);
    }
  }

  function fragment(world, shot, body, normal) {
    const tangentSpeed = -Math.sin(normal) * shot.vx + Math.cos(normal) * shot.vy;
    const tilt = Math.max(-0.28, Math.min(0.28, tangentSpeed / 900));
    const speed = Math.hypot(shot.vx - body.vx, shot.vy - body.vy);
    addFragments(world, shot, 3, offset => {
      const angle = normal + tilt + .94 * offset;
      const outgoing = Math.min(720, Math.max(95, speed * (.62 + .24 * Math.abs(offset))));
      return {
        x: body.x + Math.cos(normal) * (body.r + 4),
        y: body.y + Math.sin(normal) * (body.r + 4),
        vx: body.vx + Math.cos(angle) * outgoing, vy: body.vy + Math.sin(angle) * outgoing
      };
    });
  }

  // Split once at closest approach on a grazing pass. A shot headed into the
  // core still reaches it, and the children have to leave before a new pass.
  function tidalPass(shot, hole, x, y, vx, vy, time, dt, settings) {
    if (settings.holeTides === false || shot.depth >= settings.fragments) return Infinity;
    const dx = x - hole.x, dy = y - hole.y;
    if (shot.tideLocked) {
      if (dx * dx + dy * dy <= (2.6 * hole.r) ** 2) return Infinity;
      shot.tideLocked = false;
    }
    const inward = dx * vx + dy * vy;
    const outward = (shot.x - hole.x) * shot.vx + (shot.y - hole.y) * shot.vy;
    if (inward >= 0 || outward < 0) return Infinity;
    const t = -inward / (outward - inward);
    const distance = Math.hypot(dx + t * (shot.x - x), dy + t * (shot.y - y));
    const ring = holeField(hole, time + t * dt, settings).ringRadius;
    return distance > hole.r + 2 && distance <= ring ? t : Infinity;
  }

  function tidalFragments(world, shot, hole) {
    const d = Math.hypot(shot.x - hole.x, shot.y - hole.y);
    const nx = (shot.x - hole.x) / d, ny = (shot.y - hole.y) / d;
    const spread = .14 * Math.hypot(shot.vx, shot.vy);
    addFragments(world, shot, 2, side => ({
      x: shot.x + side * nx * hole.r * .19, y: shot.y + side * ny * hole.r * .19,
      vx: shot.vx + side * nx * spread, vy: shot.vy + side * ny * spread, tideLocked: true
    }));
  }

  function impact(world, shot, kind) {
    world.lastEvent = kind;
    world.impacts.push({ x: shot.x, y: shot.y, kind, time: world.time, owner: shot.owner });
  }

  function escaped(world, shot) {
    const dx = shot.x - width / 2, dy = shot.y - height / 2;
    const distance = Math.hypot(dx, dy);
    if (distance <= world.gravityReach) return false;
    const radialSpeed = (dx * shot.vx + dy * shot.vy) / distance;
    // Even all the source masses at maximum strength on the nearest rim
    // could not turn this outward radial motion around.
    return radialSpeed > 0 && radialSpeed ** 2 > 2 * world.escapeMass / (distance - world.gravityReach);
  }

  function updateEscapeGroup(world, departing, newlyConfirmed) {
    if (!departing.length) {
      world.escapeNoticeUntil = null;
      return;
    }
    // Extend the shared real-time notice before retiring anyone at its deadline.
    if (newlyConfirmed) {
      const now = world.trailTime;
      const remaining = Math.max(0, (world.escapeNoticeUntil ?? now) - now);
      world.escapeNoticeUntil = now + Math.min(10, remaining + 2 * newlyConfirmed);
    }
    const expired = world.trailTime >= world.escapeNoticeUntil;
    for (const shot of departing) recordPoint(shot, expired);
    if (expired) {
      world.shots = world.shots.filter(shot => shot.leavingSince == null);
      world.lastEvent = 'miss';
      world.escapeNoticeUntil = null;
    }
  }

  // Online aiming previews interpolate the server's next twelve 1/30 s positions.
  // This keeps the short guide available without rerunning the orbit search on either client.
  function advancePreview(world, dt) {
    world.previewElapsed += dt;
    const frames = world.aimMotion;
    const t = Math.min(world.previewElapsed * 30, frames.length - 1);
    const i = Math.min(Math.floor(t), frames.length - 2), fraction = t - i;
    const a = frames[i], b = frames[i + 1];
    for (let n = 0; n * 2 < a.length; n++) {
      const p = world.bodies[n], k = n * 2;
      const dx = b[k] - a[k], dy = b[k + 1] - a[k + 1];
      p.x = a[k] + fraction * dx;
      p.y = a[k + 1] + fraction * dy;
      p.vx = dx * 30;
      p.vy = dy * 30;
    }
  }

  function tick(world, dt) {
    const starts = world.settings.moving && world.phase === 'flight'
      ? world.bodies.map(({x, y}) => ({x, y})) : null;
    world.time += dt;
    if (world.settings.moving) {
      if (world.previewElapsed !== undefined) advancePreview(world, dt);
      else if (world.orbit?.id === 'generated') OrbitaMultiOrbits.advance(world.bodies, dt);
      else if (world.bodies[0].family) OrbitaOrbits.advanceCatalog(world.bodies, dt, world.catalogRecord);
      else {
        moveNativePlanets(world.bodies, dt);
        sizeShips(world.ships, world.bodies);
      }
    }
    if (world.phase !== 'flight') return;
    world.flightTime += dt;
    const timedOut = world.settings.flightLimit > 0 && world.flightTime >= world.settings.flightLimit;
    const flying = world.shots;
    world.shots = [];
    const departing = [];
    let newlyConfirmed = 0;
    for (const shot of flying) {
      const {x, y, vx, vy} = shot;
      moveShot(shot, world, dt, world.time - dt / 2);
      let first = Infinity, hitShip = -1, hitBody = -1, torn = false;
      for (const [i, ship] of world.ships.entries()) {
        const t = contact(x, y, shot, ship, ship);
        if (t < first) { first = t; hitShip = i; }
      }
      for (const [i, body] of world.bodies.entries()) {
        const t = contact(x, y, shot, body, starts ? starts[i] : body);
        if (t < first) { first = t; hitBody = i; hitShip = -1; torn = false; }
        if (body.kind === 'hole') {
          const pass = tidalPass(shot, body, x, y, vx, vy, world.time - dt, dt, world.settings);
          if (pass < first) { first = pass; hitBody = i; hitShip = -1; torn = true; }
        }
      }
      if (world.probe) observeFlight(world, shot, x, y, vx, vy, dt, Math.min(1, first), torn, hitShip);
      if (Number.isFinite(first)) {
        shot.x = x + first * (shot.x - x);
        shot.y = y + first * (shot.y - y);
        recordPoint(shot, true);
        if (hitShip !== -1) {
          impact(world, shot, 'ship');
          world.winner = 1 - hitShip;
          world.phase = 'won';
          world.shots = [];
          world.escapeNoticeUntil = null;
          return;
        }
        const body = world.bodies[hitBody];
        if (torn) {
          impact(world, shot, 'tide');
          tidalFragments(world, shot, body);
          continue;
        }
        impact(world, shot, body.kind);
        if (body.kind === 'planet') {
          const start = starts ? starts[hitBody] : body;
          const cx = start.x + first * (body.x - start.x);
          const cy = start.y + first * (body.y - start.y);
          fragment(world, shot, body, Math.atan2(shot.y - cy, shot.x - cx));
        }
        continue;
      }
      // A proven escape this far outside both ships and every gravity source
      // cannot contribute to the result of a simulated aiming attempt.
      if (world.probe && (Math.abs(shot.x - width / 2) > width || Math.abs(shot.y - height / 2) > width) &&
          escaped(world, shot)) continue;
      if (shot.leavingSince == null) {
        if (timedOut) {
          recordPoint(shot, true);
          world.lastEvent = 'timeout';
          continue;
        }
        if (world.escapeChecksArmed && escaped(world, shot)) {
          shot.leavingSince = world.trailTime;
          newlyConfirmed++;
        }
      }
      if (shot.leavingSince != null) departing.push(shot);
      else recordPoint(shot, false);
      world.shots.push(shot);
    }
    updateEscapeGroup(world, departing, newlyConfirmed);
    if (!world.shots.length) {
      if (!world.lastEvent) world.lastEvent = 'miss';
      world.turn = 1 - world.turn;
      world.turnNumber++;
      world.phase = 'aim';
    }
  }

  function encounterStep(world, dt) {
    // Resolve tight turns and grazing tidal passes at the local gravitational timescale.
    for (const shot of world.shots) {
      for (const body of world.bodies) {
        // A fast projectile or a fast catalogue planet can cross the near
        // zone within one outer step. Refine before the projected encounter.
        const x = shot.x - body.x, y = shot.y - body.y;
        const vx = shot.vx - body.vx, vy = shot.vy - body.vy;
        const speed2 = vx * vx + vy * vy;
        const t = speed2 ? Math.max(0, Math.min(dt, -(x * vx + y * vy) / speed2)) : 0;
        const d2 = (x + vx * t) ** 2 + (y + vy * t) ** 2;
        if (d2 > (4 * body.r) ** 2) continue;
        const d = Math.max(body.r + 2, Math.sqrt(d2));
        const mass = projectileMass(body, world.orbit) * (body.kind === 'hole' && world.settings.holePulse !== false ? 1.45 : 1);
        dt = Math.min(dt, .06 * Math.sqrt(d ** 3 / mass), .25 * d / Math.max(1, Math.sqrt(speed2)));
      }
    }
    return dt;
  }

  function step(world, dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (world.phase === 'won' || (world.phase === 'aim' && !world.settings.moving && !animatesHole(world.settings))) return;
    const firingTurn = world.phase === 'flight' ? world.turnNumber : null;
    const count = Math.ceil(dt / maxStep);
    for (let i = 0; i < count && world.phase !== 'won'; i++) {
      let remaining = dt / count;
      while (remaining > 1e-12 && world.phase !== 'won') {
        const h = encounterStep(world, remaining);
        tick(world, h);
        remaining -= h;
      }
    }
    if (firingTurn !== null && world.phase !== 'flight') {
      // One timestamp for the original shot and every descendant. The UI supplies
      // active real time separately from the accelerated physics clock.
      (world.trailEnds ??= [])[firingTurn - 1] = world.trailTime ?? 0;
    }
  }

  // Only the worker's disposable model records closest approaches. Use the
  // swept segment up to its first collision, exactly as the real shot does.
  function observeFlight(world, shot, x, y, vx, vy, dt, end, torn, hitShip) {
    const probe = world.probe;
    const dx = shot.x - x, dy = shot.y - y, length2 = dx * dx + dy * dy;
    const startTime = world.flightTime - dt;
    let from = 0;
    if (probe.mode === 'tidal' && !shot.throughCloud) {
      const hole = probe.hole;
      const t = length2 ? Math.max(0, Math.min(end, ((hole.x - x) * dx + (hole.y - y) * dy) / length2)) : 0;
      const field = holeField(hole, world.time - dt + t * dt, world.settings);
      const distance = Math.hypot(x + t * dx - hole.x, y + t * dy - hole.y);
      probe.cloudDistance = Math.min(probe.cloudDistance, Math.max(0, distance - field.ringRadius));
      if (!torn && distance > field.ringRadius) return;
      shot.throughCloud = true;
      from = t;
    }
    if (probe.mode === 'long') {
      if (startTime + end * dt <= probe.minimumTime) return;
      from = Math.max(0, (probe.minimumTime - startTime) / dt);
    }
    const target = world.ships[1 - world.turn];
    const tx = target.x - x, ty = target.y - y;
    const closest = length2 ? Math.max(from, Math.min(end, (tx * dx + ty * dy) / length2)) : from;
    const ex = tx - closest * dx, ey = ty - closest * dy;
    const distance2 = ex * ex + ey * ey;
    if (probe.mode === 'complex') {
      // Accumulate changes within each branch. A split inherits the parent's
      // turns but the new fragment's launch angle adds no gravitational bend.
      const turn = Math.atan2(Math.abs(vx * shot.vy - vy * shot.vx), vx * shot.vx + vy * shot.vy);
      const previous = shot.curvature ?? 0;
      shot.curvature = previous + end * turn;
      if (hitShip === 1 - world.turn) probe.curvature = shot.curvature;
      else if (distance2 < probe.distance2) probe.curvature = previous + closest * turn;
    }
    probe.distance2 = Math.min(probe.distance2, distance2);
    if (hitShip === 1 - world.turn) {
      probe.hit = true;
      probe.tidal = !!shot.throughCloud;
      probe.time = startTime + end * dt;
    }
  }

  function checkAim(world, angle, power, mode, horizon = 180, accuracy = 'exact', deadline = Infinity) {
    const probe = {mode, minimumTime: world.aimSeconds ?? 60, hit: false, time: 0, distance2: Infinity, tidal: false, cloudDistance: Infinity};
    const result = () => {
      const value = {hit: probe.hit, time: probe.time, distance: Math.sqrt(probe.distance2),
        tidal: probe.tidal, cloudDistance: probe.cloudDistance};
      if (mode === 'complex') value.curvature = probe.curvature ?? 0;
      return value;
    };
    if (!Number.isFinite(angle) || !(power >= 1 && power <= 100) ||
        !Number.isFinite(horizon) || horizon <= 0) return result();
    const limit = Math.min(horizon, world.settings.flightLimit || Infinity);
    if (mode === 'long' && limit <= probe.minimumTime) return result();
    if (mode === 'tidal') {
      probe.hole = world.bodies.find(body => body.kind === 'hole');
      if (!probe.hole) return result();
    }
    if (mode === 'opposite') {
      const from = world.ships[world.turn], to = world.ships[1 - world.turn];
      const heading = Math.atan2(from.y - to.y, to.x - from.x);
      if (Math.cos(angle * radians - heading) > -Math.SQRT1_2 + 1e-12) return result();
    }
    // Every trial starts at the same launch phase. Native orbits can also
    // resize the ships when planets approach, so keep both sets of bodies private.
    const model = {...world, phase: 'aim', shots: [], paths: [], impacts: [], trailEnds: [], probe,
      bodies: world.settings.moving ? world.bodies.map(b => ({...b})) : world.bodies,
      ships: world.settings.moving ? world.ships.map(s => ({...s})) : world.ships};
    fire(model, angle, power);
    if (accuracy === 'scout') {
      // Distant, slow arcs account for most of a long shot's flight. Only
      // screening may take larger steps there; a selected shot is replayed
      // with the normal integrator before its settings reach the player.
      for (let i = 0; model.phase === 'flight' && model.flightTime < limit; i++) {
        if (i % 128 === 0 && performance.now() >= deadline) break;
        let span = Math.min(1, limit - model.flightTime);
        for (const shot of model.shots) {
          const radius = Math.max(Math.abs(shot.x - width / 2), Math.abs(shot.y - height / 2));
          const margin = Math.max(0, radius - 650);
          span = Math.min(span, maxStep + margin / Math.max(2400, 8 * Math.hypot(shot.vx, shot.vy)));
        }
        if (span < 1e-10) break;
        tick(model, encounterStep(model, span));
      }
    } else {
      const ticks = Math.ceil(limit / maxStep);
      for (let i = 0; i < ticks && model.phase === 'flight'; i++) {
        if (i % 128 === 0 && performance.now() >= deadline) break;
        step(model, maxStep);
      }
    }
    if (!probe.hit) probe.time = model.flightTime;
    else if (probe.time > limit) probe.hit = false;
    return result();
  }

  function preview(world, angle, power) {
    // Use the same adaptive flight and swept contacts as a real shot. A preview
    // owns all mutable state, including the native geometry and its ship sizes.
    const model = {
      ...world, phase: 'aim', shots: [], paths: [], impacts: [], trailEnds: [],
      bodies: world.settings.moving ? world.bodies.map(b => ({ ...b })) : world.bodies,
      ships: world.ships.map(ship => ({ ...ship }))
    };
    if (world.aimMotion) model.previewElapsed = 0;
    if (!fire(model, angle, power)) return [];
    const shot = model.shots[0];
    const points = [{ x: shot.x, y: shot.y }];
    for (let i = 0; i < 12; i++) {
      step(model, 1 / 30);
      points.push({ x: shot.x, y: shot.y });
      if (!model.shots.includes(shot)) break;
    }
    return points;
  }

  globalThis.OrbitaPhysics = { createRound, fire, step, preview, dynamicAim, checkAim, holeField, animatesHole, minZoom, maxFragmentBranches };
})();
