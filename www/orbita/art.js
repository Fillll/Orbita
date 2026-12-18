(() => {
  'use strict';

  const W = 1000;
  const H = 560;
  const TAU = 2 * Math.PI;
  const team = ['#55ebdf', '#ff9c60'];
  let shotSprite;
  const sprites = new Map();
  const lines = new WeakMap();
  const planetHistory = new WeakMap();
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const standardCamera = {left: 0, top: 0, width: W, height: H, zoom: 1, scale: 1};
  let sky;
  let fadedTracks, fadingTracks, backdrop;
  let lastScale;

  function canvas(w, h) {
    const result = document.createElement('canvas');
    result.width = w;
    result.height = h;
    return result;
  }

  function seeded(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  const texture = Float32Array.from({length: 128 * 128}, seeded(73));

  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    let u = x - i, v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const a = texture[(i & 127) + (j & 127) * 128];
    const b = texture[((i + 1) & 127) + (j & 127) * 128];
    const c = texture[(i & 127) + ((j + 1) & 127) * 128];
    const d = texture[((i + 1) & 127) + ((j + 1) & 127) * 128];
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }

  // Descendants share the firing colour. Blur the two discs once at their display
  // size so a burst of 128 fragments can reuse the same small sprite.
  function drawShot(ctx, shot, radius, color, pixelsPerUnit) {
    const pixelRadius = Math.max(.5, Math.round(radius * pixelsPerUnit * 2) / 2);
    if (!shotSprite || shotSprite.radius !== pixelRadius || shotSprite.color !== color) {
      const half = Math.ceil(pixelRadius) + 16;
      const image = canvas(2 * half, 2 * half);
      const sprite = image.getContext('2d');
      sprite.shadowColor = color;
      sprite.shadowBlur = 8;
      circle(sprite, half, half, pixelRadius, color);
      circle(sprite, half, half, pixelRadius * .51, '#fffce9');
      shotSprite = {image, radius: pixelRadius, color};
    }
    const side = shotSprite.image.width * radius / pixelRadius;
    ctx.drawImage(shotSprite.image, shot.x - side / 2, shot.y - side / 2, side, side);
  }

  function circle(ctx, x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function polygon(ctx, points, color) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function makeSky() {
    const image = canvas(W, H);
    const ctx = image.getContext('2d');
    const dust = canvas(W / 2, H / 2);
    const dustCtx = dust.getContext('2d');
    const pixels = dustCtx.createImageData(dust.width, dust.height);
    for (let y = 0; y < dust.height; y++) {
      for (let x = 0; x < dust.width; x++) {
        const warp = noise(x / 73, y / 74) * 1.8;
        const cloud = noise(x / 60 + warp, y / 45) * 0.62 + noise(x / 23, y / 21) * 0.26 + noise(x / 8, y / 8) * 0.12;
        const dist = (y - 218 + x * 0.36 + 15 * Math.sin(x / 92)) / 47;
        const band = Math.exp(-dist * dist) * Math.max(0, cloud - 0.22);
        const i = (y * dust.width + x) * 4;
        pixels.data[i] = 8 + 34 * band + 2 * cloud;
        pixels.data[i + 1] = 15 + 30 * band + 3 * cloud;
        pixels.data[i + 2] = 30 + 66 * band + 11 * cloud;
        pixels.data[i + 3] = 255;
      }
    }
    dustCtx.putImageData(pixels, 0, 0);
    ctx.drawImage(dust, 0, 0, W, H);
    const random = seeded(12570);
    for (let n = 0; n < 950; n++) {
      const x = random() * W, y = random() * H, light = random();
      const rgb = n % 6 === 0 ? '255,210,175' : '199,226,255';
      circle(ctx, x, y, 0.25 + light * light * 0.95, 'rgba(' + rgb + ',' + (0.14 + light * 0.69) + ')');
      if (light > 0.988) {
        const glow = ctx.createRadialGradient(x, y, 0, x, y, 9);
        glow.addColorStop(0, 'rgba(' + rgb + ',.4)');
        glow.addColorStop(1, 'rgba(' + rgb + ',0)');
        circle(ctx, x, y, 9, glow);
        polygon(ctx, [x,y-5, x+.65,y-.65, x+4,y, x+.65,y+.65, x,y+5, x-.65,y+.65, x-4,y, x-.65,y-.65], '#d8edff');
      }
    }
    return image;
  }

  function drawSpace(ctx, camera) {
    if (!sky) sky = makeSky();
    const overscan = 1 + .09 * camera.zoom;
    const cover = Math.max(camera.width / W, camera.height / H) * overscan;
    ctx.drawImage(sky, camera.left + (camera.width - W * cover) / 2,
      camera.top + (camera.height - H * cover) / 2, W * cover, H * cover);

    if (camera.zoom > .985) return;
    ctx.save();
    const pixel = 1 / camera.scale;
    const alpha = Math.min(1, (1 - camera.zoom) * 4);
    ctx.lineWidth = pixel;
    ctx.globalAlpha = .35 * alpha;
    ctx.strokeStyle = '#80aec5';
    ctx.setLineDash([4 * pixel, 6 * pixel]);
    ctx.strokeRect(0, 0, W, H);
    ctx.setLineDash([]);
    ctx.globalAlpha = .68 * alpha;
    const tick = Math.min(30, 9 * pixel);
    ctx.beginPath();
    for (const xx of [0, W]) {
      for (const yy of [0, H]) {
        ctx.moveTo(xx, yy === 0 ? tick : H - tick);
        ctx.lineTo(xx, yy);
        ctx.lineTo(xx === 0 ? tick : W - tick, yy);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  const surfaces = [
    {low: [164, 87, 55], high: [255, 218, 153], rim: [255, 193, 117], tilt: 0.27},
    {low: [39, 105, 119], high: [158, 230, 210], rim: [131, 250, 236], tilt: -0.39},
    {low: [99, 76, 143], high: [218, 192, 244], rim: [201, 178, 255], tilt: 0.14},
    {low: [116, 44, 53], high: [249, 161, 119], rim: [252, 152, 130], tilt: -0.72},
    {low: [45, 73, 134], high: [173, 209, 252], rim: [153, 189, 252], tilt: 0.53},
    {low: [72, 98, 55], high: [200, 230, 145], rim: [199, 235, 164], tilt: -0.19},
    {low: [139, 70, 104], high: [253, 201, 220], rim: [247, 173, 207], tilt: 0.65},
    {low: [98, 108, 123], high: [226, 239, 250], rim: [202, 222, 250], tilt: -0.48},
    {low: [125, 103, 47], high: [252, 226, 126], rim: [255, 230, 144], tilt: 0.36},
    {low: [69, 71, 122], high: [168, 179, 241], rim: [182, 186, 247], tilt: -0.62}
  ];

  function makeSphere(type) {
    const size = 200, radius = size / 2 - 1;
    const image = canvas(size, size);
    const ctx = image.getContext('2d');
    const pixels = ctx.createImageData(size, size);
    const surface = surfaces[type];
    const tiltX = Math.cos(surface.tilt), tiltY = Math.sin(surface.tilt);
    const random = seeded(3401);
    const craters = Array.from({length: 25}, () => ({
      u: random() * 2 - 1, v: random() * 2 - 1, radius: 0.022 + random() ** 2 * 0.18
    }));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x + 0.5 - size / 2) / radius, ny = (y + 0.5 - size / 2) / radius;
        const rr = nx * nx + ny * ny;
        if (rr >= 1) continue;
        const nz = Math.sqrt(1 - rr);
        const lat = Math.asin(ny * tiltX - nx * tiltY);
        const lon = Math.atan2(nx * tiltX + ny * tiltY, nz);
        const grain = noise(lon * 82, lat * 82);
        const turbulence = noise(lon * 2 + type, lat * 4) + 0.28 * noise(lon * 5, lat * 8);
        let tone;
        let light = nx * -0.48 + ny * -0.49 + nz * 0.66;
        if (type === 2) {
          tone = 0.16 + turbulence * 0.65 + grain * 0.16;
          for (const pit of craters) {
            const dx = lon - pit.u, dy = lat - pit.v;
            if (Math.abs(dx) > pit.radius || Math.abs(dy) > pit.radius) continue;
            const d = Math.sqrt(dx * dx + dy * dy) / pit.radius;
            if (d >= 1) continue;
            light += (dx + dy) / pit.radius * (d > 0.82 ? -0.50 : 0.39);
            tone -= (1 - d) * 0.32;
          }
        } else {
          const belt = lat * (type === 0 ? 22 : 13) + turbulence * 3.7;
          tone = 0.51 + 0.25 * Math.sin(belt) + 0.14 * Math.sin(belt * 2.3) + (grain - 0.5) * 0.13;
        }
        const diffuse = 0.19 + 0.89 * Math.max(0, light);
        const rim = Math.pow(1 - nz, 3) * Math.max(0, 0.2 + light) * 0.75;
        const i = (y * size + x) * 4;
        for (let c = 0; c < 3; c++) {
          pixels.data[i + c] = (surface.low[c] + (surface.high[c] - surface.low[c]) * tone) * diffuse + surface.rim[c] * rim + (1 - diffuse) * [4, 8, 20][c];
        }
        pixels.data[i + 3] = Math.min(1, (1 - Math.sqrt(rr)) * radius) * 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return image;
  }

  function sphereSprite(type) {
    const key = 'sphere-' + type;
    if (!sprites.has(key)) sprites.set(key, makeSphere(type));
    return sprites.get(key);
  }

  function rings(ctx, front) {
    ctx.save();
    ctx.rotate(-0.28);
    const start = front ? 0 : Math.PI, end = front ? Math.PI : TAU;
    for (const [radius, width, color] of [[1.51, .21, '#b48e6980'], [1.47,.045,'#fff3ce9c'], [1.61,.04,'#e0c0a5a3'], [1.69,.028,'#bca48a90']]) {
      ctx.save();
      ctx.scale(1, 0.29);
      ctx.beginPath();
      ctx.arc(0, 0, radius, start, end);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function bodySprite(type) {
    if (sprites.has(type)) return sprites.get(type);
    const image = canvas(400, 400);
    const ctx = image.getContext('2d');
    ctx.translate(200, 200);
    ctx.scale(98, 98);
    if (type === 'hole') {
      const halo = ctx.createRadialGradient(0, 0, .96, 0, 0, 1.48);
      halo.addColorStop(0, '#ffe3fe');
      halo.addColorStop(.09, '#d59ff2c0');
      halo.addColorStop(.28, '#9d65d054');
      halo.addColorStop(1, '#8851c900');
      circle(ctx, 0, 0, 1.48, halo);
      circle(ctx, 0, 0, 1, '#040511');
      ctx.beginPath();
      ctx.ellipse(0, 0, 1.31, .26, -.3, -.12, Math.PI + .16);
      ctx.strokeStyle = '#ffe1ef';
      ctx.lineWidth = .058;
      ctx.stroke();
    } else {
      const {rim} = surfaces[type];
      const glow = ctx.createRadialGradient(0, 0, .94, 0, 0, 1.45);
      glow.addColorStop(0, 'rgba(' + rim + ',.33)');
      glow.addColorStop(.25, 'rgba(' + rim + ',.08)');
      glow.addColorStop(1, 'rgba(' + rim + ',0)');
      circle(ctx, 0, 0, 1.45, glow);
      if (type === 0) rings(ctx, false);
      ctx.drawImage(sphereSprite(type), -1.01, -1.01, 2.02, 2.02);
      if (type === 0) rings(ctx, true);
    }
    sprites.set(type, image);
    return image;
  }

  function drawHoleField(ctx, hole, time, settings, scale) {
    const {ringRadius} = OrbitaPhysics.holeField(hole, time, settings);
    ctx.save();
    ctx.translate(hole.x, hole.y);
    const tides = settings.holeTides !== false && settings.fragments > 0;
    if (tides) {
      // The shaded annulus ends at the same boundary that splits a projectile.
      const band = ctx.createRadialGradient(0, 0, hole.r, 0, 0, ringRadius);
      band.addColorStop(0, '#e781ae3a');
      band.addColorStop(.55, '#c460a921');
      band.addColorStop(1, '#f6a7cc45');
      ctx.fillStyle = band;
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, 0, TAU);
      ctx.arc(0, 0, hole.r, 0, TAU, true);
      ctx.fill();
    }
    ctx.lineWidth = Math.min(ringRadius * .065, Math.max(1.1, 1 / scale));
    ctx.strokeStyle = tides ? '#f5add2' : '#bea2e8';
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius, 0, TAU);
    ctx.stroke();

    if (settings.holeSpin !== false) {
      const direction = hole.spin;
      const phase = hole.pulsePhase + (reducedMotion?.matches ? 0 : direction * time * .84);
      const tip = Math.min(ringRadius * .18, Math.max(4.5, 4.5 / scale));
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate(phase + i * TAU / 3);
        // A fading arc, two grains of dust and a pointed head show the spin even in a still frame.
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius, -direction * .55, 0, direction < 0);
        ctx.strokeStyle = '#ffdeee';
        ctx.lineWidth *= 1.7;
        ctx.stroke();
        for (const offset of [.7, .86]) {
          circle(ctx, ringRadius * Math.cos(offset), -direction * ringRadius * Math.sin(offset),
            tip * (offset < .8 ? .22 : .15), '#e8caff');
        }
        polygon(ctx, [ringRadius, direction * tip,
          ringRadius - tip * .69, -direction * tip * .5,
          ringRadius + tip * .69, -direction * tip * .5], '#fff1fa');
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function planetWake(ctx, body, time, scale, type) {
    let history = planetHistory.get(body);
    if (!history) {
      history = [];
      planetHistory.set(body, history);
    }
    const last = history[history.length - 1];
    if (!last || time - last.time >= 1 / 40) {
      // Discard a gap from a suspended tab instead of drawing a chord across it.
      if (last && time - last.time > .25) history.length = 0;
      history.push({x: body.x, y: body.y, vx: body.vx, vy: body.vy, time});
      if (history.length > 45) history.shift();
    }
    if (history.length < 2) return;

    ctx.save();
    ctx.lineWidth = Math.max(1.6, 1.1 / scale);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgb(' + surfaces[type].rim + ')';
    let distance = 0;
    let bend = 0;
    for (let i = history.length - 1; i > 0; i--) {
      const end = history[i], start = history[i - 1];
      distance += Math.hypot(end.x - start.x, end.y - start.y);
      const cross = start.vx * end.vy - start.vy * end.vx;
      const dot = start.vx * end.vx + start.vy * end.vy;
      bend += Math.abs(Math.atan2(cross, dot));
      // A fast binary gets a short arc. Slow companions retain a longer visible wake.
      const fade = Math.max((time - start.time) / 1.1, distance / (body.r * 5), bend / Math.PI);
      if (fade >= 1) break;
      const handle = (end.time - start.time) / 3;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.bezierCurveTo(start.x + start.vx * handle, start.y + start.vy * handle,
        end.x - end.vx * handle, end.y - end.vy * handle, end.x, end.y);
      ctx.globalAlpha = .64 * (1 - fade * fade);
      ctx.stroke();
    }
    ctx.restore();
  }

  function ship(ctx, vessel, owner, angle, lost) {
    ctx.save();
    ctx.translate(vessel.x, vessel.y);
    const size = vessel.r / 22;
    ctx.scale(size, size);
    ctx.rotate(-angle * Math.PI / 180);
    const tint = owner === 0 ? ['#94fff4','#39bcbe','#296378'] : ['#ffe1a5','#fa9854','#925165'];
    if (lost) ctx.globalAlpha = .4;
    const exhaust = ctx.createLinearGradient(-37, 0, -9, 0);
    exhaust.addColorStop(0, 'transparent');
    exhaust.addColorStop(.65, team[owner] + 'b3');
    exhaust.addColorStop(1, '#fff9d9');
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(1, side);
      polygon(ctx, [-36,11, -11,5,-10,13,-17,14], exhaust);
      polygon(ctx, [13,2, -10,21,-19,20,-14,7,-6,3], tint[2]);
      polygon(ctx, [13,2, -10,17,-17,18,-11,7], tint[1]);
      polygon(ctx, [-8,11,-12,16,-16,17,-14,13], tint[0]);
      polygon(ctx, [-4,6,-17,8,-20,14,-12,14], '#243b4b');
      polygon(ctx, [-15,9,-18,13,-16,13,-13,9], team[owner]);
      ctx.restore();
    }
    polygon(ctx, [27,0,14,-5,-8,-7,-17,-3,-17,3,-8,7,14,5], tint[1]);
    polygon(ctx, [27,0,12,-4,-10,-5,-14,-1], '#eefbff');
    polygon(ctx, [27,0,-16,1,-7,6,11,4], tint[2]);
    polygon(ctx, [15,0,7,-3,1,-3,-2,0,1,3,7,3], '#162e47');
    polygon(ctx, [12,-.5,6,-2,2,-2,0,0], '#9adff6');
    ctx.restore();
  }

  function smallShipLabel(ctx, vessel, owner, camera) {
    const radius = vessel.r * camera.scale;
    if (radius >= 6 || camera.zoom < .4) return;
    // The label stays legible without enlarging the hull or its hit circle.
    ctx.save();
    ctx.translate(vessel.x, vessel.y);
    if (camera.rotated) ctx.rotate(-Math.PI / 2);
    ctx.scale(1 / camera.scale, 1 / camera.scale);
    const side = camera.rotated || owner === 0 ? 1 : -1;
    const top = -radius - 9;
    ctx.strokeStyle = team[owner];
    ctx.lineWidth = 1;
    ctx.globalAlpha = .7;
    ctx.beginPath();
    ctx.moveTo(0, -radius - 3);
    ctx.lineTo(6 * side, top);
    ctx.lineTo(11 * side, top);
    ctx.stroke();
    ctx.fillStyle = team[owner];
    ctx.globalAlpha = 1;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = side === 1 ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(owner === 0 ? 'Комета' : 'Искра', 14 * side, top);
    ctx.restore();
  }

  function aim(ctx, world, view) {
    const player = world.turn;
    const power = view.powers[player];
    const points = view.aimPoints ?? globalThis.OrbitaPhysics.preview(world, view.angles[player], power);
    if (points.length < 2) return;
    // Reveal just the first section of the predicted flight, measured along its arc.
    let remaining = 56 + power * .52;
    let end = points[0];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    for (const next of points.slice(1)) {
      const dx = next.x - end.x, dy = next.y - end.y;
      const distance = Math.hypot(dx, dy);
      if (distance > remaining) {
        end = {x: end.x + dx * remaining / distance, y: end.y + dy * remaining / distance};
        ctx.lineTo(end.x, end.y);
        break;
      }
      ctx.lineTo(next.x, next.y);
      remaining -= distance;
      end = next;
    }
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = trailColor(player, power, view.settings.gradient);
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    const scale = (view.camera || standardCamera).scale;
    const reticle = Math.max(1.6 / scale, Math.min(4, world.ships[player].r / 4));
    ctx.arc(end.x, end.y, reticle, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function trailColor(owner, power, gradient) {
    if (!gradient) return team[owner];
    const t = Math.max(0, Math.min(1, (power - 1) / 99));
    return owner === 0
      ? 'hsl(' + (216 - t * 62) + ' 92% ' + (64 + t * 8) + '%)'
      : 'hsl(' + (337 + t * 69) + ' 98% ' + (69 - t * 5) + '%)';
  }

  const fadeSeconds = 50;

  function fadingTrails(world) {
    const end = world.lastTrailEnd ?? world.trailEnds?.at?.(-1);
    return end !== undefined && world.trailTime - end < fadeSeconds;
  }

  function traceLine(trace) {
    const points = trace.points, first = points[0];
    let cache = lines.get(trace);
    if (!cache || cache.points !== points) {
      cache = {line: new Path2D(), length: 1, points, left: first.x, right: first.x, top: first.y, bottom: first.y};
      cache.line.moveTo(first.x, first.y);
      lines.set(trace, cache);
    }
    while (cache.length < points.length) {
      const point = points[cache.length++];
      cache.line.lineTo(point.x, point.y);
      cache.left = Math.min(cache.left, point.x);
      cache.right = Math.max(cache.right, point.x);
      cache.top = Math.min(cache.top, point.y);
      cache.bottom = Math.max(cache.bottom, point.y);
    }
    return cache;
  }

  function trail(ctx, trace, gradient, scale, age, tail) {
    const points = trace.points;
    if (!points.length || (points.length < 2 && !tail)) return;
    const cache = traceLine(trace);
    ctx.strokeStyle = trailColor(trace.owner, trace.power, gradient);
    ctx.lineWidth = trace.depth ? Math.max(1.65, 1.05 / scale) : Math.max(2.5, 1.45 / scale);
    // Leave enough contrast in the darkest (low-power) hues after the fade.
    const floor = gradient ? .40 - .10 * (trace.power - 1) / 99 : .34;
    const fresh = trace.depth ? .90 : .96;
    const remaining = Math.max(0, 1 - age / fadeSeconds);
    ctx.globalAlpha = floor + (fresh - floor) * remaining * remaining;
    ctx.setLineDash(trace.depth ? [Math.max(4, 2.5 / scale), Math.max(3, 2 / scale)] : []);
    ctx.stroke(cache.line);
    if (tail) {
      const last = points.at(-1);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(tail.x, tail.y);
      ctx.stroke();
    }
  }

  // Cache completed tracks at CSS-pixel detail with enough overscan to follow
  // small zoom changes. The faded prefix stays intact while newer tracks fade.
  function trackLayer(old, world, camera, gradient, start, end, fadeTick) {
    if (start === end) return null;
    const margin = 1.25;
    const width = camera.width * margin, height = camera.height * margin;
    const fits = old && camera.width <= old.width && camera.height <= old.height &&
      camera.scale / old.scale <= margin && old.scale / camera.scale <= margin;
    if (fits && old.gradient === gradient && old.fadeTick === fadeTick && old.paths.length === end - start &&
        old.paths.every((path, i) => path === world.paths[start + i])) return old;

    // At a distant zoom most of the viewport can be empty. Crop the bitmap
    // to the actual paths within the overscan, including both ends of a stroke.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = start; i < end; i++) {
      if (world.paths[i].points.length < 2) continue;
      const line = traceLine(world.paths[i]);
      minX = Math.min(minX, line.left); minY = Math.min(minY, line.top);
      maxX = Math.max(maxX, line.right); maxY = Math.max(maxY, line.bottom);
    }
    const resolution = Math.min(camera.scale, Math.sqrt(2000000 / (width * height)));
    const pad = 3 + 3 / resolution;
    const left = Math.max((W - width) / 2, minX - pad), top = Math.max((H - height) / 2, minY - pad);
    const right = Math.min((W + width) / 2, maxX + pad), bottom = Math.min((H + height) / 2, maxY + pad);
    const visible = right > left && bottom > top;
    const pixelsWide = visible ? Math.ceil((right - left) * resolution) : 1;
    const pixelsHigh = visible ? Math.ceil((bottom - top) * resolution) : 1;
    const image = old?.image || canvas(pixelsWide, pixelsHigh);
    if (image.width !== pixelsWide) image.width = pixelsWide;
    if (image.height !== pixelsHigh) image.height = pixelsHigh;
    const layer = image.getContext('2d');
    layer.resetTransform();
    layer.clearRect(0, 0, image.width, image.height);
    const rect = visible ? [left, top, pixelsWide / resolution, pixelsHigh / resolution] : null;
    if (rect) {
      layer.scale(resolution, resolution);
      layer.translate(-left, -top);
    }
    layer.lineCap = layer.lineJoin = 'round';
    for (let i = start; rect && i < end; i++) {
      const trace = world.paths[i], ended = world.trailEnds[trace.turnNumber - 1];
      trail(layer, trace, gradient, camera.scale, Math.max(0, world.trailTime - ended));
    }
    return {image, rect, width, height, gradient, fadeTick, scale: camera.scale, paths: world.paths.slice(start, end)};
  }

  function paintBackdrop(ctx, camera) {
    drawSpace(ctx, camera);
    for (const layer of [fadedTracks, fadingTracks]) {
      if (layer?.rect) ctx.drawImage(layer.image, ...layer.rect);
    }
  }

  function drawBackdrop(ctx, world, view, camera) {
    let completed = 0, faded = 0, points = 0;
    if (view.settings.trails) {
      for (const trace of world.paths) {
        const ended = world.trailEnds?.[trace.turnNumber - 1];
        if (ended == null) break;
        completed++;
        points += trace.points.length;
        if (world.trailTime - ended >= fadeSeconds) faded = completed;
      }
    }
    if (completed < 8 && points < 384) {
      completed = 0;
      fadedTracks = fadingTracks = null;
    } else {
      const gradient = view.settings.gradient;
      fadedTracks = trackLayer(fadedTracks, world, camera, gradient, 0, faded, 0);
      // A quarter second alters the opacity by less than one percentage point.
      fadingTracks = trackLayer(fadingTracks, world, camera, gradient, faded, completed, Math.floor(world.trailTime * 4));
    }
    const width = ctx.canvas.width, height = ctx.canvas.height;
    if (lastScale !== camera.scale) {
      // During a moving zoom the stars and the tracks have different parallax.
      lastScale = camera.scale;
      paintBackdrop(ctx, camera);
      return completed;
    }
    if (!backdrop || backdrop.width !== width || backdrop.height !== height || backdrop.zoom !== camera.zoom ||
        backdrop.scale !== camera.scale || backdrop.rotated !== camera.rotated || backdrop.long !== camera.width ||
        backdrop.short !== camera.height || backdrop.faded !== fadedTracks || backdrop.fading !== fadingTracks) {
      const image = backdrop?.image || canvas(width, height);
      if (image.width !== width) image.width = width;
      if (image.height !== height) image.height = height;
      const layer = image.getContext('2d', {alpha: false});
      layer.setTransform(ctx.getTransform());
      paintBackdrop(layer, camera);
      backdrop = {image, width, height, zoom: camera.zoom, scale: camera.scale, rotated: camera.rotated,
        long: camera.width, short: camera.height, faded: fadedTracks, fading: fadingTracks};
    }
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(backdrop.image, 0, 0);
    ctx.restore();
    return completed;
  }

  function directionMarkerPosition(shot, camera, panels) {
    const dx = shot.x - W / 2, dy = shot.y - H / 2;
    const inside = Math.abs(dx) <= camera.width / 2 && Math.abs(dy) <= camera.height / 2;
    if (inside && shot.leavingSince == null) return null;
    const pixel = 1 / camera.scale;
    const sx = (camera.rotated ? -dy : dx) / pixel, sy = (camera.rotated ? dx : dy) / pixel;
    if (inside && !panels.some(panel => sx >= panel.left - 4 && sx <= panel.right + 4 &&
      sy >= panel.top - 4 && sy <= panel.bottom + 4)) return null;
    const margin = 19; // CSS pixels around the marker, including its pointed tip.
    let fraction = Math.min(1, (camera.width / 2 - margin * pixel) / Math.abs(dx),
      (camera.height / 2 - margin * pixel) / Math.abs(dy));
    // Stop at the first panel edge along the bearing, including adjacent panels.
    for (const panel of panels) {
      const left = panel.left - margin, right = panel.right + margin;
      const top = panel.top - margin, bottom = panel.bottom + margin;
      if (sx) {
        const t = (sx > 0 ? left : right) / sx;
        if (t >= 0 && sy * t >= top && sy * t <= bottom) fraction = Math.min(fraction, t);
      }
      if (sy) {
        const t = (sy > 0 ? top : bottom) / sy;
        if (t >= 0 && sx * t >= left && sx * t <= right) fraction = Math.min(fraction, t);
      }
    }
    return { x: W / 2 + dx * fraction, y: H / 2 + dy * fraction };
  }

  function drawDirectionMarker(ctx, shot, position, camera, color) {
    const bearing = Math.atan2(shot.y - H / 2, shot.x - W / 2);
    ctx.save();
    ctx.translate(position.x, position.y);
    ctx.scale(1 / camera.scale, 1 / camera.scale);
    ctx.rotate(bearing);
    const size = shot.depth ? 9 : 12;
    // The point shows where the projectile is; the line inside shows its heading.
    ctx.fillStyle = '#101827';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, size, .56, TAU - .56);
    ctx.lineTo(size + 5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.rotate(Math.atan2(shot.vy, shot.vx) - bearing);
    polygon(ctx, [6, 0, -4, -4, -2, 0, -4, 4], '#fffce9');
    ctx.restore();
  }

  function screenPoint(point, camera) {
    const dx = (point.x - W / 2) * camera.scale, dy = (point.y - H / 2) * camera.scale;
    return camera.rotated ? { x: -dy, y: dx } : { x: dx, y: dy };
  }

  function escapeNoticeBounds(panels, area, size) {
    const {width, height} = size;
    const middle = (area.top + area.bottom - height) / 2;
    const gap = 6;
    let best, leastOverlap = Infinity;
    for (const left of [area.right - width, area.left]) {
      const right = left + width;
      const neighbours = panels.filter(panel => panel.right + gap > left && panel.left - gap < right);
      const candidates = [middle];
      for (const panel of neighbours) candidates.push(panel.top - gap - height, panel.bottom + gap);
      candidates.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
      for (const y of candidates) {
        const top = Math.max(area.top, Math.min(y, area.bottom - height));
        const bottom = top + height;
        let overlap = 0;
        for (const panel of neighbours) {
          overlap += Math.max(0, Math.min(bottom, panel.bottom + gap) - Math.max(top, panel.top - gap)) *
            (Math.min(right, panel.right + gap) - Math.max(left, panel.left - gap));
        }
        if (!overlap) return {left, right, top, bottom};
        if (overlap < leastOverlap) {
          best = {left, right, top, bottom};
          leastOverlap = overlap;
        }
      }
    }
    return best;
  }

  function drawEscapeLeaders(ctx, shots, markers, camera, notice) {
    // The HUD bounds and all line widths are in CSS pixels from the canvas centre.
    ctx.save();
    ctx.translate(W / 2, H / 2);
    if (camera.rotated) ctx.rotate(-Math.PI / 2);
    ctx.scale(1 / camera.scale, 1 / camera.scale);
    const leaders = new Path2D();
    const rings = new Path2D();
    for (const [index, shot] of shots.entries()) {
      if (shot.leavingSince == null) continue;
      const marker = markers[index];
      const {x, y} = screenPoint(marker || shot, camera);
      // Start just inside the nearest rounded edge, underneath the notice.
      const fromX = Math.max(notice.left + 8, Math.min(x, notice.right - 8));
      const fromY = Math.max(notice.top + 8, Math.min(y, notice.bottom - 8));
      const radius = marker ? (shot.depth ? 15 : 18) : (shot.depth ? 9 : 12);
      const distance = Math.hypot(fromX - x, fromY - y);
      if (distance > radius) {
        leaders.moveTo(fromX, fromY);
        leaders.lineTo(x + (fromX - x) * radius / distance, y + (fromY - y) * radius / distance);
      }
      rings.moveTo(x + radius, y);
      rings.arc(x, y, radius, 0, TAU);
    }
    ctx.strokeStyle = 'rgba(255, 228, 161, .22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.stroke(leaders);
    ctx.setLineDash([]);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#101727';
    ctx.stroke(rings);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffe4a1';
    ctx.stroke(rings);
    ctx.restore();
  }

  function draw(ctx, world, view) {
    const camera = view.camera || standardCamera;
    ctx.save();
    const completed = drawBackdrop(ctx, world, view, camera);
    if (view.settings.trails) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = completed; i < world.paths.length; i++) {
        const trace = world.paths[i];
        const end = world.trailEnds?.[trace.turnNumber - 1];
        const age = end === undefined ? 0 : Math.max(0, world.trailTime - end);
        trail(ctx, trace, view.settings.gradient, camera.scale, age, world.shotTails?.get(trace.id));
      }
      ctx.restore();
    }
    let planet = 0;
    for (const body of world.bodies) {
      const type = body.kind === 'hole' ? 'hole' : planet++ % surfaces.length;
      if (type === 'hole') drawHoleField(ctx, body, world.time, world.settings, camera.scale);
      else if (view.settings.moving) planetWake(ctx, body, world.time, camera.scale, type);
      const sprite = body.compact ? sphereSprite(type) : bodySprite(type);
      const side = body.r * (body.compact ? 2.02 : 400 / 98);
      ctx.drawImage(sprite, body.x - side / 2, body.y - side / 2, side, side);
    }
    // Show the contact surface briefly while the fragments are still nearby.
    for (let i = world.impacts.length - 1; i >= 0; i--) {
      const hit = world.impacts[i];
      const age = world.time - hit.time;
      if (age > .36) break;
      if (age < 0 || hit.kind === 'ship') continue;
      ctx.save();
      ctx.globalAlpha = .72 * (1 - age / .36);
      ctx.strokeStyle = hit.kind === 'hole' ? '#e4baff' : team[hit.owner];
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, 3 + 24 * age, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    for (let i = 0; i < world.ships.length; i++) {
      const lost = world.phase === 'won' && world.winner !== i;
      const vessel = world.ships[i];
      ship(ctx, vessel, i, view.angles[i], lost);
      smallShipLabel(ctx, vessel, i, camera);
      if (lost) {
        ctx.save();
        ctx.translate(vessel.x, vessel.y);
        ctx.scale(vessel.r / 22, vessel.r / 22);
        ctx.strokeStyle = '#ffdeac';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (let j = 0; j < 10; j++) {
          const a = j * TAU / 10;
          const length = j % 2 ? 29 : 37;
          ctx.moveTo(Math.cos(a) * 21, Math.sin(a) * 21);
          ctx.lineTo(Math.cos(a) * length, Math.sin(a) * length);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    if (world.phase === 'aim') aim(ctx, world, view);
    const panels = view.panels || [];
    const markerPanels = view.escapeNotice ? [...panels, view.escapeNotice] : panels;
    const markers = world.shots.map(shot => directionMarkerPosition(shot, camera, markerPanels));
    if (view.escapeNotice) drawEscapeLeaders(ctx, world.shots, markers, camera, view.escapeNotice);
    const pixelsPerUnit = (camera.rotated ? ctx.canvas.height : ctx.canvas.width) / camera.width;
    for (const [index, shot] of world.shots.entries()) {
      const color = trailColor(shot.owner, shot.power ?? view.powers[shot.owner], view.settings.gradient);
      if (markers[index]) {
        drawDirectionMarker(ctx, shot, markers[index], camera, color);
        // An on-screen projectile remains visible through the translucent HUD.
        if (shot.x < camera.left || shot.x > camera.left + camera.width ||
            shot.y < camera.top || shot.y > camera.top + camera.height) continue;
      }
      const radius = shot.depth ? Math.max(3.7, 2.5 / camera.scale) : Math.max(5.2, 3.5 / camera.scale);
      ctx.save();
      if (camera.zoom < .68) {
        ctx.lineWidth = 1.15 / camera.scale;
        ctx.strokeStyle = color;
        ctx.globalAlpha = Math.min(.75, (.68 - camera.zoom) * 4);
        const direction = Math.atan2(shot.vy, shot.vx);
        const ring = radius + (shot.depth ? 3 : 5) / camera.scale;
        for (const offset of [-1.25, 1.25]) {
          ctx.beginPath();
          ctx.arc(shot.x, shot.y, ring, direction + offset - .61, direction + offset + .61);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      drawShot(ctx, shot, radius, color, pixelsPerUnit);
      ctx.restore();
    }
    ctx.restore();
  }

  globalThis.OrbitaArt = {draw, trailColor, fadingTrails, escapeNoticeBounds};
})();
