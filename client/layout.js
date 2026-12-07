// Card layout for Quick Tools Pro
// - As many columns as the panel width allows (no upper limit); each card
//   drops into the shortest column, keeping the user's order.
// - Drag a card by its title to move it; the other cards slide out of the
//   way (CSS transition on transform). A plain click still folds the card.
// - A− / A+ change the text size; ↺ puts order and text size back.
// Saved in localStorage: qtp_order (card names), qtp_fs (text scale).
(function () {
  'use strict';

  const ORDER_KEY = 'qtp_order', FS_KEY = 'qtp_fs';
  const GAP = 6, PAD = 6, BASE_MIN = 150;     // px at text scale 1
  const FS_MIN = 0.8, FS_MAX = 1.4, FS_STEP = 0.1;
  const SPAN = { 'Comp Setter': 2, 'Project and Comp': 2, 'Waveform': 999 };
  const DRAG_START = 5;                       // px of movement before a press becomes a drag

  function init() {
    const grid = document.querySelector('.qtp-grid');
    const scroller = document.querySelector('.qtp-scroll');
    if (!grid) return;
    const cards = Array.from(grid.querySelectorAll(':scope > .card'));
    const byKey = {};
    cards.forEach(c => { byKey[c.getAttribute('aria-label')] = c; });
    const defaultOrder = cards.map(c => c.getAttribute('aria-label'));
    // Waveform starts as the full-width row at the bottom
    defaultOrder.sort((a, b) => (a === 'Waveform') - (b === 'Waveform'));

    // ── order ──────────────────────────────────────────────
    let order = [];
    try { order = JSON.parse(localStorage.getItem(ORDER_KEY) || '[]') || []; } catch (e) { order = []; }
    order = order.filter(k => byKey[k]);
    defaultOrder.forEach(k => { if (order.indexOf(k) < 0) order.push(k); });
    const saveOrder = () => { try { localStorage.setItem(ORDER_KEY, JSON.stringify(order)); } catch (e) {} };

    // ── text size ──────────────────────────────────────────
    let fs = parseFloat((() => { try { return localStorage.getItem(FS_KEY); } catch (e) { return null; } })()) || 1;
    const applyFs = () => {
      fs = Math.round(Math.min(FS_MAX, Math.max(FS_MIN, fs)) * 10) / 10;
      document.documentElement.style.setProperty('--fs', String(fs));
      try { localStorage.setItem(FS_KEY, String(fs)); } catch (e) {}
    };
    applyFs();

    // ── layout ─────────────────────────────────────────────
    const pos = {};          // key -> {x, y, w, h} of the slot
    let drag = null;         // {card, key, offX, offY, px, py}
    let lastWidths = '';

    function layout() {
      const W = grid.clientWidth - PAD * 2;
      if (W <= 0) return;
      const minW = BASE_MIN * fs;
      const maxCols = Math.max(1, Math.floor((W + GAP) / (minW + GAP)));

      // Try the widest column count and up to two fewer; keep the one whose
      // cards need the least stretching (least empty space inside cards).
      // Fewer columns must win clearly, so a wide panel still gets many columns.
      order.forEach(k => { byKey[k].style.height = ''; });
      function plan(cols, spanOver) {
        const colW = (W - GAP * (cols - 1)) / cols;
        const spans = {}, widths = {}, nat = {};
        order.forEach(k => {
          const span = Math.min((spanOver && spanOver[k]) || SPAN[k] || 1, cols);
          spans[k] = span;
          widths[k] = Math.round(span * colW + (span - 1) * GAP);
          byKey[k].style.width = widths[k] + 'px';
          byKey[k].classList.toggle('narrow', widths[k] < 190 * fs);
        });
        order.forEach(k => { nat[k] = byKey[k].offsetHeight; });
        const heights = new Array(cols).fill(0);
        const placed = [];
        order.forEach(k => {
          const span = spans[k], h = nat[k];
          let best = 0, bestTop = Infinity;
          for (let c = 0; c + span <= cols; c++) {
            const top = Math.max.apply(null, heights.slice(c, c + span));
            if (top < bestTop - 0.5) { bestTop = top; best = c; }
          }
          for (let c = best; c < best + span; c++) heights[c] = bestTop + h + GAP;
          placed.push({ k, c0: best, c1: best + span - 1, x: Math.round(PAD + best * (colW + GAP)), y: Math.round(PAD + bestTop), w: widths[k], h });
        });
        const bottom = PAD + Math.max.apply(null, heights) - GAP;
        let empty = 0, area = 0;
        placed.forEach(a => {
          let end = bottom;
          placed.forEach(b => {
            if (b === a || b.y <= a.y + 0.5 || b.c1 < a.c0 || b.c0 > a.c1) return;
            end = Math.min(end, b.y - GAP);
          });
          a.hh = Math.round(Math.max(a.h, end - a.y));
        });
        // share the empty space among cards stacked in the same columns,
        // instead of giving all of it to the last card of the stack
        const groups = {};
        placed.forEach(a => { (groups[a.c0 + ':' + a.c1] = groups[a.c0 + ':' + a.c1] || []).push(a); });
        Object.keys(groups).forEach(g => {
          const list = groups[g].sort((a, b) => a.y - b.y);
          let chain = [list[0]];
          const flush = () => {
            if (chain.length > 1) {
              const top = chain[0].y, last = chain[chain.length - 1];
              const span = last.y + last.hh - top;
              const natural = chain.reduce((t, c) => t + c.h, 0) + GAP * (chain.length - 1);
              const extra = (span - natural) / chain.length;
              let y = top;
              chain.forEach((c, i) => {
                c.y = Math.round(y);
                c.hh = i === chain.length - 1 ? Math.round(top + span - c.y) : Math.round(c.h + extra);
                y = c.y + c.hh + GAP;
              });
            }
          };
          for (let i = 1; i < list.length; i++) {
            const prev = chain[chain.length - 1], cur = list[i];
            if (Math.abs(cur.y - (prev.y + prev.hh + GAP)) <= 1) chain.push(cur);
            else { flush(); chain = [cur]; }
          }
          flush();
        });
        placed.forEach(a => { const f = (a.hh - a.h) / a.hh; empty += f * f * a.hh * a.w; area += a.hh * a.w; });
        return { cols, placed, bottom, score: empty / Math.max(area, 1) };
      }
      // wide cards may take 2 or 3 columns, whichever leaves less empty space
      const FLEX = ['Comp Setter', 'Project and Comp'];
      const variants = [{}];
      FLEX.forEach(k => {
        const more = [];
        variants.forEach(v => [2, 3, 4].forEach(n => more.push(Object.assign({}, v, { [k]: n }))));
        variants.splice(0, variants.length, ...more);
      });
      let chosen = null;
      for (let cols = maxCols; cols >= Math.max(1, maxCols - 2); cols--) {
        const tried = new Set();
        variants.forEach(v => {
          const sig = FLEX.map(k => Math.min(v[k], cols)).join(',');
          if (tried.has(sig)) return;
          tried.add(sig);
          const p = plan(cols, v);
          p.score += (maxCols - cols) * 0.03;
          p.spanOver = v;
          if (!chosen || p.score < chosen.score - 0.001) chosen = p;
        });
      }
      // the last plan() call left other widths on the cards: put the chosen ones back
      chosen.placed.forEach(a => {
        byKey[a.k].style.width = a.w + 'px';
        byKey[a.k].classList.toggle('narrow', a.w < 190 * fs);
      });
      chosen.placed.forEach(a => {
        const card = byKey[a.k];
        pos[a.k] = { x: a.x, y: a.y, w: a.w, h: a.hh };
        card.style.height = a.hh + 'px';
        if (!drag || drag.key !== a.k) card.style.transform = `translate(${a.x}px, ${a.y}px)`;
      });
      const bottom = chosen.bottom;
      grid.style.height = (bottom + PAD) + 'px';

      const widths = order.map(k => byKey[k].style.width).join('|');
      if (widths !== lastWidths) {
        lastWidths = widths;
        window.dispatchEvent(new Event('qtp-layout'));   // waveform canvas redraws
      }
    }

    let queued = false;
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; layout(); });
    };

    layout();
    requestAnimationFrame(() => { layout(); grid.classList.add('ready'); });
    window.addEventListener('resize', schedule);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(schedule);
      cards.forEach(c => ro.observe(c));
      ro.observe(grid);
    } else {
      new MutationObserver(schedule).observe(grid, { attributes: true, childList: true, subtree: true });
      setInterval(schedule, 500);
    }
    // fonts / images can change heights after load
    window.addEventListener('load', schedule);

    // ── drag to reorder ────────────────────────────────────
    // While dragging nothing else moves: a red line shows where the card will
    // land. Only on release do the cards slide into their new places.
    let press = null, suppressClick = false, target = null;
    const line = document.createElement('div');
    line.className = 'drop-line';
    grid.appendChild(line);

    function pointInGrid(e) {
      const r = grid.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    function startDrag(e) {
      const p = pointInGrid(e);
      const s = pos[press.key];
      drag = { card: press.card, key: press.key, offX: p.x - s.x, offY: p.y - s.y };
      drag.card.classList.add('dragging');
      document.body.style.cursor = 'grabbing';
      moveDrag(e);
    }

    function setTarget(k) {
      if (target === k) return;
      if (target && byKey[target]) byKey[target].classList.remove('drop-target');
      target = k;
      if (!k) { line.classList.remove('show'); return; }
      byKey[k].classList.add('drop-target');
      const s = pos[k];
      const after = order.indexOf(drag.key) < order.indexOf(k);
      const x = after ? s.x + s.w + GAP / 2 : s.x - GAP / 2;
      line.style.transform = `translate(${Math.round(x - 1)}px, ${s.y}px)`;
      line.style.height = s.h + 'px';
      line.classList.add('show');
    }

    function moveDrag(e) {
      const p = pointInGrid(e);
      drag.card.style.transform = `translate(${Math.round(p.x - drag.offX)}px, ${Math.round(p.y - drag.offY)}px)`;
      let over = null;
      for (const k of order) {
        if (k === drag.key) continue;
        const s = pos[k];
        if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) { over = k; break; }
      }
      setTarget(over);
      autoScroll(e);
    }

    let scrollTimer = null;
    function autoScroll(e) {
      if (!scroller) return;
      const r = scroller.getBoundingClientRect();
      const edge = 28;
      let dy = 0;
      if (e.clientY < r.top + edge) dy = -8;
      else if (e.clientY > r.bottom - edge) dy = 8;
      clearInterval(scrollTimer);
      if (dy) scrollTimer = setInterval(() => { scroller.scrollTop += dy; }, 16);
    }

    function endDrag() {
      clearInterval(scrollTimer);
      const card = drag.card, key = drag.key, to = target;
      setTarget(null);
      drag = null;
      card.classList.remove('dragging');
      document.body.style.cursor = '';
      if (to) {
        const from = order.indexOf(key), ti = order.indexOf(to);
        order.splice(from, 1);
        order.splice(ti, 0, key);
        saveOrder();
      }
      layout();                       // everything glides into place now
      suppressClick = true;           // the click that ends the drag must not fold the card
      setTimeout(() => { suppressClick = false; }, 0);
    }

    grid.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const title = e.target.closest('.card-title');
      if (!title) return;
      const card = title.closest('.card');
      press = { card, key: card.getAttribute('aria-label'), x: e.clientX, y: e.clientY, id: e.pointerId };
    });

    window.addEventListener('pointermove', (e) => {
      if (!press) return;
      if (!drag) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_START) return;
        startDrag(e);
      } else {
        moveDrag(e);
      }
      e.preventDefault();
    });

    const release = () => {
      if (drag) endDrag();
      press = null;
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);

    grid.addEventListener('click', (e) => {
      if (suppressClick && e.target.closest('.card-title')) { e.stopPropagation(); e.preventDefault(); suppressClick = false; }
    }, true);

    // ── header buttons ─────────────────────────────────────
    const on = (id, fn) => { const b = document.getElementById(id); if (b) b.addEventListener('click', fn); };
    on('font-down', () => { fs -= FS_STEP; applyFs(); schedule(); });
    on('font-up',   () => { fs += FS_STEP; applyFs(); schedule(); });
    on('layout-reset', () => {
      order = defaultOrder.slice();
      saveOrder();
      fs = 1; applyFs();
      schedule();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
