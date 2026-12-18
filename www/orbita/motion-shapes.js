//# allFunctionsCalledOnLoad
(() => {
  'use strict';

  const centerX = 500, centerY = 280, halfField = 280;
  const acceptedFours = new WeakMap();

  function unpack(state, compact, hasShotScale) {
    // A trigonometric seed may vary in its last bits across engines. Playback
    // starts at the exact floating-point state used for certification.
    const bytes = Uint8Array.from(atob(state), character => character.charCodeAt(0));
    const data = new DataView(bytes.buffer);
    let offset = 0;
    const read = () => { const value = data.getFloat64(offset, true); offset += 8; return value; };
    const bodies = [];
    const length = bytes.length - (hasShotScale ? 8 : 0);
    while (offset < length) {
      const p = {kind: 'planet', r: read(), mass: read(), x: read(), y: read(), vx: read(), vy: read()};
      if (compact) p.compact = true;
      bodies.push(p);
    }
    return {bodies, shotScale: hasShotScale ? read() : undefined};
  }

  function readShape(row) {
    const {bodies, shotScale} = unpack(row[5], false, true);
    const orbit = {...row[8], splits: row[8].splits.map(pair => [...pair]), projectileGravityScale: shotScale};
    if (orbit.catalogue) orbit.catalogue = {...orbit.catalogue};
    return {bodies, orbit, rate: row[6], span: row[7]};
  }

  // Certificates include the rings and the interpolation error. Rotating their
  // enclosing rectangle bounds every rendered surface throughout the first hour.
  function bounds(row, child = row) {
    const left = Math.min(row[1], child[1]), right = Math.max(row[2], child[2]);
    const top = Math.min(row[3], child[3]), bottom = Math.max(row[4], child[4]);
    return {cx: (left + right) / 2 - centerX, cy: (top + bottom) / 2 - centerY,
      w: (right - left) / 2, h: (bottom - top) / 2};
  }

  function project(box, a, b, reflection) {
    return {cx: a * box.cx - b * reflection * box.cy, cy: b * box.cx + a * reflection * box.cy,
      w: Math.abs(a) * box.w + Math.abs(b) * box.h, h: Math.abs(b) * box.w + Math.abs(a) * box.h};
  }

  function chooseTransform(box, rng) {
    // The square admits all quarter turns. For an intermediate angle keep a
    // guaranteed margin using cos(t) <= 1 and abs(sin(t)) <= abs(t).
    const limit = halfField - 1e-5;
    const angleRange = Math.min(Math.PI / 4, (limit - box.w) / box.h, (limit - box.h) / box.w);
    if (angleRange < 0) return null;
    const angle = (Math.floor(rng() * 4) * Math.PI / 2) + (2 * rng() - 1) * angleRange;
    const reflection = rng() < .5 ? -1 : 1;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const projected = project(box, cos, sin, reflection);
    const maxScale = Math.min(1.035, limit / Math.max(projected.w, projected.h));
    if (maxScale < 1) return null;
    const scale = 1 + rng() * (maxScale - 1);
    return {a: scale * cos, b: scale * sin, reflection,
      x: centerX - scale * projected.cx + (2 * rng() - 1) * (limit - scale * projected.w),
      y: centerY - scale * projected.cy + (2 * rng() - 1) * (limit - scale * projected.h)};
  }

  function inside(box, transform) {
    const p = project(box, transform.a, transform.b, transform.reflection);
    return Math.abs(transform.x + p.cx - centerX) + p.w <= halfField &&
      Math.abs(transform.y + p.cy - centerY) + p.h <= halfField;
  }

  function place(source, transform) {
    const {a, b, x, y, reflection} = transform, massScale = Math.hypot(a, b) ** 3;
    return source.map(p => {
      const dx = p.x - centerX, dy = p.y - centerY;
      return {...p, mass: p.mass * massScale,
        x: x + a * dx - b * reflection * dy, y: y + b * dx + a * reflection * dy,
        vx: a * p.vx - b * reflection * p.vy, vy: b * p.vx + a * reflection * p.vy};
    });
  }

  function propose(strategy, rng = Math.random, parent = null) {
    const bank = globalThis.OrbitaMotionBank;
    if (bank?.version !== 1) return null;
    const groups = bank.groups;
    let rows = groups[strategy];
    if (!Array.isArray(rows) || !rows.length) return null;
    let transform;
    if (strategy === 'four-split') {
      const source = acceptedFours.get(parent);
      if (!source) return null;
      transform = source.transform;
      rows = rows.filter(row => row[9] === source.strategy && row[10] === source.index && inside(bounds(row), transform));
      if (!rows.length) return null;
    }
    const index = Math.floor(rng() * rows.length);
    const row = rows[index];
    if (!transform) {
      // If this four can be split again, leave space for one of its verified
      // children in the same orientation. The choice of child is still random.
      let child;
      if (strategy === 'catalogue-split' || strategy === 'double-binary') {
        const children = groups['four-split'].filter(r => r[9] === strategy && r[10] === index);
        if (children.length) child = children[Math.floor(rng() * children.length)];
      }
      transform = chooseTransform(bounds(row, child), rng);
    }
    if (!transform || !inside(bounds(row), transform)) return null;
    const scale = Math.hypot(transform.a, transform.b), massScale = scale ** 3;
    const [, gap, slowest, median, windows] = row[11];
    if (windows !== 1798 || gap < 1 || scale * slowest < OrbitaOrbits.minPlanetSpeed ||
        scale * median < OrbitaOrbits.minGroupSpeed) return null;
    const base = readShape(row);
    // Scaling lengths and velocities by the same factor leaves time unchanged.
    // Newtonian masses then scale cubically. Keeping the original radii can
    // only increase the certified pair clearances for these scales >= 1.
    const bodies = place(base.bodies, transform);
    const orbit = {...base.orbit, projectileGravityScale: base.orbit.projectileGravityScale / massScale};
    const candidate = {orbit, bodies};
    if (!OrbitaHour.attachVerified(base, bodies, transform)) return null;
    if (bodies.length === 4) acceptedFours.set(candidate, {strategy, index, transform});
    return candidate;
  }

  const largeParents = new WeakMap();

  function largeTriple(rng = Math.random) {
    const bank = globalThis.OrbitaLargeBank;
    if (bank?.version !== 1 || !bank.families.length) return null;
    const family = bank.families[Math.floor(rng() * bank.families.length)];
    // All siblings and descendants use the exact same similarity. Reserve
    // space for the complete union before the first replacement is proposed.
    const boxes = family.levels.map(level => level.bounds);
    const left = Math.min(...boxes.map(b => b[0])), right = Math.max(...boxes.map(b => b[1]));
    const top = Math.min(...boxes.map(b => b[2])), bottom = Math.max(...boxes.map(b => b[3]));
    const box = {cx: (left + right) / 2 - centerX, cy: (top + bottom) / 2 - centerY,
      w: (right - left) / 2, h: (bottom - top) / 2};
    const transform = chooseTransform(box, rng);
    if (!transform || !inside(box, transform)) return null;
    const bodies = place(unpack(family.root.state, true, false).bodies, transform);
    const massScale = Math.hypot(transform.a, transform.b) ** 3;
    const orbit = {...family.root.orbit, projectileGravityScale: family.root.orbit.projectileGravityScale / massScale};
    const candidate = {orbit, bodies};
    largeParents.set(candidate, {family, transform});
    return candidate;
  }

  function largeSplit(parent, target) {
    const source = largeParents.get(parent);
    if (!source) return null;
    const {family, transform} = source;
    const count = parent.bodies.length;
    if (!Number.isInteger(target) || target <= count || target > 3 + family.levels.length) return null;
    const steps = family.levels.slice(count - 3, target - 3);
    // A multi-split stage must replace distinct original bodies on its first
    // pass; an arbitrary later descendant may share ancestry with another.
    const first = steps.slice(0, count).map(step => step.host);
    if (new Set(first).size !== first.length || first.some(i => i >= count)) return null;
    const level = steps.at(-1);
    const [individual, median] = level.speed;
    const scale = Math.hypot(transform.a, transform.b);
    if (scale * individual < OrbitaOrbits.minPlanetSpeed || scale * median < OrbitaOrbits.minGroupSpeed) return null;
    const base = {bodies: unpack(level.state, true, false).bodies, rate: level.rate, span: level.span};
    const bodies = place(base.bodies, transform);
    if (!OrbitaHour.attachVerified(base, bodies, transform)) return null;
    const replacements = target - count;
    const word = replacements === 1 ? 'пара' : replacements < 5 ? 'пары' : 'пар';
    const orbit = {
      id: 'generated', name: 'Из ' + count + ' тел · ' + replacements + ' ' + word,
      strategy: 'split-' + count, parentCount: count, parentStrategy: parent.orbit.strategy ?? parent.orbit.id,
      sourceOrbit: family.root.orbit.id, projectileGravityScale: parent.orbit.projectileGravityScale,
      splits: steps.map((step, i) => [step.host, count + i])
    };
    if (parent.orbit.catalogue) orbit.catalogue = {...parent.orbit.catalogue};
    const candidate = {bodies, orbit};
    largeParents.set(candidate, source);
    return candidate;
  }

  globalThis.OrbitaMotionShapes = {propose, largeTriple, largeSplit};
})();
