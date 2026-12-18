(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const canvas = byId('space');
  const ctx = canvas.getContext('2d', {alpha: false});
  const dialog = byId('settings');
  const aimDialog = byId('aim-dialog');
  const names = ['Комета', 'Искра'];
  const turns = ['Ход «Кометы»', 'Ход «Искры»'];
  const defaults = {
    trails: true, gradient: true, fragments: 1, fragmentCount: 0, holes: false,
    holeSpin: true, holePulse: true, holeTides: true,
    moving: true, bodyCount: 3, flightLimit: 0, keepFragmentSpeed: false, orbit: 'random', orbitIndex: 0
  };
  const storageKey = 'oliver.orbita.settings.v1';
  const holeEffects = ['holeSpin', 'holePulse', 'holeTides'];
  const switches = ['trails', 'gradient', 'holes', ...holeEffects, 'moving', 'keepFragmentSpeed'];

  const bodyCountSelect = byId('body-count');
  const orbitSelect = byId('orbit');
  const orbitIndex = byId('orbit-index');
  const generationsSelect = byId('fragment-generations');
  const fragmentCountSelect = byId('fragment-count');
  const orbitOptions = globalThis.OrbitaOrbits.options;
  orbitSelect.replaceChildren(new Option('Случайная', 'random'));
  const groups = new Map();
  for (const option of orbitOptions) {
    const groupName = option.count ? 'Научные каталоги' : 'Конфигурации';
    if (!groups.has(groupName)) {
      const group = document.createElement('optgroup');
      group.label = groupName;
      orbitSelect.append(group);
      groups.set(groupName, group);
    }
    groups.get(groupName).append(new Option(option.name, option.id));
  }
  const catalogueCount = orbitOptions.reduce((sum, option) => sum + (option.count || 0), 0);
  byId('catalog-size').textContent = 'Орбит в научных каталогах: ' + catalogueCount.toLocaleString('ru-RU') + '.';

  function loadSettings() {
    const saved = { ...defaults };
    try {
      const value = JSON.parse(localStorage.getItem(storageKey));
      for (const key of switches) {
        if (typeof value?.[key] === 'boolean') saved[key] = value[key];
      }
      for (const key of ['fragments', 'fragmentCount']) {
        if (Number.isInteger(value?.[key]) && value[key] >= 0 && value[key] <= 10) saved[key] = value[key];
      }
      if (Number.isInteger(value?.bodyCount) && value.bodyCount >= 3 && value.bodyCount <= 10) {
        saved.bodyCount = value.bodyCount;
      }
      if ([0, 60, 180, 600].includes(value?.flightLimit)) saved.flightLimit = value.flightLimit;
      const orbit = orbitOptions.find(option => option.id === value?.orbit);
      if (orbit) {
        saved.orbit = orbit.id;
        if (Number.isInteger(value.orbitIndex) && value.orbitIndex > 0 && value.orbitIndex <= orbit.count) {
          saved.orbitIndex = value.orbitIndex;
        }
      }
    } catch { /* Settings are optional when browser storage is unavailable. */ }
    return saved;
  }

  const startingPower = 33;
  const view = { settings: loadSettings(), angles: [0, 180], powers: [startingPower, startingPower], round: 0 };
  const score = [0, 0];
  let world;
  let onlineRound = 0;
  const roomMotion = new OrbitaRoomMotion();
  let roomPreview = null;
  let preparedAim = null;
  let lastFour;
  let roundRequest = 0;
  let pendingSettings = null;
  let frame = 0;
  let lastTime = null;
  let elapsed = 0;
  const tick = 1 / 120;
  const boostInterval = 10;
  let flightSeconds = 0;
  let quietSeconds = 0;
  let speed = 1;

  const timerDisplay = byId('flight-timer');
  const speedDisplay = byId('flight-speed');
  const zoomDisplay = byId('camera-zoom');
  const escapeNotice = byId('escape-notice');
  const escapeMessage = byId('escape-message');
  const escapeTime = byId('escape-time');
  const powerDisplay = byId('power-value');
  const angleDisplay = byId('angle-value');
  const aimFormat = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function updateReadings(secondsInFlight) {
    const tenths = Math.floor(secondsInFlight * 10 + 1e-7);
    const seconds = String(Math.floor(tenths / 10) % 60).padStart(2, '0');
    const time = Math.floor(tenths / 600) + ':' + seconds + ',' + tenths % 10;
    const rate = speed < 1000000 ? '×' + speed : '×2^' + Math.round(Math.log2(speed));
    const percent = view.camera.zoom * 100;
    // Below 10%, show tenths and reserve "1%" for the actual zoom limit.
    const rounded = percent < 10 ? Math.round(percent * 10) / 10 : Math.round(percent);
    const scale = rounded === 1 && view.camera.zoom > minZoom ? '>1%' : String(rounded).replace('.', ',') + '%';
    if (timerDisplay.textContent !== time) timerDisplay.textContent = time;
    if (speedDisplay.textContent !== rate) speedDisplay.textContent = rate;
    if (zoomDisplay.textContent !== scale) zoomDisplay.textContent = scale;
    // Arm once per shot on the same rounded reading that the player sees.
    if (!rooms.active && world.phase === 'flight' && rounded <= 50) world.escapeChecksArmed = true;
  }

  function updateEscapeNotice(scene) {
    if (pendingSettings || scene.phase !== 'flight' || scene.escapeNoticeUntil == null) {
      if (!escapeNotice.hidden) escapeNotice.hidden = true;
      view.escapeNotice = null;
      return;
    }
    const count = scene.shots.reduce((n, shot) => n + (shot.leavingSince != null), 0);
    const message = count > 1 ? 'Снаряды покидают систему · ' + count : 'Снаряд покидает систему';
    const remaining = Math.max(0, Math.ceil(scene.escapeNoticeUntil - scene.trailTime - 1e-8)) + ' с';
    if (escapeTime.textContent !== remaining) escapeTime.textContent = remaining;
    if (escapeNotice.hidden || escapeMessage.textContent !== message) {
      escapeNotice.hidden = false;
      escapeMessage.textContent = message;
      byId('announce').textContent = message;
      measurePanels();
    }
  }

  function resetSpeed() {
    quietSeconds = 0;
    speed = 1;
    elapsed = 0;
  }

  function flightDelta(seconds) {
    flightSeconds += seconds;
    let simulated = 0;
    while (quietSeconds + seconds + 1e-9 >= boostInterval) {
      const remaining = boostInterval - quietSeconds;
      simulated += remaining * speed;
      seconds = Math.max(0, seconds - remaining);
      quietSeconds = 0;
      speed = Math.min(Number.MAX_VALUE, speed * 2);
    }
    quietSeconds += seconds;
    return simulated + seconds * speed;
  }

  const arenaWidth = 1000;
  const arenaHeight = 560;
  // Cap the moving canvas at roughly a 1920×1200 framebuffer on large HiDPI screens.
  // Layout, HUD, pointer input and the camera all use the full CSS viewport.
  const pixelBudgets = [1920 * 1200, 1600 * 900, 1280 * 750, arenaWidth * arenaHeight];
  let qualityLevel = 0;
  let measuredFrames = 0, slowFrames = 0, measuredSeconds = 0;
  let cssWidth = Math.max(1, canvas.clientWidth);
  let cssHeight = Math.max(1, canvas.clientHeight);
  const minZoom = OrbitaPhysics.minZoom;
  const held = new Map();
  let arrowStep = 1;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let zoom = 1;
  let lastSnapshot = 0;
  let pointer = null;

  function measureFrameRate(seconds) {
    // Measure delivered animation frames. Timing draw() misses deferred raster and compositing.
    if (seconds <= 0 || seconds > 1) {
      measuredFrames = slowFrames = measuredSeconds = 0;
      return;
    }
    measuredFrames++;
    measuredSeconds += seconds;
    // Only fall back to arena resolution when even the smaller buffer stays below 20 fps.
    const pixels = canvas.width * canvas.height;
    const nearMinimum = qualityLevel >= pixelBudgets.length - 2 || pixels * .95 <= pixelBudgets.at(-2);
    if (seconds > (nearMinimum ? .05 : .025)) slowFrames++;
    if (measuredSeconds < 1.25 || measuredFrames < 6) return;
    if (slowFrames > measuredFrames / 2 && qualityLevel < pixelBudgets.length - 1) {
      // Do not resize a small display already running below the lower budget.
      const next = pixelBudgets.findIndex((budget, i) =>
        i > qualityLevel && budget < pixels * .95);
      if (next >= 0) qualityLevel = next;
    } else if (slowFrames < measuredFrames * .05 && qualityLevel > 0 && measuredFrames / measuredSeconds > 53) {
      if (measuredSeconds < 20) return;
      qualityLevel--;
    }
    measuredFrames = slowFrames = measuredSeconds = 0;
  }

  function cameraBounds(cssWidth, cssHeight) {
    const rotated = cssHeight > cssWidth;
    const long = rotated ? cssHeight : cssWidth;
    const short = rotated ? cssWidth : cssHeight;
    const baseScale = Math.min(long / arenaWidth, short / arenaHeight, rotated ? (view.portraitScaleLimit ?? Infinity) : Infinity);
    return { rotated, long, short, baseScale };
  }

  function updateCamera(dt, scene = world) {
    const bounds = cameraBounds(cssWidth, cssHeight);
    let target = 1;
    for (const shot of scene.shots) {
      const x = Math.abs(shot.x - arenaWidth / 2) * bounds.baseScale;
      const y = Math.abs(shot.y - arenaHeight / 2) * bounds.baseScale;
      target = Math.min(target, bounds.long * .46 / x, bounds.short * .46 / y);
    }
    target = Math.max(minZoom, target);
    if (target < zoom || reducedMotion.matches) zoom = target;
    else zoom += (target - zoom) * (1 - Math.exp(-3 * dt));
    if (Math.abs(target - zoom) < 0.002) zoom = target;
  }

  function draw(scene = roomMotion.display || world) {
    if (!scene) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(pixelBudgets[qualityLevel] / (cssWidth * cssHeight)));
    const width = Math.round(cssWidth * ratio);
    const height = Math.round(cssHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const { rotated, long, short, baseScale } = cameraBounds(cssWidth, cssHeight);
    const scale = zoom * baseScale;
    const w = long / scale, h = short / scale;
    view.camera = { zoom, minZoom, scale, rotated, width: w, height: h, left: (arenaWidth - w) / 2, top: (arenaHeight - h) / 2 };
    ctx.setTransform(width / cssWidth, 0, 0, height / cssHeight, width / 2, height / 2);
    if (rotated) ctx.rotate(Math.PI / 2);
    ctx.scale(scale, scale);
    ctx.translate(-arenaWidth / 2, -arenaHeight / 2);
    updateReadings(roomMotion.display ? roomMotion.flightSeconds : flightSeconds);
    updateEscapeNotice(scene);
    if (rooms.active && world.phase === 'aim') {
      // Reuse the authoritative short guide between packets. Local angle or power edits are immediate.
      const angle = view.angles[world.turn], power = view.powers[world.turn];
      const epoch = world.settings.moving || (world.settings.holes && world.settings.holePulse) ? world.time : 0;
      if (!roomPreview || roomPreview.epoch !== epoch || roomPreview.angle !== angle || roomPreview.power !== power) {
        roomPreview = {epoch, angle, power, points: OrbitaPhysics.preview(world, angle, power)};
      }
      view.aimPoints = roomPreview.points;
    } else {
      view.aimPoints = null;
    }
    OrbitaArt.draw(ctx, scene, view);
  }

  function stateSnapshot() {
    if (!world) return;
    // Sample live positions without serializing the accumulated player trails.
    canvas.dataset.state = JSON.stringify({
      round: view.round, score, turn: world.turn, turnNumber: world.turnNumber,
      phase: world.phase, winner: world.winner, ships: world.ships, bodies: world.bodies,
      orbit: world.orbit, speed, quietSeconds, flightSeconds, flightTime: world.flightTime,
      settings: view.settings, time: world.time, paths: world.paths.length, shots: world.shots.length,
      positions: world.shots.map(({x, y, mass, depth, leavingSince}) => ({x, y, mass, depth, leaving: leavingSince != null})),
      escapeChecksArmed: world.escapeChecksArmed, camera: view.camera,
      depth: world.paths.reduce((max, path) => Math.max(max, path.depth), 0),
      angles: view.angles, powers: view.powers, lastEvent: world.lastEvent
    });
  }

  function showAim() {
    powerDisplay.textContent = aimFormat.format(view.powers[world.turn]) + '%';
    angleDisplay.textContent = aimFormat.format(view.angles[world.turn]) + '°';
  }

  function sync() {
    const aiming = world.phase === 'aim';
    const won = world.phase === 'won';
    const flying = world.phase === 'flight';
    const player = won ? world.winner : world.turn;
    document.body.dataset.player = player;
    byId('round-label').textContent = 'Раунд ' + String(view.round).padStart(2, '0');
    byId('turn-number').textContent = 'Ход ' + String(world.turnNumber).padStart(2, '0');
    byId('score').textContent = score.join(' : ');
    byId('score').setAttribute('aria-label', 'Счёт ' + score.join(' — '));
    const result = 'Победа «' + (player === 0 ? 'Кометы' : 'Искры') + '»!';
    byId('turn').textContent = won ? 'Раунд окончен' : names[player];
    byId('result').hidden = !won;
    byId('victory').textContent = won ? result : '';
    byId('fire').disabled = !canAim();
    byId('aim-secret').disabled = !canAim();
    byId('new-round').disabled = byId('play-again').disabled = rooms.active && !rooms.canNext;
    byId('fire-label').textContent = won ? 'Итог' : flying ? 'Полёт' : 'Выстрел';
    const messages = {
      miss: 'Снаряд покинул систему.',
      timeout: 'Время полёта вышло.',
      planet: 'Попадание в планету.',
      hole: 'Чёрная дыра поглотила снаряд.',
      tide: 'У чёрной дыры сработал приливный разрыв.'
    };
    const hint = won ? 'Попадание в корабль!' : flying ? 'Планеты притягивают снаряд.' :
      (preparedAim?.message || messages[world.lastEvent] || 'Целься в корабль соперника нажатием на поле.');
    byId('hint').textContent = hint;
    byId('hint').hidden = !aiming || (!world.lastEvent && !preparedAim);
    byId('announce').textContent = won ? result : flying ? 'Стреляет «' + names[player] + '».' : turns[player] + '. ' + hint;
    showAim();
    draw();
    stateSnapshot();
  }

  function stopClock() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = null;
    elapsed = 0;
  }

  function animate(time) {
    frame = 0;
    if (dialog.open || aimDialog.open || rooms.dialogOpen || document.hidden) return;
    measureFrameRate(lastTime === null ? 0 : (time - lastTime) / 1000);
    if (rooms.active) {
      const scene = roomMotion.sample(time) || world;
      if (held.size && canAim()) repeatArrows(time);
      updateCamera(lastTime === null ? 0 : Math.min(.1, Math.max(0, (time - lastTime) / 1000)), scene);
      lastTime = time;
      draw(scene);
      if (time - lastSnapshot >= 120) {
        stateSnapshot();
        lastSnapshot = time;
      }
      runClock();
      return;
    }
    const activeSeconds = lastTime === null ? 0 : Math.max(0, (time - lastTime) / 1000);
    const dt = Math.min(activeSeconds, 0.1);
    lastTime = time;
    world.trailTime += activeSeconds;
    if (world.phase === 'aim' && held.size) repeatArrows(time);
    const previousPhase = world.phase;
    const impacts = world.impacts.length;
    const projectiles = world.shots.length;
    const delta = previousPhase === 'flight' ? flightDelta(activeSeconds) : dt;
    elapsed = Math.min(Number.MAX_VALUE, elapsed + delta);
    // At very high warp, give rendering and input a turn without enlarging collision steps.
    const deadline = performance.now() + 7;
    const stepsPerCheck = Math.max(1, Math.floor(64 / Math.max(1, projectiles)));
    let steps = 0;
    while (elapsed >= tick) {
      OrbitaPhysics.step(world, tick);
      elapsed -= tick;
      if (world.phase !== previousPhase) break;
      if (world.impacts.length !== impacts || world.shots.length !== projectiles) {
        // Show the impact immediately. At continuous speed, carry the remaining simulated time into the next frame.
        if (!world.settings.keepFragmentSpeed) resetSpeed();
        break;
      }
      if (++steps % stepsPerCheck === 0 && (steps >= 16384 || performance.now() >= deadline)) {
        break;
      }
    }
    updateCamera(dt);
    if (world.phase !== previousPhase) {
      resetSpeed();
      if (world.phase === 'won') score[world.winner]++;
      sync();
      if (world.phase === 'won') byId('play-again').focus({ preventScroll: true });
    } else {
      draw();
      if (time - lastSnapshot >= 120) {
        stateSnapshot();
        lastSnapshot = time;
      }
    }
    runClock();
  }

  function runClock() {
    if (!world || pendingSettings || frame || dialog.open || aimDialog.open || rooms.dialogOpen || document.hidden) return;
    if (rooms.active) {
      if (rooms.connected && (roomMotion.active(performance.now()) || held.size || (zoom !== 1 && world.phase !== 'flight'))) {
        frame = requestAnimationFrame(animate);
      }
      return;
    }
    if (preparedAim && world.phase === 'aim' && OrbitaPhysics.dynamicAim(world.settings)) {
      stopClock();
      stateSnapshot();
      return;
    }
    const active = world.phase === 'flight' || (world.phase === 'aim' &&
      (view.settings.moving || OrbitaPhysics.animatesHole(view.settings) || held.size ||
       (view.settings.trails && OrbitaArt.fadingTrails(world))));
    if (active || zoom !== 1) frame = requestAnimationFrame(animate);
    else {
      stopClock();
      stateSnapshot();
    }
  }

  function heading(ship, point) {
    return (Math.round(Math.atan2(ship.y - point.y, point.x - ship.x) * 180 / Math.PI) + 360) % 360;
  }

  function attemptTitle(count, attempt) {
    return count + (count === 4 ? ' тела' : ' тел') + ' · попытка № ' + attempt;
  }

  function showOrbitTitle(orbit) {
    let title = 'Неподвижные планеты';
    if (orbit?.attempt) {
      title = attemptTitle(view.settings.bodyCount, orbit.attempt) + ' · ' + orbit.name;
    } else if (orbit?.index) {
      title = 'Каталог · ' + orbit.name + ' · № ' + orbit.index;
    } else if (orbit) {
      // The settings list gives each built-in generator a consistent type number.
      const type = orbitOptions.filter(option => !option.count).findIndex(option => option.id === orbit.id) + 1;
      title = 'Тип ' + type + ' · ' + orbit.name;
    }
    byId('map-title').textContent = title;
  }

  function beginRound(next, resolved, candidate) {
    const nextWorld = OrbitaPhysics.createRound(resolved, candidate);
    if (candidate && next.bodyCount === 4) lastFour = candidate;
    view.settings = next;
    world = nextWorld;
    flightSeconds = 0;
    showOrbitTitle(world.orbit);
    resetSpeed();
    held.clear();
    pointer = null;
    zoom = 1;
    world.turn = view.round % 2;
    view.round++;
    view.angles = world.ships.map((ship, i) => (heading(ship, world.ships[1 - i]) + (i === 0 ? 8 : -8) + 360) % 360);
    view.powers = [startingPower, startingPower];
    sync();
    runClock();
  }

  async function findOrbit(count, request) {
    const search = OrbitaMultiOrbits.createSearch(count, lastFour);
    while (request === roundRequest) {
      byId('map-title').textContent = 'Ищем устойчивую орбиту… ' + attemptTitle(count, search.attempt);
      // Paint the search status and accept input between short batches of candidates.
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      await OrbitaHour.ready;
      if (request !== roundRequest) return null;
      const deadline = performance.now() + 4;
      for (let i = 0; i < 128; i++) {
        const candidate = search.next();
        if (candidate) return candidate;
        if (performance.now() >= deadline) break;
      }
    }
    return null;
  }

  async function newRound(next = pendingSettings ?? view.settings, fromSettings = false) {
    if (rooms.active) return false;
    const request = ++roundRequest;
    aimControls.reset();
    preparedAim = null;
    const settingsChanged = next !== view.settings;
    stopClock();
    held.clear();
    pointer = null;
    pendingSettings = next;
    escapeNotice.hidden = true;
    byId('fire').disabled = true;
    byId('aim-secret').disabled = true;
    byId('result').hidden = true;
    byId('hint').hidden = true;
    byId('map-title').textContent = 'Загружаем орбиту…';
    try {
      let resolved = next;
      let candidate;
      if (next.moving && next.bodyCount > 3) candidate = await findOrbit(next.bodyCount, request);
      else if (next.moving) resolved = await OrbitaOrbits.prepare(next);
      if (request !== roundRequest) return false;
      pendingSettings = null;
      beginRound(next, resolved, candidate);
      if (settingsChanged) saveSettings(next);
      return true;
    } catch (error) {
      if (request !== roundRequest) return false;
      pendingSettings = null;
      const tight = error?.code === 'ORBIT_TOO_TIGHT';
      const fallbackNeeded = !world;
      if (fallbackNeeded) {
        const fallback = { ...next, moving: false };
        beginRound(fallback, fallback);
        if (tight) saveSettings(fallback);
      } else {
        showOrbitTitle(world.orbit);
        sync();
        runClock();
      }
      const message = tight ? error.message : 'Не удалось открыть орбиту. Попробуй ещё раз в настройках.';
      if (tight && fromSettings) {
        byId('orbit-error').textContent = message;
        byId('orbit-error').hidden = false;
        stopClock();
        if (!dialog.open) dialog.showModal();
        (orbitIndex.disabled ? orbitSelect : orbitIndex).focus();
        byId('orbit-error').scrollIntoView({ block: 'nearest' });
        return false;
      }
      const hint = fallbackNeeded ? message + ' Открыта карта с неподвижными планетами.' : message;
      byId('hint').textContent = hint;
      byId('hint').hidden = false;
      byId('announce').textContent = hint;
      return false;
    }
  }

  function canAim() {
    return world?.phase === 'aim' && !pendingSettings && (!rooms.active || rooms.canAim);
  }

  function fire() {
    if (!canAim() || dialog.open || aimDialog.open || rooms.dialogOpen) return;
    held.clear();
    pointer = null;
    if (rooms.active) {
      rooms.fire(view.angles[world.turn], view.powers[world.turn]);
      return;
    }
    if (OrbitaPhysics.fire(world, view.angles[world.turn], view.powers[world.turn])) {
      preparedAim = null;
      flightSeconds = 0;
      lastTime = performance.now();
      resetSpeed();
      sync();
      runClock();
    }
  }

  function clearPreparedAim() {
    if (!preparedAim) return;
    preparedAim = null;
    if (rooms.active) rooms.releaseAim();
    sync();
    runClock();
  }

  function restoreManualAim() {
    if (!preparedAim) return;
    view.angles[world.turn] = preparedAim.angle;
    view.powers[world.turn] = preparedAim.power;
    preparedAim = null;
  }

  function adjust(rotation, powerChange) {
    clearPreparedAim();
    const player = world.turn;
    const hundredths = Math.round((view.angles[player] + rotation) * 100);
    view.angles[player] = ((hundredths % 36000 + 36000) % 36000) / 100;
    view.powers[player] = limitPower(view.powers[player] + powerChange);
    showAim();
  }

  function limitPower(power) {
    return Math.max(1, Math.min(100, Math.round(power * 100) / 100));
  }

  function pointOnMap(event) {
    const rect = canvas.getBoundingClientRect();
    const dx = (event.clientX - rect.left - rect.width / 2) / view.camera.scale;
    const dy = (event.clientY - rect.top - rect.height / 2) / view.camera.scale;
    return view.camera.rotated
      ? { x: arenaWidth / 2 + dy, y: arenaHeight / 2 - dx }
      : { x: arenaWidth / 2 + dx, y: arenaHeight / 2 + dy };
  }

  function aimAt(event) {
    clearPreparedAim();
    const ship = world.ships[world.turn];
    const point = pointOnMap(event);
    const distance = Math.hypot(point.x - ship.x, point.y - ship.y);
    if (distance > 2) view.angles[world.turn] = heading(ship, point);
    if (pointer.dragging) {
      const change = Math.round((distance - pointer.distance) / 2);
      view.powers[world.turn] = limitPower(pointer.power + change);
    }
    showAim();
    stateSnapshot();
    // A high-rate mouse or trackpad can deliver several updates in one screen refresh.
    if (!frame) frame = requestAnimationFrame(animate);
  }

  canvas.addEventListener('pointerdown', event => {
    if (!canAim() || !event.isPrimary || event.button !== 0) return;
    const ship = world.ships[world.turn];
    const point = pointOnMap(event);
    pointer = {
      id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false,
      power: view.powers[world.turn], distance: Math.hypot(point.x - ship.x, point.y - ship.y)
    };
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    aimAt(event);
  });
  canvas.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId || !canAim()) return;
    if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 5) pointer.dragging = true;
    aimAt(event);
  });
  canvas.addEventListener('lostpointercapture', () => { pointer = null; });
  byId('fire').addEventListener('click', fire);

  const arrows = {
    ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]
  };

  function repeatArrows(time) {
    let rotation = 0, power = 0;
    for (const [key, nextRepeat] of held) {
      if (time < nextRepeat) continue;
      const [turn, boost] = arrows[key];
      const interval = 1000 / (turn ? 84 : 42);
      const count = 1 + Math.floor((time - nextRepeat) / interval);
      held.set(key, nextRepeat + count * interval);
      rotation += turn * count;
      power += boost * count;
    }
    if (rotation || power) adjust(rotation * arrowStep, power * arrowStep);
  }

  function updateArrowStep(event) {
    arrowStep = event.altKey ? .01 : event.ctrlKey ? .1 : 1;
  }

  document.addEventListener('keydown', event => {
    if (!canAim() || dialog.open || aimDialog.open || rooms.dialogOpen || event.metaKey) return;
    updateArrowStep(event);
    if (Object.hasOwn(arrows, event.key)) {
      event.preventDefault();
      if (event.repeat || held.has(event.key)) return;
      canvas.focus({ preventScroll: true });
      held.set(event.key, performance.now() + 180);
      const [turn, power] = arrows[event.key];
      adjust(turn * arrowStep, power * arrowStep);
      stateSnapshot();
      if (!frame) frame = requestAnimationFrame(animate);
    } else if (event.code === 'Space' && !event.ctrlKey && !event.altKey &&
               (event.target === canvas || event.target === document.body)) {
      event.preventDefault();
      if (!event.repeat) fire();
    }
  });
  document.addEventListener('keyup', event => {
    updateArrowStep(event);
    held.delete(event.key);
  });
  window.addEventListener('blur', () => held.clear());
  for (const id of ['new-round', 'play-again']) byId(id).addEventListener('click', () => {
    if (rooms.active) rooms.next();
    else newRound();
    canvas.focus({ preventScroll: true });
  });

  function mapChanged(next) {
    const current = view.settings;
    if (next.moving !== current.moving || next.holes !== current.holes) return true;
    if (!next.moving) return false;
    return next.bodyCount !== current.bodyCount || (next.bodyCount === 3 &&
      (next.orbit !== current.orbit || next.orbitIndex !== current.orbitIndex));
  }

  function formValues() {
    const next = {
      fragments: Number(generationsSelect.value),
      fragmentCount: Number(fragmentCountSelect.value),
      flightLimit: Number(byId('flight-limit').value),
      bodyCount: Number(bodyCountSelect.value),
      orbit: orbitSelect.value,
      orbitIndex: Number(orbitIndex.value)
    };
    for (const key of switches) next[key] = byId(key).checked;
    return next;
  }

  function saveSettings(settings) {
    try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* In-memory play still works. */ }
  }

  function updateForm() {
    byId('orbit-error').hidden = true;
    byId('gradient').disabled = !byId('trails').checked;
    const holesEnabled = byId('holes').checked;
    for (const key of holeEffects) byId(key).disabled = !holesEnabled;
    const generations = Number(generationsSelect.value);
    fragmentCountSelect.disabled = generations === 0;
    const largestSplit = Number(fragmentCountSelect.value) || 3;
    byId('fragment-limit').hidden = largestSplit ** generations <= OrbitaPhysics.maxFragmentBranches;
    const moving = byId('moving').checked;
    const generated = moving && Number(bodyCountSelect.value) > 3;
    bodyCountSelect.disabled = !moving;
    byId('orbit-row').hidden = generated;
    byId('catalog-info').hidden = generated;
    byId('generated-map-info').hidden = !generated;
    orbitSelect.disabled = !moving || generated;
    const option = orbitOptions.find(item => item.id === orbitSelect.value);
    const indexed = !!option?.count && !orbitSelect.disabled;
    byId('orbit-index-row').hidden = !indexed;
    orbitIndex.disabled = !indexed;
    if (indexed) {
      orbitIndex.max = option.count;
      orbitIndex.placeholder = 'Случайный (1–' + option.count + ')';
    }
    const current = byId('current-orbit');
    current.hidden = !moving || !world?.orbit;
    if (!current.hidden) {
      const orbit = world.orbit;
      const family = orbitOptions.find(item => item.id === orbit.catalogue?.family);
      const source = family ? ' Основа — ' + family.name + ' № ' + orbit.catalogue.index + '.' : '';
      current.textContent = 'На поле — ' + orbit.name + (orbit.index ? ' · № ' + orbit.index : '') +
        (orbit.attempt ? '. Орбита найдена с ' + orbit.attempt + '-й попытки.' : '') + source;
    }
    const regenerate = mapChanged(formValues());
    byId('apply').textContent = regenerate ? 'Начать новый раунд' : 'Сохранить';
  }
  byId('open-settings').addEventListener('click', () => {
    if (rooms.active && !rooms.snapshot) return;
    const settings = pendingSettings ?? view.settings;
    for (const key of switches) byId(key).checked = settings[key];
    bodyCountSelect.value = settings.bodyCount;
    orbitSelect.value = settings.orbit;
    orbitIndex.value = settings.orbitIndex || '';
    byId('flight-limit').value = settings.flightLimit;
    generationsSelect.value = settings.fragments;
    fragmentCountSelect.value = settings.fragmentCount;
    updateForm();
    for (const group of dialog.querySelectorAll('fieldset')) group.disabled = rooms.active;
    byId('room-settings-lock').hidden = !rooms.active;
    if (rooms.active) byId('apply').textContent = 'Готово';
    held.clear();
    stopClock();
    dialog.showModal();
  });
  orbitSelect.addEventListener('change', () => { orbitIndex.value = ''; });
  dialog.addEventListener('change', updateForm);
  orbitIndex.addEventListener('input', updateForm);
  byId('close-settings').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', runClock);
  dialog.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    if (rooms.active) {
      dialog.close();
      return;
    }
    const next = formValues();
    const regenerate = !world || pendingSettings || mapChanged(next);
    dialog.close();
    if (regenerate) {
      await newRound(next, true);
    } else {
      const shotRules = ['fragments', 'fragmentCount', 'flightLimit', 'keepFragmentSpeed', ...holeEffects];
      if (shotRules.some(key => view.settings[key] !== next[key])) {
        aimControls.reset();
        restoreManualAim();
      }
      view.settings = next;
      Object.assign(world.settings, {
        fragments: next.fragments, fragmentCount: next.fragmentCount, flightLimit: next.flightLimit,
        keepFragmentSpeed: next.keepFragmentSpeed,
        holeSpin: next.holeSpin, holePulse: next.holePulse, holeTides: next.holeTides
      });
      sync();
      runClock();
      saveSettings(next);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      held.clear();
      roomMotion.clear();
      stopClock();
    } else runClock();
  });
  const panels = Array.from(document.querySelectorAll('.status, .orbit-heading, .field-tools, .aim, #fire, .flight-readings'));
  const escapeLayer = escapeNotice.parentElement;
  const shotHint = byId('hint');
  function measurePanels() {
    const field = canvas.getBoundingClientRect();
    const cx = field.left + field.width / 2, cy = field.top + field.height / 2;
    function bounds(panel) {
      const rect = panel.getBoundingClientRect();
      return { left: rect.left - cx, right: rect.right - cx, top: rect.top - cy, bottom: rect.bottom - cy };
    }
    view.panels = panels.map(bounds);
    if (!shotHint.hidden) view.panels.push(bounds(shotHint));
    // In portrait the ship centres are at most 40 units sideways and 404 vertically
    // from centre. Include 38 units for a full-size ship in any firing direction.
    view.portraitScaleLimit = Math.min(...view.panels.map(rect => {
      const horizontalGap = Math.max(1, rect.left - 4, -rect.right - 4);
      const verticalGap = Math.max(1, rect.top - 4, -rect.bottom - 4);
      return Math.max(horizontalGap / (40 + 38), verticalGap / (404 + 38));
    }));
    if (!escapeNotice.hidden) {
      const area = bounds(escapeLayer);
      view.escapeNotice = OrbitaArt.escapeNoticeBounds(view.panels, area, escapeNotice.getBoundingClientRect());
      escapeNotice.style.transform = 'translate(' + (view.escapeNotice.left - area.left) + 'px, ' +
        (view.escapeNotice.top - area.top) + 'px)';
    }
  }
  const layout = new ResizeObserver(() => {
    cssWidth = Math.max(1, canvas.clientWidth);
    cssHeight = Math.max(1, canvas.clientHeight);
    measurePanels();
    draw();
    stateSnapshot();
  });
  for (const element of [canvas, ...panels, shotHint, escapeLayer, escapeNotice]) layout.observe(element);
  const aimControls = OrbitaAimControls.connect({
    getWorld: () => canAim() && !dialog.open && !rooms.dialogOpen ? world : null,
    getLaunchWorld: current => rooms.active && OrbitaPhysics.dynamicAim(current.settings) ? rooms.holdAim() : current,
    getAim: () => ({aimAngle: view.angles[world.turn], aimPower: view.powers[world.turn]}),
    pause() { held.clear(); pointer = null; stopClock(); },
    resume() {
      if (rooms.active && !preparedAim) rooms.releaseAim();
      runClock();
    },
    apply({angle, power, time, curvature}) {
      preparedAim ??= {angle: view.angles[world.turn], power: view.powers[world.turn]};
      view.angles[world.turn] = angle;
      view.powers[world.turn] = power;
      const seconds = time.toLocaleString('ru-RU', {maximumFractionDigits: 1});
      const bend = curvature === undefined ? '' : ' · суммарный поворот ' +
        Math.round(curvature * 180 / Math.PI).toLocaleString('ru-RU') + '°';
      preparedAim.message = 'Прицел готов · полёт ' + seconds + ' с' + bend;
      sync();
      byId('announce').textContent = preparedAim.message + '. Нажми «Выстрел».';
    }
  });
  function applyRoomState(state) {
    const incoming = state.world;
    const fresh = onlineRound !== state.round;
    const holdChanged = !!incoming.aimHeld !== !!world?.aimHeld;
    const transition = fresh || incoming.phase !== world.phase || incoming.turnNumber !== world.turnNumber;
    const now = performance.now();
    if (transition) {
      ++roundRequest;
      pendingSettings = null;
      held.clear();
      pointer = null;
      preparedAim = null;
      roomPreview = null;
      aimControls.reset();
      stopClock();
    }
    if (fresh) {
      world = {...incoming};
      onlineRound = view.round = state.round;
      view.settings = incoming.settings;
      zoom = 1;
      showOrbitTitle(world.orbit);
    } else {
      // Keep the current turn's identity while the worker is searching.
      Object.assign(world, incoming);
    }
    if (transition || incoming.phase !== 'aim' || state.seat !== incoming.turn) {
      view.angles = state.angles.slice();
      view.powers = state.powers.slice();
    }
    score[0] = state.score[0];
    score[1] = state.score[1];
    speed = state.speed;
    quietSeconds = state.quietSeconds;
    flightSeconds = state.flightSeconds;
    roomMotion.receive(state, now);
    const scene = roomMotion.sample(now);
    if (transition) {
      updateCamera(0, scene);
      sync();
    } else if (holdChanged || (!frame && !document.hidden && !roomMotion.active(now))) {
      draw(scene);
      stateSnapshot();
    }
    runClock();
  }

  const rooms = OrbitaRooms.connect({
    getSettings: () => ({...(pendingSettings ?? view.settings)}),
    onState: applyRoomState,
    onAimLost() {
      aimControls.reset();
      restoreManualAim();
      if (world) sync();
      if (canAim()) {
        const message = 'Момент старта изменился. Подбери выстрел ещё раз.';
        byId('hint').textContent = byId('announce').textContent = message;
        byId('hint').hidden = false;
      }
      runClock();
    },
    onAvailability() {
      if (rooms.active && !rooms.connected) {
        rooms.releaseAim();
        aimControls.reset();
        restoreManualAim();
        roomMotion.clear();
      }
      if (rooms.active || rooms.dialogOpen) stopClock();
      if (!canAim() || rooms.dialogOpen) {
        held.clear();
        pointer = null;
      }
      if (world) sync();
      if (world && !rooms.dialogOpen) runClock();
    }
  });
  if (!rooms.active) newRound();
})();
