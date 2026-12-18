//# allFunctionsCalledOnLoad
(() => {
  'use strict';

  const duration = 3600;
  const frameSpan = 2;
  const maxBodies = 10;
  const frameWidth = 2 * maxBodies; // x, y for each planet
  const history = 7, pad = 5;
  let compiledModule, kernel, initial, properties, checkpoints, motionHistory, bounds;

  let deadline = Infinity;
  const imports = {env: {expired: () => performance.now() >= deadline}};

  function install(instance, module) {
    compiledModule = module;
    kernel = instance.exports;
    const ram = kernel.memory.buffer;
    initial = new Float64Array(ram, kernel.state_ptr(), 4 * maxBodies);
    properties = new Float64Array(ram, kernel.params_ptr(), 2 * maxBodies);
    bounds = new Float64Array(ram, kernel.bounds_ptr(), 9);
    motionHistory = new Float64Array(ram, kernel.motion_ptr(), 3 * maxBodies + 1);
    checkpoints = new Float64Array(ram, kernel.frames_ptr(), ((duration + frameSpan) * 4 + history + pad + 1) * frameWidth);
    // Warm the specialised force kernels before the first timed search. The
    // coincident zero-mass inputs fail their initial force check immediately.
    for (let n = 4; n <= maxBodies; n++) kernel.predict(n, 2, false, 2, 0, 0, false, false);
  }

  // Fetch during page load so a later round works after the network goes away.
  let ready;
  if (typeof document === 'undefined' && typeof require === 'function') {
    const bytes = require('node:fs').readFileSync(require('node:path').join(__dirname, 'hour-integrator.wasm'));
    const module = new WebAssembly.Module(bytes);
    install(new WebAssembly.Instance(module, imports), module);
    ready = Promise.resolve();
  } else if (typeof document !== 'undefined') {
    const url = new URL('hour-integrator.wasm', document.currentScript.src);
    url.search = new URL(document.currentScript.src).search;
    ready = fetch(url).then(response => {
      if (!response.ok) throw Error('Не удалось загрузить расчёт орбит.');
      return response.arrayBuffer();
    }).then(bytes => WebAssembly.instantiate(bytes, imports)).then(result => install(result.instance, result.module));
    // Three-planet and static rounds do not consume this optional resource.
    // A later request for this generator still receives the original failure.
    ready.catch(() => {});
  }

  // Boundary snapshots store just the multistep history. Dense samples are
  // reproduced for the current playback chunk, rather than retaining tens
  // of megabytes for every fast orbit and every copied preview.
  function integrate(track, start, continuing, checkMotion, opening) {
    if (continuing) checkpoints.set(start);
    else initial.set(start);
    properties.set(track.props);
    const floor = checkMotion ? OrbitaOrbits.minPlanetSpeed : 0;
    return kernel.predict(track.count, 2 * track.rate, continuing, track.span,
      floor, OrbitaOrbits.minGroupSpeed, opening, checkMotion && Number.isFinite(deadline));
  }

  function makeTrack(handle) {
    const {props, rate} = handle;
    const track = {count: props.length / 2, props, rate, span: handle.span ?? duration,
      start: handle.start, transform: handle.transform, cache: new WeakMap(), dense: new Map(),
      first: null, current: null, previous: null, epoch: 0, turning: false};
    Object.defineProperty(handle, 'track', {value: track});
    return track;
  }

  // The first verified hour is reusable under translation, similarity and
  // reflection. Later hours must also fit in the transformed playing field.
  function fitsTransform({a, b, x, y, reflection = 1}) {
    const radius = Math.hypot(a, b) * bounds[4];
    if (x - radius > 220 && x + radius < 780 && y - radius > 0 && y + radius < 560) return true;
    for (const px of [bounds[0] - 500, bounds[1] - 500]) {
      for (const py of [bounds[2] - 280, bounds[3] - 280]) {
        const worldX = x + a * px - b * reflection * py, worldY = y + b * px + a * reflection * py;
        if (!(worldX > 220 && worldX < 780 && worldY > 0 && worldY < 560)) return false;
      }
    }
    return true;
  }

  function recordProof(hour) {
    const p = hour.proof ??= {minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity,
      reach: 0, gap: 1, individual: Infinity, group: Infinity, windows: 0};
    p.minX = Math.min(p.minX, bounds[0]);
    p.maxX = Math.max(p.maxX, bounds[1]);
    p.minY = Math.min(p.minY, bounds[2]);
    p.maxY = Math.max(p.maxY, bounds[3]);
    p.reach = Math.max(p.reach, bounds[4]);
    p.individual = Math.min(p.individual, bounds[6]);
    p.group = Math.min(p.group, bounds[7]);
    p.windows += bounds[8];
  }

  function buildChunk(track, hour, checkMotion = false) {
    const {rate, span} = track, index = hour.length - 1, seed = hour[index];
    if (checkMotion) {
      hour.motion ??= new Float64Array(motionHistory.length);
      motionHistory.set(hour.motion);
    }
    if (!integrate(track, seed || track.start, !!seed, checkMotion, !seed)) return false;
    if (track.transform && !fitsTransform(track.transform)) return false;
    if (checkMotion) {
      hour.motion.set(motionHistory);
      recordProof(hour);
    }
    const end = span * rate * frameWidth;
    hour.push(checkpoints.slice(end, end + (history + pad + 1) * frameWidth));
    return true;
  }

  function completeHour(track, hour) {
    while ((hour.length - 1) * track.span < duration) {
      if (!buildChunk(track, hour)) return false;
    }
    return true;
  }

  function restore(handle) {
    const track = makeTrack(handle);
    const hour = [null];
    if (!handle.transform && !completeHour(track, hour)) throw Error('Не удалось восстановить орбиту.');
    track.first = track.current = hour;
    return track;
  }

  function sampleChunk(track, seed) {
    if (track.dense.has(seed)) return track.dense.get(seed);
    if (!integrate(track, seed || track.start, !!seed, false, false)) throw Error('Не удалось восстановить орбиту.');
    const length = ((track.span + frameSpan) * track.rate + history + pad + 1) * frameWidth;
    const frames = checkpoints.slice(0, length);
    if (track.dense.size >= 3) track.dense.delete(track.dense.keys().next().value);
    track.dense.set(seed, frames);
    return frames;
  }

  function makeHandle(candidate) {
    const bodies = candidate.bodies, count = bodies.length;
    if (count < 4 || count > maxBodies) return null;
    const props = new Float64Array(2 * count), start = new Float64Array(4 * count);
    for (let i = 0; i < count; i++) {
      const b = bodies[i];
      for (const v of [b.x, b.y, b.vx, b.vy, b.mass, b.r]) if (!Number.isFinite(v)) return null;
      if (!(b.r >= OrbitaOrbits.minRadius && b.mass > 0)) return null;
      props[i * 2] = b.mass;
      props[i * 2 + 1] = b.r * OrbitaOrbits.visualExtent(i, b);
      start.set([b.x, b.y, b.vx, b.vy], i * 4);
    }
    // Resolve the fastest pair with at least 33 nodes per orbit. Each
    // chunk is small enough to return control to the browser during search.
    let frequency = 0;
    for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
      const a = bodies[i], b = bodies[j];
      const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
      frequency = Math.max(frequency, (a.mass + b.mass) / (d2 * Math.sqrt(d2)));
    }
    const minimumRate = Math.max(4, Math.ceil(2 * Math.sqrt(frequency) / .19) / 2);
    // A strongly perturbed pair can need a finer mesh near a later approach.
    // Stored certificates specify the exact mesh used to prove their bounds.
    const rate = candidate.rate ?? minimumRate;
    if (!Number.isInteger(rate * 2) || rate < minimumRate || rate > 128) return null;
    const span = [120, 80, 40, 24, 16, 8, 4, 2].find(s => (s + frameSpan) * rate < 1200) ?? 2;
    return {rate, span, props: Array.from(props), start: Array.from(start)};
  }

  function attachVerified(base, bodies, transform) {
    const handle = makeHandle(base);
    if (!handle || handle.rate !== base.rate || handle.span !== base.span) return false;
    handle.transform = transform;
    restore(handle);
    bodies[0].hourTrack = handle;
    bodies[0].hourTime = 0;
    return true;
  }

  function certify(candidate, startedAt = performance.now(), budget = typeof document === 'undefined' ? Infinity : 4) {
    const handle = makeHandle(candidate);
    if (!handle) return null;
    const track = makeTrack(handle), hour = [null];
    // Leave headroom in a 10 ms browser attempt for the final integration
    // chunk and scheduling. The offline certificate builder runs to completion.
    deadline = startedAt + budget;
    const startOfForecast = performance.now();
    for (let t = 0; t < duration; t += track.span) {
      if (performance.now() >= deadline || !buildChunk(track, hour, true)) return null;
      // A high-resolution many-body hour may require hundreds of chunks.
      // Stop an already impractical draw early, keeping the frame free for
      // the next heuristic. Only a complete hour can ever be accepted.
      if (track.count > 5 && t === track.span && Number.isFinite(deadline)) {
        const chunksNeeded = duration / track.span;
        const elapsed = performance.now() - startOfForecast;
        if (elapsed * chunksNeeded / 2 > 4 * (deadline - startOfForecast)) return null;
      }
    }
    track.first = track.current = hour;
    track.proof = hour.proof;
    candidate.bodies[0].hourTrack = handle;
    candidate.bodies[0].hourTime = 0;
    return candidate;
  }

  // When a future hour fails, use the extra certified interval to decelerate
  // and retrace the last safe hour. The first certified hour is unaffected.
  function retrace(elapsed) {
    const ramp = frameSpan, leg = duration - ramp, cycle = 2 * leg + 4 * ramp;
    let phase = elapsed % cycle;
    if (phase < 2 * ramp) return [duration + phase - phase * phase / (2 * ramp), 1 - phase / ramp];
    phase -= 2 * ramp;
    if (phase < leg) return [duration - phase, -1];
    phase -= leg;
    if (phase < 2 * ramp) return [ramp - phase + phase * phase / (2 * ramp), -1 + phase / ramp];
    return [ramp + phase - 2 * ramp, 1];
  }

  // Dimensionless endpoint derivatives of the local eighth-degree interpolant.
  // Matching the first three derivatives makes playback C³ across mesh nodes.
  function velocity(frames, k) {
    const w = frameWidth;
    return .8 * (frames[k+w] - frames[k-w]) - .2 * (frames[k+2*w] - frames[k-2*w]) +
      4/105 * (frames[k+3*w] - frames[k-3*w]) - 1/280 * (frames[k+4*w] - frames[k-4*w]);
  }

  function acceleration(frames, k) {
    const w = frameWidth;
    return 1.6 * (frames[k+w] + frames[k-w]) - .2 * (frames[k+2*w] + frames[k-2*w]) +
      8/315 * (frames[k+3*w] + frames[k-3*w]) - 1/560 * (frames[k+4*w] + frames[k-4*w]) -
      205/72 * frames[k];
  }

  function jerk(frames, k) {
    const w = frameWidth;
    return -61/30 * (frames[k+w] - frames[k-w]) + 169/120 * (frames[k+2*w] - frames[k-2*w]) -
      .3 * (frames[k+3*w] - frames[k-3*w]) + 7/240 * (frames[k+4*w] - frames[k-4*w]);
  }

  function advance(bodies, dt) {
    const map = bodies[0], track = map.hourTrack.track || restore(map.hourTrack);
    map.hourTime += dt;
    let t = map.hourTime;
    let hour, direction = 1;
    if (t >= duration && t < track.epoch - duration) {
      // A preview or a second round may revisit an evicted interval. Rebuild
      // from the original checkpoint instead of retaining unbounded history.
      track.current = track.first;
      track.previous = null;
      track.epoch = 0;
      track.turning = false;
      track.upcoming = null;
    }
    while (t >= track.epoch + duration && !track.turning) {
      if (!completeHour(track, track.current)) throw Error('Не удалось восстановить орбиту.');
      const next = track.upcoming ?? [track.current[track.current.length - 1]];
      if (next.failed || !completeHour(track, next)) { track.turning = true; break; }
      track.upcoming = null;
      track.previous = track.current;
      track.current = next;
      track.epoch += duration;
    }
    // Rebuild a transformed seed's first hour a little ahead of play. Using
    // the map clock bounds the work even if one aiming preview takes many steps.
    if (track.transform && track.current === track.first && !track.turning &&
        (track.first.length - 1) * track.span < Math.min(duration, 2 * t + 2 * track.span)) {
      if (!buildChunk(track, track.first)) throw Error('Не удалось восстановить орбиту.');
    }
    // Spread the next hour's force evaluations over ordinary gameplay. A
    // large explicit time jump can still finish the same prediction at once.
    if (!track.turning && track.span < duration && t >= track.epoch &&
        (track.current.length - 1) * track.span === duration) {
      const next = track.upcoming ??= [track.current[track.current.length - 1]];
      const ahead = Math.min(duration, t - track.epoch + 2 * track.span);
      if (!next.failed && (next.length - 1) * track.span < ahead) next.failed = !buildChunk(track, next);
    }
    if (track.turning && t >= track.epoch + duration) {
      [t, direction] = retrace(t - track.epoch - duration);
      // The first ramp at the far end uses the extra certified checkpoint.
      hour = track.current;
    } else if (t < duration) {
      hour = track.first;
    } else if (t < track.epoch) {
      hour = track.previous;
      t -= track.epoch - duration;
    } else {
      hour = track.current;
      t -= track.epoch;
    }
    const chunk = Math.min(Math.floor(t / track.span), duration / track.span - 1);
    // Certified seeds start immediately. Materialise their small multistep
    // boundary records only as play (or a preview) reaches each interval.
    while (hour.length <= chunk) {
      if (!buildChunk(track, hour)) throw Error('Не удалось восстановить орбиту.');
    }
    const frames = sampleChunk(track, hour[chunk]);
    t -= chunk * track.span;
    const position = t * track.rate, frame = Math.floor(position), u = position - frame;
    let cache = track.cache.get(frames);
    if (!cache) {
      cache = {index: -1, coefficients: new Float64Array(8 * frameWidth)};
      track.cache.set(frames, cache);
    }
    const coef = cache.coefficients;
    if (cache.index !== frame) {
      const offset = (history + frame) * frameWidth;
      for (let coord = 0; coord < 2 * track.count; coord++) {
        const k = offset + coord, width = frameWidth;
        const q = frames[k], v = velocity(frames, k);
        const a = acceleration(frames, k) / 2, j = jerk(frames, k) / 6;
        const delta = frames[k + width] - q - v - a - j;
        const slope = velocity(frames, k + width) - v - 2*a - 3*j;
        const curve = acceleration(frames, k + width) - 2*a - 6*j;
        const third = jerk(frames, k + width) - 6*j;
        const i = 8 * coord;
        coef[i] = q;
        coef[i + 1] = v;
        coef[i + 2] = a;
        coef[i + 3] = j;
        coef[i + 4] = 35*delta - 15*slope + 2.5*curve - third/6;
        coef[i + 5] = -84*delta + 39*slope - 7*curve + third/2;
        coef[i + 6] = 70*delta - 34*slope + 6.5*curve - third/2;
        coef[i + 7] = -20*delta + 10*slope - 2*curve + third/6;
      }
      cache.index = frame;
    }
    for (let coord = 0; coord < 2 * track.count; coord++) {
      const i = coord * 8;
      let p = coef[i + 7], v = 0;
      for (let order = 6; order >= 0; order--) {
        v = v * u + p;
        p = p * u + coef[i + order];
      }
      const b = bodies[coord >> 1];
      if (coord % 2) { b.y = p; b.vy = direction * track.rate * v; }
      else { b.x = p; b.vx = direction * track.rate * v; }
    }
    if (track.transform) {
      const {a, b, x, y, reflection = 1} = track.transform;
      for (let i = 0; i < track.count; i++) {
        const p = bodies[i], dx = p.x - 500, dy = reflection * (p.y - 280);
        const vx = p.vx, vy = reflection * p.vy;
        p.x = x + a * dx - b * dy;
        p.y = y + b * dx + a * dy;
        p.vx = a * vx - b * vy;
        p.vy = b * vx + a * vy;
      }
    }
  }

  globalThis.OrbitaHour = {ready, certify, attachVerified, advance,
    // Workers receive the already compiled module from the loaded game. Each
    // worker owns its numerical memory and never needs a second network fetch.
    get module() { return compiledModule; },
    useModule(module) { install(new WebAssembly.Instance(module, imports), module); }
  };
})();
