'use strict';

const frames = require('../www/orbita/room-frames.js');

// One simulation tick and one delta per room, regardless of how many screens are watching.
function createFeeds(readFrame) {
  const feeds = new Map();
  let stopping = false;
  const event = data => 'data: ' + JSON.stringify(data) + '\n\n';

  function close(feed) {
    clearTimeout(feed.timer);
    feeds.delete(feed.id);
    for (const client of feed.clients) client.res.end();
  }

  function schedule(feed) {
    clearTimeout(feed.timer);
    const {world, joined} = feed.previous;
    const moving = joined && !world.aimHeld && (world.phase === 'flight' || world.phase === 'aim' &&
      (world.settings.moving || OrbitaPhysics.animatesHole(world.settings)));
    feed.timer = setTimeout(async () => {
      try {
        const state = await readFrame(feed.id);
        if (feeds.get(feed.id) === feed) publish(state, true);
      } catch {
        if (feeds.get(feed.id) === feed) close(feed);
      }
    }, moving ? 100 : 2200);
    feed.timer.unref();
  }

  function publish(state, heartbeat = false) {
    const feed = feeds.get(state.id);
    if (!feed) return;
    const current = state.seat === 0 ? state : {...state, seat: 0};
    const previous = feed.previous;
    const changed = current.revision > previous.revision;
    const patch = changed && frames.encode(previous, current);
    // Keyframes carry seat-specific metadata.
    const delta = patch && patch.base !== undefined ? event(patch) : null;
    const full = [];
    for (const client of feed.clients) {
      if (client.res.writableNeedDrain) {
        // Skip queued pictures and recover with one full frame after the socket drains.
        client.catchUp = true;
        if (Date.now() - client.lastWrite > 10000) client.res.destroy();
        continue;
      }
      let data;
      if (client.catchUp || changed && !delta) {
        full[client.seat] ??= event({...current, seat: client.seat});
        data = full[client.seat];
      } else if (changed) data = delta;
      else if (heartbeat) data = ': ping\n\n';
      if (data) {
        client.res.write(data);
        client.lastWrite = Date.now();
        client.catchUp = false;
      }
    }
    if (changed) feed.previous = current;
    schedule(feed);
  }

  function subscribe(state, res) {
    if (res.destroyed) return;
    if (stopping) { res.writeHead(503).end(); return; }
    let feed = feeds.get(state.id);
    if (feed) {
      const tabs = [...feed.clients].filter(client => client.seat === state.seat);
      if (tabs.length >= 2) throw Object.assign(new Error('Открыто несколько вкладок комнаты.'), {status: 429, code: 'busy'});
      publish(state);
    } else {
      feed = {id: state.id, previous: {...state, seat: 0}, clients: new Set()};
      feeds.set(feed.id, feed);
    }
    const client = {res, seat: state.seat, lastWrite: Date.now(), catchUp: false};
    feed.clients.add(client);
    res.once('close', () => {
      feed.clients.delete(client);
      if (!feed.clients.size && feeds.get(feed.id) === feed) close(feed);
    });
    res.writeHead(200, {'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform', 'X-Accel-Buffering': 'no'});
    res.write(event(state));
    schedule(feed);
  }
  return {subscribe, publish, closeAll() {
    stopping = true;
    for (const feed of feeds.values()) close(feed);
  }};
}
module.exports = {createFeeds};
