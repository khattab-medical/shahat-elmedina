/* =========================================================================
   Voice — push-to-talk inside a private room.
   Transport: WebRTC between the players themselves. The signalling rides the
   same free MQTT room the game already uses for positions, so there is no
   provider account, no server and nothing recorded anywhere.
   Rules baked in: off by default, push-to-talk only, code rooms only,
   13+ gate, block and report on every player.
   ========================================================================= */
(function () {
  'use strict';

  const NS = 'beggar-city/v1/';
  const AGE_KEY = 'bc_voice_age';          // '1' = 13 or older, '0' = under 13
  const BLOCK_KEY = 'bc_voice_blocked';    // JSON array of player ids
  const REPORTS_KEY = 'bc_voice_reports';  // JSON array of local reports
  const ICE = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];
  const HI_EVERY = 9000;

  const el = (id) => document.getElementById(id);

  const V = {
    on: false,
    talking: false,
    starting: false,
    err: '',
    stream: null,
    peers: new Map(),      // player id -> { pc, audio, talk, name }
    blocked: new Set(),
    room: 'city',
    myId: '',
    myName: '',
    hiTimer: null,
    lastRender: 0
  };
  window.Voice = V;

  /* ------------------------------- storage ------------------------------- */
  function readAge() { try { return localStorage.getItem(AGE_KEY); } catch (e) { return null; } }
  function writeAge(v) { try { localStorage.setItem(AGE_KEY, v); } catch (e) {} }
  function loadBlocked() {
    try {
      const raw = JSON.parse(localStorage.getItem(BLOCK_KEY) || '[]');
      if (Array.isArray(raw)) for (const id of raw) if (typeof id === 'string') V.blocked.add(id);
    } catch (e) {}
  }
  function saveBlocked() {
    try { localStorage.setItem(BLOCK_KEY, JSON.stringify(Array.from(V.blocked))); } catch (e) {}
  }
  function saveReport(rec) {
    try {
      const all = JSON.parse(localStorage.getItem(REPORTS_KEY) || '[]');
      all.push(rec);
      localStorage.setItem(REPORTS_KEY, JSON.stringify(all.slice(-40)));
    } catch (e) {}
  }

  /* ------------------------------- helpers ------------------------------- */
  function toast(text, kind) {
    const wrap = el('toasts');
    if (!wrap) return;
    const box = document.createElement('div');
    box.className = 'toast ' + (kind || '');
    box.textContent = text;
    wrap.appendChild(box);
    setTimeout(() => { box.style.transition = 'opacity .3s'; box.style.opacity = '0'; }, 2100);
    setTimeout(() => { if (box.parentNode) box.parentNode.removeChild(box); }, 2500);
  }

  function net() { return window.Net && window.Net.client && window.Net.client.connected ? window.Net : null; }
  function isCodeRoom() { return !!(V.room && V.room !== 'city'); }
  function topic() { return NS + V.room + '/v/' + V.myId; }
  function wildcard() { return NS + V.room + '/v/+'; }

  function send(msg) {
    const n = net();
    if (!n) return false;
    const body = Object.assign({ id: V.myId, n: V.myName, t: Date.now() }, msg);
    n.client.publish(topic(), JSON.stringify(body), { qos: 0, retain: false });
    return true;
  }

  function sync() {
    V.room = (window.Net && window.Net.room) || 'city';
    V.myId = (window.Net && window.Net.id) || '';
    V.myName = (window.Net && window.Net.name) || '';
  }

  /* ------------------------------ signalling ----------------------------- */
  function onSignal(topicName, buf) {
    if (!V.on) return;
    const base = NS + V.room + '/v/';
    if (topicName.indexOf(base) !== 0) return;
    const pid = topicName.slice(base.length);
    if (!pid || pid === V.myId) return;
    let d;
    try { d = JSON.parse(buf.toString()); } catch (e) { return; }
    if (!d || d.id !== pid) return;              // topic and sender must agree
    if (V.blocked.has(pid)) return;              // blocked players are never wired up
    if (d.to && d.to !== V.myId) return;
    const seenRec = V.peers.get(pid);
    if (seenRec) seenRec.seen = Date.now();

    if (d.k === 'hi') {
      if (!V.peers.has(pid)) {
        // the player with the smaller id makes the offer, so two joiners never clash
        if (V.myId < pid) makeOffer(pid, d.n);
      }
      return;
    }
    if (d.k === 'offer') { answerFrom(pid, d); return; }
    if (d.k === 'answer') {
      const rec = V.peers.get(pid);
      if (rec && d.sdp) rec.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }).catch(() => {});
      return;
    }
    if (d.k === 'ice') {
      const rec = V.peers.get(pid);
      if (rec && d.c) rec.pc.addIceCandidate(d.c).catch(() => {});
      return;
    }
    if (d.k === 'talk') {
      const rec = V.peers.get(pid);
      if (rec) { rec.talk = !!d.on; paintPeers(); }
      return;
    }
    if (d.k === 'bye') { dropPeer(pid); return; }
  }

  function ensurePeer(pid, name) {
    let rec = V.peers.get(pid);
    if (rec) { if (name) rec.name = name; return rec; }
    if (typeof RTCPeerConnection === 'undefined') { V.err = 'المتصفح مش بيدعم المكالمة'; return null; }
    const pc = new RTCPeerConnection({ iceServers: ICE });
    rec = { id: pid, pc: pc, audio: null, talk: false, name: name || '', seen: Date.now(), created: Date.now() };
    if (V.stream) for (const tr of V.stream.getTracks()) { try { pc.addTrack(tr, V.stream); } catch (e) {} }
    pc.onicecandidate = (e) => { if (e.candidate) send({ k: 'ice', to: pid, c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
    pc.ontrack = (e) => {
      const stream = (e.streams && e.streams[0]) ? e.streams[0] : new MediaStream([e.track]);
      attachAudio(rec, stream);
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'failed' || st === 'closed') dropPeer(pid);
    };
    V.peers.set(pid, rec);
    paintPeers();
    return rec;
  }

  function attachAudio(rec, stream) {
    let a = rec.audio;
    if (!a) {
      a = document.createElement('audio');
      a.autoplay = true;
      a.playsInline = true;
      a.style.display = 'none';
      document.body.appendChild(a);
      rec.audio = a;
    }
    a.srcObject = stream;
    a.muted = V.blocked.has(rec.id);
    const p = a.play();
    if (p && p.catch) p.catch(() => {});
  }

  async function makeOffer(pid, name) {
    const rec = ensurePeer(pid, name);
    if (!rec) return;
    try {
      const offer = await rec.pc.createOffer({ offerToReceiveAudio: true });
      await rec.pc.setLocalDescription(offer);
      send({ k: 'offer', to: pid, sdp: offer.sdp });
    } catch (e) { dropPeer(pid); }
  }

  async function answerFrom(pid, d) {
    const rec = ensurePeer(pid, d.n);
    if (!rec || !d.sdp) return;
    try {
      await rec.pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
      const ans = await rec.pc.createAnswer();
      await rec.pc.setLocalDescription(ans);
      send({ k: 'answer', to: pid, sdp: ans.sdp });
    } catch (e) { dropPeer(pid); }
  }

  function dropPeer(pid) {
    const rec = V.peers.get(pid);
    if (!rec) return;
    V.peers.delete(pid);
    try { rec.pc.close(); } catch (e) {}
    if (rec.audio) { try { rec.audio.srcObject = null; rec.audio.remove(); } catch (e) {} }
    paintPeers();
  }

  function dropAll() {
    for (const pid of Array.from(V.peers.keys())) dropPeer(pid);
  }

  /* --------------------------------- join -------------------------------- */
  V.join = async function () {
    if (V.on || V.starting) return;
    sync();
    if (!isCodeRoom()) { V.err = 'الصوت شغال في روم بكود بس'; renderPanel(); return; }
    if (readAge() !== '1') { V.err = 'لازم تأكد سنك الأول'; renderPanel(); return; }
    if (!net()) { V.err = 'محتاج تكون متصل باللعبة الأول'; renderPanel(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      V.err = 'المتصفح مش بيسيبنا نستخدم الميكروفون';
      renderPanel();
      return;
    }
    V.starting = true;
    V.err = '';
    renderPanel();
    try {
      V.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        video: false
      });
    } catch (e) {
      V.starting = false;
      V.err = 'مرفوض أو مش متاح. لازم تسمح للميكروفون من إعدادات المتصفح.';
      renderPanel();
      return;
    }
    for (const tr of V.stream.getTracks()) tr.enabled = false;  // push-to-talk starts closed
    V.on = true;
    V.starting = false;
    V.talking = false;
    const n = net();
    n.client.subscribe(wildcard(), { qos: 0 });
    n.client.on('message', onSignal);
    send({ k: 'hi' });
    if (V.hiTimer) clearInterval(V.hiTimer);
    V.hiTimer = setInterval(() => { if (V.on) send({ k: 'hi' }); }, HI_EVERY);
    paintBar();
    renderPanel();
    toast('الصوت فتح — اضغط الزرار واتكلم', 'good');
  };

  V.leave = function () {
    if (!V.on && !V.stream) { renderPanel(); return; }
    V.on = false;
    V.talking = false;
    if (V.hiTimer) { clearInterval(V.hiTimer); V.hiTimer = null; }
    send({ k: 'bye' });
    const n = net();
    if (n) {
      try { n.client.unsubscribe(wildcard()); } catch (e) {}
      try { n.client.removeListener('message', onSignal); } catch (e) {}
    }
    dropAll();
    if (V.stream) { for (const tr of V.stream.getTracks()) { try { tr.stop(); } catch (e) {} } V.stream = null; }
    paintBar();
    renderPanel();
  };

  /* ----------------------------- push to talk ---------------------------- */
  V.setTalk = function (on) {
    on = !!on && V.on;
    if (on === V.talking) return;
    V.talking = on;
    if (V.stream) for (const tr of V.stream.getTracks()) tr.enabled = on;
    send({ k: 'talk', on: on ? 1 : 0 });
    paintBar();
  };

  /* ------------------------- block and report ---------------------------- */
  V.block = function (pid, name) {
    if (!pid) return;
    V.blocked.add(pid);
    saveBlocked();
    dropPeer(pid);
    paintPeers();
    toast('عملت بلوك لـ ' + (name || 'اللاعب'), 'bad');
  };

  V.unblock = function (pid) {
    V.blocked.delete(pid);
    saveBlocked();
    paintPeers();
    if (V.on) send({ k: 'hi' });
  };

  V.report = function (pid, name) {
    if (!pid) return;
    saveReport({ id: pid, name: name || '', room: V.room, at: new Date().toISOString() });
    V.block(pid, name);
    toast('التبليغ اتسجل على الجهاز، واللاعب ده مش هتسمعه تاني', 'bad');
  };

  /* --------------------------------- paint -------------------------------- */
  function paintBar() {
    const bar = el('ptt-bar');
    if (!bar) return;
    bar.classList.toggle('on', V.on);
    const btn = el('ptt-btn');
    if (btn) btn.classList.toggle('live', V.talking);
    const lab = el('ptt-label');
    if (lab) lab.textContent = V.talking ? 'بتتكلم دلوقتي' : 'اضغط واتكلم';
    const btn2 = el('ptt-btn');
    if (btn2) btn2.setAttribute('aria-label', V.talking ? 'بتتكلم دلوقتي' : 'اضغط واتكلم');
    document.body.classList.toggle('voice-on', V.on);
  }

  function roomPlayers() {
    const out = [];
    if (!window.Net || !window.Net.players) return out;
    for (const p of window.Net.players.values()) out.push({ id: p.id, name: p.name || 'لاعب', zone: p.zone || 'center' });
    out.sort((a, b) => (a.name > b.name ? 1 : -1));
    return out;
  }

  function paintPeers() {
    const box = el('voice-peers');
    if (!box) return;
    box.innerHTML = '';
    const list = roomPlayers();
    const talking = [];
    for (const rec of V.peers.values()) if (rec.talk) talking.push(rec.name || 'لاعب');
    const head = document.createElement('div');
    head.className = 'vp-note';
    head.textContent = V.on
      ? (talking.length ? 'بيتكلم دلوقتي: ' + talking.join('، ') : 'محدش بيتكلم دلوقتي')
      : 'اللاعبين اللي في الروم:';
    box.appendChild(head);
    if (!list.length) {
      const none = document.createElement('div');
      none.className = 'vp-note';
      none.textContent = 'مفيش حد تاني في الروم دلوقتي. ابعتلهم لينك الروم.';
      box.appendChild(none);
      return;
    }
    let stuck = 0;
    for (const p of list) {
      const row = document.createElement('div');
      row.className = 'vp-row';
      const nm = document.createElement('div');
      nm.className = 'vp-name';
      nm.textContent = p.name;
      row.appendChild(nm);
      const rec = V.peers.get(p.id);
      if (V.on && rec) {
        const live = rec.pc.connectionState === 'connected';
        const late = !live && Date.now() - (rec.created || 0) > 14000;
        if (late) stuck++;
        const tag = document.createElement('span');
        tag.className = 'vp-tag' + (late ? ' bad' : '');
        tag.textContent = live ? 'متصل' : (late ? 'مش قادرين نتصل' : 'بنتصل…');
        row.appendChild(tag);
      }
      const isBlocked = V.blocked.has(p.id);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vp-btn' + (isBlocked ? '' : ' warn');
      b.textContent = isBlocked ? 'فك البلوك' : 'بلوك';
      b.onclick = () => { if (isBlocked) V.unblock(p.id); else V.block(p.id, p.name); };
      row.appendChild(b);
      const r = document.createElement('button');
      r.type = 'button';
      r.className = 'vp-btn warn';
      r.textContent = 'بلّغ';
      r.onclick = () => V.report(p.id, p.name);
      row.appendChild(r);
      box.appendChild(row);
    }
    if (stuck) {
      const hint = document.createElement('div');
      hint.className = 'vp-note bad';
      hint.textContent = 'النت بينك وبين ' + stuck + ' لاعب مش عارفين نوصل الصوت. جرّبوا الاتنين على واي فاي، أو اقفلوا الصوت وافتحوه تاني.';
      box.appendChild(hint);
    }
  }

  // keep the little connection words honest while the panel is open
  setInterval(() => { if (document.getElementById('voice-peers')) paintPeers(); }, 4000);

  V.renderPanel = renderPanel;
  function renderPanel() {
    const body = el('voice-body');
    if (!body) return;
    sync();
    body.innerHTML = '';

    const note = (text, cls) => {
      const p = document.createElement('p');
      p.className = 'vp-note' + (cls ? ' ' + cls : '');
      p.textContent = text;
      body.appendChild(p);
      return p;
    };

    if (!isCodeRoom()) {
      note('الصوت شغال في روم بكود بس — مش في روم المدينة العام. اعمل روم لصحابك وابعتلهم اللينك، وبعدها الصوت يفتح ليكم.');
      const mk = document.createElement('button');
      mk.type = 'button';
      mk.className = 'btn primary';
      mk.textContent = 'اعمل روم بكود لصحابك';
      mk.onclick = () => {
        const code = Math.random().toString(36).slice(2, 7);
        const url = new URL(location.href);
        url.searchParams.set('room', code);
        location.href = url.toString();
      };
      body.appendChild(mk);
      return;
    }

    if (readAge() !== '1') {
      if (readAge() === '0') {
        note('الصوت للاعبين 13 سنة أو أكتر. تقدر تكمل اللعب عادي، والصوت مقفول.');
        return;
      }
      note('قبل ما تفتح الصوت: عندك 13 سنة أو أكتر؟');
      const yes = document.createElement('button');
      yes.type = 'button';
      yes.className = 'btn primary';
      yes.textContent = 'أيوه، عندي 13 سنة أو أكتر';
      yes.onclick = () => { writeAge('1'); renderPanel(); };
      body.appendChild(yes);
      const no = document.createElement('button');
      no.type = 'button';
      no.className = 'btn ghost';
      no.textContent = 'لأ، أصغر من كده';
      no.onclick = () => { writeAge('0'); renderPanel(); toast('تمام، الصوت هيفضل مقفول', ''); };
      body.appendChild(no);
      return;
    }

    if (V.err) note(V.err, 'bad');

    if (!V.on) {
      note('الصوت مقفول. لما تفتحه، الميكروفون بيفضل مقفول لحد ما تضغط الزرار وتتكلم. مفيش تسجيل ومفيش حد بيسمع غير اللي في الروم.');
      const join = document.createElement('button');
      join.type = 'button';
      join.className = 'btn primary';
      join.textContent = V.starting ? 'بنجهز الميكروفون…' : 'افتح الصوت في الروم';
      join.disabled = !!V.starting;
      join.onclick = () => V.join();
      body.appendChild(join);
    } else {
      note('الصوت شغال. الزرار الدايري اللي فيه مايك فوق زرار «اطلب»: دوس عليه واتكلم، وسيبه لما تخلص. بيفضل مقفول في أي وقت تاني.');
      const lv = document.createElement('button');
      lv.type = 'button';
      lv.className = 'btn danger';
      lv.textContent = 'اقفل الصوت واخرج';
      lv.onclick = () => V.leave();
      body.appendChild(lv);
    }

    const peers = document.createElement('div');
    peers.id = 'voice-peers';
    peers.className = 'shop-list';
    peers.style.marginTop = '10px';
    body.appendChild(peers);
    paintPeers();

    const codeLine = document.createElement('p');
    codeLine.className = 'vp-note';
    codeLine.textContent = 'كود الروم: ' + V.room;
    body.appendChild(codeLine);

    const share = document.createElement('button');
    share.type = 'button';
    share.className = 'btn ghost';
    share.textContent = 'انسخ لينك الروم لصحابك';
    share.onclick = () => {
      const link = (window.Net && window.Net.shareUrl) || location.href;
      const done = () => toast('اللينك اتنسخ', 'good');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(done, () => toast(link, ''));
      } else {
        toast(link, '');
      }
    };
    body.appendChild(share);

    const rules = document.createElement('p');
    rules.className = 'vp-note';
    rules.textContent = 'الصوت بينك وبين اللي في الروم على طول، من غير سيرفر. التبليغ بيتسجل على جهازك وبيعملك بلوك فورًا، بس لسه مفيش حد بيراجعه.';
    body.appendChild(rules);
  }

  /* -------------------------------- wiring ------------------------------- */
  function bindOnce() {
    const btn = el('ptt-btn');
    if (!btn || btn.dataset.bound) return;
    btn.dataset.bound = '1';
    const down = (e) => { if (e && e.cancelable) e.preventDefault(); V.setTalk(true); };
    const up = (e) => { if (e && e.cancelable) e.preventDefault(); V.setTalk(false); };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    const lv = el('ptt-leave');
    if (lv) lv.onclick = () => V.leave();
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === 'v' || e.key === 'V' || e.key === 'ر') V.setTalk(true);
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'v' || e.key === 'V' || e.key === 'ر') V.setTalk(false);
    });
    window.addEventListener('blur', () => V.setTalk(false));
  }

  V.init = function () { loadBlocked(); sync(); bindOnce(); paintBar(); };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', V.init);
  else V.init();

  // If the room drops offline, close voice so a half-dead call never lingers.
  setInterval(() => { if (V.on && !net()) V.leave(); }, 4000);

  // A player who stops saying hi for half a minute is gone: drop them quietly.
  setInterval(() => {
    if (!V.on) return;
    const now = Date.now();
    for (const pid of Array.from(V.peers.keys())) {
      const rec = V.peers.get(pid);
      if (rec && now - (rec.seen || 0) > 28000) dropPeer(pid);
    }
  }, 5000);

  // Closing the tab says goodbye, so nobody keeps a dead call open.
  window.addEventListener('pagehide', () => { if (V.on) { send({ k: 'bye' }); V.on = false; } });
})();
