/* =========================================================================
   Net — live room state for شحات المدينة
   Transport: MQTT over secure WebSocket (public broker, no account).
   Every player publishes their own position on a retained topic; the broker
   holds the room state and pushes it to everyone else in the room.
   Swap BROKER/topics for our own ws:// server later without touching the game.
   ========================================================================= */
(function () {
  'use strict';

  const BROKER = 'wss://broker.emqx.io:8084/mqtt';
  const NS = 'beggar-city/v1/';

  const Net = {
    id: null,
    room: 'city',
    zone: 'center',
    name: '',
    status: 'idle',
    players: new Map(),
    client: null,
    lastSent: 0,
    spectate: false,
    sendGap: 110,
    staleMs: 14000,
    onStatus: null,
    onJoin: null,
    onLeave: null,
    onGift: null,

    topic() { return NS + this.room + '/p/'; },
    giftTopic() { return NS + this.room + '/gift/'; },

    connect(opts) {
      if (typeof mqtt === 'undefined') { this.setStatus('offline'); return; }
      this.id = opts.id;
      this.room = opts.room || 'city';
      this.name = opts.name || 'شحات';
      this.cls = opts.cls || 'street';
      this.zone = opts.zone || 'center';
      this.onStatus = opts.onStatus || null;
      this.onJoin = opts.onJoin || null;
      this.onLeave = opts.onLeave || null;
      this.onGift = opts.onGift || null;

      // The room link is shared outside the page (messaging, the Android app),
      // so it must name the public site, not whatever address we happen to run on.
      const shareBase = 'https://khattab-medical.github.io/shahat-elmedina/';
      this.shareUrl = shareBase + (this.room && this.room !== 'city' ? '?room=' + encodeURIComponent(this.room) : '');

      this.setStatus('connecting');
      const self = this;
      const client = mqtt.connect(BROKER, {
        clientId: 'bc_' + this.id,
        clean: true,
        keepalive: 30,
        reconnectPeriod: 2500,
        connectTimeout: 9000,
        protocolVersion: 4
      });
      this.client = client;

      // Never let a blocked or slow broker look like an endless "connecting".
      this.connTimer = setTimeout(() => { if (!client.connected) self.setStatus('offline'); }, 8000);
      client.on('connect', () => {
        if (self.connTimer) { clearTimeout(self.connTimer); self.connTimer = null; }
        client.subscribe([self.topic() + '+', self.giftTopic() + '+'], { qos: 0 }, (err) => {
          if (err) { self.setStatus('offline'); return; }
          self.setStatus('online');
          self.publish({ join: 1 });
        });
      });
      client.on('reconnect', () => self.setStatus('connecting'));
      client.on('close', () => { if (self.status === 'online') self.setStatus('connecting'); });
      client.on('error', () => self.setStatus('offline'));
      client.on('message', (topic, buf) => {
        let d;
        try { d = JSON.parse(buf.toString()); } catch (e) { return; }
        const gp = self.giftTopic();
        if (topic.indexOf(gp) === 0) {
          // gifts are addressed to one player, so the recipient is the topic, not the sender
          if (topic.slice(gp.length) !== self.id) return;
          if (!d || !d.g) return;
          if (self.onGift) self.onGift({ from: d.id || '', fromName: d.n || 'لاعب', gift: d.g, t: d.t || Date.now() });
          return;
        }
        const pid = topic.slice(self.topic().length);
        if (!pid || pid === self.id) return;
        if (!d || d.bye) {
          if (self.players.delete(pid) && self.onLeave) self.onLeave(pid);
          return;
        }
        if (d.t && Date.now() - d.t > self.staleMs) return; // stale retained message from a closed tab
        const prev = self.players.get(pid);
        const rec = prev || { id: pid, x: d.x, y: d.y, tx: d.x, ty: d.y, f: 1, m: 0, name: d.n, cls: d.c, level: d.l, zone: d.z || 'center', walkT: 0, seen: 0, fresh: true };
        rec.tx = d.x; rec.ty = d.y; rec.f = d.f || 1; rec.m = d.m || 0;
        rec.name = d.n || rec.name || 'لاعب';
        rec.cls = d.c || rec.cls; rec.level = d.l || rec.level;
        rec.zone = d.z || rec.zone || 'center';
        rec.seen = Date.now();
        if (!prev) { rec.x = d.x; rec.y = d.y; self.players.set(pid, rec); if (self.onJoin) self.onJoin(rec); }
      });

      window.addEventListener('beforeunload', () => this.leave());
      window.addEventListener('pagehide', () => this.leave());
      setInterval(() => this.dropStale(), 5000);
      setInterval(() => this.publish(), 1500);
    },

    publish(extra) {
      if (this.spectate) return;
      if (!this.client || !this.client.connected) return;
      const p = window.__bc ? window.__bc.player : { x: 0, y: 0, face: 1, moving: false };
      const payload = Object.assign({
        n: this.name, c: this.cls, l: window.__bc ? window.__bc.state.level : 1, z: this.zone,
        x: Math.round(p.x), y: Math.round(p.y), f: p.face || 1, m: p.moving ? 1 : 0,
        t: Date.now()
      }, extra || {});
      this.client.publish(this.topic() + this.id, JSON.stringify(payload), { qos: 0, retain: true });
    },

    // Send one gift to one player. Not retained: a gift is an event, not room state.
    sendGift(toId, key) {
      if (!this.client || !this.client.connected || !toId || !key) return false;
      this.client.publish(this.giftTopic() + toId, JSON.stringify({ g: key, id: this.id, n: this.name, t: Date.now() }), { qos: 0, retain: false });
      return true;
    },

    // Watching someone: stop publishing our own player so we never appear as a second character.
    setSpectator(on) {
      this.spectate = !!on;
      if (!this.client || !this.client.connected) return;
      if (on) {
        this.client.publish(this.topic() + this.id, JSON.stringify({ bye: 1 }), { qos: 0, retain: true });
      } else {
        this.publish({ join: 1 });
      }
    },

    tick(now, moving) {
      if (!this.client || !this.client.connected) return;
      const gap = moving ? this.sendGap : 1000;
      if (now - this.lastSent < gap) return;
      this.lastSent = now;
      this.publish();
    },

    update(dt) {
      const now = Date.now();
      for (const p of this.players.values()) {
        const k = Math.min(1, dt * 12);
        p.x += (p.tx - p.x) * k;
        p.y += (p.ty - p.y) * k;
        if (p.m) p.walkT = (p.walkT || 0) + dt * 8;
        if (p.fresh && (Math.abs(p.tx - p.x) > 1 || Math.abs(p.ty - p.y) > 1)) p.fresh = false;
      }
    },

    dropStale() {
      const now = Date.now();
      for (const [pid, p] of this.players) {
        if (now - p.seen > this.staleMs) { this.players.delete(pid); if (this.onLeave) this.onLeave(pid); }
      }
    },

    leave() {
      if (this.client && this.client.connected) {
        this.client.publish(this.topic() + this.id, JSON.stringify({ bye: 1 }), { qos: 0, retain: true });
        this.client.end(true);
      }
    },

    // Moving to another zone: tell the room, so the player list shows where everyone is.
    setZone(z) {
      if (!z || z === this.zone) return;
      this.zone = z;
      if (!this.client || !this.client.connected) return;
      this.publish({ join: 1 });
    },

    countHere() {
      let n = 0;
      for (const p of this.players.values()) if ((p.zone || 'center') === this.zone) n++;
      return n;
    },

    setStatus(s) {
      if (this.status === s) return;
      this.status = s;
      if (this.onStatus) this.onStatus(s, this.players.size);
    },

    count() { return this.players.size; }
  };

  window.Net = Net;
})();
