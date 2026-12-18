(() => {
  'use strict';

  const random = (min, max) => min + Math.random() * (max - min);
  const angle = () => random(0, Math.PI * 2);

  const minRadius = 5;
  // In 1,024 random three-planet rounds at ×1 the median planet travelled
  // 130 world units/s, and the slowest travelled 74 (medians across rounds).
  const minPlanetSpeed = 75, minGroupSpeed = 130;
  const minCatalogueStartSpeed = 8;
  const clearanceFraction = .93;
  const maxTrackExtent = 260;
  const pairs = [[0, 1], [0, 2], [1, 2]];

  function visualExtent(i, body) {
    if (body?.compact) return 1.02;
    return i === 0 ? 1.72 : 1.45;
  }

  function planet(mass, r) {
    return { kind: 'planet', x: 0, y: 0, vx: 0, vy: 0, mass, r };
  }

  function fitPair(bodies, i, j, distance) {
    const a = bodies[i], b = bodies[j];
    const ea = visualExtent(i, a), eb = visualExtent(j, b);
    const budget = clearanceFraction * distance;
    if (ea * a.r + eb * b.r <= budget) return;
    // Allocate only the radius above the floor. Shrinking a later pair cannot
    // invalidate a certified separation for an earlier pair.
    const extra = ea * (a.r - minRadius) + eb * (b.r - minRadius);
    if (extra <= 0) return;
    const fraction = Math.max(0, (budget - minRadius * (ea + eb)) / extra);
    a.r = minRadius + (a.r - minRadius) * fraction;
    b.r = minRadius + (b.r - minRadius) * fraction;
  }

  // A relative Kepler orbit at true anomaly f, with semimajor axis a.
  function kepler(mass, a, e, f, periapsis, direction) {
    const p = a * (1 - e * e);
    const r = p / (1 + e * Math.cos(f));
    const theta = periapsis + f;
    const c = Math.cos(theta), s = Math.sin(theta);
    const speed = direction * Math.sqrt(mass / p);
    const radial = speed * e * Math.sin(f), transverse = speed * (1 + e * Math.cos(f));
    return { x: r * c, y: r * s, vx: radial * c - transverse * s, vy: radial * s + transverse * c };
  }

  // Give the two bodies their shares of a relative position and velocity
  // while preserving both the centre of mass and its momentum.
  function pair(a, b, relative, center) {
    const total = a.mass + b.mass;
    for (const [item, fraction] of [[a, -b.mass / total], [b, a.mass / total]]) {
      for (const k of ['x', 'y', 'vx', 'vy']) item[k] = center[k] + fraction * relative[k];
    }
  }

  function recenter(bodies, center) {
    const total = bodies.reduce((sum, b) => sum + b.mass, 0);
    for (const k of ['x', 'y', 'vx', 'vy']) {
      const mean = bodies.reduce((sum, b) => sum + b.mass * b[k], 0) / total;
      for (const b of bodies) b[k] += center[k] - mean;
    }
    return bodies;
  }

  function triangle({ total, center, direction }, eccentric) {
    const m1 = total * (eccentric ? random(.004, .006) : random(.017, .023));
    const m2 = total * (eccentric ? random(.001, .002) : random(.006, .010));
    const planets = [planet(m1, random(32, 35)), planet(total - m1 - m2, random(42, 52)), planet(m2, random(30, 32))];
    const e = eccentric ? random(.23, .36) : 0;
    const a = eccentric ? random(141, 154) : random(146, 193);
    const f = angle(), periapsis = angle();
    Object.assign(planets[0], kepler(total, a, e, f, periapsis, direction));
    Object.assign(planets[2], kepler(total, a, e, f, periapsis + Math.PI / 3, direction));
    for (const [i, j] of pairs) fitPair(planets, i, j, a * (1 - e));
    return recenter(planets, center);
  }

  function hierarchy({ total, center, direction }, kind) {
    const nested = kind === 'moon';
    const eccentric = kind === 'binary-ellipse';
    const companion = planet(total * (nested ? random(.005, .009) : random(.15, .19)), 30);
    const outerShare = nested ? random(.506, .514) : (eccentric ? random(.40, .42) : random(.24, .28));
    const far = planet(total * outerShare, nested ? 39 : (eccentric ? 36 : 33));
    const primary = planet(total - companion.mass - far.mass, 32);
    const binary = { mass: companion.mass + primary.mass };
    const outerAxis = nested ? random(286, 290) : (eccentric ? random(353, 357) : random(285, 293));
    const innerAxis = nested ? random(78, 80) : (eccentric ? random(83, 85) : random(69, 72));
    const outerE = eccentric ? random(.02, .035) : 0;
    const innerE = eccentric ? random(.13, .16) : 0;
    pair(binary, far, kepler(total, outerAxis, outerE, angle(), angle(), direction), center);
    const innerDirection = kind === 'binary-pro' ? direction : -direction;
    pair(primary, companion, kepler(binary.mass, innerAxis, innerE, angle(), angle(), innerDirection), binary);
    const planets = [companion, primary, far];
    fitPair(planets, 0, 1, innerAxis * (1 - innerE));
    return planets;
  }

  function satellites({ total, center, direction }, kind) {
    const spaced = kind === 'concentric';
    const horse = kind === 'horseshoe';
    const m1 = total * (spaced ? random(.004, .007) : (horse ? .00036 : .0009));
    const m2 = total * (spaced ? random(.001, .003) : (horse ? .00016 : .00035));
    const planets = [planet(m1, horse ? 30 : 32), planet(total - m1 - m2, 39), planet(m2, 30)];
    const a = random(162, 180), phase = angle();
    const separation = spaced ? angle() : (horse ? Math.PI : random(.56, .65));
    Object.assign(planets[0], kepler(total - m2, spaced ? a * .55 : a, 0, 0, phase, direction));
    Object.assign(planets[2], kepler(total - m1, a * (horse ? 1.011 : 1), 0, 0, phase + separation, direction));
    if (spaced) {
      fitPair(planets, 0, 1, a * .55);
      fitPair(planets, 0, 2, a * .45);
    } else if (!horse) {
      fitPair(planets, 0, 2, 2 * a * Math.sin(separation / 2));
    }
    return recenter(planets, center);
  }

  function figureEight({ total, center, direction }) {
    // A differential continuation of the Chenciner–Montgomery figure eight
    // to masses (0.99998, 1, 1.00002). Period 6.3177229033 with G=1.
    const masses = [.99998, 1, 1.00002];
    const positions = [0, 2, .9979953666197677];
    const velocities = [[0, 0], [-.0031545031543153195, -.0021498740048524908], [-1.037495326855305, -1.6017365789396083]];
    const length = random(168, 204), speed = direction * Math.sqrt(total / (3 * length));
    const theta = random(-.36, .36) + (Math.random() < .5 ? 0 : Math.PI);
    const c = Math.cos(theta), s = Math.sin(theta);
    const planets = masses.map((m, i) => {
      const b = planet(total * m / 3, 30);
      b.x = length * positions[i] * c;
      b.y = length * positions[i] * s;
      b.vx = speed * (velocities[i][0] * c - velocities[i][1] * s);
      b.vy = speed * (velocities[i][0] * s + velocities[i][1] * c);
      return b;
    });
    return recenter(planets, center);
  }

  const generators = [
    ['triangle', 'Треугольник Лагранжа', env => triangle(env, false)],
    ['triangle-ellipse', 'Треугольник на эллипсах', env => triangle(env, true)],
    ['binary-retro', 'Двойная со встречным спутником', env => hierarchy(env, 'binary-retro')],
    ['binary-pro', 'Двойная с попутным спутником', env => hierarchy(env, 'binary-pro')],
    ['binary-ellipse', 'Вытянутая двойная', env => hierarchy(env, 'binary-ellipse')],
    ['moon', 'Спутник со своей луной', env => hierarchy(env, 'moon')],
    ['concentric', 'Спутники на разных орбитах', env => satellites(env, 'concentric')],
    ['tadpole', 'Орбита-головастик', env => satellites(env, 'tadpole')],
    ['horseshoe', 'Орбита-подкова', env => satellites(env, 'horseshoe')],
    ['eight', 'Восьмёрка', figureEight]
  ];
  const options = generators.map(([id, name]) => ({ id, name }));

  const catalog = globalThis.OrbitaCatalog;
  const catalogNames = {
    li: 'Петли Ли — Ли — Ляо', bhh1: 'Орбиты Брука — I', bhh2: 'Орбиты Брука — II',
    broucke: 'Семейство Брука', henon: 'Семейство Энона'
  };
  const groups = Object.entries(catalog?.families || {});
  groups.sort(([a], [b]) => a.startsWith('sat') && b.startsWith('sat') ? Number(a.slice(3)) - Number(b.slice(3)) : 0);
  for (const [id, count] of groups) {
    const name = catalogNames[id] || 'Спутниковые петли · ' + id.slice(3);
    options.push({ id, name, count });
  }

  // Project the four controls of the relative position onto the direction
  // of the nearer endpoint. The whole Bézier arc lies inside their hull,
  // so their smallest projection bounds its distance from the origin below.
  function arcClearance(x0, y0, x1, y1, x2, y2, x3, y3, best, depth = 0) {
    const d0 = Math.hypot(x0, y0), d3 = Math.hypot(x3, y3);
    const end = Math.min(d0, d3);
    if (!end) return 0;
    const nx = (d0 < d3 ? x0 : x3) / end, ny = (d0 < d3 ? y0 : y3) / end;
    const projection = Math.min(x0 * nx + y0 * ny, x1 * nx + y1 * ny, x2 * nx + y2 * ny, x3 * nx + y3 * ny);
    const slack = 64 * Number.EPSILON * (d0 + d3 + Math.abs(x1) + Math.abs(y1) + Math.abs(x2) + Math.abs(y2));
    const lower = Math.max(0, projection - slack);
    if (lower >= best || lower >= .999 * end || depth >= 22) return lower;
    // A long turn can cross a projection plane without crossing the origin.
    // De Casteljau subdivision tightens the bound, including on the closing arc.
    const ax = (x0 + x1) / 2, ay = (y0 + y1) / 2;
    const bx = (x1 + x2) / 2, by = (y1 + y2) / 2;
    const cx = (x2 + x3) / 2, cy = (y2 + y3) / 2;
    const dx = (ax + bx) / 2, dy = (ay + by) / 2;
    const ex = (bx + cx) / 2, ey = (by + cy) / 2;
    const mx = (dx + ex) / 2, my = (dy + ey) / 2;
    const left = arcClearance(x0, y0, ax, ay, dx, dy, mx, my, best, depth + 1);
    return Math.min(left, arcClearance(mx, my, ex, ey, cx, cy, x3, y3, Math.min(best, left), depth + 1));
  }

  const tracks = new Map();
  // Sample one measured period in catalogue units (G=1), refining close encounters.
  // Reusing that period and its published rotation keeps later revolutions bounded.
  function periodicTrack(family, index, record) {
    const key = family + '/' + index;
    if (tracks.has(key)) return tracks.get(key);
    record ??= catalog.get(family, index - 1);
    const { masses, positions, velocities, period, rotation } = record;
    const state = new Float64Array(12);
    const total = masses.reduce((sum, m) => sum + m, 0);
    for (let i = 0; i < 3; i++) state.set([...positions[i], ...velocities[i]], 4 * i);
    for (let j = 0; j < 4; j++) {
      const mean = (masses[0] * state[j] + masses[1] * state[j + 4] + masses[2] * state[j + 8]) / total;
      for (let i = 0; i < 3; i++) state[i * 4 + j] -= mean;
    }
    const samples = [state.slice()], times = [0];
    const slopes = Array.from({ length: 4 }, () => new Float64Array(12));
    const temp = new Float64Array(12);

    function derivative(y, slope) {
      for (let b = 0; b < 12; b += 4) {
        slope[b] = y[b + 2];
        slope[b + 1] = y[b + 3];
        slope[b + 2] = slope[b + 3] = 0;
      }
      for (let i = 0; i < 2; i++) {
        for (let j = i + 1; j < 3; j++) {
          const a = i * 4, b = j * 4;
          const dx = y[b] - y[a], dy = y[b + 1] - y[a + 1];
          const d2 = dx * dx + dy * dy;
          const inv = 1 / (d2 * Math.sqrt(d2));
          slope[a + 2] += masses[j] * dx * inv;
          slope[a + 3] += masses[j] * dy * inv;
          slope[b + 2] -= masses[i] * dx * inv;
          slope[b + 3] -= masses[i] * dy * inv;
        }
      }
    }

    function integrate(dt) {
      derivative(state, slopes[0]);
      for (let stage = 1; stage < 4; stage++) {
        const h = stage === 3 ? dt : dt / 2;
        for (let k = 0; k < 12; k++) temp[k] = state[k] + h * slopes[stage - 1][k];
        derivative(temp, slopes[stage]);
      }
      for (let k = 0; k < 12; k++) {
        state[k] += dt / 6 * (slopes[0][k] + 2 * slopes[1][k] + 2 * slopes[2][k] + slopes[3][k]);
      }
    }

    let t = 0;
    while (t < period) {
      let span = period / 360;
      for (let i = 0; i < 2; i++) {
        for (let j = i + 1; j < 3; j++) {
          const dx = state[4 * i] - state[4 * j], dy = state[4 * i + 1] - state[4 * j + 1];
          const d2 = dx * dx + dy * dy;
          span = Math.min(span, .037 * Math.sqrt(d2 * Math.sqrt(d2) / (masses[i] + masses[j])));
        }
      }
      // Avoid a vanishingly short final interval next to the periodic anchor.
      if (period - t < 1.4 * span) span = period - t;
      for (let k = 0; k < 5; k++) integrate(span / 5);
      t += span;
      times.push(t);
      samples.push(state.slice());
    }
    // Use the exact return condition for the final interpolation knot.
    const last = samples[samples.length - 1], first = samples[0];
    for (let k = 0; k < 12; k += 2) {
      last[k] = first[k] * Math.cos(rotation) - first[k + 1] * Math.sin(rotation);
      last[k + 1] = first[k] * Math.sin(rotation) + first[k + 1] * Math.cos(rotation);
    }
    // A cubic arc lies inside the hull of its four Bézier control points.
    // Bound the actual interpolated path, including extrema between samples;
    // rotating a subsequent period preserves this distance from the centre.
    const extents2 = [0, 0, 0];
    const clearances = [Infinity, Infinity, Infinity];
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1], b = samples[i], third = (times[i] - times[i - 1]) / 3;
      for (let k = 0; k < 12; k += 4) {
        extents2[k / 4] = Math.max(extents2[k / 4], a[k] ** 2 + a[k + 1] ** 2, b[k] ** 2 + b[k + 1] ** 2,
          (a[k] + third * a[k + 2]) ** 2 + (a[k + 1] + third * a[k + 3]) ** 2,
          (b[k] - third * b[k + 2]) ** 2 + (b[k + 1] - third * b[k + 3]) ** 2);
      }
      for (let n = 0; n < pairs.length; n++) {
        const [first, second] = pairs[n];
        const k = 4 * first, l = 4 * second;
        const x0 = a[k] - a[l], y0 = a[k + 1] - a[l + 1];
        const x3 = b[k] - b[l], y3 = b[k + 1] - b[l + 1];
        const x1 = x0 + third * (a[k + 2] - a[l + 2]), y1 = y0 + third * (a[k + 3] - a[l + 3]);
        const x2 = x3 - third * (b[k + 2] - b[l + 2]), y2 = y3 - third * (b[k + 3] - b[l + 3]);
        clearances[n] = Math.min(clearances[n], arcClearance(x0, y0, x1, y1, x2, y2, x3, y3, clearances[n]));
      }
    }
    const extents = extents2.map(Math.sqrt);
    const track = { ...record, extent: Math.max(...extents), extents, pairDistances: clearances, times, samples };
    // Keep the active map and its predecessor without retaining every game played.
    if (tracks.size >= 2) tracks.delete(tracks.keys().next().value);
    tracks.set(key, track);
    return track;
  }

  function advanceCatalog(bodies, dt, record) {
    const map = bodies[0];
    // Keep the active map's period even when other rooms evict it from the small lookup cache.
    if (!map.catalogTrack) Object.defineProperty(map, 'catalogTrack', {value: periodicTrack(map.family, map.recordIndex, record)});
    const track = map.catalogTrack;
    map.orbitTime += dt / map.timeUnit;
    const cycle = Math.floor(map.orbitTime / track.period);
    const t = map.orbitTime - cycle * track.period;
    const times = track.times;
    let low = 0, high = times.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >>> 1;
      if (times[mid] <= t) low = mid;
      else high = mid;
    }
    const h = times[high] - times[low], u = (t - times[low]) / h;
    const phase = map.orientation + cycle * track.rotation;
    const cos = Math.cos(phase), sin = Math.sin(phase);
    const a = track.samples[low], b = track.samples[high];
    for (let i = 0; i < 3; i++) {
      const p = bodies[i];
      const k = 4 * i, speed = map.lengthUnit / map.timeUnit;
      // Cubic Hermite interpolation in each coordinate; velocities are its derivative.
      const dx = b[k] - a[k], dy = b[k + 1] - a[k + 1];
      const ax = 3 * dx - h * (2 * a[k + 2] + b[k + 2]);
      const ay = 3 * dy - h * (2 * a[k + 3] + b[k + 3]);
      const bx = h * (a[k + 2] + b[k + 2]) - 2 * dx;
      const by = h * (a[k + 3] + b[k + 3]) - 2 * dy;
      const x = a[k] + u * (h * a[k + 2] + u * (ax + u * bx));
      const y = a[k + 1] + u * (h * a[k + 3] + u * (ay + u * by));
      const vx = a[k + 2] + u * (2 * ax + 3 * u * bx) / h;
      const vy = a[k + 3] + u * (2 * ay + 3 * u * by) / h;
      p.x = map.centerX + map.lengthUnit * (cos * x - sin * y);
      p.y = map.centerY + map.lengthUnit * (sin * x + cos * y);
      p.vx = speed * (cos * vx - sin * vy);
      p.vy = speed * (sin * vx + cos * vy);
    }
  }

  function requiredScale(track, compact) {
    let required = 0;
    for (let n = 0; n < pairs.length; n++) {
      const [i, j] = pairs[n];
      const envelopes = compact ? 2.04 : visualExtent(i) + visualExtent(j);
      required = Math.max(required, minRadius * envelopes / (clearanceFraction * track.pairDistances[n]));
    }
    return required;
  }

  function fitsCatalog(record) {
    return requiredScale(record, true) * record.extent <= maxTrackExtent;
  }

  function tooTight(choice, index) {
    const description = choice.name + (index ? ' · № ' + index : '');
    const error = new RangeError(description + ': планеты не помещаются на этой орбите без пересечения.');
    error.code = 'ORBIT_TOO_TIGHT';
    return error;
  }

  function catalogPlanets(env, family, index) {
    const track = periodicTrack(family, index);
    if (!fitsCatalog(track)) throw tooTight(options.find(o => o.id === family), index);
    const maxScale = maxTrackExtent / track.extent;
    const decoratedScale = requiredScale(track, false);
    const compact = decoratedScale > maxScale;
    const minimum = compact ? requiredScale(track, true) : decoratedScale;
    const lengthUnit = Math.min(maxScale, Math.max(random(180, 199) / track.extent, minimum));
    const total = track.masses.reduce((sum, m) => sum + m, 0);
    const bodies = track.masses.map((m, i) => {
      const b = planet(env.total * m / total, 30 + 15 * Math.cbrt(m / total));
      b.compact = compact;
      // The full visible disc fits inside the centre's 270-unit map envelope.
      b.r = Math.min(b.r, (270 - lengthUnit * track.extents[i]) / visualExtent(i, b));
      return b;
    });
    pairs.forEach(([i, j], n) => fitPair(bodies, i, j, lengthUnit * track.pairDistances[n]));
    Object.assign(bodies[0], {
      family, recordIndex: index, centerX: env.center.x, centerY: env.center.y,
      lengthUnit, timeUnit: Math.sqrt(lengthUnit ** 3 * total / env.total),
      orientation: angle(), orbitTime: random(0, track.period)
    });
    advanceCatalog(bodies, 0);
    if (bodies.filter(p => Math.hypot(p.vx, p.vy) >= minCatalogueStartSpeed).length < 2) {
      // At their published phase every shipped record has at least two moving
      // planets even at maximum length scale and minimum total mass.
      bodies[0].orbitTime = 0;
      advanceCatalog(bodies, 0);
    }
    return bodies;
  }

  // Each geometry has a chance to appear. The many winding numbers in the
  // satellite catalogue share one draw, then a second draw chooses its winding.
  const satelliteFamilies = options.filter(option => option.id.startsWith('sat'));
  const randomGroups = options.filter(option => !option.id.startsWith('sat')).map(option => [option]);
  if (satelliteFamilies.length) randomGroups.push(satelliteFamilies);

  function choose(settings) {
    const selected = options.find(option => option.id === settings.orbit);
    if (selected) return selected;
    const group = randomGroups[Math.floor(Math.random() * randomGroups.length)];
    return group[Math.floor(Math.random() * group.length)];
  }

  function availableFittingIndex(choice, preferred) {
    const available = catalog.available(choice.id);
    const offset = Math.floor(Math.random() * available.length);
    // Catalogue metadata is a quick screen; the cubic certificate is authoritative.
    function fits(row) {
      return fitsCatalog(catalog.get(choice.id, row)) && fitsCatalog(periodicTrack(choice.id, row + 1));
    }
    if (preferred && available.includes(preferred - 1) && fits(preferred - 1)) return preferred;
    for (let i = 0; i < available.length; i++) {
      const row = available[(offset + i) % available.length];
      if (row + 1 !== preferred && fits(row)) return row + 1;
    }
    return 0;
  }

  async function prepare(settings) {
    const choice = choose(settings);
    let index = 0;
    if (choice.count) {
      const exact = settings.orbit === choice.id && Number.isInteger(settings.orbitIndex) &&
        settings.orbitIndex > 0 && settings.orbitIndex <= choice.count;
      index = exact ? settings.orbitIndex : 1 + Math.floor(Math.random() * choice.count);
      if (exact) {
        await catalog.load(choice.id, index - 1);
        if (!fitsCatalog(periodicTrack(choice.id, index))) throw tooTight(choice, index);
      } else {
        // At most one chunk is fetched for a random selection. Local records
        // include examples from across the family for a first/offline round.
        try { await catalog.load(choice.id, index - 1); }
        catch { /* Search previously loaded and bundled records. */ }
        const selected = availableFittingIndex(choice, index);
        if (!selected) {
          if (settings.orbit === choice.id) throw tooTight(choice);
          const [id] = generators[Math.floor(Math.random() * generators.length)];
          return { ...settings, orbit: id, orbitIndex: 0 };
        }
        index = selected;
      }
    }
    return { ...settings, orbit: choice.id, orbitIndex: index };
  }

  // Native integrations keep their unmodified Newtonian coordinates. A smooth
  // display transform at the outermost edge keeps a very long integration from
  // entering the corner reserved for the black hole, without reflecting a body.
  // The derivative gives the displayed surface speed used by hits and fragments.
  function confineAxis(b, position, velocity, rawPosition, rawVelocity, center, bound) {
    const offset = b[position] - center;
    const excess = Math.abs(offset) - (bound - 12);
    if (excess <= 0) return;
    b[rawPosition] = b[position];
    b[rawVelocity] = b[velocity];
    const ratio = 12 / (12 + excess);
    b[position] = center + Math.sign(offset) * (bound - 12 * ratio);
    b[velocity] *= ratio * ratio;
  }

  function restoreNative(bodies) {
    for (let i = 0; i < 3; i++) {
      const b = bodies[i];
      if (b.rawX !== undefined) {
        b.x = b.rawX;
        b.vx = b.rawVx;
        b.rawX = undefined;
      }
      if (b.rawY !== undefined) {
        b.y = b.rawY;
        b.vy = b.rawVy;
        b.rawY = undefined;
      }
    }
  }

  function confineNative(bodies) {
    const { centerX, centerY } = bodies[0];
    const verticalLimit = Math.min(centerY, 560 - centerY) - 8;
    for (let i = 0; i < 3; i++) {
      const b = bodies[i];
      confineAxis(b, 'x', 'vx', 'rawX', 'rawVx', centerX, 277 - b.r);
      confineAxis(b, 'y', 'vy', 'rawY', 'rawVy', centerY, verticalLimit - b.r);
    }
  }

  function create(settings) {
    let choice = choose(settings);
    const env = {
      total: random(7.3e6, 9.1e6), direction: Math.random() < .5 ? 1 : -1,
      center: { x: random(482, 518), y: random(277, 283), vx: 0, vy: 0 }
    };
    if (choice.count) {
      const index = settings.orbitIndex || availableFittingIndex(choice);
      if (index) {
        return { orbit: { id: choice.id, name: choice.name, index }, bodies: catalogPlanets(env, choice.id, index) };
      }
      if (choice.id === settings.orbit) throw tooTight(choice);
      choice = options[Math.floor(Math.random() * generators.length)];
    }
    const generator = generators.find(([id]) => id === choice.id)[2];
    const bodies = generator(env);
    bodies[0].centerX = env.center.x;
    bodies[0].centerY = env.center.y;
    confineNative(bodies);
    return { orbit: { id: choice.id, name: choice.name }, bodies };
  }

  globalThis.OrbitaOrbits = {
    options, create, prepare, advanceCatalog, restoreNative, confineNative,
    visualExtent, minRadius, minPlanetSpeed, minGroupSpeed, fitPair, kepler, pair, recenter
  };
})();
