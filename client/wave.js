// Waveform card: shows the audio in the open comp and the comps above it,
// lined up with its timeline. Click / drag to hear it and move the
// playhead. Alt + wheel zooms, middle-drag pans.
document.addEventListener('DOMContentLoaded', () => {
  const card = document.querySelector('.card-wave');
  const canvas = document.getElementById('wave-canvas');
  const pathEl = document.getElementById('wave-path');
  const reloadBtn = document.getElementById('wave-reload');
  if (!card || !canvas) return;

  // Looked up when needed, so the card also loads outside After Effects.
  let csObj = null, fsObj = null;
  const getCS = () => {
    if (!csObj && window.__adobe_cep__) { try { csObj = new CSInterface(); } catch (e) { csObj = null; } }
    return csObj;
  };
  const getFS = () => {
    if (!fsObj && typeof cep_node !== 'undefined') { try { fsObj = cep_node.require('fs'); } catch (e) { fsObj = null; } }
    return fsObj;
  };

  const ctx = canvas.getContext('2d');
  const cache = {};            // file path -> { buf, err }
  let data = null;             // from qtpWaveData()
  let compId = null, viewId = null, curTime = 0;
  let view = { start: 0, len: 1 };
  let actx = null, peaks = null, peaksKey = '';
  let busy = false, lastGrain = 0, lastSet = 0;

  const isOpen = () => !card.classList.contains('collapsed') && canvas.offsetParent !== null;

  function setMsg(t) { pathEl.textContent = t; pathEl.title = t; }

  // ---- audio decoding -------------------------------------------------
  function audioCtx() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
    return actx;
  }
  function loadFile(path) {
    if (cache[path]) return Promise.resolve(cache[path]);
    const entry = { buf: null, err: null };
    cache[path] = entry;
    return new Promise((resolve) => {
      try {
        const fs = getFS();
        if (!fs) throw new Error('no file access');
        const b = fs.readFileSync(path);
        const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
        const ac = audioCtx();
        if (!ac) throw new Error('no audio');
        ac.decodeAudioData(ab, (buf) => { entry.buf = buf; resolve(entry); },
          () => { entry.err = 'unsupported'; resolve(entry); });
      } catch (e) { entry.err = String(e.message || e); resolve(entry); }
    });
  }

  // T time -> source time for one source (or -1)
  function mapSrc(s, t) {
    const x = t * data.rate, i = Math.floor(x), f = x - i;
    const a = s.st[i], b = s.st[i + 1];
    if (a === undefined || a < 0) return -1;
    if (b === undefined || b < 0) return f < 0.5 ? a : -1;
    return a + (b - a) * f;
  }

  // ---- drawing --------------------------------------------------------
  function size() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(10, canvas.clientWidth), h = Math.max(10, canvas.clientHeight);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); peaksKey = '';
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }
  function computePeaks(w) {
    const key = [w, view.start.toFixed(4), view.len.toFixed(4), data ? data.id : 'x', data ? data.src.filter(s => s.buf).length : 0].join('|');
    if (key === peaksKey && peaks) return peaks;
    peaksKey = key;
    peaks = new Float32Array(w);
    if (!data) return peaks;
    const dt = view.len / w;
    for (const s of data.src) {
      if (!s.buf) continue;
      const sr = s.buf.sampleRate, ch0 = s.buf.getChannelData(0);
      const ch1 = s.buf.numberOfChannels > 1 ? s.buf.getChannelData(1) : null;
      for (let x = 0; x < w; x++) {
        const t0 = view.start + x * dt, a = mapSrc(s, t0), b = mapSrc(s, t0 + dt);
        if (a < 0 && b < 0) continue;
        const lo = Math.max(0, Math.floor(Math.min(a < 0 ? b : a, b < 0 ? a : b) * sr));
        const hi = Math.min(ch0.length - 1, Math.ceil(Math.max(a, b) * sr));
        if (hi < lo) continue;
        const step = Math.max(1, Math.floor((hi - lo) / 96));
        let m = peaks[x];
        for (let i = lo; i <= hi; i += step) {
          const v = Math.abs(ch0[i]); if (v > m) m = v;
          if (ch1) { const v2 = Math.abs(ch1[i]); if (v2 > m) m = v2; }
        }
        peaks[x] = Math.min(1, m);
      }
    }
    return peaks;
  }
  function tickStep(w) {
    const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
    for (const s of steps) if (s / view.len * w >= 46) return s;
    return 600;
  }
  function draw() {
    const { w, h } = size();
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#161616'; ctx.fillRect(0, 0, w, h);
    if (!data || !data.src || data.src.length === 0) return;
    const top = 12, mid = top + (h - top) / 2, amp = (h - top) / 2 - 2;
    // ruler
    const step = tickStep(w);
    ctx.fillStyle = '#666'; ctx.font = '9px sans-serif'; ctx.textBaseline = 'top';
    for (let t = Math.ceil(view.start / step) * step; t <= view.start + view.len; t += step) {
      const x = Math.round((t - view.start) / view.len * w) + 0.5;
      ctx.fillRect(x, 0, 1, 4);
      ctx.fillText((Math.round(t * 100) / 100) + 's', x + 3, 0);
    }
    // waveform
    const p = computePeaks(w);
    ctx.fillStyle = '#FF4B4B';
    for (let x = 0; x < w; x++) {
      const v = p[x]; if (v <= 0) continue;
      const hh = Math.max(1, v * amp);
      ctx.fillRect(x, mid - hh, 1, hh * 2);
    }
    ctx.fillStyle = '#3a3a3a'; ctx.fillRect(0, Math.round(mid), w, 1);
    // playhead
    const px = Math.round((curTime - view.start) / view.len * w) + 0.5;
    if (px >= 0 && px <= w) { ctx.fillStyle = '#FFD400'; ctx.fillRect(px - 0.5, 0, 1.5, h); }
  }

  // ---- data from AE -------------------------------------------------
  function reload() {
    const cs = getCS();
    if (!cs) { setMsg('Open in After Effects'); return; }
    busy = true;
    setMsg('Reading the audio...');
    cs.evalScript('qtpWaveData()', (res) => {
      busy = false;
      let d = null;
      try { d = JSON.parse(res); } catch (e) { d = { msg: 'Could not read the audio' }; }
      if (d && d.src) { byComp[d.id] = d; compId = d.id; }
      show(d);
    });
  }
  // Reading a comp's audio runs a script in AE that can take seconds on a long
  // comp (AE freezes meanwhile), so it is never done just because the comp
  // changed: only on a click on the waveform or the reload button. Comps
  // already read are remembered for this session.
  const byComp = {};
  function show(d) {
    {
      if (!d || !d.src) { data = null; setMsg(d && d.msg ? d.msg : 'No audio'); draw(); return; }
      data = d; peaksKey = '';
      if (viewId !== d.id) { view = { start: 0, len: Math.max(0.2, d.dur) }; viewId = d.id; }
      setMsg(d.msg ? d.msg : d.path + (d.multi ? '  (used in more than one place)' : ''));
      const files = Array.from(new Set(d.src.map(s => s.file)));
      Promise.all(files.map(loadFile)).then(() => {
        let bad = 0;
        d.src.forEach(s => { const c = cache[s.file]; s.buf = c && c.buf; if (!s.buf) bad++; });
        if (bad && !d.msg) setMsg(d.path + '  (' + bad + ' file(s) could not be read)');
        peaksKey = ''; draw();
      });
      draw();
    }
  }
  // Ask AE for the comp and playhead only when the card is being used (see
  // the listeners below), never on a timer: every question runs a script in
  // AE, and asking several times a second kept AE busy (spinning cursor)
  // after every action.
  let pending = false, lastPoll = 0;
  function poll() {
    const cs = getCS();
    if (!cs || busy || pending || !isOpen()) return;
    pending = true; lastPoll = performance.now();
    cs.evalScript('qtpWaveState()', (res) => {
      pending = false;
      if (!res || res === 'none' || /error/i.test(res)) {
        if (compId !== null) { compId = null; data = null; setMsg('Open a comp'); draw(); }
        return;
      }
      const parts = res.split('|'), id = parseInt(parts[0], 10), t = parseFloat(parts[1]);
      if (id !== compId) {
        compId = id;
        if (byComp[id]) show(byComp[id]);
        else { data = null; setMsg('Click the strip below to load this comp audio'); draw(); }
      }
      if (!isNaN(t) && Math.abs(t - curTime) > 1e-4) {
        curTime = t;
        if (data && (t < view.start || t > view.start + view.len)) view.start = Math.max(0, Math.min(data.dur - view.len, t - view.len * 0.1));
        draw();
      }
    });
  }
  reloadBtn && reloadBtn.addEventListener('click', (e) => { e.stopPropagation(); if (compId !== null) delete byComp[compId]; if (!busy) reload(); });
  window.addEventListener('resize', () => { peaksKey = ''; draw(); });
  window.addEventListener('qtp-layout', () => { peaksKey = ''; draw(); });
  new MutationObserver(() => { if (isOpen()) { peaksKey = ''; setTimeout(() => { draw(); poll(); }, 0); } }).observe(card, { attributes: true, attributeFilter: ['class'] });

  // ---- scrub / zoom / pan -------------------------------------------
  const xToTime = (clientX) => {
    const r = canvas.getBoundingClientRect();
    return view.start + (clientX - r.left) / r.width * view.len;
  };
  function grain(t) {
    const now = performance.now();
    if (!data || now - lastGrain < 70) return;
    lastGrain = now;
    const ac = audioCtx(); if (!ac) return;
    if (ac.state === 'suspended') ac.resume();
    data.src.forEach(s => {
      if (!s.buf) return;
      const st = mapSrc(s, t); if (st < 0 || st >= s.buf.duration) return;
      const n = ac.createBufferSource(); n.buffer = s.buf;
      const g = ac.createGain(); g.gain.setValueAtTime(0.9, ac.currentTime); g.gain.linearRampToValueAtTime(0, ac.currentTime + 0.11);
      n.connect(g); g.connect(ac.destination);
      n.start(0, st, 0.11);
    });
  }
  function scrubTo(clientX, force) {
    if (!data) return;
    const t = Math.max(0, Math.min(data.dur, xToTime(clientX)));
    curTime = t; draw(); grain(t);
    const now = performance.now();
    if (force || now - lastSet > 40) { lastSet = now; const cs = getCS(); cs && cs.evalScript('qtpSetTime(' + t.toFixed(4) + ')'); }
  }
  let mode = null, panX = 0, panStart = 0;
  canvas.addEventListener('mousedown', (e) => {
    if (!data) { if (e.button === 0 && !busy) reload(); return; }
    if (e.button === 1) { mode = 'pan'; panX = e.clientX; panStart = view.start; e.preventDefault(); return; }
    if (e.button === 0) { mode = 'scrub'; scrubTo(e.clientX, true); }
  });
  window.addEventListener('mousemove', (e) => {
    if (mode === 'scrub') scrubTo(e.clientX, false);
    else if (mode === 'pan') {
      const r = canvas.getBoundingClientRect();
      view.start = Math.max(0, Math.min(data.dur - view.len, panStart - (e.clientX - panX) / r.width * view.len));
      draw();
    }
  });
  window.addEventListener('mouseup', (e) => { if (mode === 'scrub') scrubTo(e.clientX, true); mode = null; });
  canvas.addEventListener('wheel', (e) => {
    if (!data || !e.altKey) return;
    e.preventDefault();
    const t = xToTime(e.clientX), f = e.deltaY > 0 ? 1.25 : 0.8;
    const len = Math.max(0.2, Math.min(data.dur, view.len * f));
    const rel = (t - view.start) / view.len;
    view.len = len;
    view.start = Math.max(0, Math.min(data.dur - len, t - rel * len));
    draw();
  }, { passive: false });

  // Catch up with AE when the pointer comes onto the card or the panel gets
  // focus, and at most twice a second while the pointer moves over the card.
  card.addEventListener('mouseenter', () => { if (!mode) poll(); });
  card.addEventListener('mousemove', () => { if (!mode && performance.now() - lastPoll > 500) poll(); });
  window.addEventListener('focus', () => { if (!mode) poll(); });

  setMsg('Open a comp');
  draw();
  setTimeout(poll, 500);
});
