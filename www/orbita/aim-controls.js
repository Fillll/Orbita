(() => {
  'use strict';

  function connect({getWorld, getLaunchWorld, getAim, pause, resume, apply}) {
    const dialog = document.getElementById('aim-dialog');
    const title = document.getElementById('aim-secret');
    const status = document.getElementById('aim-status');
    const duration = document.getElementById('aim-duration');
    const buttons = [...dialog.querySelectorAll('[data-aim-mode]')];
    const long = buttons.find(b => b.dataset.aimMode === 'long');
    const tidal = buttons.find(b => b.dataset.aimMode === 'tidal');
    const storageKey = 'oliver.orbita.aimSeconds';
    let workerSource, job, taps = 0, firstTap = 0;
    const passes = new Map();
    let turnNumber;

    // Keep the flight and orbit solvers available for new workers while offline.
    function sourceURL() {
      if (!workerSource) {
        const urls = ['orbits', 'multi-orbits', 'hour-orbits', 'physics'].map(name =>
          document.querySelector('script[src^="' + name + '.js"]').src);
        urls.push(document.getElementById('aim-search-source').href);
        workerSource = Promise.all(urls.map(async url => {
          const response = await fetch(url);
          if (!response.ok) throw new Error('Не удалось загрузить подбор выстрела.');
          return response.blob();
        })).then(parts => URL.createObjectURL(new Blob(parts.flatMap(part => [part, '\n']),
          {type: 'text/javascript'}))).catch(error => { workerSource = null; throw error; });
      }
      return workerSource;
    }
    sourceURL().catch(() => {});
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (Number.isSafeInteger(saved) && saved >= 60) duration.value = saved;
    } catch { /* Storage is optional. */ }

    function stopJob() {
      if (!job) return;
      job.worker?.terminate();
      job.button.removeAttribute('aria-busy');
      job = null;
    }

    function updateDuration() {
      const seconds = duration.valueAsNumber;
      const limit = getWorld()?.settings.flightLimit;
      const valid = Number.isSafeInteger(seconds) && seconds >= 60;
      long.disabled = !valid || (limit > 0 && seconds >= limit);
      if (!valid) return 'Введи целое число от 60.';
      if (long.disabled) return 'Увеличь предел полёта в настройках для такого долгого выстрела.';
      return '';
    }

    function open() {
      const world = getWorld();
      if (!world || dialog.open) return;
      pause();
      if (world.turnNumber !== turnNumber) passes.clear();
      turnNumber = world.turnNumber;
      tidal.disabled = !world.settings.holes;
      status.textContent = updateDuration();
      dialog.showModal();
    }

    title.addEventListener('click', () => {
      const now = performance.now();
      if (!taps || now - firstTap > 2500) { taps = 0; firstTap = now; }
      if (++taps === 5) { taps = 0; open(); }
    });
    window.addEventListener('keydown', event => {
      if (event.code === 'KeyC' && event.shiftKey && !event.repeat &&
          !event.ctrlKey && !event.altKey && !event.metaKey && getWorld() && !dialog.open) {
        event.preventDefault();
        open();
      }
    });
    dialog.addEventListener('close', () => { stopJob(); resume(); });
    duration.addEventListener('input', () => {
      if (job?.mode === 'long') stopJob();
      const reason = updateDuration();
      if (!job) status.textContent = reason;
      if (Number.isSafeInteger(duration.valueAsNumber) && duration.valueAsNumber >= 60) {
        try { localStorage.setItem(storageKey, duration.value); } catch { /* Optional. */ }
      }
    });

    async function search(button) {
      const mode = button.dataset.aimMode;
      const world = getWorld();
      if (!world || !dialog.open || job?.mode === mode) return;
      stopJob();
      const current = job = {mode, button};
      const key = mode === 'long' ? mode + duration.value : mode;
      const pass = passes.get(key) || 0;
      passes.set(key, pass + 1);
      status.textContent = 'Ищем попадание…';
      button.setAttribute('aria-busy', 'true');
      function active() { return job === current && dialog.open && getWorld() === world; }
      function failed() {
        if (!active()) return;
        stopJob();
        status.textContent = 'Не удалось запустить расчёт. Попробуй ещё раз.';
      }
      try {
        const [url, launch] = await Promise.all([sourceURL(), getLaunchWorld(world)]);
        if (!active()) return;
        const {time, bodies, ships, turn, settings, orbit, escapeMass, gravityReach} = launch;
        const map = bodies[0];
        const catalogRecord = launch.catalogRecord ?? (map.family ? OrbitaCatalog.get(map.family, map.recordIndex - 1) : undefined);
        if (map.hourTrack) await OrbitaHour.ready;
        if (!active()) return;
        const worker = current.worker = new Worker(url);
        worker.onerror = failed;
        worker.onmessageerror = failed;
        let lastUpdate = 0;
        worker.onmessage = ({data}) => {
          if (!active()) return;
          if ('tried' in data) {
            const now = performance.now();
            if (now - lastUpdate > 1000) {
              status.textContent = 'Проверяем траекторию № ' + data.tried.toLocaleString('ru-RU');
              lastUpdate = now;
            }
            return;
          }
          stopJob();
          if (!data.result) {
            status.textContent = 'Попадание пока не найдено. Нажми на режим ещё раз для нового поиска.';
            return;
          }
          apply(data.result);
          dialog.close();
          document.getElementById('space').focus({preventScroll: true});
        };
        worker.postMessage({world: {time, bodies, ships, turn, settings, orbit, catalogRecord, escapeMass, gravityReach,
          aimSeconds: duration.valueAsNumber, ...getAim()}, mode, pass, hourModule: map.hourTrack ? OrbitaHour.module : undefined});
      } catch { failed(); }
    }
    for (const button of buttons) button.addEventListener('click', () => search(button));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && job) {
        stopJob();
        status.textContent = 'Поиск остановлен. Нажми на режим, чтобы продолжить.';
      }
    });
    return {reset() { taps = 0; passes.clear(); stopJob(); if (dialog.open) dialog.close(); }};
  }
  globalThis.OrbitaAimControls = {connect};
})();
