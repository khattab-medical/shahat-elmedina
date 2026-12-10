/* =========================================================================
   شحات المدينة — standalone web game
   No SDK, no assets, no network. Everything is drawn procedurally.
   ========================================================================= */
(function () {
  'use strict';

  /* ------------------------------ utils ------------------------------ */
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rndi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const hyp = (dx, dy) => Math.sqrt(dx * dx + dy * dy);
  const fmt = (n) => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  /* ------------------------------ theme ------------------------------ */
  const THEME = {
    grass: '#cdd9a6', sand: '#e3d3a8', road: '#4a4f5c', roadEdge: '#3c414d',
    sidewalk: '#cfcabb', curb: '#a9a496', lane: '#f2e9c9',
    building: ['#e8cfa8', '#d9b892', '#e5d7c3', '#cbb7a3', '#dcc4a0', '#c9a98a'],
    roof: ['#b0714f', '#9a6247', '#a8794f', '#8e6a55'],
    window: '#9fd2e8', windowNight: '#ffd98a',
    tree: '#5f9b52', treeDark: '#447a3c', trunk: '#7a5a3f',
    coin: '#ffc93c', coinEdge: '#d99b16',
    skin: ['#f2c9a0', '#e0ab7d', '#c98d5f', '#a86b41'],
    cloth: ['#e05a4f', '#3f7fd6', '#43a86a', '#f0a92c', '#8a63c9', '#e07fa6', '#38a3a5', '#c9552f']
  };

  /* ------------------------------ save ------------------------------- */
  const SAVE_KEY = 'beggar_city_v1';
  const fresh = () => ({
    name: '', cls: null, coins: 20, hearts: 3, maxHearts: 3, xp: 0, level: 1, energy: 100, maxEnergy: 100,
    inventory: [], missions: {}, stats: { collected: 0, begs: 0, carBegs: 0, bought: 0, earned: 0, hits: 0 },
    day: 1, time: 0.34, soundOn: true, started: false, best: 0, zone: 'center',
    daily: null, today: null, streak: { days: 0, last: '' }, ach: {}, seen: {}
  });
  let S = fresh();

  function saveGame() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* private mode */ }
  }
  function loadGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return null;
      const base = fresh();
      return Object.assign(base, o, {
        stats: Object.assign(base.stats, o.stats || {}),
        missions: o.missions || {},
        inventory: Array.isArray(o.inventory) ? o.inventory : []
      });
    } catch (e) { return null; }
  }

  /* --------------------------- game data ----------------------------- */
  const MISSIONS = [
    { id: 'm1', title: 'اجمع 10 عملات من الأرض', reward: 50, xp: 40, goal: 10, of: (s) => s.stats.collected },
    { id: 'm2', title: 'اطلب من 8 أشخاص', reward: 120, xp: 70, goal: 8, of: (s) => s.stats.begs },
    { id: 'm3', title: 'اشتري حاجة من المتجر', reward: 40, xp: 30, goal: 1, of: (s) => s.stats.bought },
    { id: 'm4', title: 'اقف على الإشارة واطلب من 5 عربيات', reward: 150, xp: 90, goal: 5, of: (s) => s.stats.carBegs },
    { id: 'm5', title: 'اوصل للمستوى 3', reward: 200, xp: 0, goal: 3, of: (s) => s.level },
    { id: 'm6', title: 'اجمع 60 عملة من الأرض', reward: 300, xp: 150, goal: 60, of: (s) => s.stats.collected },
    { id: 'm7', title: 'اكسب 500 عملة في المجموع', reward: 500, xp: 250, goal: 500, of: (s) => s.stats.earned }
  ];

  const SHOP = [
    { id: 'cap', name: 'كاب', icon: 'i-cap', price: 30, desc: 'على دماغك، وبيخليك أخف شوية (+5% سرعة)' },
    { id: 'shirt', name: 'تيشيرت نضيف', icon: 'i-shirt', price: 60, desc: 'الناس بتحترمك أكتر: +1 عملة على كل طلب' },
    { id: 'bag', name: 'شنطة', icon: 'i-bag', price: 80, desc: 'بتجمع العملات من بعيد (مدى أكبر)' },
    { id: 'shoes', name: 'جزمة سريعة', icon: 'i-shoe', price: 100, desc: 'بتجري أسرع بكتير (+18% سرعة)' },
    { id: 'charm', name: 'خرزة حظ', icon: 'i-charm', price: 120, desc: 'ناس أكتر تقولك أيوه (+20% فرصة)' },
    { id: 'tea', name: 'شاي', icon: 'i-tea', price: 12, desc: 'بيرجّع الطاقة على الآخر (حاجة تستهلكها)', consumable: true }
  ];

  const GIFTS = [
    { id: 'rose', name: 'وردة', icon: 'i-flower', color: '#ff8fb1', price: 5 },
    { id: 'sweet', name: 'حلوى', icon: 'i-candy', color: '#7fd6ff', price: 10 },
    { id: 'box', name: 'صندوق', icon: 'i-gift', color: '#ffd75e', price: 20 }
  ];

  const CLASS_INFO = {
    street: { name: 'شحات الشارع', speed: 1.2, begCool: 4.5, regen: 1.25, carBonus: 1 },
    signal: { name: 'شحات الإشارة', speed: 1, begCool: 7, regen: 1, carBonus: 1.8 }
  };

  const has = (id) => S.inventory.indexOf(id) >= 0;

  /* ------------------------------ audio ------------------------------ */
  /* ------------------------------- sound ------------------------------
     A small WebAudio engine: a street ambience bed, a quiet music pad,
     engine tones for the nearest cars, footsteps on the surface under the
     player, and one-shots for events. No audio files, so it costs nothing
     to download; everything is synthesised from one shared noise buffer. */
  const Sfx = {
    ctx: null, master: null, sfxBus: null, ambBus: null, musBus: null,
    on: true, ready: false, noise: null, eng: [], musTimer: null,
    stepPhase: 0, hornT: 5, passT: 2, ducked: false, ambSwell: null, lastPass: null,

    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = this.ctx = new AC();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -20; comp.ratio.value = 3.5;
        comp.attack.value = 0.005; comp.release.value = 0.2;
        this.master = ctx.createGain(); this.master.gain.value = this.on ? 0.55 : 0;
        this.master.connect(comp); comp.connect(ctx.destination);
        this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 0.9; this.sfxBus.connect(this.master);
        this.ambBus = ctx.createGain(); this.ambBus.gain.value = 0.5; this.ambBus.connect(this.master);
        this.musBus = ctx.createGain(); this.musBus.gain.value = 0.5; this.musBus.connect(this.master);
        const n = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
        const d = n.getChannelData(0);
        let last = 0;
        for (let i = 0; i < d.length; i++) {
          const w = Math.random() * 2 - 1;
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.4;
        }
        this.noise = n;
        this.ready = true;
        this.startAmbience();
        this.startMusic();
        this.loadSamples();
      } catch (e) { this.ctx = null; this.ready = false; }
    },

    samples: {}, sampleList: ['amb-city', 'horn', 'pass-horn', 'coin', 'step-ground', 'engine-idle', 'market-chatter', 'step-stone-1', 'step-stone-2', 'step-asphalt-1', 'step-asphalt-2', 'thud', 'hospital-room'],
    loops: {},
    loading: false, bed: null, synthBed: null,
    loadSamples() {
      if (this.loading || !this.ctx) return;
      this.loading = true;
      for (const n of this.sampleList) {
        fetch('audio/' + n + '.ogg')
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('http ' + r.status))))
          .then((b) => new Promise((res, rej) => this.ctx.decodeAudioData(b, res, rej)))
          .then((buf) => {
            this.samples[n] = buf;
            if (n === 'amb-city') this.startSampleBed(buf);
            if (n === 'engine-idle' || n === 'market-chatter' || n === 'hospital-room') this.startLoop(n, buf);
          })
          .catch(() => {});
      }
    },
    // a looping recording whose loudness is set every frame from what is near the player
    startLoop(name, buf) {
      if (this.loops[name] || !this.ctx) return;
      const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true;
      const g = this.ctx.createGain(); g.gain.value = 0;
      s.connect(g); g.connect(this.ambBus); s.start();
      this.loops[name] = g;
    },
    play(name, vol, rate) {
      if (!this.ready || !this.on || !this.samples[name]) return false;
      const ctx = this.ctx;
      const s = ctx.createBufferSource();
      s.buffer = this.samples[name];
      s.playbackRate.value = rate || 1;
      const g = ctx.createGain();
      g.gain.value = vol == null ? 0.2 : vol;
      s.connect(g); g.connect(this.sfxBus);
      s.start();
      return true;
    },
    // the recorded street bed replaces the synthetic one, which is kept quiet underneath
    startSampleBed(buf) {
      const ctx = this.ctx;
      if (this.bed) return;
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
      const g = ctx.createGain(); g.gain.value = 0;
      s.connect(g); g.connect(this.ambBus); s.start();
      g.gain.setTargetAtTime(0.85, ctx.currentTime, 1.2);
      this.bed = g;
      if (this.synthBed) this.synthBed.gain.setTargetAtTime(0.1, ctx.currentTime, 2.5);
    },
    applyOn() {
      if (!this.ready) return;
      this.master.gain.setTargetAtTime(this.on ? 0.55 : 0, this.ctx.currentTime, 0.04);
    },

    tone(freq, dur, type, vol, slideTo, delay) {
      if (!this.ready || !this.on) return;
      const ctx = this.ctx, t = ctx.currentTime + (delay || 0);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.08, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t); o.stop(t + dur + 0.03);
    },

    nz(vol, dur, type, freq, q, delay) {
      if (!this.ready || !this.on) return;
      const ctx = this.ctx, t = ctx.currentTime + (delay || 0);
      const s = ctx.createBufferSource(); s.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = type || 'bandpass'; f.frequency.value = freq || 900; f.Q.value = q || 1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(this.sfxBus);
      s.start(t, Math.random() * 1.2); s.stop(t + dur + 0.02);
    },

    // city bed: low traffic rumble that breathes, plus a thinner layer of far traffic
    startAmbience() {
      const ctx = this.ctx, t = ctx.currentTime;
      const a = ctx.createBufferSource(); a.buffer = this.noise; a.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 0.7;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 55;
      const ag = ctx.createGain(); ag.gain.value = 0.42;
      this.synthBed = ag;
      a.connect(lp); lp.connect(hp); hp.connect(ag); ag.connect(this.ambBus); a.start();
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06;
      const lg = ctx.createGain(); lg.gain.value = 110;
      lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
      const b = ctx.createBufferSource(); b.buffer = this.noise; b.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1050; bp.Q.value = 0.9;
      const bg = ctx.createGain(); bg.gain.value = 0.05;
      b.connect(bp); bp.connect(bg); bg.connect(this.ambBus); b.start();
      this.ambSwell = bg;
      const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11;
      const lg2 = ctx.createGain(); lg2.gain.value = 0.035;
      lfo2.connect(lg2); lg2.connect(bg.gain); lfo2.start();
      this.ambBus.gain.setTargetAtTime(0.5, t, 1.2);
    },

    // a slow, quiet pad; four chords, none of them sad
    startMusic() {
      const ctx = this.ctx;
      const chord = (freqs, dur) => {
        const t = ctx.currentTime;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.05, t + dur * 0.35);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500;
        g.connect(lp); lp.connect(this.musBus);
        for (const f of freqs) {
          const o = ctx.createOscillator();
          o.type = 'triangle'; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 9;
          o.connect(g); o.start(t); o.stop(t + dur + 0.1);
        }
      };
      const prog = [
        [146.83, 220.0, 293.66, 370.0],
        [130.81, 196.0, 261.63, 329.63],
        [110.0, 164.81, 220.0, 277.18],
        [123.47, 185.0, 246.94, 311.13]
      ];
      let i = 0;
      const next = () => {
        if (!this.ready) return;
        chord(prog[i % prog.length], 9.5); i++;
        this.musTimer = setTimeout(next, 8200);
      };
      next();
    },

    duck(on) {
      if (!this.ready || on === this.ducked) return;
      this.ducked = on;
      const t = this.ctx.currentTime;
      this.musBus.gain.setTargetAtTime(on ? 0.1 : 0.5, t, 0.35);
      this.ambBus.gain.setTargetAtTime(on ? 0.2 : 0.5, t, 0.35);
    },

    surfaceAt(x, y) {
      for (const rx of ROADS_X) if (Math.abs(x - rx) < ROAD_HALF) return 'road';
      for (const ry of ROADS_Y) if (Math.abs(y - ry) < ROAD_HALF) return 'road';
      for (const l of LINES) {
        if (l.axis === 'v' && Math.abs(x - l.at) < 26) return 'pave';
        if (l.axis === 'h' && Math.abs(y - l.at) < 26) return 'pave';
      }
      return 'ground';
    },

    step(surface, loud) {
      const f = surface === 'road' ? 760 : surface === 'pave' ? 1450 : 620;
      const v = (loud || 1);
      if (surface === 'ground' && this.play('step-ground', 0.2 * v, 0.9 + Math.random() * 0.2)) return;
      const k = 1 + Math.floor(Math.random() * 2);
      if (surface === 'pave' && this.play('step-stone-' + k, 0.35 * v, 0.95 + Math.random() * 0.1)) return;
      if (surface === 'road' && this.play('step-asphalt-' + k, 0.4 * v, 0.95 + Math.random() * 0.1)) return;
      this.nz(0.05 * v, 0.075, 'bandpass', f, 1.1);
      this.nz(0.028 * v, 0.05, 'lowpass', 320, 0.7);
    },

    engineVoice(i) {
      if (this.eng[i]) return this.eng[i];
      const ctx = this.ctx;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const o2 = ctx.createOscillator(); o2.type = 'square';
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 1.4;
      const g2 = ctx.createGain(); g2.gain.value = 0.3;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(this.ambBus);
      o.start(); o2.start();
      this.eng[i] = { o, o2, lp, g };
      return this.eng[i];
    },

    // called every frame with the player, so distance decides what you hear
    tick(dt, pl) {
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      if (this.on && world && world.cars && pl) {
        const near = [];
        for (const c of world.cars) {
          const d = Math.hypot(c.x - pl.x, c.y - pl.y);
          if (d < 640) near.push({ c, d });
        }
        near.sort((a, b) => a.d - b.d);
        if (this.loops['engine-idle']) {
          const nd = near[0] ? near[0].d : 9999;
          this.loops['engine-idle'].gain.setTargetAtTime(Math.min(0.22, 0.5 / (1 + nd / 120)) * (near[0] ? 1 : 0), t, 0.3);
        }
        if (this.loops['market-chatter'] && world.peds) {
          let np = 0;
          for (const q of world.peds) if (Math.hypot(q.x - pl.x, q.y - pl.y) < 260) np++;
          this.loops['market-chatter'].gain.setTargetAtTime(Math.min(0.3, np * 0.035), t, 0.6);
        }
        // the hospital room tone: the recording sits under the hospital screen,
        // and stays faint as you walk up to the door, so it reads as indoors
        if (this.loops['hospital-room']) {
          const hm = document.getElementById('modal-hospital');
          const inside = !!(hm && hm.classList.contains('open'));
          const hh = world.hospital;
          const hd = hh ? Math.hypot(hh.doorX - pl.x, hh.doorY - pl.y) : 9999;
          const want = inside ? 0.42 : (hd < 240 ? 0.12 * (1 - hd / 240) : 0);
          this.loops['hospital-room'].gain.setTargetAtTime(want, t, 0.5);
        }
        for (let i = 0; i < 4; i++) {
          const v = this.engineVoice(i), n = near[i];
          if (!n) { v.g.gain.setTargetAtTime(0, t, 0.2); continue; }
          const sp = Math.abs(n.c.v);
          const f = 32 + sp * 0.19;
          v.o.frequency.setTargetAtTime(f, t, 0.09);
          v.o2.frequency.setTargetAtTime(f * 2.03, t, 0.09);
          v.lp.frequency.setTargetAtTime(240 + sp * 2.4, t, 0.12);
          const vol = Math.min(0.14, 0.42 / (1 + n.d / 150)) * (0.5 + Math.min(1, sp / 210));
          v.g.gain.setTargetAtTime(vol, t, 0.14);
        }
        // a passing car: tyres sweeping past, only when one actually goes by
        this.passT -= dt;
        if (this.passT <= 0) {
          this.passT = 2.5 + Math.random() * 4;
          let best = null;
          for (const o of near) {
            if (o.d > 220) continue;
            const sp = Math.abs(o.c.v);
            if (sp < 60) continue;
            const ahead = ((o.c.axis === 'v' ? o.c.y - pl.y : o.c.x - pl.x)) * o.c.dir;
            if (ahead > -40 && ahead < 210 && (!best || o.d < best.d)) best = o;
          }
          if (best) {
            const v = Math.min(0.09, 0.5 / (1 + best.d / 90));
            if (Math.random() < 0.45) this.passingHorn(Math.min(0.3, 0.75 / (1 + best.d / 120)));
            this.nz(v, 0.5, 'bandpass', 1500, 0.7);
            this.nz(v * 0.6, 0.5, 'lowpass', 400, 0.6, 0.03);
          }
        }
        // the odd horn, from somewhere down the street
        this.hornT -= dt;
        if (this.hornT <= 0) {
          this.hornT = 9 + Math.random() * 13;
          const c0 = near[0];
          if (c0 && c0.d < 520) this.horn(Math.max(0.012, 0.09 * (1 - c0.d / 560)));
        }
      }
      // footsteps follow the walk cycle, and the surface under the player
      if (pl) {
        if (this.wasKnocked && !(pl.knockedT > 0) && !pl.dead) this.getup();
        this.wasKnocked = pl.knockedT > 0;
        const ph = Math.floor((pl.walkT || 0) / Math.PI);
        if (ph !== this.stepPhase) {
          this.stepPhase = ph;
          if (pl.moving && !pl.dead && this.on) this.step(this.surfaceAt(pl.x, pl.y), 1);
        }
      }
    },

    coin() { if (this.play('coin', 0.3, 0.97 + Math.random() * 0.07)) return; this.tone(1046, 0.09, 'triangle', 0.055); this.tone(1568, 0.14, 'triangle', 0.045, 0, 0.05); this.nz(0.015, 0.05, 'highpass', 3200, 0.8); },
    gift() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.24, 'sine', 0.045, 0, i * 0.075)); },
    buy() { this.nz(0.04, 0.05, 'bandpass', 2400, 2); this.tone(660, 0.09, 'triangle', 0.045, 880, 0.04); this.coin(); },
    no() { this.tone(180, 0.17, 'sine', 0.055, 120); },
    beg() { this.tone(300, 0.13, 'sine', 0.045, 380); },
    level() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.055, 0, i * 0.09)); },
    good() { this.coin(); },
    mission() { [659, 880, 1046].forEach((f, i) => this.tone(f, 0.18, 'sine', 0.05, 0, i * 0.1)); },
    hospital() { this.tone(523, 0.55, 'sine', 0.045); this.tone(392, 0.65, 'sine', 0.035, 0, 0.25); this.tone(261, 0.9, 'sine', 0.035, 0, 0.5); },
    heal() { this.tone(660, 0.2, 'sine', 0.045, 990); },
    horn(vol) {
      const v = vol || 0.05;
      if (this.play('horn', Math.min(0.4, v * 3.2), 0.94 + Math.random() * 0.14)) return;
      this.tone(392, 0.26, 'sawtooth', v); this.tone(466, 0.24, 'sawtooth', v * 0.8, 0, 0.012);
    },
    passingHorn(vol) { if (this.play('pass-horn', Math.min(0.35, vol), 0.9 + Math.random() * 0.2)) return false; return true; },
    hit() { this.play('thud', 0.7, 0.95 + Math.random() * 0.1); this.nz(0.15, 0.18, 'lowpass', 260, 0.8); this.tone(92, 0.3, 'sine', 0.11, 46); },
    fall() { this.nz(0.07, 0.3, 'bandpass', 520, 0.7); this.tone(150, 0.24, 'sine', 0.06, 58, 0.12); },
    getup() { this.nz(0.04, 0.16, 'bandpass', 900, 1); this.tone(220, 0.16, 'sine', 0.045, 300, 0.05); },
    travel() { this.nz(0.22, 0.42, 'lowpass', 760, 0.7); this.tone(170, 0.4, 'sine', 0.05, 250, 0.05); this.tone(392, 0.3, 'triangle', 0.03, 0, 0.26); }
  };

  /* ------------------------------ input ------------------------------ */
  const keys = Object.create(null);
  const joy = { x: 0, y: 0, active: false, id: null };

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
    if (k === ' ' || k === 'e') doBeg();
    if (k === 'q') toggleModal('modal-shop');
    if (k === 'm') toggleModal('modal-missions');
    if (k === 'escape') toggleModal('modal-pause');
    Sfx.init();
  });
  window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  /* ------------------------------ zones ------------------------------ */
  // One city, four places. Each zone has its own street grid, its own
  // buildings and its own crowd, and only the zone you are in is built,
  // so a phone only ever holds one of them.
  const ROAD_HALF = 85;
  const WALK_BAND = 46;

  const ZONES = {
    center: {
      id: 'center', name: 'وسط البلد', desc: 'العمارات والمحلات والمستشفى',
      w: 3200, h: 2400, roadsX: [620, 1620, 2620], roadsY: [620, 1620],
      ground: '#d8cba6', style: 'city', towers: 6,
      peds: 30, cars: 16, coins: 16
    },
    market: {
      id: 'market', name: 'السوق', desc: 'بسطات وشغل وحركة طول اليوم',
      w: 2600, h: 2000, roadsX: [520, 1320, 2080], roadsY: [520, 1500],
      ground: '#d6c49b', style: 'market', towers: 0,
      peds: 34, cars: 8, coins: 18
    },
    housing: {
      id: 'housing', name: 'الحتة السكنية', desc: 'بيوت وعيال وحواري ضيقة',
      w: 2800, h: 2200, roadsX: [560, 1400, 2240], roadsY: [560, 1640],
      ground: '#d2c7a7', style: 'housing', towers: 0,
      peds: 26, cars: 10, coins: 14
    },
    village: {
      id: 'village', name: 'القرية', desc: 'بره المدينة: تراب وبيوت وزرع',
      w: 2200, h: 1800, roadsX: [1100], roadsY: [880],
      ground: '#bfa273', style: 'village', towers: 0,
      peds: 16, cars: 3, coins: 12
    }
  };
  const ZONE_ORDER = ['center', 'market', 'housing', 'village'];
  let ZONE = ZONES.center;

  let WORLD = { w: ZONE.w, h: ZONE.h };
  let ROADS_X = ZONE.roadsX.slice();
  let ROADS_Y = ZONE.roadsY.slice();
  let XSEGS = [];
  let YSEGS = [];
  let LINES = [];
  const INTERSECTIONS = [];

  function segs(centers, total) {
    const out = [];
    let start = 0;
    for (const c of centers) { out.push([start, c - ROAD_HALF]); start = c + ROAD_HALF; }
    out.push([start, total]);
    return out;
  }

  function walkLines() {
    const lines = [];
    for (const x of ROADS_X) {
      lines.push({ axis: 'v', at: x - ROAD_HALF - 22, from: 60, to: WORLD.h - 60 });
      lines.push({ axis: 'v', at: x + ROAD_HALF + 22, from: 60, to: WORLD.h - 60 });
    }
    for (const y of ROADS_Y) {
      lines.push({ axis: 'h', at: y - ROAD_HALF - 22, from: 60, to: WORLD.w - 60 });
      lines.push({ axis: 'h', at: y + ROAD_HALF + 22, from: 60, to: WORLD.w - 60 });
    }
    return lines;
  }

  const world = {
    zone: ZONE.id, style: ZONE.style, ground: ZONE.ground,
    width: WORLD.w, height: WORLD.h, roadsX: ROADS_X, roadsY: ROADS_Y, roadHalf: ROAD_HALF,
    buildings: [], trees: [], benches: [], lamps: [], stalls: [], lights: [], props: [], decor: [],
    peds: [], cars: [], coins: [], floats: [], parts: [],
    lightT: 0, station: null, spawn: { x: 0, y: 0 }, fountain: null, hospital: null, questGiver: null
  };

  function recomputeGrid() {
    WORLD = { w: ZONE.w, h: ZONE.h };
    ROADS_X = ZONE.roadsX.slice();
    ROADS_Y = ZONE.roadsY.slice();
    XSEGS = segs(ROADS_X, WORLD.w);
    YSEGS = segs(ROADS_Y, WORLD.h);
    LINES = walkLines();
    INTERSECTIONS.length = 0;
    for (const x of ROADS_X) for (const y of ROADS_Y) INTERSECTIONS.push({ x, y });
    world.junctions = INTERSECTIONS;
    world.zone = ZONE.id;
    world.style = ZONE.style;
    world.ground = ZONE.ground;
    world.width = WORLD.w;
    world.height = WORLD.h;
    world.roadsX = ROADS_X;
    world.roadsY = ROADS_Y;
  }
  recomputeGrid();

  function buildWorld() {
    world.buildings.length = 0; world.trees.length = 0; world.benches.length = 0;
    world.lamps.length = 0; world.stalls.length = 0; world.coins.length = 0;
    world.floats.length = 0; world.parts.length = 0;
    world.props.length = 0; world.decor.length = 0;
    world.fountain = null;
    world.zone = ZONE.id; world.style = ZONE.style; world.ground = ZONE.ground;

    const style = ZONE.style;

    XSEGS.forEach((xs, xi) => {
      YSEGS.forEach((ys, yi) => {
        const x0 = xs[0] + WALK_BAND + 6, x1 = xs[1] - WALK_BAND - 6;
        const y0 = ys[0] + WALK_BAND + 6, y1 = ys[1] - WALK_BAND - 6;
        const bw = x1 - x0, bh = y1 - y0;
        if (bw < 90 || bh < 90) return;

        const isPark = style === 'city' && xi === 1 && yi === 0;
        const isMarketBlock = style === 'market' ? ((xi + yi) % 2 === 0) : (style === 'city' && xi === 2 && yi === 1);

        if (isPark) {
          for (let i = 0; i < 12; i++) {
            world.trees.push({ x: rnd(x0 + 30, x1 - 30), y: rnd(y0 + 30, y1 - 30), r: rnd(20, 30), seed: Math.random() });
          }
          for (let i = 0; i < 4; i++) {
            world.benches.push({ x: rnd(x0 + 40, x1 - 40), y: rnd(y0 + 40, y1 - 40) });
          }
          world.fountain = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: 46 };
          return;
        }

        if (isMarketBlock) {
          const cols = bw > 300 ? 3 : 2, rows = bh > 300 ? 2 : 1;
          for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
            const w = 130, h = 96;
            world.stalls.push({
              x: x0 + c * ((bw - w) / Math.max(1, cols - 1)) + 10,
              y: y0 + r * ((bh - h) / Math.max(1, rows - 1)) + 10,
              w: w, h: h, color: pick(THEME.cloth)
            });
          }
          const sw = Math.min(bw * 0.46, 200), sh = Math.min(bh * 0.3, 140);
          world.buildings.push({
            x: x0 + (bw - sw) / 2, y: y0 + 6, w: sw, h: sh,
            color: pick(THEME.building), roof: pick(THEME.roof),
            floors: 1, seed: Math.random(), awning: pick(THEME.cloth)
          });
          return;
        }

        // an ordinary block: the zone decides how big and how tall the buildings are
        let cols, rows, fill, floorH, awningP;
        if (style === 'village') { cols = bw > 400 ? 3 : 2; rows = bh > 300 ? 2 : 1; fill = 0.52; floorH = 240; awningP = 0.08; }
        else if (style === 'housing') { cols = bw > 320 ? 3 : 2; rows = bh > 320 ? 3 : 2; fill = 0.70; floorH = 58; awningP = 0.18; }
        else if (style === 'market') { cols = bw > 300 ? 2 : 1; rows = bh > 300 ? 2 : 1; fill = 0.74; floorH = 130; awningP = 0.92; }
        else { cols = bw > 380 ? 2 : 1; rows = bh > 380 ? 2 : 1; fill = 0.78; floorH = 70; awningP = 0.45; }

        for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
          const cw = bw / cols, ch = bh / rows;
          const w = cw * fill, h = ch * fill;
          if (w < 80 || h < 80) continue;
          world.buildings.push({
            x: x0 + c * cw + (cw - w) / 2, y: y0 + r * ch + (ch - h) / 2, w: w, h: h,
            color: pick(THEME.building), roof: pick(THEME.roof),
            floors: Math.max(1, Math.round(h / floorH)), seed: Math.random(),
            awning: Math.random() < awningP ? pick(THEME.cloth) : null
          });
        }

        // courtyards: trees and planters between the buildings
        const yard = style === 'village' ? 8 : style === 'housing' ? 4 : 3;
        for (let i = 0; i < yard; i++) {
          const isTree = Math.random() < (style === 'village' ? 0.8 : 0.6);
          world.props.push({
            x: rnd(x0, x1), y: rnd(y0, y1),
            kind: isTree ? 'tree' : 'planter', seed: Math.random(),
            palm: style === 'village' && isTree
          });
        }
      });
    });

    // street lamps along every sidewalk
    const lampGap = style === 'village' ? 420 : style === 'housing' ? 340 : 300;
    for (const x of ROADS_X) for (let y = 120; y < WORLD.h; y += lampGap) {
      world.lamps.push({ x: x - ROAD_HALF - 14, y: y }, { x: x + ROAD_HALF + 14, y: y + lampGap / 2 });
    }
    for (const y of ROADS_Y) for (let x = 120; x < WORLD.w; x += lampGap) {
      world.lamps.push({ x: x, y: y - ROAD_HALF - 14 }, { x: x + lampGap / 2, y: y + ROAD_HALF + 14 });
    }
    world.lights = INTERSECTIONS.map((i) => ({ x: i.x, y: i.y }));

    // street furniture on the kerb line: fewer of them in the village
    const decoGap = style === 'village' ? 1100 : 640;
    for (const x of ROADS_X) {
      for (let y = 320; y < WORLD.h; y += decoGap) {
        world.decor.push({ x: x + ROAD_HALF + 18, y: y + rnd(-40, 40), kind: 'dumpster', seed: Math.random() });
        world.decor.push({ x: x - ROAD_HALF - 18, y: y + 300, kind: 'cone', seed: Math.random() });
      }
    }
    for (const y of ROADS_Y) {
      for (let x = 320; x < WORLD.w; x += decoGap) {
        world.decor.push({ x: x + rnd(-40, 40), y: y - ROAD_HALF - 18, kind: 'dumpster', seed: Math.random() });
        world.decor.push({ x: x + 300, y: y + ROAD_HALF + 18, kind: 'cone', seed: Math.random() });
      }
    }

    // the hospital: one marked building near the start, with a door on the street side
    world.hospital = null;
    let pickB = null, bestD = 1e9;
    for (const b of world.buildings) {
      if (b.w < 140 || b.h < 120) continue;
      const d = hyp(b.x + b.w / 2 - (ROADS_X[0] + ROAD_HALF + 24), b.y + b.h / 2 - 780);
      if (d < bestD) { bestD = d; pickB = b; }
    }
    if (!pickB) {
      // the village has no big building, so it gets one for the health unit
      pickB = {
        x: ROADS_X[0] + ROAD_HALF + 70, y: 640, w: 200, h: 150,
        color: '#e8eef7', roof: '#c9553f', floors: 1, seed: 0.4, awning: null
      };
      world.buildings.push(pickB);
    }
    if (pickB) {
      pickB.hospital = true;
      pickB.color = '#e8eef7';
      pickB.roof = '#c9553f';
      world.hospital = {
        rect: pickB,
        doorX: pickB.x + pickB.w / 2,
        doorY: pickB.y + pickB.h + 26,
        cx: pickB.x + pickB.w / 2,
        cy: pickB.y + pickB.h / 2
      };
    }

    // the bridge: the road runs under a wide deck, and the shade under it is
    // where people sit together. It is the meeting point of the city zone.
    world.bridge = null;
    world.groups = [];
    if (style === 'city') {
      const bx = ROADS_X[0], by = (ROADS_Y[0] + ROADS_Y[1]) / 2;
      world.bridge = { x: bx, y: by, halfW: 235, halfD: 96, deckY: 11 };
      const GROUPS = [
        {
          id: 'g0', name: 'عيال الكوبري', side: 1, dy: -46,
          story: 'قاعدين هنا من الصبح، عارفين كل حاجة عن الشارع',
          lines: ['اقعد يا بطل، الحتة دي بتاعتنا', 'الدنيا تحت الكوبري بتبقى هادية بعد المغرب'],
          hint: 'أحسن حتة تطلب فيها: جنب الفرن بعد المغرب، الناس بترجع بالعيش',
          skin: 0, cloth: ['#3f7fd6', '#43a86a', '#8a63c9']
        },
        {
          id: 'g1', name: 'أم صابر وبنتها', side: -1, dy: -40,
          story: 'بتبيع مناديل، وبنتها بتقعد معاها على الرصيف',
          lines: ['اتفضل، خد منديل ببلاش', 'ربنا يكرمك، القعدة هنا أحن من أي حتة'],
          hint: 'المستشفى جنبها ناس كتير، بس خد بالك من العربيات عند الإشارة',
          skin: 2, cloth: ['#e07fa6', '#c9552f', '#f0a92c']
        },
        {
          id: 'g2', name: 'عم رجب', side: 1, dy: 44,
          story: 'كان سواق ميكروباص، بيقعد هنا يسلّم على أصحابه',
          lines: ['أنا عارف كل شوارع المدينة من ورا', 'لو تايه، أنا أدلك'],
          hint: 'الباص اللي عند المحطة بيوصل السوق بسرعة، اركبه وارجع قبل ما الدنيا تظلم',
          skin: 1, cloth: ['#2b3444', '#8a5a2b', '#38a3a5']
        }
      ];
      const NAMES = ['حسن', 'سيد', 'كريمة', 'محمود', 'نادية', 'عبده', 'سمية', 'رجب', 'فاطمة'];
      GROUPS.forEach((cfg, gi) => {
        const gx = bx + cfg.side * (ROAD_HALF + 26);
        const grp = { id: cfg.id, name: cfg.name, story: cfg.story, lines: cfg.lines, hint: cfg.hint,
          x: gx, y: by + cfg.dy, w: 150, h: 110, members: [] };
        for (let i = 0; i < 3; i++) {
          const px = gx + (cfg.side > 0 ? 1 : -1) * (i * 30 - 26);
          const py = grp.y + (i === 1 ? 26 : 0);
          const p = {
            line: { axis: 'h', at: py, from: px, to: px }, along: px, dir: 1,
            speed: 0, x: px, y: py, cool: 0, wait: 1e9, mood: Math.random(),
            skin: THEME.skin[(cfg.skin + i) % THEME.skin.length],
            cloth: cfg.cloth[i % cfg.cloth.length],
            hat: i === 2, bag: false, phase: rnd(0, TAU), walkT: 0, kind: 'ped',
            generous: 0.9, path: null, onRoad: false, crossRoad: 0, crossCool: 99,
            mvx: 0, mvy: 0, sit: true, name: NAMES[(gi * 3 + i) % NAMES.length]
          };
          world.peds.push(p);
          grp.members.push(p);
        }
        world.groups.push(grp);
      });
    }

    // the bus stop: where you catch the bus to another zone. It sits on the
    // pavement, never in the middle of a road, whatever the zone's grid is.
    const clearY = (y) => ROADS_Y.every((ry) => Math.abs(y - ry) > ROAD_HALF + WALK_BAND + 26);
    let sy = Math.min(WORLD.h - 300, 900);
    for (const ry of ROADS_Y) if (Math.abs(sy - ry) <= ROAD_HALF + WALK_BAND + 26) sy = ry + ROAD_HALF + WALK_BAND + 44;
    if (sy > WORLD.h - 240) sy = WORLD.h - 240;
    while (!clearY(sy) && sy > 240) sy -= 40;
    world.spawn = { x: ROADS_X[0] + ROAD_HALF + 22, y: sy };
    world.station = { x: ROADS_X[0] + ROAD_HALF + 36, y: sy };

    // street props: trees, planters, bins along the sidewalks
    const addProp = (x, y) => {
      const k = Math.random();
      world.props.push({
        x: x, y: y, kind: k < 0.45 ? 'tree' : k < 0.75 ? 'planter' : 'bin',
        seed: Math.random(), palm: style === 'village' && k < 0.45
      });
    };
    for (const x of ROADS_X) for (let y = 190; y < WORLD.h; y += 250) {
      addProp(x + (Math.random() < 0.5 ? -1 : 1) * (ROAD_HALF + 32), y + rnd(-50, 50));
    }
    for (const y of ROADS_Y) for (let x = 190; x < WORLD.w; x += 250) {
      addProp(x + rnd(-50, 50), y + (Math.random() < 0.5 ? -1 : 1) * (ROAD_HALF + 32));
    }
  }

  /* ----------------------------- entities ---------------------------- */
  const SKIN = THEME.skin, CLOTH = THEME.cloth;

  function makeQuestGiver() {
    const line = LINES.filter((l) => l.axis === 'v' && l.at > ROADS_X[0])[0] || LINES[0];
    const p = makePed();
    p.line = line;
    p.along = 830;
    p.dir = 1;
    p.speed = 0;
    p.wait = 0;
    p.x = line.axis === 'v' ? line.at : p.along;
    p.y = line.axis === 'v' ? p.along : line.at;
    p.quest = true;
    p.name = 'أبو خليل';
    p.cloth = '#8a5a2b';
    p.hat = true;
    p.mood = 1;
    return p;
  }

  function makePed() {
    const line = pick(LINES);
    let along = rnd(line.from, line.to);
    // never start a walk inside a road
    for (const r of (line.axis === 'v' ? ROADS_Y : ROADS_X)) {
      if (Math.abs(along - r) < ROAD_HALF + 30) along = r + (along >= r ? 1 : -1) * (ROAD_HALF + 34);
    }
    const dir = Math.random() < 0.5 ? 1 : -1;
    const p = {
      line, along, dir,
      speed: rnd(38, 66),
      x: line.axis === 'v' ? line.at + rnd(-10, 10) : along,
      y: line.axis === 'v' ? along : line.at + rnd(-10, 10),
      cool: 0, wait: 0, mood: Math.random(),
      skin: pick(SKIN), cloth: pick(CLOTH),
      hat: Math.random() < 0.3, bag: Math.random() < 0.25,
      phase: rnd(0, TAU), walkT: 0, kind: 'ped',
      generous: rnd(0.7, 1.5),
      path: null, onRoad: false, crossRoad: 0, crossCool: rnd(0, 4),
      mvx: 0, mvy: dir
    };
    return p;
  }

  function makeCar() {
    const vertical = Math.random() < 0.5;
    const centers = vertical ? ROADS_X : ROADS_Y;
    const center = pick(centers);
    const dir = Math.random() < 0.5 ? 1 : -1;
    const lane = center + dir * 42;
    const car = {
      axis: vertical ? 'v' : 'h', center, dir, lane,
      x: vertical ? lane : rnd(0, WORLD.w),
      y: vertical ? rnd(0, WORLD.h) : lane,
      speed: rnd(170, 235), v: 0,
      color: pick(['#e05a4f', '#3f7fd6', '#f0a92c', '#43a86a', '#8a63c9', '#e8e8ee', '#2b3444']),
      kind: 'car', cool: 0, hitCool: 0, bumpCool: 0, turn: null, lastJunction: null
    };
    return car;
  }

  function spawnCoin(x, y) {
    const p = { x: x, y: y };
    if (SOLIDS.length) resolveCircle(p, 16, false);
    world.coins.push({ x: p.x, y: p.y, phase: rnd(0, TAU), v: rndi(1, 3), born: 0 });
  }

  function randomSidewalkPoint() {
    const line = pick(LINES);
    const along = rnd(line.from, line.to);
    return line.axis === 'v'
      ? { x: line.at + rnd(-14, 14), y: along }
      : { x: along, y: line.at + rnd(-14, 14) };
  }

  function resetEntities() {
    world.peds.length = 0;
    for (let i = 0; i < (ZONE.peds || 26); i++) world.peds.push(makePed());
    // أبو خليل waits in وسط البلد, so a mission is always a walk or a bus away
    world.questGiver = ZONE.id === 'center' ? makeQuestGiver() : null;
    if (world.questGiver) world.peds.push(world.questGiver);
    world.cars.length = 0;
    for (let i = 0; i < (ZONE.cars || 10); i++) world.cars.push(makeCar());
    rebuildColliders();
    world.coins.length = 0;
    for (let i = 0; i < (ZONE.coins || 14); i++) { const p = randomSidewalkPoint(); spawnCoin(p.x, p.y); }
  }

  /* ------------------------------- travel ----------------------------- */
  function applyZone(id) {
    const z = ZONES[id] || ZONES.center;
    ZONE = z;
    S.zone = z.id;
    recomputeGrid();
    buildWorld();
    rebuildColliders();
    resetEntities();
  }

  function travelTo(id) {
    if (!running || paused) return;
    const z = ZONES[id];
    if (!z || id === ZONE.id) return;
    if (watchId) stopWatch();
    for (const m of document.querySelectorAll('.modal.open')) m.classList.remove('open');
    paused = false;
    applyZone(id);
    if (!S.seen) S.seen = {};
    S.seen[ZONE.id] = 1;
    if (S.today) S.today.zones[ZONE.id] = 1;
    player.x = world.spawn.x;
    player.y = world.spawn.y;
    player.moving = false; player.walkT = 0;
    player.knockedT = 0; player.dead = false; player.invuln = 1.5; player.begCool = 0;
    player.fallAngle = 0; player.knockVx = 0; player.knockVy = 0;
    cam.x = clamp(player.x - viewW / 2, 0, Math.max(0, WORLD.w - viewW));
    cam.y = clamp(player.y - viewH / 2, 0, Math.max(0, WORLD.h - viewH));
    world.lightT = 0;
    if (window.__bc) window.__bc.stamp = (window.__bc.stamp || 0) + 1;
    if (window.Net && window.Net.setZone) window.Net.setZone(id);
    Sfx.travel();
    toast('وصلت ' + ZONE.name + ' — ' + ZONE.desc, 'good');
    updateHud();
    paintZoneBadge();
    saveGame();
  }

  /* ---------------------------- under the bridge ---------------------- */
  function nearestGroup(range) {
    if (!world.groups) return null;
    let best = null, bd = range || 115;
    for (const g of world.groups) {
      const d = hyp(g.x - player.x, g.y - player.y);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  function openGroup(g) {
    if (!g) return;
    const m = $('modal-group');
    if (!m) return;
    const nm = $('group-name');
    const st = $('group-story');
    const ln = $('group-line');
    const hn = $('group-hint');
    if (nm) nm.textContent = g.name;
    if (st) st.textContent = g.story;
    if (ln) ln.textContent = '«' + pick(g.lines) + '»';
    if (hn) hn.textContent = 'بيدلوك: ' + g.hint;
    if (!S.met) S.met = {};
    const first = !S.met[g.id];
    if (first) {
      S.met[g.id] = true;
      grantCoins(5);
      Sfx.good();
      toast('قعدت مع ' + g.name + ' (+5 عملة)', 'good');
    }
    for (const other of document.querySelectorAll('.modal.open')) other.classList.remove('open');
    m.classList.add('open');
    paused = false;
    saveGame();
  }

  /* ----------------------------- collision --------------------------- */
  // Everything that reads as solid: buildings, stalls, benches (rects) and
  // poles, trees, planters, bins, the fountain (circles). Cars are handled
  // separately because they move.
  let SOLIDS = [];
  let CIRCLES = [];

  function carRect(c) {
    const hw = c.axis === 'v' ? 34 : 62;
    const hh = c.axis === 'v' ? 62 : 34;
    return { x: c.x - hw, y: c.y - hh, w: hw * 2, h: hh * 2 };
  }

  function rebuildColliders() {
    SOLIDS = [];
    CIRCLES = [];
    for (const b of world.buildings) SOLIDS.push({ x: b.x, y: b.y, w: b.w, h: b.h });
    for (const s of world.stalls) SOLIDS.push({ x: s.x, y: s.y, w: s.w, h: s.h });
    for (const b of world.benches) SOLIDS.push({ x: b.x - 26, y: b.y - 12, w: 52, h: 24 });
    for (const l of world.lamps) CIRCLES.push({ x: l.x, y: l.y, r: 8 });
    for (const t of world.trees) CIRCLES.push({ x: t.x, y: t.y, r: 16 });
    for (const p of world.props) CIRCLES.push({ x: p.x, y: p.y, r: p.kind === 'tree' ? 14 : 11 });
    if (world.fountain) CIRCLES.push({ x: world.fountain.x, y: world.fountain.y, r: world.fountain.r });
    for (const d of (world.decor || [])) CIRCLES.push({ x: d.x, y: d.y, r: d.kind === 'dumpster' ? 20 : 8 });
  }

  // Push a circle out of a rect. Handles the case where the centre is already
  // inside the rect (walks out the nearest edge) instead of dividing by zero.
  function pushOutRect(ent, r, rect) {
    const cx = clamp(ent.x, rect.x, rect.x + rect.w);
    const cy = clamp(ent.y, rect.y, rect.y + rect.h);
    const dx = ent.x - cx, dy = ent.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r * r) return false;
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2), push = r - d;
      ent.x += (dx / d) * push;
      ent.y += (dy / d) * push;
    } else {
      const left = ent.x - rect.x, right = rect.x + rect.w - ent.x;
      const top = ent.y - rect.y, bottom = rect.y + rect.h - ent.y;
      const m = Math.min(left, right, top, bottom);
      if (m === left) ent.x = rect.x - r;
      else if (m === right) ent.x = rect.x + rect.w + r;
      else if (m === top) ent.y = rect.y - r;
      else ent.y = rect.y + rect.h + r;
    }
    return true;
  }

  function pushOutCircle(ent, r, c) {
    const dx = ent.x - c.x, dy = ent.y - c.y;
    const min = r + c.r;
    const d = hyp(dx, dy);
    if (d >= min) return false;
    if (d > 1e-6) { ent.x += (dx / d) * (min - d); ent.y += (dy / d) * (min - d); }
    else ent.x += min;   // dead centre: pick a side
    return true;
  }

  // Two passes so a corner between two solids settles instead of jittering.
  function resolveCircle(ent, r, includeCars) {
    for (let pass = 0; pass < 2; pass++) {
      let hitAny = false;
      for (const rect of SOLIDS) if (pushOutRect(ent, r, rect)) hitAny = true;
      for (const c of CIRCLES) if (pushOutCircle(ent, r, c)) hitAny = true;
      if (includeCars) for (const car of world.cars) if (pushOutRect(ent, r, carRect(car))) hitAny = true;
      if (!hitAny) break;
    }
    ent.x = clamp(ent.x, 20, WORLD.w - 20);
    ent.y = clamp(ent.y, 20, WORLD.h - 20);
  }

  // Move in steps of at most 5px and resolve after each one, so a fast player
  // or a long frame can never jump across a car or a pole.
  function moveResolved(ent, dx, dy, r) {
    const dist = hyp(dx, dy);
    if (dist < 0.0001) { resolveCircle(ent, r, true); return; }
    const steps = Math.max(1, Math.ceil(dist / 5));
    for (let i = 0; i < steps; i++) {
      ent.x += dx / steps;
      ent.y += dy / steps;
      resolveCircle(ent, r, true);
    }
  }

  // How deep the player is inside anything solid right now (0 means free).
  function playerPenetration() {
    let worst = 0;
    const test = (rect) => {
      const cx = clamp(player.x, rect.x, rect.x + rect.w);
      const cy = clamp(player.y, rect.y, rect.y + rect.h);
      const d = hyp(player.x - cx, player.y - cy);
      worst = Math.max(worst, player.r - d);
    };
    for (const rect of SOLIDS) test(rect);
    for (const car of world.cars) test(carRect(car));
    for (const c of CIRCLES) worst = Math.max(worst, player.r + c.r - hyp(player.x - c.x, player.y - c.y));
    return Math.round(worst * 100) / 100;
  }

  /* ------------------------------- net -------------------------------- */
  const ROOM = (new URLSearchParams(location.search).get('room') || 'city').slice(0, 24);
  const MY_ID = 'p' + Math.random().toString(36).slice(2, 9);
  let watchId = null;               // when set we are spectating that player, not playing
  const REMOTE_COLORS = ['#e05a4f', '#3f7fd6', '#43a86a', '#f0a92c', '#8a63c9', '#e07fa6', '#38a3a5'];

  function netPill(status, n) {
    const pill = document.getElementById('hud-net');
    if (!pill) return;
    pill.classList.remove('on', 'off', 'wait');
    const txt = document.getElementById('hud-net-txt');
    const tight = window.innerWidth <= 480;   // small phones: the dot already says we are online
    if (status === 'online') {
      pill.classList.add('on');
      txt.textContent = tight ? (n > 0 ? ('معاك ' + (n + 1)) : 'لوحدك') : (n > 0 ? ('معاك ' + (n + 1) + ' هنا') : 'متصل — لوحدك هنا');
    } else if (status === 'connecting') {
      pill.classList.add('wait');
      txt.textContent = 'بيتصل…';
    } else {
      pill.classList.add('off');
      txt.textContent = 'أوفلاين';
    }
  }

  /* --------------------------- spectator mode -------------------------- */
  function focusPoint() {
    if (watchId && window.Net && window.Net.players) {
      const w = window.Net.players.get(watchId);
      if (w) return w;
    }
    return player;
  }

  function renderWatchList() {
    const box = $('watch-list');
    if (!box) return;
    box.innerHTML = '';
    const rows = (window.Net && window.Net.players)
      ? Array.from(window.Net.players.values()).sort((a, b) => (b.level || 1) - (a.level || 1))
      : [];
    if (!rows.length) {
      const d = document.createElement('div');
      d.className = 'watch-row';
      d.innerHTML = '<span class="nm">مفيش حد تاني في المدينة دلوقتي</span>';
      box.appendChild(d);
      return;
    }
    for (const p of rows) {
      const row = document.createElement('div');
      row.className = 'watch-row';
      const nm = document.createElement('span');
      nm.className = 'nm';
      const top = rows[0] === p && rows.length > 1;
      nm.textContent = (top ? '👑 ' : '') + (p.name || 'لاعب');
      const lv = document.createElement('span');
      lv.className = 'lv';
      const pz = ZONES[p.zone || 'center'] || ZONES.center;
      lv.textContent = 'مستوى ' + (p.level || 1) + ' · ' + pz.name;
      const here = (p.zone || 'center') === ZONE.id;
      const btn = document.createElement('button');
      btn.className = 'btn small';
      btn.textContent = here ? 'اتفرج' : 'مش هنا';
      btn.disabled = !here;
      btn.onclick = () => startWatch(p.id);
      const gb = document.createElement('button');
      gb.className = 'btn small';
      gb.textContent = 'هدية';
      gb.onclick = () => openGift(p.id);
      row.appendChild(nm); row.appendChild(lv); row.appendChild(btn); row.appendChild(gb);
      box.appendChild(row);
    }
  }

  function startWatch(id) {
    if (!window.Net || !window.Net.players) return;
    const p = window.Net.players.get(id);
    if (!p) { toast('اللاعب مش موجود', 'bad'); return; }
    if ((p.zone || 'center') !== ZONE.id) {
      const pz = ZONES[p.zone || 'center'] || ZONES.center;
      toast('اللاعب ده في ' + pz.name + ' — روح هناك بالباص', 'bad');
      return;
    }
    watchId = id;
    window.Net.setSpectator(true);
    const nmEl = $('watch-name');
    if (nmEl) nmEl.textContent = p.name || 'لاعب';
    const banner = $('watch-banner');
    if (banner) banner.classList.add('on');
    document.body.classList.add('watching');
    const m = $('modal-watch');
    if (m) m.classList.remove('open');
    paused = false;
    toast('بتتفرج على ' + (p.name || 'لاعب'), 'good');
  }

  function stopWatch() {
    if (!watchId) return;
    watchId = null;
    if (window.Net) window.Net.setSpectator(false);
    const banner = $('watch-banner');
    if (banner) banner.classList.remove('on');
    document.body.classList.remove('watching');
    toast('رجعت تلعب', 'good');
  }

  /* ------------------------------- gifts ------------------------------ */
  let giftTo = null;

  function openGift(id) {
    if (!window.Net || !window.Net.players) return;
    const p = window.Net.players.get(id);
    if (!p) { toast('اللاعب مش موجود', 'bad'); return; }
    giftTo = id;
    const nm = $('gift-to');
    if (nm) nm.textContent = p.name || 'لاعب';
    renderGiftList();
    const m = $('modal-gift');
    if (m) {
      for (const other of document.querySelectorAll('.modal.open')) other.classList.remove('open');
      m.classList.add('open');
    }
  }

  function renderGiftList() {
    const box = $('gift-list');
    if (!box) return;
    box.innerHTML = '';
    const gc = $('gift-coins');
    if (gc) gc.textContent = fmt(S.coins);
    for (const g of GIFTS) {
      const row = document.createElement('div');
      row.className = 'shop-item';
      const ic = document.createElement('div');
      ic.className = 'si-ic';
      ic.innerHTML = '<svg class="ic" style="width:26px;height:26px;color:' + g.color + '"><use href="#' + g.icon + '"/></svg>';
      const body = document.createElement('div');
      body.className = 'si-body';
      body.innerHTML = '<div class="si-name">' + g.name + '</div><div class="si-desc">تبعت هدية لصاحبك في المدينة</div>';
      const btn = document.createElement('button');
      btn.className = 'si-btn' + (S.coins < g.price ? ' poor' : '');
      btn.textContent = fmt(g.price) + ' عملة';
      btn.onclick = () => sendGiftNow(g);
      row.appendChild(ic); row.appendChild(body); row.appendChild(btn);
      box.appendChild(row);
    }
    const ownEl = $('gift-own');
    if (ownEl) {
      if (!S.gifts) S.gifts = {};
      ownEl.textContent = 'هداياك: ' + GIFTS.map((g) => g.name + ' ' + (S.gifts[g.id] || 0)).join('  ·  ');
    }
  }

  function sendGiftNow(g) {
    if (!giftTo || !window.Net || !window.Net.players) { toast('اللاعب مش موجود', 'bad'); return; }
    const p = window.Net.players.get(giftTo);
    if (!p) { toast('اللاعب مش موجود', 'bad'); return; }
    if (S.coins < g.price) { toast('مش معاك كفاية', 'bad'); Sfx.no(); return; }
    addCoins(-g.price);
    S.stats.giftsSent = (S.stats.giftsSent || 0) + 1;
    if (window.Net.sendGift) window.Net.sendGift(giftTo, g.id);
    toast('بعتت ' + g.name + ' لـ ' + (p.name || 'لاعب'), 'good');
    Sfx.buy();
    spawnParts(player.x, player.y - 18, '#ffd75e', 12);
    pushFloat(player.x, player.y - 34, '-' + g.price, '#ffd75e');
    const m = $('modal-gift');
    if (m) m.classList.remove('open');
    updateHud();
    saveGame();
  }

  function receiveGift(msg) {
    if (!msg || !msg.gift) return;
    const g = GIFTS.filter((x) => x.id === msg.gift)[0];
    if (!g) return;
    if (!S.gifts) S.gifts = {};
    S.gifts[g.id] = (S.gifts[g.id] || 0) + 1;
    S.stats.gifts = (S.stats.gifts || 0) + 1;
    bumpToday('gifts');
    toast('وصلتك ' + g.name + ' من ' + (msg.fromName || 'لاعب'), 'good');
    spawnParts(player.x, player.y - 18, '#ff8fb1', 16);
    pushFloat(player.x, player.y - 34, g.name, '#ff8fb1');
    npcReact('react');
    Sfx.gift();
    saveGame();
  }

  /* ---------------------------- speech bubbles -----------------------
     Street life talks now and then: a character near the player says one
     short line in a bubble, then it goes away. Never two at once, never
     constant, and it follows the sound toggle. */
  const BUBBLE_LINES = {
    greet: ['صباح الخير', 'إزيك يا باشا', 'عامل إيه؟', 'الدنيا حر النهاردة', 'ربنا يسهّل'],
    street: ['عندك حق والله', 'الله يكرمك', 'تفاح يا تفاح', 'بصل وطماطم', 'آخر الأخبار', 'الطريق مقفول', 'معلش يا باشا'],
    ask: ['ممكن جنيه؟', 'حاجة لله يا باشا', 'ربنا يفتحها عليك', 'معلش على الإزعاج'],
    react: ['ربنا يكرمك', 'تسلم إيدك', 'خد بالك من العربيات', 'الله ينوّر'],
    watch: ['أهلاً بيك يا صاحبي', 'خد مكانك', 'الدنيا حلوة النهاردة']
  };
  let arVoice = null, arVoiceTried = false;
  function arabicVoice() {
    if (arVoiceTried) return arVoice;
    arVoiceTried = true;
    try {
      const list = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
      arVoice = (list || []).filter((v) => /^ar/i.test(v.lang))[0] || null;
    } catch (e) { arVoice = null; }
    return arVoice;
  }
  function speakLine(text) {
    if (!S.soundOn || !window.speechSynthesis) return;
    const v = arabicVoice();
    if (!v) return;                       // no Arabic voice on this device: stay quiet
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = v; u.lang = v.lang; u.rate = 0.95; u.pitch = 1.04; u.volume = 0.65;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }
  function anyBubble() {
    for (const q of world.peds) if (q.bubble) return true;
    return false;
  }
  function sayOn(p, kind) {
    if (!p || p.bubble || anyBubble()) return false;   // one voice at a time, so bubbles never stack
    const pool = BUBBLE_LINES[kind] || BUBBLE_LINES.street;
    p.bubble = { text: pick(pool), t: rnd(2.8, 3.8) };
    if (Math.random() < 0.4) speakLine(p.bubble.text);
    return true;
  }
  // somebody near the player reacts (a gift, a crash, a meet-up)
  function npcReact(kind, nearX, nearY) {
    const x = nearX == null ? player.x : nearX, y = nearY == null ? player.y : nearY;
    let best = null, bd = 1e9;
    for (const p of world.peds) {
      if (p.bubble) continue;
      const d = hyp(p.x - x, p.y - y);
      if (d < 230 && d < bd) { bd = d; best = p; }
    }
    if (best) sayOn(best, kind || 'react');
  }
  function bubbleTick(dt) {
    world.bubbleCool = Math.max(0, (world.bubbleCool || 0) - dt);
    for (const p of world.peds) {
      if (!p.bubble) continue;
      p.bubble.t -= dt;
      if (p.bubble.t <= 0) p.bubble = null;
    }
    if (world.bubbleCool > 0 || anyBubble()) return;
    const near = [];
    for (const p of world.peds) {
      if (p.bubble || p.quest) continue;
      const d = hyp(p.x - player.x, p.y - player.y);
      if (d < 250 && inView(p.x, p.y, 110)) near.push(p);
    }
    if (!near.length) return;
    const p = pick(near);
    const kind = p.beggar ? 'ask' : (Math.random() < 0.4 ? 'greet' : 'street');
    if (sayOn(p, kind)) world.bubbleCool = rnd(2.4, 5.5);
  }
  function drawBubble(ctx, x, y, text, t) {
    window.__bubbleDraws = (window.__bubbleDraws || 0) + 1;
    const fs = 12, pad = 7;
    ctx.font = 'bold ' + fs + 'px Tahoma, sans-serif';
    const tw = ctx.measureText(text).width;
    const w = Math.min(190, tw + pad * 2), h = fs + 12;
    const bx = x - w / 2, by = y - 66 - h;
    ctx.globalAlpha = Math.min(1, t / 0.35);
    ctx.fillStyle = window.__bubbleDebug ? 'rgba(255,0,170,.95)' : 'rgba(255,255,255,.96)';
    rr(ctx, bx, by, w, h, 8); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 5, by + h - 1); ctx.lineTo(x + 5, by + h - 1); ctx.lineTo(x, by + h + 7);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1c2430';
    ctx.textAlign = 'center';
    ctx.fillText(text, x, by + h / 2 + 4);
    ctx.globalAlpha = 1;
  }

  /* ------------------------------ player ----------------------------- */
  const player = {
    x: 0, y: 0, vx: 0, vy: 0, r: 13, face: 1, walkT: 0, moving: false,
    knockedT: 0, knockVx: 0, knockVy: 0, fallAngle: 0, vx: 0, vy: 0,
    energy: 100, begCool: 0, invuln: 0, hitFlash: 0, rest: false, dead: false
  };

  function playerSpeed() {
    const c = CLASS_INFO[S.cls] || CLASS_INFO.street;
    let sp = 104 * c.speed;          // walking pace, not a sprint
    if (has('cap')) sp *= 1.03;
    if (has('shoes')) sp *= 1.10;    // the shoes are a nudge, not a return to sprinting
    if (player.energy <= 0) sp *= 0.62;
    return sp;
  }

  function camera() { return cam; }
  const cam = { x: 0, y: 0 };

  /* --------------------------- time & lights -------------------------- */
  const DAY_SECONDS = 260;
  function hourOf() { return S.time * 24; }
  function isNight() { const h = hourOf(); return h >= 19 || h < 5; }
  function nightAmount() {
    // 0 = full day, 1 = full night, smooth at dawn/dusk
    const h = hourOf();
    if (h >= 20 || h < 4.5) return 1;
    if (h >= 17 && h < 20) return (h - 17) / 3;
    if (h >= 4.5 && h < 6.5) return 1 - (h - 4.5) / 2;
    return 0;
  }
  const LIGHT_CYCLE = 22;
  function lightState() {
    const t = world.lightT % LIGHT_CYCLE;
    if (t < 8) return { ns: 'green', ew: 'red', ped: false };
    if (t < 9.5) return { ns: 'yellow', ew: 'red', ped: false };
    if (t < 17.5) return { ns: 'red', ew: 'green', ped: false };
    if (t < 19) return { ns: 'red', ew: 'yellow', ped: false };
    // both ways red: the walking window, when people may step off the kerb
    return { ns: 'red', ew: 'red', ped: true };
  }

  /* ------------------------------ effects ----------------------------- */
  function pushFloat(x, y, text, color) {
    world.floats.push({ x: x, y: y, text: text, color: color || '#fff', life: 1.1, t: 0 });
  }
  function spawnParts(x, y, color, n) {
    for (let i = 0; i < (n || 6); i++) {
      const a = rnd(0, TAU), sp = rnd(30, 110);
      world.parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: rnd(0.3, 0.7), t: 0, color: color, r: rnd(1.5, 3.2) });
    }
  }

  /* ----------------------------- retention ---------------------------- */
  // What brings someone back: a small set of goals for today, a streak that
  // is a gift and never a punishment, achievements, and a break reminder.
  // Nothing is ever taken away for missing a day, and nothing is random for
  // money: the rewards are fixed and shown before you earn them.
  function dayKey(d) {
    const t = d || new Date();
    return t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate();
  }
  function yesterdayKey() {
    const t = new Date();
    t.setDate(t.getDate() - 1);
    return dayKey(t);
  }
  function dayNumber() {
    const t = new Date();
    const start = new Date(t.getFullYear(), 0, 0);
    return Math.floor((t - start) / 86400000);
  }

  // Three goals a day, one from each shelf, so a day is always doable in a
  // few minutes and never three heavy asks at once.
  const DAILY_SHELVES = [
    [{ k: 'coins', n: 20, text: 'اجمع 20 عملة' }, { k: 'begs', n: 4, text: 'اطلب من 4 ناس' }],
    [{ k: 'coins', n: 35, text: 'اجمع 35 عملة' }, { k: 'begs', n: 6, text: 'اطلب من 6 ناس' }, { k: 'zones', n: 2, text: 'روح منطقتين مختلفتين' }],
    [{ k: 'coins', n: 50, text: 'اجمع 50 عملة' }, { k: 'begs', n: 8, text: 'اطلب من 8 ناس' }, { k: 'zones', n: 3, text: 'لف على 3 مناطق' }, { k: 'mission', n: 1, text: 'خلص مهمة من أبو خليل' }]
  ];
  const DAILY_REWARD = 15;
  const DAILY_BONUS = 30;

  function emptyToday() {
    return { coins: 0, begs: 0, mission: 0, gifts: 0, zones: {} };
  }

  // The day's three goals are picked from the date, so they are the same all
  // day on every device and change tomorrow. No dice, no paid reroll.
  function rollDaily() {
    const key = dayKey();
    if (S.daily && S.daily.day === key && S.daily.goals && S.daily.goals.length === 3) {
      if (!S.today) S.today = emptyToday();
      return;
    }
    const dn = dayNumber();
    const goals = [];
    const salt = [0, 3, 7];
    for (let s = 0; s < DAILY_SHELVES.length; s++) {
      const shelf = DAILY_SHELVES[s];
      let p = null;
      for (let i = 0; i < shelf.length; i++) {
        const cand = shelf[(dn + salt[s] + i) % shelf.length];
        if (!goals.some((q) => q.k === cand.k)) { p = cand; break; }
      }
      if (!p) p = shelf[(dn + salt[s]) % shelf.length];
      goals.push({ k: p.k, n: p.n, text: p.text, done: false });
    }
    S.daily = { day: key, goals: goals, bonus: false };
    S.today = emptyToday();
    saveGame();
  }

  function dailyProgress(goal) {
    const t = S.today || {};
    if (goal.k === 'coins') return t.coins || 0;
    if (goal.k === 'begs') return t.begs || 0;
    if (goal.k === 'zones') return Object.keys(t.zones || {}).length;
    if (goal.k === 'mission') return t.mission || 0;
    return 0;
  }

  function nextDaily() {
    if (!S.daily) return null;
    for (const g of S.daily.goals) if (!g.done) return g;
    return null;
  }

  function checkDaily() {
    if (!S.daily) return;
    let changed = false;
    for (const g of S.daily.goals) {
      if (g.done) continue;
      if (dailyProgress(g) >= g.n) {
        g.done = true;
        changed = true;
        grantCoins(DAILY_REWARD);
        addXp(12);
        Sfx.level();
        toast('هدف النهاردة خلص: ' + g.text + ' (+' + DAILY_REWARD + ' عملة)', 'gold');
      }
    }
    if (changed && S.daily.goals.every((x) => x.done) && !S.daily.bonus) {
      S.daily.bonus = true;
      grantCoins(DAILY_BONUS);
      Sfx.gift();
      toast('كل أهداف النهاردة خلصت — مكافأة +' + DAILY_BONUS + ' عملة', 'gold');
    }
    if (changed) { updateHud(); saveGame(); }
  }

  // A new day is a gift, not a debt: the streak only ever adds coins.
  function touchStreak() {
    if (!S.streak || typeof S.streak !== 'object') S.streak = { days: 0, last: '' };
    const today = dayKey();
    if (S.streak.last === today) return;
    const cont = S.streak.last === yesterdayKey();
    S.streak.days = cont ? (S.streak.days || 0) + 1 : 1;
    S.streak.last = today;
    const gift = 8 + Math.min(S.streak.days, 7) * 3;
    grantCoins(gift);
    setTimeout(() => {
      toast(S.streak.days > 1
        ? ('يوم ' + S.streak.days + ' ورا بعض — هدية النهاردة +' + gift + ' عملة')
        : ('أهلاً بيك النهاردة — +' + gift + ' عملة'), 'gold');
    }, 1400);
    saveGame();
  }

  const ACH = [
    { id: 'first', name: 'أول عملة', desc: 'لمّت أول عملة من الأرض', of: () => (S.stats.collected || 0) > 0 },
    { id: 'coins100', name: 'مية عملة', desc: 'وصل رصيدك 100 عملة', of: () => (S.best || 0) >= 100 },
    { id: 'coins500', name: 'خمسمية', desc: 'وصل رصيدك 500 عملة', of: () => (S.best || 0) >= 500 },
    { id: 'begs10', name: 'ابن البلد', desc: 'طلبت من 10 ناس', of: () => (S.stats.begs || 0) >= 10 },
    { id: 'begs50', name: 'وش معروف', desc: 'طلبت من 50 واحد', of: () => (S.stats.begs || 0) >= 50 },
    { id: 'zones4', name: 'لفيت المدينة', desc: 'زرت المناطق الأربعة', of: () => Object.keys(S.seen || {}).length >= 4 },
    { id: 'lvl5', name: 'مستوى 5', desc: 'وصلت للمستوى الخامس', of: () => (S.level || 1) >= 5 },
    { id: 'lvl10', name: 'مستوى 10', desc: 'وصلت للمستوى العاشر', of: () => (S.level || 1) >= 10 },
    { id: 'missions3', name: 'شغل خلص', desc: 'خلصت 3 مهام لأبو خليل', of: () => Object.keys(S.missions || {}).length >= 3 },
    { id: 'gift1', name: 'وصلتك هدية', desc: 'لاعب بعتلك هدية', of: () => (S.stats.gifts || 0) >= 1 },
    { id: 'bridge3', name: 'أهل الكوبري', desc: 'قعدت مع المجموعات التلاتة تحت الكوبري', of: () => Object.keys(S.met || {}).length >= 3 },
    { id: 'streak3', name: '3 أيام ورا بعض', desc: 'لعبت 3 أيام متتالية', of: () => ((S.streak && S.streak.days) || 0) >= 3 }
  ];

  function checkAch() {
    if (!S.ach) S.ach = {};
    let got = 0;
    for (const a of ACH) {
      if (S.ach[a.id]) continue;
      let hit = false;
      try { hit = !!a.of(); } catch (e) { hit = false; }
      if (!hit) continue;
      S.ach[a.id] = true;
      got += 1;
      grantCoins(10);
      toast('إنجاز: ' + a.name + ' (+10 عملة)', 'gold');
    }
    if (got) { Sfx.gift(); updateHud(); saveGame(); }
  }

  // A gentle break reminder: it appears, it does not block play, and it never
  // takes anything away for closing the game.
  let sessionSecs = 0;
  let breakNext = 20 * 60;
  function tickBreak(dt) {
    sessionSecs += dt;
    if (sessionSecs >= breakNext) {
      breakNext = sessionSecs + 20 * 60;
      const p = document.getElementById('break-panel');
      if (p) p.classList.add('on');
      Sfx.good();
    }
  }

  /* ------------------------------ toasts ------------------------------ */
  const toastWrap = document.getElementById('toasts');
  function toast(text, kind) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = text;
    toastWrap.appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; }, 1900);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 2300);
  }

  /* ------------------------------ economy ----------------------------- */
  function grantCoins(n) {
    S.coins = Math.max(0, S.coins + n);
    if (n > 0) S.stats.earned += n;
    if (S.coins > S.best) S.best = S.coins;
  }

  function addCoins(n) {
    S.coins = Math.max(0, S.coins + n);
    if (n > 0) {
      S.stats.earned += n;
      if (!S.today) S.today = { coins: 0, begs: 0, mission: 0, gifts: 0, zones: {} };
      S.today.coins = (S.today.coins || 0) + n;
    }
    if (S.coins > S.best) S.best = S.coins;
  }

  function bumpToday(k) {
    if (!S.today) S.today = { coins: 0, begs: 0, mission: 0, gifts: 0, zones: {} };
    S.today[k] = (S.today[k] || 0) + 1;
  }
  function addXp(n) {
    if (n <= 0) return;
    S.xp += n;
    let guard = 0;
    while (S.xp >= S.level * 100 && guard++ < 50) {
      S.xp -= S.level * 100;
      S.level += 1;
      S.maxEnergy += 5;
      S.energy = S.maxEnergy;
      Sfx.level();
      toast('وصلت للمستوى ' + S.level + '!', 'gold');
      spawnParts(player.x, player.y - 20, '#ffd75e', 18);
    }
  }

  function checkMissions() {
    for (const m of MISSIONS) {
      if (S.missions[m.id]) continue;
      if (m.of(S) >= m.goal) {
        S.missions[m.id] = true;
        bumpToday('mission');
        addCoins(m.reward);
        if (m.xp) addXp(m.xp);
        Sfx.level();
        toast('مهمة خلصت: ' + m.title + ' (+' + m.reward + ' عملة)', 'gold');
      }
    }
  }

  /* ------------------------------ begging ----------------------------- */
  function nearestPed(maxD) {
    let best = null, bd = maxD;
    for (const p of world.peds) {
      const d = hyp(p.x - player.x, p.y - player.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function nearestStoppedCar(maxD) {
    let best = null, bd = maxD;
    for (const c of world.cars) {
      if (c.v > 30) continue;
      const d = hyp(c.x - player.x, c.y - player.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  function nearShop() {
    for (const s of world.stalls) {
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
      if (hyp(cx - player.x, cy - player.y) < 130) return true;
    }
    return false;
  }

  function openQuest() {
    const q = world.questGiver;
    const m = MISSIONS.filter((x) => !S.missions[x.id])[0];
    const line = $('quest-line');
    const task = $('quest-task');
    if (line) line.textContent = m
      ? 'أهلاً يا ' + (S.name || 'ابن البلد') + '. عايز تكسب شوية؟ أنا عندي شغل ليك.'
      : 'شغلك كله خلص يا بطل. الدنيا ماشية والمدينة بتكبر بيك.';
    if (task) task.textContent = m
      ? (m.title + ' — مكافأة ' + m.reward + ' عملة')
      : 'مفيش مهام جديدة دلوقتي، ارجعلي بعدين.';
    const modal = $('modal-quest');
    if (modal) {
      for (const other of document.querySelectorAll('.modal.open')) other.classList.remove('open');
      modal.classList.add('open');
    }
    Sfx.mission();
  }

  function nearestQuestGiver(range) {
    const q = world.questGiver;
    if (!q) return null;
    return hyp(q.x - player.x, q.y - player.y) < (range || 95) ? q : null;
  }

  function doBeg() {
    if (paused || !running) return;
    if (player.begCool > 0) return;
    if (S.energy < 8) {
      toast('تعبت خالص… استريح على بنش شوية', 'bad');
      Sfx.no();
      return;
    }
    if (nearestQuestGiver(95)) { openQuest(); return; }
    const car = nearestStoppedCar(150);
    const ped = nearestPed(88);
    const cls = CLASS_INFO[S.cls] || CLASS_INFO.street;
    if (!ped && !car) { toast('مفيش حد جنبك — اقرب من حد', 'bad'); return; }

    player.begCool = 0.5;
    S.energy = Math.max(0, S.energy - 9);

    if (ped && (!car || hyp(ped.x - player.x, ped.y - player.y) <= hyp(car.x - player.x, car.y - player.y))) {
      if (ped.cool > 0) { toast('استنى شوية، لسه ادالك', 'bad'); return; }
      Sfx.beg();
      const chance = 0.55 + (has('charm') ? 0.2 : 0) + (ped.mood - 0.5) * 0.18 + (isNight() ? 0.08 : 0);
      if (Math.random() < chance) {
        let amount = Math.round(rnd(2, 4) * ped.generous) + (has('shirt') ? 1 : 0) + Math.floor(S.level / 3);
        amount = Math.max(1, amount);
        addCoins(amount);
        addXp(7);
        S.stats.begs += 1;
        bumpToday('begs');
        pushFloat(ped.x, ped.y - 40, '+' + amount, '#ffd75e');
        spawnParts(ped.x, ped.y - 30, '#ffd75e', 7);
        Sfx.coin();
        ped.cool = cls.begCool * rnd(0.85, 1.2);
        ped.mood = Math.random();
      } else {
        Sfx.no();
        pushFloat(ped.x, ped.y - 40, 'لا، آسف', '#ff9aa0');
        ped.cool = 2.5;
        ped.mood = Math.random() * 0.7;
      }
      checkMissions();
      return;
    }

    if (car) {
      if (car.cool > 0) { toast('العربية دي ادتك خلاص', 'bad'); return; }
      const bonus = cls.carBonus;
      let amount = Math.round(rnd(2, 4) * bonus) + (has('shirt') ? 1 : 0) + Math.floor(S.level / 3);
      amount = Math.max(1, amount);
      addCoins(amount);
      addXp(9);
      S.stats.carBegs += 1;
      car.cool = 9;
      pushFloat(car.x, car.y - 46, '+' + amount, '#9fe6ff');
      spawnParts(car.x, car.y - 30, '#9fe6ff', 8);
      Sfx.coin();
      checkMissions();
    }
  }

  /* ------------------------------ updates ----------------------------- */
  const KNOCK_TIME = 1.3;
  const HIT_COIN_COST = 2;        // coins lost per hit
  const HEAL_PER_HEART = 3;       // hospital price per heart, cheaper than the emergency
  const EMERGENCY_FEE = 8;        // what the hospital takes after you pass out

  function hospitalize() {
    player.dead = true;
    player.knockedT = 0;
    player.fallAngle = 0;
    player.knockVx = 0;
    player.knockVy = 0;
    const fee = Math.min(S.coins, EMERGENCY_FEE);
    if (fee > 0) addCoins(-fee);
    S.hearts = S.maxHearts || 3;
    const h = world.hospital;
    if (h) { player.x = h.doorX; player.y = h.doorY; }
    const feeEl = $('hosp-fee');
    if (feeEl) feeEl.textContent = fee > 0 ? (fee + ' عملة') : 'مجانًا';
    const m = $('modal-hospital');
    if (m) m.classList.add('open');
    Sfx.hospital();
    toast('ودوك المستشفى', 'bad');
    updateHud();
    saveGame();
  }

  function leaveHospital() {
    player.dead = false;
    player.invuln = 2.5;
    const m = $('modal-hospital');
    if (m) m.classList.remove('open');
    toast('قومت بالسلامة، خد بالك من العربيات', 'good');
    updateHud();
    saveGame();
  }

  function healAtHospital() {
    if (player.dead) return;
    if ((S.hearts | 0) >= (S.maxHearts || 3)) { toast('صحتك كاملة', 'good'); return; }
    if (S.coins < HEAL_PER_HEART) { toast('مش معاك ' + HEAL_PER_HEART + ' عملات', 'bad'); Sfx.no(); return; }
    addCoins(-HEAL_PER_HEART);
    S.hearts = Math.min(S.maxHearts || 3, (S.hearts | 0) + 1);
    pushFloat(player.x, player.y - 40, '+1 قلب', '#7ef0a0');
    Sfx.coin();
    toast('اتعالجت، -' + HEAL_PER_HEART + ' عملات', 'good');
    updateHud();
    saveGame();
  }

  function updateHospitalPanel() {
    const panel = $('hosp-panel');
    if (!panel) return;
    const h = world.hospital;
    const near = !!h && !player.dead && !document.querySelector('.modal.open')
      && hyp(player.x - h.doorX, player.y - h.doorY) < 78;
    if (near !== panel.classList.contains('on')) panel.classList.toggle('on', near);
    if (!near) return;
    const btn = $('hosp-heal');
    if (btn) {
      const full = (S.hearts | 0) >= (S.maxHearts || 3);
      btn.textContent = full ? 'صحتك كاملة' : ('اتعالج — ' + HEAL_PER_HEART + ' عملات للقلب');
      btn.classList.toggle('poor', !full && S.coins < HEAL_PER_HEART);
    }
  }

  function knockPlayer(car, rect) {
    player.invuln = 2.2;
    player.hitFlash = 0.6;
    player.knockedT = KNOCK_TIME;
    const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
    let sx = player.x - cx, sy = player.y - cy;
    if (Math.abs(sx) < 1 && Math.abs(sy) < 1) { sx = car.axis === 'v' ? 1 : 0; sy = car.axis === 'v' ? 0 : 1; }
    const m = hyp(sx, sy) || 1;
    const push = 300;
    player.knockVx = (sx / m) * push + (car.axis === 'h' ? car.dir * 110 : 0);
    player.knockVy = (sy / m) * push + (car.axis === 'v' ? car.dir * 110 : 0);
    const lost = Math.min(S.coins, HIT_COIN_COST);
    if (lost > 0) addCoins(-lost);
    S.hearts = Math.max(0, (S.hearts | 0) - 1);
    S.stats.hits += 1;
    pushFloat(player.x, player.y - 40, '-1 قلب', '#ff8b8b');
    spawnParts(player.x, player.y - 8, '#ffd75e', 10);
    Sfx.hit();
    Sfx.fall();
    if (S.hearts <= 0) { updateHud(); hospitalize(); return; }
    toast('عربية خبطتك! -1 قلب' + (lost ? (' و-' + lost + ' عملة') : ''), 'bad');
    updateHud();
    saveGame();
  }

  function updatePlayer(dt) {
    if (player.dead) { player.moving = false; return; }
    if (player.knockedT > 0) {
      player.knockedT = Math.max(0, player.knockedT - dt);
      moveResolved(player, player.knockVx * dt, player.knockVy * dt, player.r);
      const damp = Math.pow(0.05, dt);
      player.knockVx *= damp;
      player.knockVy *= damp;
      player.moving = false;
      const t = 1 - player.knockedT / KNOCK_TIME;
      player.fallAngle = t < 0.3 ? (t / 0.3) * 1.3 : Math.max(0, 1.3 * (1 - (t - 0.3) / 0.7));
      player.invuln = Math.max(0, player.invuln - dt);
      player.hitFlash = Math.max(0, player.hitFlash - dt);
      if (player.knockedT <= 0) { player.fallAngle = 0; toast('قومت تاني، خد بالك من العربيات', 'good'); }
      return;
    }
    let dx = 0, dy = 0;
    if (keys['a'] || keys['arrowleft']) dx -= 1;
    if (keys['d'] || keys['arrowright']) dx += 1;
    if (keys['w'] || keys['arrowup']) dy -= 1;
    if (keys['s'] || keys['arrowdown']) dy += 1;
    // analog stick: a small push is a small step (curved response, soft dead zone)
    let jx = joy.x, jy = joy.y;
    const jm = hyp(jx, jy);
    if (jm > 0) {
      const shaped = Math.pow(Math.min(1, jm), 1.7);
      jx = (jx / jm) * shaped;
      jy = (jy / jm) * shaped;
    }
    dx += jx; dy += jy;
    const mag = hyp(dx, dy);
    const sp = playerSpeed();
    // ease into and out of the walk instead of snapping to full speed
    let tvx = 0, tvy = 0;
    if (mag > 0.12) {
      dx /= Math.max(1, mag); dy /= Math.max(1, mag);
      tvx = dx * sp; tvy = dy * sp;
    }
    const accel = mag > 0.12 ? 6.5 : 11;
    player.vx = lerp(player.vx || 0, tvx, Math.min(1, dt * accel));
    player.vy = lerp(player.vy || 0, tvy, Math.min(1, dt * accel));
    const speedNow = hyp(player.vx, player.vy);
    if (speedNow > 3) {
      moveResolved(player, player.vx * dt, player.vy * dt, player.r);
      player.moving = true;
      player.walkT += dt * (2 + speedNow / 26);
      if (Math.abs(player.vx) > 6) player.face = player.vx > 0 ? 1 : -1;
      if (Math.random() < dt * 6 && speedNow > sp * 0.5) spawnParts(player.x, player.y + 16, 'rgba(210,200,170,.9)', 1);
    } else {
      player.moving = false;
      player.walkT += dt * 1.4;
    }
    resolveCircle(player, player.r, true);
    player.begCool = Math.max(0, player.begCool - dt);
    player.invuln = Math.max(0, player.invuln - dt);
    player.hitFlash = Math.max(0, player.hitFlash - dt);

    // energy
    const cls = CLASS_INFO[S.cls] || CLASS_INFO.street;
    player.rest = false;
    for (const b of world.benches) {
      if (hyp(b.x - player.x, b.y - player.y) < 46) { player.rest = true; break; }
    }
    if (!player.rest && world.groups) {
      for (const g of world.groups) if (hyp(g.x - player.x, g.y - player.y) < 100) { player.rest = true; break; }
    }
    let regen = player.rest ? 24 : (player.moving ? 3.4 : 6.5);
    regen *= cls.regen;
    S.energy = Math.min(S.maxEnergy, S.energy + regen * dt);
  }

  // A pedestrian walking to the zebra, across the road, then back onto the pavement.
  // Three legs: along the kerb to the crossing, across it, and out the far side.
  // Is it safe to step off the kerb? No car close along the road we mean to cross.
  function roadClearFor(p, r, isV) {
    const pedAlong = isV ? p.x : p.y;
    for (const c of world.cars) {
      const alongRoad = isV ? c.x : c.y;
      const across = isV ? c.y : c.x;
      if (Math.abs(alongRoad - pedAlong) < 190 && Math.abs(across - r) < ROAD_HALF + 70) return false;
    }
    return true;
  }

  function planCrossing(p) {
    const isV = p.line.axis === 'v';
    const roads = isV ? ROADS_Y : ROADS_X;
    const cross = isV ? ROADS_X : ROADS_Y;
    const edge = ROAD_HALF + 18;
    let best = null;
    for (const r of roads) {
      const from = r - p.dir * edge, to = r + p.dir * edge;
      const d = (from - p.along) * p.dir;
      if (d > -8 && d < 24 && (!best || d < best.d)) best = { r, from, to, d };
    }
    if (!best) return false;
    // wait at the kerb unless the lights are holding the cars for people
    const L = lightState();
    if (!L.ped && !roadClearFor(p, best.r, isV)) { p.wait = 0.4; p.along = best.from; return true; }
    let c = cross[0];
    for (const x of cross) if (Math.abs(x - p.line.at) < Math.abs(c - p.line.at)) c = x;
    const zebra = c + (p.line.at > c ? 45 : -45);
    const side = p.line.at;
    p.path = isV
      ? [{ x: zebra, y: best.from }, { x: zebra, y: best.to }, { x: side, y: best.to }]
      : [{ x: best.from, y: zebra }, { x: best.to, y: zebra }, { x: best.to, y: side }];
    p.crossRoad = best.r;
    p.along = best.from;
    if (isV) { p.x = side; p.y = best.from; } else { p.x = best.from; p.y = side; }
    return true;
  }

  // Two people who stop at the same spot turn to each other and talk for a
  // few seconds, then go their own way. Idea taken from IsoCity's pedestrian
  // "socializing" state (MIT, github.com/amilich/isometric-city).
  function tryChat(p) {
    if (p.chatCool > 0 || p.chatWith != null || p.sit) return false;
    const me = world.peds.indexOf(p);
    for (let j = 0; j < world.peds.length; j++) {
      const q = world.peds[j];
      if (q === p || q.chatWith != null || q.chatCool > 0 || q.path || q.sit) continue;
      if (hyp(q.x - p.x, q.y - p.y) > 80) continue;
      const dur = rnd(4, 7.5);
      p.chatWith = j; q.chatWith = me;
      p.wait = dur; q.wait = dur;
      p.chatCool = rnd(16, 30); q.chatCool = rnd(16, 30);
      if (Math.random() < 0.6) sayOn(p, Math.random() < 0.5 ? 'greet' : 'street');
      return true;
    }
    return false;
  }
  // A light pass so the street actually has conversations: now and then two
  // people standing near each other turn and talk.
  function streetChatTick(dt) {
    if (Math.random() > dt * 0.9) return;
    const waiting = [];
    for (const q of world.peds) {
      if (q.chatWith == null && q.chatCool <= 0 && !q.sit && !q.path) waiting.push(q);
    }
    for (let i = 0; i < waiting.length; i++) {
      for (let j = i + 1; j < waiting.length; j++) {
        const a = waiting[i], b = waiting[j];
        if (hyp(a.x - b.x, a.y - b.y) > 90) continue;
        const dur = rnd(4, 7.5);
        a.chatWith = world.peds.indexOf(b); b.chatWith = world.peds.indexOf(a);
        a.wait = dur; b.wait = dur;
        a.chatCool = rnd(16, 30); b.chatCool = rnd(16, 30);
        if (Math.random() < 0.6) sayOn(a, Math.random() < 0.5 ? 'greet' : 'street');
        return;
      }
    }
  }
  function updatePeds(dt) {
    for (const p of world.peds) {
      if (p.cool > 0) p.cool -= dt;
      if (p.crossCool > 0) p.crossCool -= dt;
      if (p.chatCool > 0) p.chatCool -= dt;
      if (p.path) {
        const t = p.path[0];
        const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy);
        const step = p.speed * dt;
        if (d <= step || d < 0.5) {
          p.x = t.x; p.y = t.y; p.path.shift();
          if (!p.path.length) {
            p.path = null; p.onRoad = false;
            if (p.line.axis === 'v') { p.along = p.y; p.x = p.line.at; }
            else { p.along = p.x; p.y = p.line.at; }
            p.crossCool = rnd(4, 11);
          }
        } else {
          p.x += (dx / d) * step; p.y += (dy / d) * step;
          p.mvx = dx / d; p.mvy = dy / d;
        }
        if (p.path) p.onRoad = Math.abs((p.line.axis === 'v' ? p.y : p.x) - p.crossRoad) < ROAD_HALF + 6;
        p.walkT = (p.walkT || 0) + dt * 7;
        continue;
      }
      if (p.wait > 0) {
        if (p.chatWith != null) {
          const q = world.peds[p.chatWith];
          if (q && q.wait > 0) {
            const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
            p.mvx = dx / d; p.mvy = dy / d;     // face the person they are talking to
          } else p.chatWith = null;
        }
        p.wait -= dt;
        if (p.wait <= 0) p.chatWith = null;
        continue;
      }
      if (Math.random() < dt * 0.06) {
        if (Math.random() < 0.6) tryChat(p);
        if (p.wait > 0) continue;
        p.wait = rnd(0.6, 2.2); continue;
      }
      if (p.speed > 0 && p.crossCool <= 0 && planCrossing(p)) continue;
      p.mvx = p.line.axis === 'v' ? 0 : p.dir;
      p.mvy = p.line.axis === 'v' ? p.dir : 0;
      p.along += p.dir * p.speed * dt;
      if (p.along < p.line.from) { p.along = p.line.from; p.dir = 1; }
      if (p.along > p.line.to) { p.along = p.line.to; p.dir = -1; }
      if (p.line.axis === 'v') { p.x = p.line.at + Math.sin(p.along * 0.01) * 8; p.y = p.along; }
      else { p.y = p.line.at + Math.sin(p.along * 0.01) * 8; p.x = p.along; }
      p.walkT = (p.walkT || 0) + dt * 7;
    }
    streetChatTick(dt);
  }

  // A car taking a corner: a quarter circle of radius 42 onto the crossing lane.
  function startTurn(c, junction) {
    const r = 42;
    const nd = Math.random() < 0.5 ? 1 : -1;
    const d = c.dir;
    let t;
    if (c.axis === 'v') {
      const sx = c.center, sy = junction - d * r;
      const cx = c.center + nd * r, cy = junction - d * r;
      const a0 = Math.atan2(sy - cy, sx - cx);
      let a1 = Math.atan2(junction - cy, c.center + nd * r - cx);
      c.x = sx; c.y = sy;
      t = { a0, a1, cx, cy, r, nAxis: 'h', nCenter: junction, nDir: nd, nLane: junction + nd * r };
    } else {
      const sx = junction - d * r, sy = c.center;
      const cx = junction - d * r, cy = c.center + nd * r;
      const a0 = Math.atan2(sy - cy, sx - cx);
      let a1 = Math.atan2(c.center + nd * r - cy, junction - cx);
      c.x = sx; c.y = sy;
      t = { a0, a1, cx, cy, r, nAxis: 'v', nCenter: junction, nDir: nd, nLane: junction + nd * r };
    }
    let diff = t.a1 - t.a0;
    while (diff > Math.PI) { t.a1 -= Math.PI * 2; diff = t.a1 - t.a0; }
    while (diff < -Math.PI) { t.a1 += Math.PI * 2; diff = t.a1 - t.a0; }
    t.t = 0;
    t.dur = 0.6;
    c.turn = t;
  }

  // How far ahead a pedestrian is walking on the road in this car's lane (-1 if none).
  function pedAheadDist(c) {
    let best = -1;
    for (const p of world.peds) {
      if (!p.onRoad) continue;
      const ahead = ((c.axis === 'v' ? p.y - c.y : p.x - c.x)) * c.dir;
      const side = Math.abs(c.axis === 'v' ? p.x - c.lane : p.y - c.lane);
      if (ahead > -25 && ahead < 170 && side < 68 && (best < 0 || ahead < best)) best = ahead;
    }
    return best;
  }

  function updateCars(dt) {
    const L = lightState();
    for (const c of world.cars) {
      if (c.cool > 0) c.cool -= dt;
      let want = c.speed;
      const ped = pedAheadDist(c);
      if (ped >= 0) want = Math.min(want, Math.max(0, (ped - 62) * 2.2));
      const green = c.axis === 'v' ? L.ns === 'green' : L.ew === 'green';
      const stops = c.axis === 'v' ? ROADS_Y : ROADS_X;
      const pos = c.axis === 'v' ? c.y : c.x;
      for (const s of stops) {
        const stopAt = c.dir > 0 ? s - 104 : s + 104;
        const d = (stopAt - pos) * c.dir;
        if (d > 0 && d < 160 && !green) want = Math.min(want, d * 2.4);
      }
      // keep distance from the car ahead on the same lane
      for (const o of world.cars) {
        if (o === c || o.axis !== c.axis || o.dir !== c.dir || o.center !== c.center) continue;
        const d = ((c.axis === 'v' ? o.y - c.y : o.x - c.x)) * c.dir;
        if (d > 0 && d < 120) want = Math.min(want, Math.max(0, (d - 60) * 3));
      }
      if (c.bumpCool > 0) c.bumpCool -= dt;

      if (c.turn) {
        let blocked = false;
        for (const q of world.peds) if (q.onRoad && hyp(q.x - c.x, q.y - c.y) < 100) { blocked = true; break; }
        if (blocked) { c.v = 0; continue; }
        c.turn.t += dt / c.turn.dur;
        const t = Math.min(1, c.turn.t);
        const a = c.turn.a0 + (c.turn.a1 - c.turn.a0) * t;
        c.x = c.turn.cx + Math.cos(a) * c.turn.r;
        c.y = c.turn.cy + Math.sin(a) * c.turn.r;
        c.v = Math.min(c.v, 110);
        if (t >= 1) {
          c.axis = c.turn.nAxis; c.center = c.turn.nCenter; c.dir = c.turn.nDir; c.lane = c.turn.nLane;
          c.turn = null;
        }
      } else {
      // pick a junction to turn at, once per junction
      if (c.v > 30) {
        for (const s of stops) {
          const dj = (s - pos) * c.dir;
          if (dj > 0 && dj < 58 && c.lastJunction !== s) {
            c.lastJunction = s;
            if (Math.random() < 0.45) startTurn(c, s);
            break;
          }
          if (dj < -30 && c.lastJunction === s) c.lastJunction = null;
        }
      }
      c.v = lerp(c.v, want, Math.min(1, dt * 4.5));
      if (c.axis === 'v') {
        c.y += c.dir * c.v * dt;
        if (c.dir > 0 && c.y > WORLD.h + 240) { c.y = -240; c.cool = 0; }
        if (c.dir < 0 && c.y < -240) { c.y = WORLD.h + 240; c.cool = 0; }
      } else {
        c.x += c.dir * c.v * dt;
        if (c.dir > 0 && c.x > WORLD.w + 240) { c.x = -240; c.cool = 0; }
        if (c.dir < 0 && c.x < -240) { c.x = WORLD.w + 240; c.cool = 0; }
      }
      }
      // a car that reaches the player knocks them down (swept, so a fast car cannot skip over them)
      if (c.v > 40 && player.invuln <= 0 && player.knockedT <= 0 && !player.dead) {
        const rect = carRect(c);
        const travelled = c.v * dt;
        const samples = Math.max(1, Math.ceil(travelled / 8));
        for (let s = 0; s <= samples; s++) {
          const back = travelled * (1 - s / samples);
          const rr = {
            x: rect.x - (c.axis === 'h' ? c.dir * back : 0),
            y: rect.y - (c.axis === 'v' ? c.dir * back : 0),
            w: rect.w, h: rect.h
          };
          const cx = clamp(player.x, rr.x, rr.x + rr.w);
          const cy = clamp(player.y, rr.y, rr.y + rr.h);
          if (hyp(player.x - cx, player.y - cy) < player.r) { knockPlayer(c, rr); break; }
        }
      }
    }
    // cars bump into each other instead of driving through (a few passes settle a junction)
    for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < world.cars.length; i++) {
      for (let j = i + 1; j < world.cars.length; j++) {
        const a = world.cars[i], b2 = world.cars[j];
        const ra = carRect(a), rb = carRect(b2);
        const ox = Math.min(ra.x + ra.w, rb.x + rb.w) - Math.max(ra.x, rb.x);
        const oy = Math.min(ra.y + ra.h, rb.y + rb.h) - Math.max(ra.y, rb.y);
        if (ox <= 0 || oy <= 0) continue;
        if (ox < oy) {
          const s = (ra.x + ra.w / 2 < rb.x + rb.w / 2 ? -1 : 1) * (ox / 2 + 0.6);
          a.x += s; b2.x -= s;
        } else {
          const s = (ra.y + ra.h / 2 < rb.y + rb.h / 2 ? -1 : 1) * (oy / 2 + 0.6);
          a.y += s; b2.y -= s;
        }
        a.v = Math.min(a.v, 25); b2.v = Math.min(b2.v, 25);
        if (a.bumpCool <= 0 && b2.bumpCool <= 0) {
          a.bumpCool = b2.bumpCool = 1.2;
          spawnParts((ra.x + ra.w / 2 + rb.x + rb.w / 2) / 2, (ra.y + ra.h / 2 + rb.y + rb.h / 2) / 2, '#ffd75e', 8);
          Sfx.no();
        }
      }
    }
    }
  }

  function updateCoins(dt) {
    const magnet = has('bag') ? 104 : 52;
    for (let i = world.coins.length - 1; i >= 0; i--) {
      const c = world.coins[i];
      c.phase += dt * 3;
      c.born += dt;
      const dx = player.x - c.x, dy = player.y - c.y;
      const d = hyp(dx, dy);
      if (d < magnet && c.born > 0.4) {
        const pull = (1 - d / magnet) * 260 + 40;
        c.x += (dx / (d || 1)) * pull * dt;
        c.y += (dy / (d || 1)) * pull * dt;
      }
      if (d < 17) {
        addCoins(c.v);
        S.stats.collected += 1;
        addXp(3);
        Sfx.coin();
        pushFloat(c.x, c.y - 18, '+' + c.v, '#ffd75e');
        spawnParts(c.x, c.y, '#ffd75e', 6);
        world.coins.splice(i, 1);
        checkMissions();
      }
    }
    if (world.coins.length < 14 && Math.random() < dt * 1.6) {
      const p = randomSidewalkPoint();
      spawnCoin(p.x, p.y);
    }
  }

  function updateFx(dt) {
    for (let i = world.floats.length - 1; i >= 0; i--) {
      const f = world.floats[i];
      f.t += dt; f.y -= dt * 26;
      if (f.t > f.life) world.floats.splice(i, 1);
    }
    for (let i = world.parts.length - 1; i >= 0; i--) {
      const p = world.parts[i];
      p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 180 * dt;
      if (p.t > p.life) world.parts.splice(i, 1);
    }
  }

  function updateCamera(dt, vw, vh) {
    const f = focusPoint();
    const tx = clamp(f.x - vw / 2, 0, Math.max(0, WORLD.w - vw));
    const ty = clamp(f.y - vh / 2, 0, Math.max(0, WORLD.h - vh));
    cam.x = lerp(cam.x, tx, Math.min(1, dt * 6));
    cam.y = lerp(cam.y, ty, Math.min(1, dt * 6));
    if (vw >= WORLD.w) cam.x = (WORLD.w - vw) / 2;
    if (vh >= WORLD.h) cam.y = (WORLD.h - vh) / 2;
  }

  /* ------------------------------ render ------------------------------ */
  const cv = document.getElementById('cv');
  const ctx = cv.getContext('2d');
  const mini = document.getElementById('mini');
  const mctx = mini.getContext('2d');
  let VW = 800, VH = 600, DPR = 1, ZOOM = 1.3, viewW = 800, viewH = 600;

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    VW = cv.clientWidth || window.innerWidth;
    VH = cv.clientHeight || window.innerHeight;
    cv.width = Math.round(VW * DPR);
    cv.height = Math.round(VH * DPR);
    ZOOM = Math.min(VW, VH) < 560 ? 1.55 : (Math.min(VW, VH) < 820 ? 1.3 : 1.15);
    viewW = VW / ZOOM;
    viewH = VH / ZOOM;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  function rr(g, x, y, w, h, r) {
    const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    g.beginPath();
    g.moveTo(x + rad, y);
    g.arcTo(x + w, y, x + w, y + h, rad);
    g.arcTo(x + w, y + h, x, y + h, rad);
    g.arcTo(x, y + h, x, y, rad);
    g.arcTo(x, y, x + w, y, rad);
    g.closePath();
  }

  function inView(x, y, pad) {
    const p = pad || 120;
    return x > cam.x - p && x < cam.x + viewW + p && y > cam.y - p && y < cam.y + viewH + p;
  }

  function drawGround(g) {
    const VW = viewW, VH = viewH;
    g.fillStyle = THEME.sand;
    g.fillRect(cam.x - 10, cam.y - 10, VW + 20, VH + 20);
    // park ground
    const px = XSEGS[1], py = YSEGS[0];
    g.fillStyle = '#b9cf8e';
    g.fillRect(px[0], py[0], px[1] - px[0], py[1] - py[0]);
    // market ground
    const mx = XSEGS[2], my = YSEGS[1];
    g.fillStyle = '#d8c9a4';
    g.fillRect(mx[0], my[0], mx[1] - mx[0], my[1] - my[0]);

    // sidewalk bands around every road
    g.fillStyle = THEME.sidewalk;
    for (const x of ROADS_X) {
      g.fillRect(x - ROAD_HALF - WALK_BAND, cam.y - 10, WALK_BAND, VH + 20);
      g.fillRect(x + ROAD_HALF, cam.y - 10, WALK_BAND, VH + 20);
    }
    for (const y of ROADS_Y) {
      g.fillRect(cam.x - 10, y - ROAD_HALF - WALK_BAND, VW + 20, WALK_BAND);
      g.fillRect(cam.x - 10, y + ROAD_HALF, VW + 20, WALK_BAND);
    }
    // sidewalks have a subtle tile line
    g.strokeStyle = 'rgba(0,0,0,.06)';
    g.lineWidth = 1;
    for (const x of ROADS_X) {
      for (let y = Math.floor((cam.y - 40) / 48) * 48; y < cam.y + VH + 40; y += 48) {
        g.beginPath(); g.moveTo(x - ROAD_HALF - WALK_BAND, y); g.lineTo(x - ROAD_HALF, y); g.stroke();
        g.beginPath(); g.moveTo(x + ROAD_HALF, y); g.lineTo(x + ROAD_HALF + WALK_BAND, y); g.stroke();
      }
    }
    for (const y of ROADS_Y) {
      for (let x = Math.floor((cam.x - 40) / 48) * 48; x < cam.x + VW + 40; x += 48) {
        g.beginPath(); g.moveTo(x, y - ROAD_HALF - WALK_BAND); g.lineTo(x, y - ROAD_HALF); g.stroke();
        g.beginPath(); g.moveTo(x, y + ROAD_HALF); g.lineTo(x, y + ROAD_HALF + WALK_BAND); g.stroke();
      }
    }

    // roads
    g.fillStyle = THEME.road;
    for (const x of ROADS_X) g.fillRect(x - ROAD_HALF, cam.y - 10, ROAD_HALF * 2, VH + 20);
    for (const y of ROADS_Y) g.fillRect(cam.x - 10, y - ROAD_HALF, VW + 20, ROAD_HALF * 2);

    // curbs
    g.strokeStyle = THEME.curb; g.lineWidth = 4;
    for (const x of ROADS_X) {
      g.beginPath(); g.moveTo(x - ROAD_HALF, cam.y - 10); g.lineTo(x - ROAD_HALF, cam.y + VH + 10); g.stroke();
      g.beginPath(); g.moveTo(x + ROAD_HALF, cam.y - 10); g.lineTo(x + ROAD_HALF, cam.y + VH + 10); g.stroke();
    }
    for (const y of ROADS_Y) {
      g.beginPath(); g.moveTo(cam.x - 10, y - ROAD_HALF); g.lineTo(cam.x + VW + 10, y - ROAD_HALF); g.stroke();
      g.beginPath(); g.moveTo(cam.x - 10, y + ROAD_HALF); g.lineTo(cam.x + VW + 10, y + ROAD_HALF); g.stroke();
    }

    // lane dashes
    g.strokeStyle = THEME.lane; g.lineWidth = 3; g.setLineDash([22, 26]);
    for (const x of ROADS_X) {
      g.beginPath(); g.moveTo(x, cam.y - 10); g.lineTo(x, cam.y + VH + 10); g.stroke();
    }
    for (const y of ROADS_Y) {
      g.beginPath(); g.moveTo(cam.x - 10, y); g.lineTo(cam.x + VW + 10, y); g.stroke();
    }
    g.setLineDash([]);

    // crosswalks: one striped band on each approach, centre stays clear
    for (const it of INTERSECTIONS) {
      if (!inView(it.x, it.y, 260)) continue;
      const R = ROAD_HALF;
      g.fillStyle = 'rgba(255,255,255,.75)';
      for (let i = -3; i <= 3; i++) {
        const off = i * 22;
        g.fillRect(it.x + off - 5, it.y - R + 3, 10, 17);
        g.fillRect(it.x + off - 5, it.y + R - 20, 10, 17);
        g.fillRect(it.x - R + 3, it.y + off - 5, 17, 10);
        g.fillRect(it.x + R - 20, it.y + off - 5, 17, 10);
      }
    }
  }

  function drawBuilding(g, b, night) {
    const inset = 7;
    g.fillStyle = 'rgba(0,0,0,.18)';
    rr(g, b.x + 7, b.y + 10, b.w, b.h, 10); g.fill();
    g.fillStyle = b.color;
    rr(g, b.x, b.y, b.w, b.h, 10); g.fill();
    g.fillStyle = b.roof;
    rr(g, b.x + inset, b.y + inset, b.w - inset * 2, b.h - inset * 2, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
    for (let yy = b.y + 24; yy < b.y + b.h - 20; yy += 24) {
      g.beginPath(); g.moveTo(b.x + inset + 2, yy); g.lineTo(b.x + b.w - inset - 2, yy); g.stroke();
    }
    // water tank on the roof
    const tx = b.x + b.w * 0.26, ty = b.y + b.h * 0.28;
    g.fillStyle = 'rgba(0,0,0,.16)';
    g.beginPath(); g.arc(tx + 3, ty + 5, 12, 0, TAU); g.fill();
    g.fillStyle = '#cfd8e0';
    g.beginPath(); g.arc(tx, ty, 12, 0, TAU); g.fill();
    g.fillStyle = '#a8b6c2';
    g.beginPath(); g.arc(tx, ty, 7.5, 0, TAU); g.fill();
    // AC units
    for (let i = 0; i < 2; i++) {
      const ax = b.x + b.w * (0.58 + i * 0.14), ay = b.y + b.h * (0.24 + i * 0.34);
      if (ax + 26 > b.x + b.w - inset) continue;
      g.fillStyle = 'rgba(0,0,0,.14)';
      rr(g, ax + 2, ay + 3, 24, 17, 3); g.fill();
      g.fillStyle = '#b7c0c9';
      rr(g, ax, ay, 24, 17, 3); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1;
      rr(g, ax, ay, 24, 17, 3); g.stroke();
      g.fillStyle = 'rgba(0,0,0,.12)';
      for (let k = 0; k < 3; k++) g.fillRect(ax + 3, ay + 3.5 + k * 4, 18, 1.6);
    }
    // roof light box
    if (b.w > 150 && b.h > 150) {
      const sx = b.x + b.w * 0.52, sy = b.y + b.h * 0.6;
      g.fillStyle = 'rgba(0,0,0,.12)';
      rr(g, sx + 2, sy + 4, 34, 24, 4); g.fill();
      g.fillStyle = night > 0.35 ? '#ffe6a3' : '#9fc4d8';
      rr(g, sx, sy, 34, 24, 4); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 1;
      rr(g, sx, sy, 34, 24, 4); g.stroke();
    }
    // door + awning on the street side
    const dw = 34, dx = b.x + b.w * 0.5 - dw / 2;
    g.fillStyle = '#4a3826';
    g.fillRect(dx, b.y + b.h - 5, dw, 8);
    if (b.awning) {
      g.fillStyle = b.awning;
      rr(g, dx - 14, b.y + b.h + 2, dw + 28, 9, 3); g.fill();
      g.fillStyle = 'rgba(255,255,255,.55)';
      for (let i = 0; i < (dw + 28) / 16; i++) g.fillRect(dx - 14 + i * 16, b.y + b.h + 2, 8, 9);
    }
    if (night > 0.35) {
      g.save();
      g.globalAlpha = 0.2 * night;
      g.fillStyle = '#ffd98a';
      g.beginPath(); g.arc(tx, ty, 32, 0, TAU); g.fill();
      g.restore();
    }
  }

  function drawStall(g, s) {
    g.fillStyle = 'rgba(0,0,0,.18)'; rr(g, s.x + 6, s.y + 8, s.w, s.h, 8); g.fill();
    g.fillStyle = '#e8dcc4'; rr(g, s.x, s.y + 22, s.w, s.h - 22, 6); g.fill();
    g.fillStyle = s.color; rr(g, s.x - 4, s.y, s.w + 8, 26, 6); g.fill();
    g.fillStyle = 'rgba(255,255,255,.6)';
    for (let i = 0; i < (s.w + 8) / 26; i++) g.fillRect(s.x - 4 + i * 26, s.y, 13, 26);
    g.font = '18px sans-serif'; g.textAlign = 'center';
    g.fillText('🍉', s.x + s.w / 2, s.y + s.h - 12);
  }

  function drawTree(g, t) {
    g.fillStyle = 'rgba(0,0,0,.16)';
    g.beginPath(); g.ellipse(t.x + 6, t.y + 8, t.r * 0.9, t.r * 0.4, 0, 0, TAU); g.fill();
    g.fillStyle = THEME.trunk;
    g.fillRect(t.x - 4, t.y - 6, 8, 14);
    g.fillStyle = THEME.treeDark;
    g.beginPath(); g.arc(t.x, t.y - t.r * 0.5, t.r, 0, TAU); g.fill();
    g.fillStyle = THEME.tree;
    g.beginPath(); g.arc(t.x - t.r * 0.25, t.y - t.r * 0.7, t.r * 0.72, 0, TAU); g.fill();
  }

  function drawBridge(g, b) {
    g.save();
    g.fillStyle = 'rgba(30,34,40,.28)';
    g.fillRect(b.x - b.halfW, b.y - b.halfD, b.halfW * 2, b.halfD * 2);
    g.strokeStyle = 'rgba(240,235,220,.5)';
    g.lineWidth = 3;
    g.strokeRect(b.x - b.halfW, b.y - b.halfD, b.halfW * 2, b.halfD * 2);
    g.fillStyle = 'rgba(255,215,94,.75)';
    g.font = 'bold 12px Tahoma, sans-serif';
    g.textAlign = 'center';
    g.fillText('تحت الكوبري', b.x, b.y - b.halfD - 8);
    g.restore();
  }

  function drawStation(g, st) {
    g.save();
    g.translate(st.x, st.y);
    g.fillStyle = 'rgba(20,30,45,.16)';
    g.beginPath(); g.ellipse(0, 8, 34, 12, 0, 0, TAU); g.fill();
    g.fillStyle = '#2f6fbf';
    g.fillRect(-30, -28, 60, 9);
    g.fillStyle = '#8d98a6';
    g.fillRect(-26, -20, 5, 28);
    g.fillRect(21, -20, 5, 28);
    g.fillStyle = '#f2c14e';
    g.fillRect(-17, -48, 34, 17);
    g.fillStyle = '#12202f';
    g.font = 'bold 10px Tahoma, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('مواصلات', 0, -39);
    g.restore();
  }

  function drawDecor(g, d) {
    if (d.kind === 'dumpster') {
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.beginPath(); g.ellipse(d.x + 3, d.y + 6, 20, 8, 0, 0, TAU); g.fill();
      g.fillStyle = '#3f6b4f';
      rr(g, d.x - 20, d.y - 16, 40, 24, 4); g.fill();
      g.fillStyle = '#2f523c';
      rr(g, d.x - 22, d.y - 22, 44, 8, 3); g.fill();
    } else {
      g.fillStyle = '#e8703a';
      g.beginPath(); g.moveTo(d.x, d.y - 16); g.lineTo(d.x + 8, d.y + 2); g.lineTo(d.x - 8, d.y + 2); g.closePath(); g.fill();
      g.fillStyle = '#f6f1e6';
      rr(g, d.x - 9, d.y, 18, 4, 1); g.fill();
    }
  }

  function drawProp(g, p) {
    if (p.kind === 'tree') {
      drawTree(g, { x: p.x, y: p.y, r: 15 + p.seed * 6 });
    } else if (p.kind === 'planter') {
      g.fillStyle = 'rgba(0,0,0,.16)';
      g.beginPath(); g.ellipse(p.x + 3, p.y + 4, 14, 6, 0, 0, TAU); g.fill();
      g.fillStyle = '#9a7b5a';
      rr(g, p.x - 13, p.y - 12, 26, 18, 4); g.fill();
      g.fillStyle = '#5f9b52';
      g.beginPath(); g.arc(p.x - 5, p.y - 14, 8, 0, TAU); g.fill();
      g.beginPath(); g.arc(p.x + 5, p.y - 16, 7, 0, TAU); g.fill();
    } else {
      g.fillStyle = 'rgba(0,0,0,.16)';
      g.beginPath(); g.ellipse(p.x + 3, p.y + 4, 10, 5, 0, 0, TAU); g.fill();
      g.fillStyle = '#4a5560';
      rr(g, p.x - 9, p.y - 20, 18, 24, 4); g.fill();
      g.fillStyle = '#2f3944';
      rr(g, p.x - 11, p.y - 24, 22, 6, 3); g.fill();
    }
  }

  function drawBench(g, b) {
    g.fillStyle = 'rgba(0,0,0,.18)';
    rr(g, b.x - 22, b.y + 6, 44, 8, 4); g.fill();
    g.fillStyle = '#a9713f'; rr(g, b.x - 24, b.y - 10, 48, 12, 4); g.fill();
    g.fillStyle = '#8a5a31'; rr(g, b.x - 24, b.y - 20, 48, 10, 4); g.fill();
  }

  function drawLamp(g, l, night) {
    g.fillStyle = '#5b6472';
    g.fillRect(l.x - 2, l.y - 34, 4, 34);
    g.beginPath(); g.arc(l.x, l.y - 36, 5, 0, TAU); g.fill();
    if (night > 0.15) {
      g.save();
      g.globalAlpha = 0.30 * night;
      const grd = g.createRadialGradient(l.x, l.y - 34, 4, l.x, l.y - 34, 96);
      grd.addColorStop(0, 'rgba(255,225,150,.95)');
      grd.addColorStop(1, 'rgba(255,225,150,0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(l.x, l.y - 34, 96, 0, TAU); g.fill();
      g.restore();
    }
  }

  function drawTrafficLight(g, it, L) {
    const poleX = it.x + ROAD_HALF + 22, poleY = it.y - ROAD_HALF - 22;
    g.fillStyle = '#39414d';
    g.fillRect(poleX - 2, poleY - 42, 4, 44);
    g.fillStyle = '#22282f';
    rr(g, poleX - 9, poleY - 78, 18, 40, 5); g.fill();
    const ns = L.ns, ew = L.ew;
    const set = (y, on, color) => {
      g.fillStyle = on ? color : 'rgba(255,255,255,.12)';
      g.beginPath(); g.arc(poleX, y, 5, 0, TAU); g.fill();
    };
    set(poleY - 68, ns === 'red', '#ff4d4d');
    set(poleY - 58, ns === 'yellow', '#ffcc33');
    set(poleY - 48, ns === 'green', '#37d67a');
    // second head for the cross street
    const px2 = it.x - ROAD_HALF - 22, py2 = it.y + ROAD_HALF + 22;
    g.fillStyle = '#39414d';
    g.fillRect(px2 - 2, py2 - 42, 4, 44);
    g.fillStyle = '#22282f';
    rr(g, px2 - 9, py2 - 78, 18, 40, 5); g.fill();
    const set2 = (y, on, color) => {
      g.fillStyle = on ? color : 'rgba(255,255,255,.12)';
      g.beginPath(); g.arc(px2, y, 5, 0, TAU); g.fill();
    };
    // the walking lamp: green only inside the window when both roads are held
    g.fillStyle = L.ped ? '#37d67a' : 'rgba(255,255,255,.14)';
    rr(g, px2 - 9, py2 - 34, 18, 14, 4); g.fill();
    set2(py2 - 68, ew === 'red', '#ff4d4d');
    set2(py2 - 58, ew === 'yellow', '#ffcc33');
    set2(py2 - 48, ew === 'green', '#37d67a');
  }

  function drawPerson(g, x, y, o) {
    const s = o.scale || 1;
    g.save();
    g.translate(x, y);
    g.scale((o.face || 1) * s, s);
    g.fillStyle = 'rgba(0,0,0,.22)';
    g.beginPath(); g.ellipse(0, 1, 12, 5, 0, 0, TAU); g.fill();
    const t = o.walkT || 0;
    const sw = o.moving ? Math.sin(t) * 6 : 0;
    const legColor = o.pants || '#33415c';
    g.strokeStyle = legColor; g.lineWidth = 6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-3, -13); g.lineTo(-3 + sw * 0.7, -1); g.stroke();
    g.beginPath(); g.moveTo(3, -13); g.lineTo(3 - sw * 0.7, -1); g.stroke();
    if (o.shoes) {
      g.strokeStyle = o.shoes; g.lineWidth = 5;
      g.beginPath(); g.moveTo(-3 + sw * 0.7, -3); g.lineTo(-2 + sw * 0.8, -0.5); g.stroke();
      g.beginPath(); g.moveTo(3 - sw * 0.7, -3); g.lineTo(2 - sw * 0.8, -0.5); g.stroke();
    }
    g.fillStyle = o.cloth;
    rr(g, -8, -31, 16, 21, 6); g.fill();
    g.strokeStyle = o.cloth; g.lineWidth = 5;
    g.beginPath(); g.moveTo(-7, -28); g.lineTo(-11, -14 + sw * 0.5); g.stroke();
    g.beginPath(); g.moveTo(7, -28); g.lineTo(11, -14 - sw * 0.5); g.stroke();
    g.fillStyle = o.skin;
    g.beginPath(); g.arc(0, -37, 8, 0, TAU); g.fill();
    g.fillStyle = o.hair || '#2a2320';
    g.beginPath(); g.arc(0, -38.5, 8, Math.PI * 1.02, Math.PI * 1.98); g.fill();
    if (o.hat) {
      g.fillStyle = o.hatColor || '#e05a4f';
      rr(g, -9, -46, 18, 7, 3); g.fill();
      g.fillStyle = o.hatColor || '#e05a4f';
      g.fillRect(-11, -41, 22, 3);
    }
    if (o.bag) {
      g.fillStyle = '#8b5a2b';
      rr(g, -12, -29, 8, 15, 3); g.fill();
      g.strokeStyle = '#6d4520'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-9, -29); g.lineTo(2, -31); g.stroke();
    }
    g.restore();
  }

  function drawNameTag(g, x, y, text) {
    g.save();
    g.font = 'bold 11px "Segoe UI",Tahoma,sans-serif';
    const w = Math.min(120, g.measureText(text).width + 14);
    g.fillStyle = 'rgba(9,15,24,.78)';
    rr(g, x - w / 2, y - 14, w, 18, 9); g.fill();
    g.strokeStyle = 'rgba(120,200,255,.55)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#cfe6ff';
    g.textAlign = 'center';
    g.fillText(text, x, y - 1);
    g.restore();
  }

  function drawCar(g, c, night) {
    g.save();
    g.translate(c.x, c.y);
    if (c.axis === 'v') g.rotate(c.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    else if (c.dir < 0) g.scale(-1, 1);
    g.fillStyle = 'rgba(0,0,0,.24)';
    rr(g, -56, -22, 112, 46, 14); g.fill();
    g.fillStyle = c.color;
    rr(g, -58, -26, 116, 48, 15); g.fill();
    g.fillStyle = 'rgba(0,0,0,.22)';
    rr(g, -34, -20, 46, 36, 10); g.fill();
    g.fillStyle = 'rgba(180,225,245,.85)';
    rr(g, -30, -17, 18, 30, 6); g.fill();
    rr(g, 12, -17, 16, 30, 6); g.fill();
    g.fillStyle = 'rgba(255,255,255,.18)';
    rr(g, -52, -22, 14, 10, 4); g.fill();
    // lights
    g.fillStyle = '#ffe9a8';
    g.beginPath(); g.arc(54, -14, 4, 0, TAU); g.fill();
    g.beginPath(); g.arc(54, 14, 4, 0, TAU); g.fill();
    g.fillStyle = '#ff6b6b';
    g.beginPath(); g.arc(-56, -14, 3.5, 0, TAU); g.fill();
    g.beginPath(); g.arc(-56, 14, 3.5, 0, TAU); g.fill();
    if (night > 0.2) {
      g.save();
      g.globalAlpha = 0.35 * night;
      const grd = g.createLinearGradient(56, 0, 210, 0);
      grd.addColorStop(0, 'rgba(255,240,190,.95)');
      grd.addColorStop(1, 'rgba(255,240,190,0)');
      g.fillStyle = grd;
      g.beginPath(); g.moveTo(56, -16); g.lineTo(210, -56); g.lineTo(210, 56); g.lineTo(56, 16); g.closePath(); g.fill();
      g.restore();
    }
    g.restore();
  }

  function drawCoin(g, c) {
    const bob = Math.sin(c.phase) * 3;
    g.save();
    g.translate(c.x, c.y + bob);
    g.fillStyle = 'rgba(0,0,0,.20)';
    g.beginPath(); g.ellipse(0, 8 - bob, 9, 4, 0, 0, TAU); g.fill();
    g.fillStyle = THEME.coinEdge;
    g.beginPath(); g.ellipse(0, 0, 9, 9, 0, 0, TAU); g.fill();
    g.fillStyle = THEME.coin;
    g.beginPath(); g.ellipse(0, -1, 7.5, 7.5, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.75)';
    g.beginPath(); g.ellipse(-2.5, -3.5, 2.4, 2.4, 0, 0, TAU); g.fill();
    g.restore();
  }

  function render() {
    const night = nightAmount();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, VW, VH);
    ctx.save();
    ctx.setTransform(DPR * ZOOM, 0, 0, DPR * ZOOM, 0, 0);
    ctx.translate(-Math.round(cam.x), -Math.round(cam.y));

    drawGround(ctx);
    for (const b of world.buildings) if (inView(b.x + b.w / 2, b.y + b.h / 2, Math.max(b.w, b.h))) drawBuilding(ctx, b, night);
    for (const s of world.stalls) if (inView(s.x, s.y, 160)) drawStall(ctx, s);
    if (world.fountain && inView(world.fountain.x, world.fountain.y, 160)) {
      const f = world.fountain;
      ctx.fillStyle = '#9fb7c9';
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#cfe6f2';
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r - 8, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(120,190,225,.9)';
      ctx.beginPath(); ctx.arc(f.x, f.y, 8 + Math.sin(world.lightT * 2) * 2, 0, TAU); ctx.fill();
    }
    for (const t of world.trees) if (inView(t.x, t.y, 90)) drawTree(ctx, t);
    for (const b of world.benches) if (inView(b.x, b.y, 80)) drawBench(ctx, b);
    for (const p of world.props) if (inView(p.x, p.y, 60)) drawProp(ctx, p);
    for (const d of (world.decor || [])) if (inView(d.x, d.y, 60)) drawDecor(ctx, d);
    if (world.bridge) drawBridge(ctx, world.bridge);
    if (world.station && inView(world.station.x, world.station.y, 120)) drawStation(ctx, world.station);

    // depth-sorted actors
    const actors = [];
    for (const p of world.peds) if (inView(p.x, p.y, 80)) actors.push({ y: p.y, kind: 'ped', ref: p });
    for (const c of world.cars) if (inView(c.x, c.y, 200)) actors.push({ y: c.y, kind: 'car', ref: c });
    for (const c of world.coins) if (inView(c.x, c.y, 60)) actors.push({ y: c.y, kind: 'coin', ref: c });
    if (window.Net) for (const rp of window.Net.players.values()) if ((rp.zone || 'center') === ZONE.id && inView(rp.x, rp.y, 90)) actors.push({ y: rp.y, kind: 'remote', ref: rp });
    actors.push({ y: player.y, kind: 'player', ref: player });
    actors.sort((a, b) => a.y - b.y);

    for (const a of actors) {
      if (a.kind === 'ped') {
        const p = a.ref;
        drawPerson(ctx, p.x, p.y, {
          skin: p.skin, cloth: p.cloth, face: p.dir, walkT: p.walkT, moving: p.wait <= 0,
          hat: p.hat, bag: p.bag, scale: 0.92
        });
        if (p.bubble) drawBubble(ctx, p.x, p.y, p.bubble.text, p.bubble.t);
        if (p.quest) {
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffd75e';
          ctx.font = 'bold 22px sans-serif';
          ctx.fillText('!', p.x, p.y - 58 - Math.sin(world.lightT * 3) * 4);
          ctx.font = 'bold 11px Tahoma, sans-serif';
          ctx.fillStyle = 'rgba(12,20,32,.8)';
          const w = 58;
          rr(ctx, p.x - w / 2, p.y - 50, w, 16, 5); ctx.fill();
          ctx.fillStyle = '#ffe9a8';
          ctx.fillText(p.name, p.x, p.y - 38);
        }
      } else if (a.kind === 'car') {
        drawCar(ctx, a.ref, night);
      } else if (a.kind === 'remote') {
        const rp = a.ref;
        drawPerson(ctx, rp.x, rp.y, {
          skin: '#e8b98c', cloth: rp.cls === 'signal' ? '#f0a92c' : '#3f7fd6',
          face: rp.f, walkT: rp.walkT || 0, moving: !!rp.m, hat: false, pants: '#2f3b4d'
        });
        drawNameTag(ctx, rp.x, rp.y - 58, rp.name || 'لاعب');
      } else if (a.kind === 'coin') {
        drawCoin(ctx, a.ref);
      } else {
        const blink = player.invuln > 0 && Math.floor(player.invuln * 12) % 2 === 0;
        // soft ring so you never lose yourself on screen
        ctx.save();
        ctx.strokeStyle = 'rgba(255,201,60,.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.lineDashOffset = -world.lightT * 12;
        ctx.beginPath(); ctx.ellipse(player.x, player.y + 1, 17, 7, 0, 0, TAU); ctx.stroke();
        ctx.restore();
        ctx.globalAlpha = blink ? 0.45 : 1;
        const fall = player.fallAngle || 0;
        if (fall > 0.01) {
          ctx.save();
          ctx.translate(player.x, player.y);
          ctx.rotate(fall * (player.face >= 0 ? 1 : -1));
          ctx.translate(-player.x, -player.y);
        }
        drawPerson(ctx, player.x, player.y, {
          skin: '#e8b98c', cloth: '#2b3444', face: player.face, walkT: player.walkT,
          moving: player.moving, hat: has('cap'), hatColor: '#e05a4f',
          bag: has('bag'), shoes: has('shoes') ? '#ffd75e' : null, pants: '#3b4a63'
        });
        if (fall > 0.01) ctx.restore();
        ctx.globalAlpha = 1;
        if (player.rest) {
          ctx.fillStyle = 'rgba(255,255,255,.85)';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('z z', player.x + 18, player.y - 54 - Math.sin(world.lightT * 3) * 3);
        }
        // interaction hint
        const nearPed = nearestPed(88), nearCar = nearestStoppedCar(150);
        if (nearPed || nearCar) {
          const tx = nearPed ? nearPed.x : nearCar.x;
          const ty = (nearPed ? nearPed.y : nearCar.y) - 56;
          ctx.fillStyle = 'rgba(255,201,60,.95)';
          ctx.beginPath(); ctx.arc(tx, ty, 7 + Math.sin(world.lightT * 6) * 1.5, 0, TAU); ctx.fill();
          ctx.fillStyle = '#2a2208';
          ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('!', tx, ty + 3.5);
        }
      }
    }

    for (const p of world.parts) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const f of world.floats) {
      ctx.globalAlpha = Math.max(0, 1 - f.t / f.life);
      ctx.fillStyle = f.color;
      ctx.font = 'bold 15px "Segoe UI",Tahoma,sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // night overlay
    if (night > 0.01) {
      ctx.fillStyle = 'rgba(10,20,48,' + (0.44 * night).toFixed(3) + ')';
      ctx.fillRect(cam.x - 10, cam.y - 10, viewW + 20, viewH + 20);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const l of world.lamps) if (inView(l.x, l.y, 120)) drawLamp(ctx, l, night);
      // the player carries a little light of their own
      const grd = ctx.createRadialGradient(player.x, player.y - 20, 8, player.x, player.y - 20, 150);
      grd.addColorStop(0, 'rgba(255,236,180,' + (0.30 * night).toFixed(3) + ')');
      grd.addColorStop(1, 'rgba(255,236,180,0)');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.arc(player.x, player.y - 20, 150, 0, TAU); ctx.fill();
      ctx.restore();
    } else {
      for (const l of world.lamps) if (inView(l.x, l.y, 60)) drawLamp(ctx, l, night);
    }
    for (const it of INTERSECTIONS) if (inView(it.x, it.y, 220)) drawTrafficLight(ctx, it, lightState());

    ctx.restore();
    drawMini(night);
  }

  function drawMini(night) {
    const w = mini.width, h = mini.height;
    mctx.clearRect(0, 0, w, h);
    mctx.fillStyle = 'rgba(9,15,24,.55)';
    mctx.fillRect(0, 0, w, h);
    const sx = w / WORLD.w, sy = h / WORLD.h;
    mctx.fillStyle = 'rgba(255,255,255,.16)';
    for (const x of ROADS_X) mctx.fillRect(x * sx - 1.5, 0, 3, h);
    for (const y of ROADS_Y) mctx.fillRect(0, y * sy - 1.5, w, 3);
    mctx.fillStyle = 'rgba(255,201,60,.85)';
    for (const c of world.coins) mctx.fillRect(c.x * sx - 1, c.y * sy - 1, 2, 2);
    mctx.fillStyle = 'rgba(160,200,255,.75)';
    for (const p of world.peds) mctx.fillRect(p.x * sx - 1, p.y * sy - 1, 2, 2);
    mctx.fillStyle = '#fff';
    mctx.beginPath(); mctx.arc(player.x * sx, player.y * sy, 2.6, 0, TAU); mctx.fill();
  }

  /* -------------------------------- UI -------------------------------- */
  let running = false, paused = false, hudT = 0, saveT = 0;
  const $ = (id) => document.getElementById(id);
  const screens = ['screen-menu', 'screen-new', 'screen-how', 'screen-game'];
  function showScreen(id) {
    for (const s of screens) $(s).classList.toggle('active', s === id);
    if (id === 'screen-game') { resize(); }
  }

  const el = {
    coins: $('hud-coins'), hearts: $('hud-hearts'), level: $('hud-level'), xp: $('hud-xp'), xpTxt: $('hud-xp-txt'),
    energy: $('hud-energy'), clock: $('hud-clock'), sun: $('hud-sun'),
    missionText: $('hud-mission-text'), shopList: $('shop-list'), shopCoins: $('shop-coins'),
    missionsList: $('missions-list'), best: $('menu-best'), nameInput: $('input-name')
  };

  function two(n) { return (n < 10 ? '0' : '') + Math.floor(n); }

  function updateHud() {
    el.coins.textContent = fmt(S.coins);
    if (el.hearts) {
      const h = Math.max(0, S.hearts | 0);
      let html = '';
      for (let i = 0; i < (S.maxHearts || 3); i++) html += '<svg class="ic hrt' + (i < h ? ' on' : '') + '"><use href="#i-heart"/></svg>';
      if (el.hearts.dataset.h !== html) { el.hearts.innerHTML = html; el.hearts.dataset.h = html; }
    }
    el.level.textContent = S.level;
    const need = S.level * 100;
    el.xp.style.width = Math.min(100, (S.xp / need) * 100) + '%';
    el.xpTxt.textContent = Math.floor(S.xp) + '/' + need;
    el.energy.style.width = Math.max(0, Math.min(100, (S.energy / S.maxEnergy) * 100)) + '%';
    const h = hourOf();
    el.clock.textContent = two(h) + ':' + two((h % 1) * 60);
    const sunIcon = isNight() ? 'i-moon' : 'i-sun';
    if (el.sun.getAttribute('data-i') !== sunIcon) {
      el.sun.setAttribute('data-i', sunIcon);
      el.sun.innerHTML = '<use href="#' + sunIcon + '"/>';
    }
    const cur = MISSIONS.filter((m) => !S.missions[m.id])[0];
    el.missionText.textContent = cur
      ? cur.title + ' (' + Math.min(cur.goal, Math.floor(cur.of(S))) + '/' + cur.goal + ')'
      : 'كل المهام خلصت 🎉';
    $('btn-beg').classList.toggle('cool', player.begCool > 0 || S.energy < 8);
    paintZoneBadge();
    const dl = $('hud-daily');
    if (dl) {
      const nd = nextDaily();
      const txt = !S.daily ? '' : (nd ? ('هدف النهاردة: ' + nd.text + ' — ' + Math.min(nd.n, dailyProgress(nd)) + '/' + nd.n)
        : 'أهداف النهاردة خلصت ✓');
      if (dl.textContent !== txt) dl.textContent = txt;
    }
  }

  function paintZoneBadge() {
    const b = $('zone-badge');
    if (b && b.textContent !== ZONE.name) b.textContent = ZONE.name;
  }

  function nearStation() {
    const st = world.station;
    if (!st || player.dead) return false;
    return hyp(player.x - st.x, player.y - st.y) < 112;
  }

  function updateGroupPanel() {
    const panel = $('group-panel');
    if (!panel) return;
    const g = (player.dead || document.querySelector('.modal.open')) ? null : nearestGroup(115);
    if (!!g !== panel.classList.contains('on')) panel.classList.toggle('on', !!g);
    if (g) {
      const nm = $('group-panel-name');
      if (nm && nm.textContent !== g.name) nm.textContent = g.name;
    }
    updateGroupPanel.g = g;
  }

  function updateStationPanel() {
    const panel = $('travel-panel');
    if (!panel) return;
    const near = nearStation() && !document.querySelector('.modal.open') && !nearestGroup(115);
    if (near !== panel.classList.contains('on')) panel.classList.toggle('on', near);
    if (near) {
      const here = $('travel-here');
      if (here && here.textContent !== ZONE.name) here.textContent = ZONE.name;
    }
  }

  function renderTravelList() {
    const box = $('travel-list');
    if (!box) return;
    const from = $('travel-from');
    if (from) from.textContent = ZONE.name;
    box.innerHTML = '';
    for (const id of ZONE_ORDER) {
      const z = ZONES[id];
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'travel-row' + (id === ZONE.id ? ' here' : '');
      const nm = document.createElement('b');
      nm.textContent = z.name;
      const ds = document.createElement('span');
      ds.textContent = id === ZONE.id ? 'انت هنا' : z.desc;
      row.appendChild(nm);
      row.appendChild(ds);
      if (id === ZONE.id) row.disabled = true;
      else row.onclick = () => { $('modal-travel').classList.remove('open'); paused = false; travelTo(id); };
      box.appendChild(row);
    }
  }

  function renderShop() {
    el.shopCoins.textContent = fmt(S.coins);
    el.shopList.innerHTML = '';
    for (const it of SHOP) {
      const owned = !it.consumable && has(it.id);
      const row = document.createElement('div');
      row.className = 'shop-item';
      row.innerHTML =
        '<div class="si-emoji"><svg class="ic"><use href="#' + it.icon + '"/></svg></div>' +
        '<div class="si-main"><div class="si-name">' + it.name + '</div><div class="si-desc">' + it.desc + '</div></div>';
      const btn = document.createElement('button');
      btn.className = 'si-btn' + (owned ? ' owned' : (S.coins < it.price ? ' poor' : ''));
      btn.textContent = owned ? 'معاك ✓' : fmt(it.price);
      btn.disabled = owned;
      btn.onclick = () => buyItem(it);
      row.appendChild(btn);
      el.shopList.appendChild(row);
    }
  }

  function renderAch() {
    const box = $('ach-list');
    if (!box) return;
    box.innerHTML = '';
    if (!S.ach) S.ach = {};
    const got = ACH.filter((a) => S.ach[a.id]).length;
    const head = $('ach-count');
    if (head) head.textContent = got + ' / ' + ACH.length;
    for (const a of ACH) {
      const on = !!S.ach[a.id];
      const row = document.createElement('div');
      row.className = 'ach-row' + (on ? ' on' : '');
      const ic = document.createElement('div');
      ic.className = 'ach-ic';
      ic.textContent = on ? '🏅' : '🔒';
      const main = document.createElement('div');
      main.className = 'ach-main';
      const nm = document.createElement('div');
      nm.className = 'ach-name';
      nm.textContent = a.name;
      const ds = document.createElement('div');
      ds.className = 'ach-desc';
      ds.textContent = a.desc;
      main.appendChild(nm); main.appendChild(ds);
      row.appendChild(ic); row.appendChild(main);
      box.appendChild(row);
    }
    const st = $('ach-streak');
    if (st) st.textContent = 'أيام ورا بعض: ' + ((S.streak && S.streak.days) || 0);
  }

  function renderMissions() {
    el.missionsList.innerHTML = '';
    for (const m of MISSIONS) {
      const done = !!S.missions[m.id];
      const row = document.createElement('div');
      row.className = 'mission-item' + (done ? ' done' : '');
      const prog = Math.min(m.goal, Math.floor(m.of(S)));
      row.innerHTML =
        '<div class="mi-check">' + (done ? '✅' : '⬜') + '</div>' +
        '<div class="mi-main"><div class="mi-title">' + m.title + '</div>' +
        '<div class="mi-meta">' + (done ? 'خلصت' : prog + ' / ' + m.goal) + '</div></div>' +
        '<div class="mi-reward">+' + m.reward + ' 🪙</div>';
      el.missionsList.appendChild(row);
    }
  }

  function buyItem(it) {
    if (!it.consumable && has(it.id)) return;
    if (S.coins < it.price) { toast('مش معاك كفاية', 'bad'); Sfx.no(); return; }
    addCoins(-it.price);
    if (it.consumable) {
      S.energy = S.maxEnergy;
      toast('شربت الشاي — الطاقة اتملت', 'good');
    } else {
      S.inventory.push(it.id);
      toast('اشتريت ' + it.name, 'good');
    }
    S.stats.bought += 1;
    Sfx.buy();
    saveGame();
    renderShop();
    checkMissions();
  }

  function toggleModal(id) {
    if (!running) return;
    const m = $(id);
    if (!m) return;
    const willOpen = !m.classList.contains('open');
    for (const other of document.querySelectorAll('.modal.open')) other.classList.remove('open');
    if (willOpen) {
      if (id === 'modal-shop') renderShop();
      if (id === 'modal-missions') renderMissions();
      if (id === 'modal-watch') renderWatchList();
      if (id === 'modal-travel') renderTravelList();
      if (id === 'modal-ach') renderAch();
      if (id === 'modal-voice' && window.Voice) window.Voice.renderPanel();
      m.classList.add('open');
      paused = id === 'modal-pause';
    } else {
      paused = false;
    }
  }
  for (const b of document.querySelectorAll('[data-close]')) {
    b.onclick = () => { const m = $(b.getAttribute('data-close')); m.classList.remove('open'); paused = false; };
  }

  /* ------------------------------ joystick ---------------------------- */
  const joyEl = $('joy'), stickEl = $('joy-stick');
  let joyPointer = null, joyCx = 0, joyCy = 0;
  function joyMove(e) {
    const dx = e.clientX - joyCx, dy = e.clientY - joyCy;
    const max = 44, d = hyp(dx, dy);
    const k = d > max ? max / d : 1;
    const kx = dx * k, ky = dy * k;
    stickEl.style.transform = 'translate(' + kx + 'px,' + ky + 'px)';
    const nx = kx / max, ny = ky / max;
    const mag = hyp(nx, ny);
    if (mag < 0.16) { joy.x = 0; joy.y = 0; }
    else { joy.x = nx; joy.y = ny; }
  }
  joyEl.addEventListener('pointerdown', (e) => {
    joyPointer = e.pointerId;
    const r = joyEl.getBoundingClientRect();
    joyCx = r.left + r.width / 2; joyCy = r.top + r.height / 2;
    joyEl.setPointerCapture(e.pointerId);
    joyMove(e);
    Sfx.init();
    e.preventDefault();
  });
  joyEl.addEventListener('pointermove', (e) => { if (e.pointerId === joyPointer) { joyMove(e); e.preventDefault(); } });
  const joyEnd = (e) => {
    if (e.pointerId !== joyPointer) return;
    joyPointer = null; joy.x = 0; joy.y = 0;
    stickEl.style.transform = 'translate(0,0)';
  };
  joyEl.addEventListener('pointerup', joyEnd);
  joyEl.addEventListener('pointercancel', joyEnd);
  joyEl.addEventListener('lostpointercapture', joyEnd);

  // keyboard fallback for touch devices without joystick visible
  cv.addEventListener('pointerdown', () => { Sfx.init(); });
  document.addEventListener('pointerdown', () => { Sfx.init(); }, { once: true, passive: true });

  /* ------------------------------ buttons ----------------------------- */
  $('btn-beg').onclick = () => { doBeg(); };
  $('btn-shop').onclick = () => {
    if (!nearShop()) { toast('المتجر في السوق — روح هناك', 'bad'); Sfx.no(); return; }
    toggleModal('modal-shop');
  };
  $('btn-missions').onclick = () => toggleModal('modal-missions');
  const diagClose = $('diag-close');
  if (diagClose) diagClose.onclick = () => { const d = $('diag'); if (d) { d.classList.remove('on'); d.style.display = 'none'; } };
  $('btn-watch').onclick = () => toggleModal('modal-watch');
  $('btn-watch-stop').onclick = () => stopWatch();
  $('btn-pause').onclick = () => toggleModal('modal-pause');
  const vpBtn = $('btn-pause-voice');
  if (vpBtn) vpBtn.onclick = () => toggleModal('modal-voice');
  const groupBtn = $('group-sit');
  if (groupBtn) groupBtn.onclick = () => openGroup(updateGroupPanel.g || nearestGroup(115));
  const travelOpenBtn = $('travel-open');
  if (travelOpenBtn) travelOpenBtn.onclick = () => toggleModal('modal-travel');
  const hospHealBtn = $('hosp-heal');
  if (hospHealBtn) hospHealBtn.onclick = () => healAtHospital();
  const hospOkBtn = $('hosp-ok');
  if (hospOkBtn) hospOkBtn.onclick = () => leaveHospital();
  const shareBtn = $('btn-share');
  if (shareBtn) shareBtn.onclick = () => shareGame();
  $('btn-pause-menu').onclick = () => {
    saveGame();
    running = false; paused = false;
    for (const m of document.querySelectorAll('.modal.open')) m.classList.remove('open');
    refreshMenu();
    showScreen('screen-menu');
  };
  const achBtn = $('btn-pause-ach');
  if (achBtn) achBtn.onclick = () => toggleModal('modal-ach');
  const breakOk = $('break-ok');
  if (breakOk) breakOk.onclick = () => { const p = $('break-panel'); if (p) p.classList.remove('on'); };
  $('btn-pause-how').onclick = () => {
    for (const m of document.querySelectorAll('.modal.open')) m.classList.remove('open');
    paused = false;
    showScreen('screen-how');
  };
  $('btn-pause-sound').onclick = () => { toggleSound(); };

  function soundIcon() { return S.soundOn ? 'i-sound' : 'i-mute'; }
  function paintSoundButtons() {
    $('btn-sound').innerHTML = '<svg class="ic"><use href="#' + soundIcon() + '"/></svg>';
    const ps = $('btn-pause-sound');
    if (ps) ps.innerHTML = '<svg class="ic"><use href="#' + soundIcon() + '"/></svg> ' + (S.soundOn ? 'الصوت شغال' : 'الصوت مقفول');
  }
  function toggleSound() {
    S.soundOn = !S.soundOn;
    Sfx.on = S.soundOn;
    Sfx.applyOn();
    paintSoundButtons();
    saveGame();
  }
  $('btn-sound').onclick = () => { Sfx.init(); toggleSound(); };

  $('btn-continue').onclick = () => {
    if (!S.started) return;
    Sfx.init();
    startGame(false);
  };
  $('btn-new').onclick = () => {
    el.nameInput.value = (S.name || '');
    showScreen('screen-new');
    pickCls(chosenCls || 'street');
    setTimeout(() => el.nameInput.focus(), 100);
  };
  $('btn-back-menu').onclick = () => showScreen('screen-menu');
  $('btn-how').onclick = () => showScreen('screen-how');
  $('btn-how-back').onclick = () => showScreen(S.started ? 'screen-menu' : 'screen-menu');

  // A first-time player must be able to start: a class is pre-picked, so the start
  // button is never dead while the player is still reading the cards.
  let chosenCls = 'street';
  function pickCls(id) {
    chosenCls = id || 'street';
    for (const c of document.querySelectorAll('.class-card')) {
      c.classList.toggle('on', c.getAttribute('data-cls') === chosenCls);
    }
    $('btn-start').disabled = false;
  }
  for (const card of document.querySelectorAll('.class-card')) {
    card.onclick = () => pickCls(card.getAttribute('data-cls'));
  }
  $('btn-start').onclick = () => {
    const nm = (el.nameInput.value || '').trim().slice(0, 16) || 'شحات';
    if (!chosenCls) { toast('اختار شخصيتك الأول', 'bad'); return; }
    S = fresh();
    S.name = nm;
    S.cls = chosenCls;
    S.started = true;
    S.soundOn = Sfx.on;
    Sfx.init();
    startGame(true);
    toast('يلا بينا يا ' + nm, 'good');
  };

  function refreshMenu() {
    const saved = S.started;
    $('btn-continue').style.display = saved ? '' : 'none';
    el.best.textContent = saved
      ? 'آخر لاعب: ' + (S.name || 'شحات') + ' · مستوى ' + S.level + ' · ' + fmt(S.coins) + ' عملة'
      : '';
    paintSoundButtons();
  }

  function startGame(isNew) {
    Sfx.init();                 // the tap that starts the game is also what unlocks audio
    applyZone(ZONES[S.zone] ? S.zone : 'center');
    player.x = world.spawn.x;
    player.y = world.spawn.y;
    if (isNew) player.energy = S.energy = S.maxEnergy;
    if (!S.seen) S.seen = {};
    S.seen[ZONE.id] = 1;
    rollDaily();
    if (S.today) S.today.zones[ZONE.id] = 1;
    touchStreak();
    checkAch();
    cam.x = clamp(player.x - viewW / 2, 0, Math.max(0, WORLD.w - viewW));
    cam.y = clamp(player.y - viewH / 2, 0, Math.max(0, WORLD.h - viewH));
    running = true;
    paused = false;
    if (window.Render3D && window.Render3D.boot) window.Render3D.boot();
    if (window.__bc) window.__bc.stamp = (window.__bc.stamp || 0) + 1;
    if (window.Net && !window.Net.client) {
      window.Net.connect({
        id: MY_ID, room: ROOM, name: S.name || 'شحات', cls: S.cls || 'street', zone: ZONE.id,
        onStatus: (st, n) => netPill(st, window.Net.count()),
        onJoin: (p) => toast((p.name || 'لاعب') + ' دخل المدينة', 'good'),
        onLeave: (id) => { if (id === watchId) { stopWatch(); toast('اللاعب خرج من المدينة', 'bad'); } },
        onGift: (m) => receiveGift(m)
      });
    }
    showScreen('screen-game');
    resize();
    updateHud();
    saveGame();
  }

  /* ------------------------------- loop ------------------------------- */
  let last = performance.now();
  let lastNetCount = -1;
  function frame(now) {
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(0.05, raw > 0 ? raw : 0.016);
    world.lightT += dt;
    world.lightPhase = lightState();
    if (running && !paused) bubbleTick(dt);
    if (running && !paused) {
      if (window.Net && window.Net.status === 'online') {
        const here = window.Net.countHere();
        if (here !== lastNetCount) { lastNetCount = here; netPill('online', here); }
      }
      updateCars(dt);            // cars first, so a car that reaches the player knocks them down
      if (!watchId) updatePlayer(dt);
      updatePeds(dt);
      updateHospitalPanel();
      updateStationPanel();
      updateGroupPanel();
      updateCoins(dt);
      updateFx(dt);
      Sfx.tick(dt, player);
      S.time += dt / DAY_SECONDS;
      if (S.time >= 1) { S.time -= 1; S.day += 1; toast('يوم جديد — يوم ' + S.day, 'good'); }
      if (window.Net) { window.Net.tick(now, player.moving); window.Net.update(dt); }
      saveT += dt;
      if (saveT > 4) { saveT = 0; saveGame(); }
    } else {
      updateFx(dt * 0.4);
    }
    if (running) {
      // music and street bed step back while a panel is open
      frame.duckT = (frame.duckT || 0) - dt;
      if (frame.duckT <= 0) {
        frame.duckT = 0.3;
        Sfx.duck(!!document.querySelector('.modal.open'));
      }
      if (window.Render3D && window.Render3D.ready && window.Render3D.ready() && !window.__bc3dDead) {
        try {
          window.Render3D.frame(dt);
        } catch (e) {
          window.__bc3dDead = true;
          document.body.classList.remove('mode3d');
          if (window.__diag) window.__diag('الرسم 3D وقف: ' + (e && e.message) + ' — رجعنا لوضع 2D');
        }
      } else {
        updateCamera(dt, viewW, viewH);
        render();
      }
      hudT += dt;
      if (hudT > 0.12) { hudT = 0; updateHud(); }
      tickBreak(dt);
      frame.retT = (frame.retT || 0) + dt;
      if (frame.retT > 0.6) { frame.retT = 0; checkDaily(); checkAch(); }
    }
    requestAnimationFrame(frame);
  }

  /* -------------------------------- share ----------------------------- */
  // Share links always point at the public site, even inside the Android app,
  // where the page itself lives on a device-local address.
  const PUBLIC_BASE = 'https://khattab-medical.github.io/shahat-elmedina/';
  function shareGame() {
    const url = PUBLIC_BASE + (ROOM && ROOM !== 'city' ? '?room=' + encodeURIComponent(ROOM) : '');
    if (navigator.share) {
      navigator.share({ title: 'شحات المدينة', text: 'العب معايا في شحات المدينة', url: url }).catch(() => {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url)
        .then(() => toast('اتنسخ اللينك، ابعته لصحابك', 'good'))
        .catch(() => toast(url, 'good'));
      return;
    }
    toast(url, 'good');
  }

  /* ------------------------------- install ---------------------------- */
  let installEvt = null;
  function setupInstall() {
    const btn = $('btn-install');
    const hint = $('install-hint');
    const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      installEvt = e;
      if (btn && !standalone) btn.style.display = '';
    });
    if (btn) {
      btn.onclick = async () => {
        if (!installEvt) return;
        installEvt.prompt();
        try { await installEvt.userChoice; } catch (err) { /* older Chrome */ }
        installEvt = null;
        btn.style.display = 'none';
      };
    }
    window.addEventListener('appinstalled', () => {
      if (btn) btn.style.display = 'none';
      toast('اللعبة اتنزلت على الشاشة الرئيسية', 'good');
    });
    if (ios && hint && !standalone) {
      hint.textContent = 'على الآيفون: دوس زر المشاركة في سفاري ثم «إضافة إلى الشاشة الرئيسية».';
      hint.style.display = '';
    }
  }

  function setupServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    const go = () => navigator.serviceWorker.register('sw.js')
      .catch((e) => { window.__swErr = String((e && e.message) || e); });
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go);
  }

  /* -------------------------------- boot ------------------------------ */
  function boot() {
    resize();
    const saved = loadGame();
    if (saved && saved.started) {
      S = saved;
      Sfx.on = !!S.soundOn;
      Sfx.applyOn();
    }
    refreshMenu();
    setupInstall();
    setupServiceWorker();
    showScreen('screen-menu');
    requestAnimationFrame(frame);
  }

  /* ------------------------------ test api ---------------------------- */
  window.__bc = {
    stamp: 0,
    sound: (name) => { if (Sfx[name]) Sfx[name](); return name; },
    sfxProbe: (ms) => new Promise((res) => {
      if (!Sfx.ready) { res({ ready: false, rms: 0, peak: 0 }); return; }
      const an = Sfx.ctx.createAnalyser();
      an.fftSize = 2048;
      Sfx.master.connect(an);
      const buf = new Float32Array(an.fftSize);
      let peak = 0, sum = 0, n = 0;
      const t0 = performance.now();
      const step = () => {
        an.getFloatTimeDomainData(buf);
        for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > peak) peak = v; sum += buf[i] * buf[i]; n++; }
        if (performance.now() - t0 < (ms || 900)) requestAnimationFrame(step);
        else { try { Sfx.master.disconnect(an); } catch (e) {} res({ ready: true, rms: +Math.sqrt(sum / Math.max(1, n)).toFixed(4), peak: +peak.toFixed(3) }); }
      };
      step();
    }),
    sfx: () => ({
      ready: Sfx.ready, on: Sfx.on, state: Sfx.ctx ? Sfx.ctx.state : 'none',
      master: Sfx.master ? +Sfx.master.gain.value.toFixed(3) : null,
      amb: Sfx.ambBus ? +Sfx.ambBus.gain.value.toFixed(3) : null,
      mus: Sfx.musBus ? +Sfx.musBus.gain.value.toFixed(3) : null,
      engines: Sfx.eng.filter((e) => e.g.gain.value > 0.002).length,
      loops: Object.keys(Sfx.loops || {}).reduce((o, k) => { o[k] = +Sfx.loops[k].gain.value.toFixed(3); return o; }, {}),
      samples: Object.keys(Sfx.samples || {}),
      samples: Object.keys(Sfx.samples).length, bed: !!Sfx.bed,
      ducked: Sfx.ducked
    }),
    get state() { return S; },
    player: player, world: world,
    beg: doBeg,
    buy: (id) => { const it = SHOP.filter((s) => s.id === id)[0]; if (it) buyItem(it); },
    start: (name, cls) => {
      S = fresh(); S.name = name || 'اختبار'; S.cls = cls || 'street'; S.started = true;
      startGame(true);
    },
    setHour: (h) => { S.time = (h % 24) / 24; },
    teleport: (x, y) => { player.x = x; player.y = y; },
    give: (n) => { addCoins(n); },
    xp: (n) => { addXp(n); },
    coinsNear: () => { for (const c of world.coins) { player.x = c.x; player.y = c.y; } },
    net: () => (window.Net ? { status: window.Net.status, id: window.Net.id, room: window.Net.room, zone: window.Net.zone, players: Array.from(window.Net.players.values()).map((p) => ({ id: p.id, name: p.name, zone: p.zone || 'center', x: Math.round(p.x), y: Math.round(p.y) })) } : null),
    bubbles: () => world.peds.filter((p) => p.bubble).map((p) => ({ text: p.bubble.text, t: Math.round(p.bubble.t * 10) / 10 })),
    chats: () => world.peds.filter((p) => p.chatWith != null).length,
    say: (kind) => { npcReact(kind || 'react'); return (world.peds.filter((p) => p.bubble)[0] || {}).bubble || null; },
    zone: () => ({ id: ZONE.id, name: ZONE.name, style: ZONE.style, w: WORLD.w, h: WORLD.h, roadsX: ROADS_X, roadsY: ROADS_Y, spawn: world.spawn, station: world.station, buildings: world.buildings.length, peds: world.peds.length, cars: world.cars.length, coins: world.coins.length, questGiver: !!world.questGiver }),
    zones: () => ZONE_ORDER.map((id) => ({ id: id, name: ZONES[id].name })),
    daily: () => (S.daily ? { day: S.daily.day, bonus: S.daily.bonus, goals: S.daily.goals.map((g) => ({ text: g.text, k: g.k, n: g.n, done: g.done, prog: dailyProgress(g) })) } : null),
    streak: () => ({ days: (S.streak && S.streak.days) || 0, last: (S.streak && S.streak.last) || '' }),
    ach: () => ({ got: ACH.filter((a) => S.ach && S.ach[a.id]).map((a) => a.id), total: ACH.length }),
    rollDaily: () => { rollDaily(); return S.daily; },
    seen: () => Object.keys(S.seen || {}),
    bridge: () => (world.bridge ? { x: world.bridge.x, y: world.bridge.y, groups: world.groups.map((g) => ({ id: g.id, name: g.name, x: Math.round(g.x), y: Math.round(g.y), members: g.members.length })) } : null),
    nearGroup: () => { const g = nearestGroup(115); return g ? g.name : null; },
    sitWith: (id) => { const g = (world.groups || []).filter((x) => x.id === id)[0] || nearestGroup(115); openGroup(g); return g ? g.name : null; },
    met: () => Object.keys(S.met || {}),
    travel: (id) => { travelTo(id); return ZONE.id; },
    nearStation: () => nearStation(),
    stationOpen: () => { const p = document.getElementById('travel-panel'); return !!p && p.classList.contains('on'); },
    moveTo: (x, y) => { player.x = x; player.y = y; },
    running: () => running && !paused,
    watchId: () => watchId,
    penetration: () => playerPenetration(),
    hearts: () => ({ hearts: S.hearts, max: S.maxHearts, dead: !!player.dead }),
    quest: () => (world.questGiver ? { x: Math.round(world.questGiver.x), y: Math.round(world.questGiver.y) } : null),
    nearShop: () => nearShop(),
    beg: () => doBeg(),
    speed: () => Math.round(playerSpeed()),
    roads: () => ({ x: ROADS_X, y: ROADS_Y, half: ROAD_HALF }),
    hurt: () => { if (!player.dead) knockPlayer({ axis: 'h', dir: 1 }, { x: player.x - 40, y: player.y - 30, w: 80, h: 60 }); },
    hospital: () => (world.hospital ? { x: Math.round(world.hospital.doorX), y: Math.round(world.hospital.doorY), cx: Math.round(world.hospital.cx), cy: Math.round(world.hospital.cy) } : null),
    heal: () => healAtHospital(),
    leaveHospital: () => leaveHospital(),
    knocked: () => ({ t: Math.round(player.knockedT * 100) / 100, fall: Math.round((player.fallAngle || 0) * 100) / 100, invuln: Math.round(player.invuln * 100) / 100 }),
    putInRoad: () => {
      const c = world.cars[0];
      player.x = c.x + (c.axis === 'h' ? c.dir * 260 : 0);
      player.y = c.y + (c.axis === 'v' ? c.dir * 260 : 0);
    },
    colliders: () => ({ rects: SOLIDS.length, circles: CIRCLES.length, cars: world.cars.length }),
    pedInfo: () => {
      const on = world.peds.filter((p) => p.onRoad).length;
      const crossing = world.peds.filter((p) => p.path).length;
      const inRoad = world.peds.filter((p) => {
        const roads = p.line.axis === 'v' ? ROADS_Y : ROADS_X;
        const v = p.line.axis === 'v' ? p.y : p.x;
        return roads.some((r) => Math.abs(v - r) < ROAD_HALF);
      }).length;
      return { total: world.peds.length, onRoad: on, crossing, inRoad };
    },
    carOverlaps: () => {
      let n = 0;
      for (let i = 0; i < world.cars.length; i++) {
        for (let j = i + 1; j < world.cars.length; j++) {
          const ra = carRect(world.cars[i]), rb = carRect(world.cars[j]);
          const ox = Math.min(ra.x + ra.w, rb.x + rb.w) - Math.max(ra.x, rb.x);
          const oy = Math.min(ra.y + ra.h, rb.y + rb.h) - Math.max(ra.y, rb.y);
          if (ox > 1 && oy > 1) n++;
        }
      }
      return n;
    },
    carInfo: () => world.cars.map((c) => ({ x: Math.round(c.x), y: Math.round(c.y), axis: c.axis, dir: c.dir, v: Math.round(c.v) })),
    nearestSolid: (kind) => {
      let best = null, bd = 1e9;
      const list = kind === 'car' ? world.cars.map(carRect) : SOLIDS;
      for (const r of list) {
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        const d = hyp(cx - player.x, cy - player.y);
        if (d < bd) { bd = d; best = { x: Math.round(cx), y: Math.round(cy), d: Math.round(d) }; }
      }
      return best;
    },
    watchTarget: () => { if (!watchId || !window.Net || !window.Net.players) return null; const w = window.Net.players.get(watchId); return w ? { x: w.x, y: w.y, name: w.name } : null; },
    startWatch: (id) => startWatch(id),
    openGift: (id) => openGift(id),
    giftSend: (id, key) => { giftTo = id; const g = GIFTS.filter((x) => x.id === key)[0]; if (g) sendGiftNow(g); },
    gifts: () => S.gifts || {},
    stopWatch: () => stopWatch(),
    version: '1.0.1'
  };

  boot();
})();
