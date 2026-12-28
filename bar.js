'use strict';
// Bar tracking and the bench rep logic. No DOM in here, so the same file runs in the page and in tests.
(function (root) {

  // ---------- finding the plate's edge around a tapped point ----------
  // Mean brightness step across a circle of radius r centred on (cx, cy), sampled at 36 angles.
  function edgeScore(g, w, h, cx, cy, r) {
    let s = 0, n = 0;
    for (let i = 0; i < 36; i++) {
      const a = i * Math.PI / 18, ux = Math.cos(a), uy = Math.sin(a);
      const x1 = Math.round(cx + (r + 1.5) * ux), y1 = Math.round(cy + (r + 1.5) * uy);
      const x0 = Math.round(cx + (r - 1.5) * ux), y0 = Math.round(cy + (r - 1.5) * uy);
      if (x1 < 0 || y1 < 0 || x1 >= w || y1 >= h || x0 < 0 || y0 < 0 || x0 >= w || y0 >= h) continue;
      s += Math.abs(g[y1 * w + x1] - g[y0 * w + x0]); n++;
    }
    return n >= 24 ? s / 36 : 0;      // dividing by 36 marks down circles that run out of frame
  }
  function fitCircle(g, w, h, x, y) {
    // Best circle at each radius, then the largest radius that is a clear peak: the hub and sleeve give
    // strong small circles, and the plate's outer rim is the one that sets the scale.
    const rMax = Math.floor(Math.min(w, h) * 0.45), per = [];
    let top = 0;
    for (let r = 6; r <= rMax; r++) {
      let b = {x: x, y: y, r: r, score: 0};
      for (let dy = -10; dy <= 10; dy += 2)
        for (let dx = -10; dx <= 10; dx += 2) {
          const sc = edgeScore(g, w, h, x + dx, y + dy, r);
          if (sc > b.score) b = {x: x + dx, y: y + dy, r: r, score: sc};
        }
      per.push(b); if (b.score > top) top = b.score;
    }
    if (!per.length || top <= 0) return {x: x, y: y, r: Math.min(w, h) * 0.09, score: 0};
    for (let i = per.length - 1; i >= 0; i--) {
      const s = per[i].score, prev = i > 0 ? per[i - 1].score : 0, next = i < per.length - 1 ? per[i + 1].score : 0;
      if (s >= 0.5 * top && s >= prev && s >= next) return per[i];
    }
    return per.reduce((a, b) => (b.score > a.score ? b : a));
  }

  // ---------- following the plate from frame to frame ----------
  // Keeps a small picture of the plate's centre and looks for the best match near where it was last seen.
  function createBarTracker() {
    let tpl = null, half = 0, tMean = 0, tStd = 1, pos = null, vx = 0, vy = 0, r = 0, lost = 0;

    function stats() {
      let s = 0, q = 0; const n = tpl.length;
      for (let i = 0; i < n; i++) { s += tpl[i]; q += tpl[i] * tpl[i]; }
      tMean = s / n; tStd = Math.sqrt(Math.max(q / n - tMean * tMean, 1e-6));
    }
    function match(g, w, h, cx, cy) {
      if (cx - half < 0 || cy - half < 0 || cx + half >= w || cy + half >= h) return -2;
      const side = 2 * half + 1, n = side * side;
      let s = 0, q = 0, c = 0, k = 0;
      for (let yy = cy - half; yy <= cy + half; yy++) {
        let o = yy * w + cx - half;
        for (let xx = 0; xx < side; xx++, o++, k++) { const p = g[o]; s += p; q += p * p; c += p * tpl[k]; }
      }
      const m = s / n, sd = Math.sqrt(Math.max(q / n - m * m, 1e-6));
      return (c / n - m * tMean) / (sd * tStd);
    }
    function init(g, w, h, x, y, radius) {
      const c = radius ? {x: x, y: y, r: radius} : fitCircle(g, w, h, Math.round(x), Math.round(y));
      const cx = Math.round(c.x), cy = Math.round(c.y);
      let hf = Math.max(7, Math.min(18, Math.round(c.r * 0.55)));
      hf = Math.min(hf, cx, cy, w - 1 - cx, h - 1 - cy);
      if (hf < 5) return null;
      half = hf; r = c.r;
      const side = 2 * half + 1; tpl = new Float32Array(side * side);
      let k = 0;
      for (let yy = cy - half; yy <= cy + half; yy++) for (let xx = cx - half; xx <= cx + half; xx++) tpl[k++] = g[yy * w + xx];
      stats();
      if (tStd < 2) { tpl = null; return null; }          // a flat patch can't be followed
      pos = {x: cx, y: cy}; vx = 0; vy = 0; lost = 0;
      return {x: cx, y: cy, r: r};
    }
    function step(g, w, h) {
      if (!tpl) return null;
      const px = Math.round(pos.x + vx), py = Math.round(pos.y + vy), S = Math.max(10, half);
      let bs = -2, bx = px, by = py;
      for (let dy = -S; dy <= S; dy += 2) for (let dx = -S; dx <= S; dx += 2) {
        const sc = match(g, w, h, px + dx, py + dy); if (sc > bs) { bs = sc; bx = px + dx; by = py + dy; }
      }
      const cx0 = bx, cy0 = by;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const sc = match(g, w, h, cx0 + dx, cy0 + dy); if (sc > bs) { bs = sc; bx = cx0 + dx; by = cy0 + dy; }
      }
      if (bs < 0.4) { lost++; vx *= 0.5; vy *= 0.5; return {x: pos.x, y: pos.y, r: r, ok: false, score: bs}; }
      // sub-pixel: fit a parabola through the scores either side of the best match
      const sub = (a, b, c) => { const d = a - 2 * b + c; return d < -1e-6 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / d)) : 0; };
      const l = match(g, w, h, bx - 1, by), rr = match(g, w, h, bx + 1, by), u = match(g, w, h, bx, by - 1), d = match(g, w, h, bx, by + 1);
      const nx = bx + (l > -2 && rr > -2 ? sub(l, bs, rr) : 0), ny = by + (u > -2 && d > -2 ? sub(u, bs, d) : 0);
      vx = Math.max(-S, Math.min(S, nx - pos.x)); vy = Math.max(-S, Math.min(S, ny - pos.y));
      pos = {x: nx, y: ny}; lost = 0;
      if (bs > 0.8) {                                    // let the picture adapt slowly to light and plate rotation
        let k = 0;
        for (let yy = by - half; yy <= by + half; yy++) for (let xx = bx - half; xx <= bx + half; xx++, k++) tpl[k] += 0.03 * (g[yy * w + xx] - tpl[k]);
        stats();
      }
      return {x: nx, y: ny, r: r, ok: true, score: bs};
    }
    return {
      init: init, step: step,
      setRadius: function (v) { r = v; }, radius: function () { return r; },
      lostFrames: function () { return lost; }, active: function () { return !!tpl; },
      reset: function () { tpl = null; pos = null; lost = 0; }
    };
  }

  // ---------- bench rep logic ----------
  // Heights are in plate diameters, up positive. Phases: idle -> top -> down -> paused -> up -> top.
  function createBenchMachine() {
    const STILL = 0.1, DROP = 0.15, DEPTH = 0.3, RISE = 0.05, NEAR = 0.08;
    const st = {};
    function reset() {
      Object.assign(st, {y: null, v: 0, t: null, phase: 'idle', topY: 0, stillSince: 0, minY: 0, lowT: 0, pauseStart: 0,
        cued: false, pause: 0, upStart: 0, upMax: 0, reps: 0, good: 0});
    }
    reset();
    function update(raw, t, pauseTarget, leadSec) {
      const ev = [];
      if (st.y === null || t - st.t > 0.5 || t < st.t) { st.y = raw; st.v = 0; st.stillSince = 0; }
      else {
        const dt = Math.max(t - st.t, 1e-3), ny = st.y + (1 - Math.exp(-dt / 0.04)) * (raw - st.y);
        st.v += (1 - Math.exp(-dt / 0.08)) * ((ny - st.y) / dt - st.v);
        st.y = ny;
      }
      st.t = t;
      if (Math.abs(st.v) < STILL) { if (!st.stillSince) st.stillSince = t; } else st.stillSince = 0;
      const stillFor = st.stillSince ? t - st.stillSince : 0, y = st.y;

      if (st.phase === 'idle') { if (stillFor > 0.4) { st.topY = y; st.phase = 'top'; } }
      else if (st.phase === 'top') {
        if (stillFor > 0.3) st.topY += 0.2 * (y - st.topY);          // follow the bar while it is held still
        if (y < st.topY - DROP) { st.phase = 'down'; st.minY = y; st.lowT = t; }
      }
      else if (st.phase === 'down') {
        if (y <= st.minY + 0.02) st.lowT = t;
        st.minY = Math.min(st.minY, y);
        if (y < st.topY - DEPTH && stillFor >= 0.1) { st.phase = 'paused'; st.pauseStart = st.stillSince; st.cued = false; }
        else if (y > st.minY + RISE && st.v > STILL) {
          if (st.minY < st.topY - DEPTH) {                           // came straight back up with no pause
            st.phase = 'up'; st.upStart = st.lowT; st.upMax = y; st.pause = 0; st.cued = false;
            if (pauseTarget > 0) ev.push({type: 'early'});
          } else st.phase = 'top';                                   // only a small dip, such as the unrack
        }
      }
      else if (st.phase === 'paused') {
        if (y <= st.minY + 0.02) st.lowT = t;
        st.minY = Math.min(st.minY, y);
        if (pauseTarget > 0 && !st.cued && t - st.pauseStart >= Math.max(0.1, pauseTarget - leadSec)) { st.cued = true; ev.push({type: 'press'}); }
        if (y > st.minY + RISE && st.v > 0) {
          st.phase = 'up'; st.upStart = st.lowT; st.upMax = y; st.pause = Math.max(0, st.lowT - st.pauseStart);
          if (pauseTarget > 0 && !st.cued) ev.push({type: 'early'});
        }
      }
      else if (st.phase === 'up') {
        st.upMax = Math.max(st.upMax, y);
        if (y >= st.topY - NEAR || (stillFor > 0.25 && y > st.topY - 0.25)) {
          const hit = pauseTarget > 0 ? st.cued : true, dt = t - st.upStart;
          st.reps++; if (hit) st.good++;
          ev.push({type: 'rep', hit: hit, pause: st.pause, speed: dt > 0.1 ? (y - st.minY) / dt : null, rom: y - st.minY});
          st.phase = 'top';
        } else if (y < st.upMax - 0.12) { st.phase = 'down'; st.minY = y; st.lowT = t; }   // bar came back down
      }
      return ev;
    }
    return {st: st, update: update, reset: reset};
  }

  const api = {fitCircle: fitCircle, createBarTracker: createBarTracker, createBenchMachine: createBenchMachine};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BarKit = api;
})(typeof window !== 'undefined' ? window : globalThis);
