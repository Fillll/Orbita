(() => {
  'use strict';

  const base = '/api/orbita/rooms';
  const byId = id => document.getElementById(id);
  const names = ['Комета', 'Искра'];
  const roomId = () => /^#room=([0-9a-f]{32})$/.exec(location.hash)?.[1] || '';
  const storageKey = id => 'oliver.orbita.seat.' + id;

  function readToken(id) {
    for (const store of ['localStorage', 'sessionStorage']) {
      try {
        const value = window[store].getItem(storageKey(id));
        if (/^[0-9a-f]{64}$/.test(value)) return value;
      } catch { /* Storage may be disabled in this browser. */ }
    }
    return '';
  }

  function remember(id, token) {
    for (const store of ['localStorage', 'sessionStorage']) {
      try {
        window[store].setItem(storageKey(id), token);
        return;
      } catch { /* Fall back to the next store or the current page. */ }
    }
  }

  function newToken() {
    return Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('');
  }

  async function request(path, token, body, signal, keepalive = false) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(path, {method: body ? 'POST' : 'GET', headers, cache: 'no-store', keepalive,
      body: body ? JSON.stringify(body) : undefined, signal});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.error || ''), {code: data.code, status: response.status});
    if (!data.world || !/^[0-9a-f]{32}$/.test(data.id)) throw new Error('Ответ комнаты не получен.');
    return data;
  }

  function movingScene(state) {
    return state?.joined && !state.world.aimHeld && (state.world.phase === 'flight' || (state.world.phase === 'aim' &&
      (state.world.settings.moving || OrbitaPhysics.animatesHole(state.world.settings))));
  }

  function canRetryFeed(state, connected, retry, now) {
    if (!retry) return true;
    if (now < retry.after) return false;
    if (!connected || !movingScene(state)) return true;
    // Keep continuous polling through a flight and through the aim that just
    // suffered a stall. The next player can try the stream on a fresh turn.
    return state.world.phase === 'aim' && (state.round !== retry.round || state.world.turnNumber !== retry.turn);
  }

  async function readFeed(url, token, control, receive, knownState) {
    // A buffering proxy can deliver headers without ever forwarding a frame.
    let timeout;
    const arm = ms => {
      clearTimeout(timeout);
      timeout = setTimeout(() => control.abort(), ms);
    };
    // Six missed 100 ms updates exhaust the aim forecast and the flight interpolation buffer.
    const motionDeadline = 600;
    arm(movingScene(knownState) ? motionDeadline : 2500);
    try {
      const response = await fetch(url, {headers: {Authorization: 'Bearer ' + token, Accept: 'text/event-stream'},
        cache: 'no-store', signal: control.signal});
      if (!response.ok || !response.headers.get('Content-Type')?.startsWith('text/event-stream') || !response.body) {
        throw new Error('Поток комнаты недоступен.');
      }
      const stream = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '', baseline = null;
      while (true) {
        const {value, done} = await stream.read();
        if (done) throw new Error('Соединение с комнатой закрылось.');
        buffer += decoder.decode(value, {stream: true});
        const before = baseline;
        let next, updated = false, heartbeat = false, firstMotion;
        while ((next = buffer.indexOf('\n\n')) !== -1) {
          const line = buffer.slice(0, next);
          buffer = buffer.slice(next + 2);
          if (line.startsWith(':')) { heartbeat = true; continue; }
          if (!line.startsWith('data: ')) throw new Error('Не удалось прочитать кадр.');
          baseline = OrbitaRoomFrames.decode(baseline, JSON.parse(line.slice(6)));
          if (!baseline) throw new Error('Нужен новый кадр комнаты.');
          if (movingScene(baseline)) firstMotion ??= baseline.world.trailTime;
          else firstMotion = undefined;
          updated = true;
        }
        // Decode the whole burst before switching transports so no turn or impact is lost.
        if (updated) {
          receive(baseline);
          if (!movingScene(baseline)) arm(6500);
          else {
            if (baseline.world.trailTime - firstMotion >= motionDeadline / 1000) {
              throw new Error('Кадры комнаты приходят с задержкой.');
            }
            if (!movingScene(before) || before.world.trailTime !== baseline.world.trailTime) arm(motionDeadline);
          }
        } else if (heartbeat && !movingScene(baseline || knownState)) arm(6500);
      }
    } finally {
      control.abort();
      clearTimeout(timeout);
    }
  }

  function connect({getSettings, onState, onAvailability, onAimLost}) {
    const dialog = byId('room-dialog');
    const indicator = byId('room-indicator');
    const description = byId('room-description');
    const defaultDescription = description.textContent;
    const message = byId('room-message');
    const link = byId('room-link');
    let id = roomId();
    let token = id ? readToken(id) : '';
    let state = null;
    let connected = false;
    let blocked = false;
    let intent = '';
    let actionToken = '';
    let returnFromSettings = false;
    let failure = '';
    let pollTimer, reader, failures = 0;
    let readingFeed = false, feedRetry = null;

    let hold = null, lastRelease = Promise.resolve();

    // A browser can disappear at any point between opening the finder and
    // firing. Renew only while this particular tab is holding the launch time.
    function releaseAim(notify = false, sendRelease = true) {
      const old = hold;
      if (!old) return;
      hold = null;
      clearTimeout(old.timer);
      if (!sendRelease) {
        if (notify) onAimLost?.();
        return;
      }
      const release = () => request(old.url + '/aim-release', old.token, old.command, AbortSignal.timeout(8000), true).catch(() => {});
      // A new search must follow the release of the previous search on this turn.
      // If acquisition is in flight, release again after its reply in case of reordering.
      const sent = release();
      lastRelease = old.pending ? Promise.all([sent, old.pending.catch(() => {}).then(release)]) : sent;
      if (notify) onAimLost?.();
    }

    function renew(h) {
      h.timer = setTimeout(async () => {
        if (hold !== h) return;
        try {
          await request(h.url + '/aim-hold', h.token, {...h.command, renew: true}, AbortSignal.timeout(8000));
          if (hold === h) renew(h);
        } catch { if (hold === h) releaseAim(true); }
      }, 6000);
    }

    async function holdAim() {
      if (!canAim()) throw Error('Сейчас нельзя прицелиться.');
      if (hold) return hold.pending || hold.world;
      const h = hold = {token, url: base + '/' + id, instance: state.instance,
        command: {round: state.round, turnNumber: state.world.turnNumber, holdId: newToken()}};
      h.pending = (async () => {
        await lastRelease;
        if (hold !== h) throw Error('Подбор отменён.');
        const data = await request(h.url + '/aim-hold', h.token, h.command, AbortSignal.timeout(10000));
        if (hold !== h) throw Error('Подбор отменён.');
        if (!data.aimWorld || !data.world.aimHeld || data.instance !== h.instance ||
            state.revision > data.revision && !state.world.aimHeld) throw Error('Момент выстрела изменился.');
        h.world = data.aimWorld;
        delete data.aimWorld;
        if (data.revision >= state.revision) accept(data);
        renew(h);
        return h.world;
      })();
      try { return await h.pending; }
      catch (error) { if (hold === h) releaseAim(); throw error; }
      finally { h.pending = null; }
    }

    function canAim() {
      return !!(connected && !intent && state?.joined && state.world.phase === 'aim' && state.world.turn === state.seat);
    }

    function canNext() {
      return !!(connected && !intent && state?.joined && state.world.phase === 'won');
    }

    function shortStatus() {
      if (blocked) return 'Комната недоступна';
      if (!state) return token ? 'Подключение…' : 'Приглашение в игру';
      if (!connected) return 'Восстанавливаем связь…';
      if (!state.joined) return 'Ждём второго игрока';
      if (state.world.phase === 'won') return 'Ты — ' + names[state.seat];
      if (state.world.phase === 'flight') return 'Ты — ' + names[state.seat] + ' · полёт';
      if (state.world.aimHeld && state.world.turn !== state.seat) return 'Друг подбирает выстрел';
      return 'Ты — ' + names[state.seat] + (state.world.turn === state.seat ? ' · твой ход' : ' · ход друга');
    }

    function render() {
      document.body.classList.toggle('room-entry', !!id && !state);
      indicator.hidden = !id;
      const status = id ? shortStatus() : '';
      if (indicator.textContent !== status) indicator.textContent = status;
      indicator.dataset.mine = String(canAim());
      if (!dialog.open) return;
      byId('room-title').textContent = state ? 'Ваша комната' : id ? 'Приглашение в «Орбиту»' : 'Игра по ссылке';
      description.textContent = state ? (!state.joined ? 'Ты играешь за «Комету». Отправь другу ссылку, чтобы начать.' : status + '.') :
        id ? 'Друг приглашает тебя играть за «Искру». Присоединись, чтобы занять место в комнате.' : defaultDescription;
      const settings = state?.world.settings || getSettings();
      const count = settings.bodyCount;
      byId('room-map').textContent = (settings.moving ? count + (count <= 4 ? ' подвижные планеты' : ' подвижных планет') : 'Неподвижные планеты') +
        (settings.holes ? ' · с чёрной дырой' : ' · без чёрной дыры');
      byId('room-settings-name').textContent = state ? 'Настройки комнаты' : 'Настройки игры';
      byId('room-settings').hidden = !!id && !state;
      byId('room-settings').disabled = !!intent;
      byId('room-lock-note').hidden = !!id;
      byId('room-create').hidden = !!id;
      byId('room-create').disabled = !!intent;
      byId('room-join').hidden = !id || !!state || blocked || !!token && intent !== 'join';
      byId('room-join').disabled = !!intent;
      byId('room-invite').hidden = !state;
      byId('room-share').hidden = typeof navigator.share !== 'function';
      byId('room-retry').hidden = !id || !token || connected || blocked || !!intent || !failure;
      byId('room-close').disabled = intent === 'create';
      byId('room-local').hidden = !id;
      message.textContent = intent === 'create' ? 'Готовим карту…' : intent === 'join' ? 'Подключаемся…' : failure;
    }

    function show() {
      const opening = !dialog.open;
      if (opening) dialog.showModal();
      render();
      if (opening) {
        const primary = state ? 'room-copy' : !id ? 'room-create' : !token && !blocked ? 'room-join' : 'room-close';
        byId(primary).focus({preventScroll: true});
      }
      onAvailability();
    }

    function local() {
      history.replaceState(null, '', location.pathname + location.search);
      location.reload();
    }

    function enterField() {
      if (dialog.open) dialog.close();
      byId('space').focus({preventScroll: true});
    }

    function accept(data) {
      const couldAim = canAim(), couldContinue = canNext();
      const waiting = state && !state.joined;
      const updateControls = !state || !connected || failure || state.joined !== data.joined ||
        state.round !== data.round || state.world.phase !== data.world.phase || state.world.turn !== data.world.turn ||
        state.world.aimHeld !== data.world.aimHeld;
      state = data;
      id = data.id;
      connected = true;
      blocked = false;
      failures = 0;
      failure = '';
      if (!link.value || location.hash !== '#room=' + id) {
        const invite = new URL(location.pathname, location.origin);
        invite.hash = 'room=' + id;
        link.value = invite.href;
        if (location.hash !== invite.hash) history.replaceState(null, '', location.pathname + location.search + invite.hash);
      }
      if (hold && (hold.instance !== data.instance || hold.command.round !== data.round ||
          hold.command.turnNumber !== data.world.turnNumber || data.world.phase !== 'aim' || hold.world && !data.world.aimHeld)) {
        releaseAim(intent !== 'fire' && data.world.phase === 'aim', false);
      }
      onState(data);
      if (couldAim !== canAim() || couldContinue !== canNext()) onAvailability();
      if (waiting && data.joined && (dialog.open || document.activeElement === byId('open-room'))) enterField();
      if (updateControls) render();
    }

    function report(error) {
      if (error.code === 'full' || error.code === 'not_found') {
        blocked = true;
        connected = false;
        failure = error.code === 'full' ? 'В этой комнате уже два игрока. Попроси друга создать новую.' : 'Этой комнаты больше нет. Попроси друга прислать новую ссылку.';
      } else if (error.code === 'unauthorized') {
        token = '';
        state = null;
        connected = false;
        failure = 'Чтобы войти в эту комнату, нажми «Присоединиться».';
      } else if (error.status >= 400 && error.status < 500 && error.status !== 429) {
        failure = error.message || 'Не удалось выполнить ход. Проверь состояние комнаты.';
      } else {
        connected = false;
        failures++;
        failure = state || token && !intent ? 'Связь прервалась. Пробуем подключиться снова…' : 'Не удалось подключиться. Проверь интернет и попробуй ещё раз.';
      }
    }

    function schedule(delay, checkingFeed = false) {
      clearTimeout(pollTimer);
      if (!id || !token || blocked || intent || reader || document.hidden) return;
      const interval = failures ? Math.min(8000, 600 * 2 ** Math.min(failures, 4)) : movingScene(state) ? 90 : 700;
      pollTimer = setTimeout(() => poll(checkingFeed), delay ?? interval);
    }

    async function poll(checkingFeed) {
      if (intent || reader || document.hidden || blocked || !token) return;
      const control = reader = new AbortController();
      const useFeed = typeof ReadableStream === 'function' && canRetryFeed(state, connected, feedRetry, Date.now());
      readingFeed = useFeed;
      const deadline = useFeed ? null : setTimeout(() => control.abort(), checkingFeed ? 2500 : 9000);
      let first = true;
      let fallBack = false;
      const take = data => {
        if (reader !== control) return;
        const resuming = !state;
        // A POST can finish before an older frame already on the network. A new
        // connection can also resume from a durable checkpoint after a restart.
        if (state && connected && data.instance === state.instance && data.revision < state.revision) return;
        // A successful snapshot after a real polling failure also restores the
        // opportunity to use streaming, even if this is still the same turn.
        if (!useFeed && !checkingFeed && failures) feedRetry = null;
        if (first || !state || data.revision !== state.revision || !connected) accept(data);
        first = false;
        if (resuming && data.joined && dialog.open) enterField();
      };
      try {
        if (useFeed) await readFeed(base + '/' + id + '/stream', token, control, take, state);
        else take(await request(base + '/' + id, token, null, control.signal));
      } catch (error) {
        if (reader !== control) return;
        if (useFeed) {
          feedRetry = {after: Date.now() + 20000, round: state?.round, turn: state?.world.turnNumber};
          fallBack = true;
        }
        // A blocked stream can coexist with a healthy HTTP connection. Keep the
        // current seat and controls until the immediate snapshot request confirms a loss.
        if (!(fallBack && state && connected)) {
          const wasConnected = connected;
          report(error);
          if (wasConnected !== connected) onAvailability();
          if (blocked || !state && !fallBack) show();
        }
      } finally {
        clearTimeout(deadline);
        if (reader === control) {
          reader = null;
          readingFeed = false;
          render();
          schedule(fallBack ? 0 : undefined, fallBack);
        }
      }
    }

    async function send(action, body) {
      if (intent || blocked) return;
      clearTimeout(pollTimer);
      if (reader && !readingFeed) { reader.abort(); reader = null; }
      if (action === 'create' || action === 'join') {
        actionToken ||= token || newToken();
        body.token = actionToken;
        if (action === 'join') remember(id, actionToken);
      }
      const path = action === 'create' ? base : base + '/' + id + '/' + action;
      intent = action;
      failure = '';
      render();
      onAvailability();
      const control = new AbortController();
      const deadline = setTimeout(() => control.abort(), 45000);
      try {
        const data = await request(path, action === 'join' || action === 'create' ? '' : token, body, control.signal);
        if (action === 'create' || action === 'join') {
          token = actionToken;
          remember(data.id, token);
        }
        intent = '';
        if (!state || data.instance !== state.instance || !connected || data.revision >= state.revision) accept(data);
        if (action === 'join' && dialog.open) enterField();
      } catch (error) {
        if (error.code === 'aim_lost') releaseAim(true, false);
        report(error);
        if (blocked || !dialog.open && error.status >= 400 && error.status !== 409) show();
      } finally {
        clearTimeout(deadline);
        intent = '';
        render();
        onAvailability();
        schedule(0);
      }
    }

    byId('open-room').addEventListener('click', show);
    byId('room-create').addEventListener('click', () => send('create', {settings: getSettings()}));
    byId('room-join').addEventListener('click', () => send('join', {}));
    byId('room-close').addEventListener('click', () => dialog.close());
    byId('room-local').addEventListener('click', local);
    byId('room-retry').addEventListener('click', () => schedule(0));
    byId('room-settings').addEventListener('click', () => {
      returnFromSettings = true;
      dialog.close();
      byId('open-settings').click();
    });
    byId('settings').addEventListener('close', () => {
      if (returnFromSettings) {
        returnFromSettings = false;
        // Validation may reopen the settings dialog for an unavailable orbit.
        setTimeout(() => { if (!byId('settings').open) show(); }, 0);
      }
    });
    dialog.addEventListener('cancel', event => { if (intent === 'create') event.preventDefault(); });
    dialog.addEventListener('close', () => {
      if (id && !state && !returnFromSettings) { local(); return; }
      onAvailability();
    });
    byId('room-copy').addEventListener('click', async () => {
      const feedback = byId('room-copy-status');
      try {
        await navigator.clipboard.writeText(link.value);
        feedback.textContent = 'Ссылка скопирована.';
      } catch {
        link.focus();
        link.select();
        try { if (document.execCommand('copy')) { feedback.textContent = 'Ссылка скопирована.'; return; } } catch { /* Keep the link selected. */ }
        feedback.textContent = 'Ссылка выделена. Скопируй её и отправь другу.';
      }
    });
    byId('room-share').addEventListener('click', async () => {
      try { await navigator.share({title: 'Сыграем в «Орбиту»?', url: link.value}); }
      catch (error) { if (error.name !== 'AbortError') byId('room-copy').click(); }
    });
    function suspend() {
      releaseAim(true);
      clearTimeout(pollTimer);
      feedRetry = null;
      if (reader) reader.abort();
      reader = null;
      readingFeed = false;
      connected = false;
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) suspend();
      else schedule(0);
    });
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', () => schedule(0));
    window.addEventListener('online', () => { feedRetry = null; schedule(0); });
    window.addEventListener('hashchange', () => { if (roomId() !== id) location.reload(); });
    queueMicrotask(() => {
      if (!id) return;
      show();
      if (token) schedule(0);
    });
    return {
      get active() { return !!id; }, get canAim() { return canAim(); }, get canNext() { return canNext(); },
      get snapshot() { return state; }, get connected() { return connected; }, get seat() { return state?.seat; }, get dialogOpen() { return dialog.open; },
      holdAim, releaseAim,
      fire(angle, power) {
        if (canAim()) return send('fire', {round: state.round, turnNumber: state.world.turnNumber, angle, power,
          ...(hold && {holdId: hold.command.holdId})});
      },
      next() { if (canNext()) return send('next', {round: state.round}); }
    };
  }

  globalThis.OrbitaRooms = {connect};
  if (typeof module !== 'undefined') module.exports = {readFeed, canRetryFeed};
})();
