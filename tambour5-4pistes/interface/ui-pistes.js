/* TAMBOUR·5 — interface : écran 8 PISTES (écran d'édition + 8 tranches, SMC à l'écran ou SMC branché)
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const PISTES = (() => {
  'use strict';
  const { h, img, key, press, drag, menu, pop, pbtn, seg, toast, clamp, COL } = UI;
  const D = Math.PI / 180;
  const AMB = '#FFB13D';
  let E = null; // écran d'édition
  const S = []; // tranches

  // ---------- molettes ambre de l'écran d'édition ----------
  function arcPath(a, b, r = 17, c = 23) {
    if (Math.abs(b - a) < 0.004) return '';
    const lo = Math.min(a, b), hi = Math.max(a, b), A0 = (-135 + 270 * lo) * D, A1 = (-135 + 270 * hi) * D;
    const p = (q) => (c + r * Math.sin(q)).toFixed(1) + ' ' + (c - r * Math.cos(q)).toFixed(1);
    return `M${p(A0)} A${r} ${r} 0 ${270 * (hi - lo) > 180 ? 1 : 0} 1 ${p(A1)}`;
  }
  function amberKnob(k) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 46 46'); svg.setAttribute('width', '44'); svg.setAttribute('height', '44'); svg.setAttribute('class', 'ak-svg');
    const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const x in a) e.setAttribute(x, a[x]); svg.append(e); return e; };
    mk('circle', { cx: 23, cy: 23, r: 17, fill: 'none', stroke: 'rgba(255,177,61,.22)', 'stroke-width': 3 });
    const arc = mk('path', { fill: 'none', stroke: AMB, 'stroke-width': 3, 'stroke-linecap': 'round' });
    const tick = mk('path', { stroke: AMB, 'stroke-width': 2.5, 'stroke-linecap': 'round' });
    const gh = mk('circle', { r: 2.6, fill: '#BFE7FF', opacity: 0 });
    const lab = h('div', { class: 'ak-l' }), val = h('div', { class: 'ak-v' }), vp = h('span', { class: 'ak-vp' });
    const cell = h('div', { class: 'ak', role: 'slider' }, svg, h('div', { class: 'ak-lr' }, vp, lab), val);
    cell._k = k; cell._last = null;
    drag(cell, () => cell._id, { range: 170, menu: { slot: k } });
    cell.sync = () => {
      const id = cell._id;
      if (!id) { if (cell._last !== 'x') { cell._last = 'x'; arc.setAttribute('d', ''); tick.setAttribute('d', ''); lab.textContent = ''; val.textContent = ''; cell.classList.add('empty'); } return; }
      const x = CTRL.get01(id), t = CTRL.text(id), g = MIDI.ghost(id), sig = x.toFixed(4) + t + (g == null ? '' : g.toFixed(3));
      if (sig === cell._last) return; cell._last = sig; cell.classList.remove('empty');
      const m = CTRL.meta(id), bip = m && m.min < 0 && m.max > 0;
      arc.setAttribute('d', arcPath(bip ? 0.5 : 0, x));
      const a = (-135 + 270 * x) * D; tick.setAttribute('d', `M23 23 L${(23 + 9 * Math.sin(a)).toFixed(1)} ${(23 - 9 * Math.cos(a)).toFixed(1)}`);
      if (g != null) { const b = (-135 + 270 * g) * D; gh.setAttribute('cx', (23 + 17 * Math.sin(b)).toFixed(1)); gh.setAttribute('cy', (23 - 17 * Math.cos(b)).toFixed(1)); gh.setAttribute('opacity', 1); }
      else gh.setAttribute('opacity', 0);
      val.textContent = t;
    };
    cell.setMeta = (id, label) => { cell._id = id; cell._last = null; lab.textContent = label || ''; };
    cell.setVpot = (on) => { vp.textContent = on ? 'V' + (k + 1) + ' ' : ''; };
    return cell;
  }

  // ---------- écran d'édition ----------
  function buildEdit() {
    const chip = h('button', { class: 'chip solid' }, 'ÉDITION');
    const pageL = h('button', { class: 'chip-a', 'aria-label': 'Page précédente' }, '◀'), pageR = h('button', { class: 'chip-a', 'aria-label': 'Page suivante' }, '▶');
    const pageT = h('span', { class: 'lcdt' }, 'PAGE 1 / 3');
    const fx = h('button', { class: 'chip' }, 'EFFETS');
    const scope = h('canvas', { class: 'scope', width: 964, height: 328 });
    const envT = h('span', { class: 'chip' }, 'ENVELOPPE');
    const env = h('canvas', { class: 'env', width: 380, height: 328 });
    const knobs = [...Array(8)].map((_, k) => amberKnob(k));
    const left = h('div', { class: 'ed-left' }, h('div', { class: 'ed-head' }, chip, h('div', { class: 'ed-pages' }, fx, pageL, pageT, pageR)), scope);
    const mid = h('div', { class: 'ed-env' }, envT, env);
    const grid = h('div', { class: 'ed-knobs' }, knobs);
    const inner = h('div', { class: 'ed-inner' }, left, mid, grid);
    const el = h('div', { class: 'edit' }, inner, img('glass.webp', '', 'ed-glass'), img('bezel.webp', '', 'ed-bezel'));
    press(chip, { tap: () => sounds(chip, ST.sel), long: () => sounds(chip, ST.sel) });
    press(pageL, { tap: () => CTRL.fire('page:-1'), long: () => menu(pageL, 'page:-1') });
    press(pageR, { tap: () => CTRL.fire('page:+1'), long: () => menu(pageR, 'page:+1') });
    press(pageT, { tap: () => CTRL.fire('page:+1') });
    press(fx, { tap: () => CTRL.fire('fxmode'), long: () => menu(fx, 'fxmode') });
    const sx = scope.getContext('2d'), ex = env.getContext('2d');
    const hist = new Float32Array(240); let hp = 0, sig = '', envSig = '';
    function relabel() {
      const pgs = ST.fxMode ? PARAMS.FXPAGES : PARAMS.pages(ST.sel); ST.page = Math.min(ST.page, pgs.length - 1);
      const pg = pgs[ST.page], i = ST.sel;
      chip.textContent = ST.fxMode ? 'EFFETS · SORTIE' : 'ÉDITION · T' + (i + 1) + ' ' + TB.NAMES[i];
      fx.classList.toggle('solid', ST.fxMode);
      pageT.textContent = 'PAGE ' + (ST.page + 1) + ' / ' + pgs.length + ' · ' + pg.n;
      knobs.forEach((c, k) => {
        const key = pg.k[k];
        if (!key) { c.setMeta(null, ''); return; }
        const id = ST.fxMode ? 'fx:' + key : 'p:' + i + ':' + key, m = CTRL.meta(id);
        c.setMeta(m ? id : null, m ? m.lbl : '');
      });
      envSig = '';
    }
    function drawScope() {
      const W = scope.width, H = scope.height, c = sx, lt = document.body.classList.contains('leger');
      const a = TB.ctx ? TB.scope(ST.fxMode ? 0 : ST.sel) : null;
      let pk = 0;
      if (ST.fxMode && a) { pk = Math.pow(10, TB.meter() / 20) * 1.4; }
      else if (a) for (let k = 0; k < a.length; k++) { const v = Math.abs(a[k]); if (v > pk) pk = v; }
      hist[hp] = Math.min(1, Math.pow(pk, 0.6)); hp = (hp + 1) % hist.length;
      c.clearRect(0, 0, W, H);
      const mid = H / 2, n = hist.length, sxk = W / (n - 1);
      c.beginPath(); c.moveTo(0, mid);
      for (let k = 0; k < n; k++) c.lineTo(k * sxk, mid - hist[(hp + k) % n] * mid * 0.92);
      for (let k = n - 1; k >= 0; k--) c.lineTo(k * sxk, mid + hist[(hp + k) % n] * mid * 0.92);
      c.closePath(); c.fillStyle = 'rgba(255,177,61,.20)'; c.fill();
      c.lineWidth = 3.2; c.strokeStyle = AMB; c.shadowColor = 'rgba(255,170,60,.8)'; c.shadowBlur = lt ? 0 : 8;
      c.beginPath(); for (let k = 0; k < n; k++) { const y = mid - hist[(hp + k) % n] * mid * 0.92; k ? c.lineTo(k * sxk, y) : c.moveTo(0, y); } c.stroke();
      c.shadowBlur = 0;
      // forme d'onde instantanée, fine, par-dessus
      if (a && !ST.fxMode && pk > 0.002) {
        c.lineWidth = 1.6; c.strokeStyle = 'rgba(255,214,150,.65)'; c.beginPath();
        const m = a.length, g = 0.9 / Math.max(0.05, pk);
        for (let k = 0; k < m; k += 2) { const x = W * 0.62 + (k / m) * W * 0.36, y = mid - a[k] * g * mid * 0.5; k ? c.lineTo(x, y) : c.moveTo(x, y); }
        c.stroke();
      }
      c.strokeStyle = 'rgba(255,177,61,.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, mid); c.lineTo(W, mid); c.stroke();
    }
    // ---- courbe de droite : elle montre ce que règle la page affichée, et se redessine dès qu'un de ces réglages bouge ----
    // ADSR (FILTRE · ENV, VOIX, MIX, principal des synthés) · enveloppes des opérateurs FM · LFO + enveloppe 2 (MODULATION)
    // DECAY de la batterie (decay, click, punch, courbure, bruit, saturation, crush) · FILTRE (MIX batterie) · RÉVERB, DELAY, COMPRESSEUR (EFFETS)
    // ADSR et opérateurs : les trois poignées se tirent au doigt (attaque, decay + sustain, relâche).
    const tw = (t) => clamp(Math.log10(Math.max(0, t) * 1000 + 1) / Math.log10(6001));
    const twInv = (a) => (Math.pow(6001, clamp(a)) - 1) / 1000;
    let view = null, handles = [];
    function curveView() {
      const i = ST.sel, kv = TB.S.kit.v[i];
      if (ST.fxMode) { const n = PARAMS.FXPAGES[Math.min(ST.page, PARAMS.FXPAGES.length - 1)].n; return { v: n.startsWith('DELAY') ? 'delay' : n.startsWith('BUS') ? 'bus' : 'rev', t: n.startsWith('DELAY') ? 'DELAY' : n.startsWith('BUS') ? 'COMPRESSEUR BUS' : 'RÉVERB · COMP' }; }
      const pg = PARAMS.pages(i)[ST.page] || { k: [] }, ks = pg.k;
      if (kv.type === 'drum') return ks.includes('cutoff') ? { v: 'dfilt', t: 'FILTRE' } : { v: 'drum', t: 'DECAY' };
      const op = ks.map((k) => /^op(\d)\./.exec(k || '')).find((m) => m);
      if (kv.type === 'fm' && op) { const n = ks[0] && /^op\d\./.test(ks[0]) ? +op[1] : 0; return { v: 'ops', n, t: n ? 'OPÉRATEUR ' + n : 'OPÉRATEURS', keys: n ? ['a', 'd', 's', 'r'].map((x) => 'op' + n + '.' + x) : null }; }
      if (ks.includes('lfoRate')) return { v: 'mod', t: 'LFO · ENV 2' };
      return { v: 'adsr', t: 'ENVELOPPE', keys: ['atk', 'dec', 'sus', 'rel'], filt: ks.includes('cut') };
    }
    function sigOf(V) {
      const kv = TB.S.kit.v[ST.sel], K = TB.S.kit;
      if (ST.fxMode) return V.v + JSON.stringify(V.v === 'delay' ? K.bbd : V.v === 'bus' ? K.bus : [K.rev, K.mst]);
      return V.v + (V.n || '') + ST.sel + kv.algo + '|' + kv.mode + '|' + kv.filt + JSON.stringify(kv.p);
    }
    // une enveloppe ADSR → 4 points (x, y) sur 0..1
    function adsrPts(a, d, su, r, lv = 1) {
      const ta = 0.04 + tw(a) * 0.26, td = ta + 0.03 + tw(d) * 0.27, ts = 0.7, tr = Math.min(1, ts + 0.03 + tw(r) * 0.27);
      return [[0, 0], [ta, lv], [td, su * lv], [ts, su * lv], [tr, 0]];
    }
    function drawEnv() {
      const V = curveView(), s = sigOf(V) + (document.body.classList.contains('leger') ? 'L' : '');
      if (envT.textContent !== V.t) envT.textContent = V.t;
      if (s === envSig) return; envSig = s; view = V; handles = [];
      const i = ST.sel, kv = TB.S.kit.v[i], p = kv.p || {}, K = TB.S.kit;
      const W = env.width, H = env.height, c = ex, pad = 16, lt = document.body.classList.contains('leger');
      const X = (u) => pad + u * (W - 2 * pad), Y = (v) => H - pad - v * (H - 2 * pad);
      c.clearRect(0, 0, W, H);
      c.strokeStyle = 'rgba(255,177,61,.16)'; c.lineWidth = 2; c.beginPath();
      for (let x = 0; x <= W; x += W / 10) { c.moveTo(x, 0); c.lineTo(x, H); } for (let y = 0; y <= H; y += H / 10) { c.moveTo(0, y); c.lineTo(W, y); } c.stroke();
      const line = (pts, o = {}) => {
        if (!pts.length) return;
        c.save(); c.beginPath(); pts.forEach(([u, v], k) => (k ? c.lineTo(X(u), Y(v)) : c.moveTo(X(u), Y(v))));
        if (o.fill) { const q = pts[pts.length - 1]; c.lineTo(X(q[0]), Y(0)); c.lineTo(X(pts[0][0]), Y(0)); c.closePath(); c.fillStyle = o.fill; c.fill(); c.beginPath(); pts.forEach(([u, v], k) => (k ? c.lineTo(X(u), Y(v)) : c.moveTo(X(u), Y(v)))); }
        if (o.dash) c.setLineDash(o.dash);
        c.strokeStyle = o.col || AMB; c.lineWidth = o.w || 3.5; c.globalAlpha = o.a == null ? 1 : o.a;
        if (!o.thin && !lt) { c.shadowColor = 'rgba(255,170,60,.8)'; c.shadowBlur = 7; }
        c.stroke(); c.restore();
      };
      const fn = (f, n = 90) => { const a = []; for (let k = 0; k <= n; k++) { const u = k / n; a.push([u, clamp(f(u), -0.02, 1.05)]); } return a; };
      const knob = (pts, keys, idx) => { c.save(); c.fillStyle = AMB; for (const k of idx) { c.beginPath(); c.arc(X(pts[k][0]), Y(pts[k][1]), 8, 0, 7); c.fill(); handles.push({ k, x: X(pts[k][0]), y: Y(pts[k][1]) }); } c.restore(); view.keys = keys; };
      const txt = (t, x, y) => { c.save(); c.font = '20px "Share Tech Mono", monospace'; c.fillStyle = 'rgba(255,190,110,.75)'; c.fillText(t, x, y); c.restore(); };
      const filterResp = (fc, res, type, o) => line(fn((u) => {
        const f = 20 * Math.pow(1000, u), r = f / Math.max(20, fc), q = 0.7 + res * 7;
        const lp = 1 / Math.sqrt(Math.pow(1 - r * r, 2) + Math.pow(r / q, 2)), hp = r * r * lp, bp = (r / q) * lp;
        const m = type === 1 ? hp : type === 2 ? bp * q * 0.7 : type === 6 ? lp * lp : lp;
        return 0.62 + Math.log10(Math.max(1e-4, m)) * 0.28;
      }, 120), o);
      switch (V.v) {
        case 'adsr': {
          if (V.filt) filterResp(p.cut || 18000, p.res || 0, p.ftype | 0, { w: 2, a: 0.45, thin: true, dash: [6, 6] });
          const pts = adsrPts(p.atk == null ? 0.005 : p.atk, p.dec == null ? 0.3 : p.dec, p.sus == null ? 1 : p.sus, p.rel == null ? 0.3 : p.rel);
          line(pts, { fill: 'rgba(255,177,61,.2)' }); knob(pts, V.keys, [1, 2, 4]);
          if (V.filt) txt('FILTRE', W - 96, 26);
          break;
        }
        case 'ops': {
          const ops = p.ops || [];
          ops.forEach((o, k) => {
            const on = !V.n || V.n === k + 1, pts = adsrPts(o.a, o.d, o.s, o.r, clamp(o.lvl == null ? 0.8 : o.lvl));
            line(pts, { w: on && V.n ? 3.5 : 2.2, a: on ? 1 : 0.28, thin: !on, fill: on && V.n ? 'rgba(255,177,61,.2)' : null });
            if (!V.n) txt(String(k + 1), X(pts[1][0]) - 5, Y(pts[1][1]) - 8);
            if (V.n === k + 1) knob(pts, V.keys, [1, 2, 4]);
          });
          break;
        }
        case 'mod': {
          const e2 = adsrPts(p.a2 == null ? 0.01 : p.a2, p.d2 == null ? 0.4 : p.d2, p.s2 || 0, p.r2 == null ? 0.3 : p.r2, Math.abs(p.envAmt || 0));
          line(e2, { w: 2.2, a: 0.55, thin: true, dash: [8, 6] });
          const rate = p.lfoRate || 5, cyc = clamp(rate * 1.2, 0.4, 28, 0), dep = p.lfoDepth || 0, fade = (p.lfoFade || 0) / 2.4, wv = p.lfoWave | 0;
          let sh = 0, last = -1;
          const wave = (dd, gf) => fn((u) => {
            const ph = u * cyc, f = ph - Math.floor(ph), k = Math.floor(ph);
            if (k !== last) { last = k; const r = Math.sin(k * 12.9898 + 4.1) * 43758.5453; sh = (r - Math.floor(r)) * 2 - 1; }
            const w = [Math.sin(2 * Math.PI * f), 1 - 4 * Math.abs(f - 0.5), 2 * f - 1, f < 0.5 ? 1 : -1, sh, Math.sin(2 * Math.PI * f) * 0.6 + sh * 0.4][wv] || 0;
            const g = gf && fade > 0 ? clamp(u / fade) : 1;
            return 0.5 + w * dd * g * 0.45;
          }, 240);
          line(wave(1, false), { w: 1.5, a: 0.22, thin: true }); last = -1;
          line(wave(dep, true), { w: 3 });
          break;
        }
        case 'drum': {
          const d = 0.06 + (p.decay || 0) * 0.9, pc = 0.45 + (p.pcurve == null ? 0.5 : p.pcurve) * 1.3, cl = p.click || 0, pu = p.punch || 0, st = p.sat || 0, cr = p.crush || 0;
          const lv = cr > 0.02 ? Math.max(3, Math.round(Math.pow(2, 7 - cr * 5.2))) : 0;
          const amp = (u) => {
            let y = u < 0.012 ? u / 0.012 : Math.pow(Math.exp(-(u - 0.012) / (d * 0.4)), pc);
            y *= 1 + pu * 0.35 * Math.exp(-u / 0.06);
            y += cl * 0.5 * Math.exp(-u / 0.008);
            if (st > 0) y = Math.tanh(y * (1 + st * 3)) / Math.tanh(1 + st * 3);
            y = y * 0.82;
            if (lv) y = Math.round(y * lv) / lv;
            return y;
          };
          if ((p.noise || 0) > 0.01) line(fn((u) => (p.noise || 0) * 0.7 * Math.exp(-u / (0.03 + (p.ndec || 0.3) * 0.5)) * (0.75 + 0.25 * Math.sin(u * 230))), { w: 2, a: 0.5, thin: true });
          if ((p.var || 0) > 0.02) for (const o of [-1, 1]) line(fn((u) => amp(u * (1 + o * p.var * 0.25))), { w: 1.5, a: 0.3, thin: true });
          line(fn(amp, 120), { fill: 'rgba(255,177,61,.2)' });
          const A = TB.ALGOS[kv.algo], pe = A && A.p ? A.p.findIndex((n) => /pitch/i.test(n)) : -1;
          if (pe >= 0) { const amt = p[pe ? 'p2' : 'p1'] || 0; line(fn((u) => 0.35 + amt * 0.6 * Math.exp(-u / 0.05)), { w: 2, a: 0.6, thin: true, dash: [6, 5] }); txt('PITCH', W - 86, 26); }
          break;
        }
        case 'dfilt': {
          const fc = 20 * Math.pow(1000, p.cutoff == null ? 1 : p.cutoff);
          filterResp(fc, 0.15, [0, 2, 1][kv.filt | 0] | 0, { fill: 'rgba(255,177,61,.18)' });
          txt(fc >= 1000 ? (fc / 1000).toFixed(1) + ' kHz' : Math.round(fc) + ' Hz', 22, 30);
          break;
        }
        case 'rev': {
          const r = K.rev, d = 0.08 + r.size * 0.85, p0 = r.pre * 0.22, g = 0.35 + r.ret * 0.6;
          line(fn((u) => (u < p0 ? 0 : g * Math.exp(-(u - p0) / (d * 0.4)) * (1 - r.damp * 0.3 * Math.min(1, (u - p0) * 3)))), { fill: 'rgba(255,177,61,.2)' });
          const m = K.mst, th = -m.thr * 40, ra = 1 + m.amt * 11;
          c.save(); c.strokeStyle = 'rgba(255,177,61,.35)'; c.lineWidth = 1.5; c.strokeRect(W - 132, 12, 118, 118); c.restore();
          const ix = (u) => W - 132 + u * 118, iy = (v) => 130 - v * 118;
          c.save(); c.beginPath(); for (let k = 0; k <= 40; k++) { const db = -48 + k * 1.2, o = db < th ? db : th + (db - th) / ra, u = k / 40, v = clamp((o + 48) / 48); k ? c.lineTo(ix(u), iy(v)) : c.moveTo(ix(u), iy(v)); }
          c.strokeStyle = AMB; c.lineWidth = 2.5; c.stroke(); c.restore();
          break;
        }
        case 'delay': {
          const b = K.bbd, sp = 0.06 + b.time * 0.3, fb = b.fb * 0.9;
          let a = 0.35 + b.ret * 0.6;
          c.save(); c.lineCap = 'round';
          c.strokeStyle = AMB; c.lineWidth = 6; c.globalAlpha = 0.95; c.beginPath(); c.moveTo(X(0.02), Y(0)); c.lineTo(X(0.02), Y(0.95)); c.stroke();
          for (let k = 1, u = 0.02 + sp; u < 1 && a > 0.01; k++, u += sp * (1 + Math.sin(k * 1.7) * b.mdepth * 0.08)) {
            c.globalAlpha = 0.85; c.lineWidth = 5; c.strokeStyle = `rgba(255,${Math.round(140 + b.tone * 60)},61,1)`;
            c.beginPath(); c.moveTo(X(u), Y(0)); c.lineTo(X(u), Y(a)); c.stroke(); a *= fb * (0.75 + b.tone * 0.25);
          }
          c.restore();
          break;
        }
        case 'bus': {
          const B = K.bus, th = -B.thr * 36, ra = 1 + B.amt * 7;
          line(fn((u) => { const db = -48 + u * 48, o = db < th ? db : th + (db - th) / ra; return clamp((o + 48) / 48); }), { fill: 'rgba(255,177,61,.14)' });
          line([[0, 0], [1, 1]], { w: 1.5, a: 0.35, thin: true, dash: [6, 6] });
          break;
        }
      }
    }
    // poignées de l'enveloppe : glisser au doigt
    {
      let g = null;
      const pt = (e) => { const r = env.getBoundingClientRect(); return { x: (e.clientX - r.left) * env.width / r.width, y: (e.clientY - r.top) * env.height / r.height }; };
      env.style.touchAction = 'none';
      env.addEventListener('pointerdown', (e) => {
        if (!view || !view.keys || !handles.length) return;
        const q = pt(e); let best = null, bd = 60;
        for (const hd of handles) { const d = Math.hypot(hd.x - q.x, hd.y - q.y); if (d < bd) { bd = d; best = hd; } }
        if (!best) return; e.preventDefault(); e.stopPropagation();
        try { env.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
        g = { id: e.pointerId, k: best.k, keys: view.keys.slice() };
      });
      env.addEventListener('pointermove', (e) => {
        if (!g || e.pointerId !== g.id) return;
        const q = pt(e), pad = 16, u = clamp((q.x - pad) / (env.width - 2 * pad)), v = clamp((env.height - pad - q.y) / (env.height - 2 * pad));
        const i = ST.sel, kv = TB.S.kit.v[i], ids = g.keys.map((k) => 'p:' + i + ':' + k);
        const get = (k) => { const m = /^op(\d)\.(\w)$/.exec(k); return m ? kv.p.ops[+m[1] - 1][m[2]] : kv.p[k]; };
        const lvl = (() => { const m = /^op(\d)\./.exec(g.keys[0]); return m ? clamp(kv.p.ops[+m[1] - 1].lvl || 0.8) : 1; })();
        const setv = (n, val) => { const m = CTRL.meta(ids[n]); if (m) CTRL.set01(ids[n], PARAMS.to01(m, val), 'ui'); };
        const ta = 0.04 + tw(get(g.keys[0])) * 0.26;
        if (g.k === 1) setv(0, Math.max(0.001, twInv((u - 0.04) / 0.26)));
        else if (g.k === 2) { setv(1, Math.max(0.01, twInv((u - ta - 0.03) / 0.27))); setv(2, clamp(v / Math.max(0.05, lvl))); }
        else if (g.k === 4) setv(3, Math.max(0.01, twInv((u - 0.73) / 0.27)));
      });
      const up = (e) => { if (g && e.pointerId === g.id) { g = null; CTRL.gestureEnd(); } };
      env.addEventListener('pointerup', up); env.addEventListener('pointercancel', up);
    }
    let fr = 0;
    E = {
      el,
      frame() {
        const kv = TB.S.kit.v[ST.sel];
        const s = [ST.sel, ST.page, ST.fxMode, kv.type, kv.algo, kv.p && kv.p.mode, kv.p && kv.p.lang, UI.kitRev].join('|');
        if (s !== sig) { sig = s; relabel(); }
        const br = ST.smc === 'branche'; knobs.forEach((c) => { c.setVpot(br); c.sync(); });
        fr++; if (!document.body.classList.contains('leger') || fr % 2) drawScope();
        drawEnv();
      }
    };
    return el;
  }

  // ---------- choix des sons (styles, caractères, presets) ----------
  function sounds(anchor, i) {
    const kv = TB.S.kit.v[i], st = TB.styles(i);
    pop(anchor, (p) => {
      p.classList.add('wide');
      p.append(h('div', { class: 'pop-t' }, 'SONS · T' + (i + 1) + ' ' + TB.NAMES[i]), h('div', { class: 'pop-v' }, CTRL.presetName(i)));
      p.append(h('div', { class: 'pop-s' }, 'STYLE'));
      p.append(seg([{ n: 'TOUS', v: '' }].concat(st.styles.map((x) => ({ n: x.n.toUpperCase(), v: x.id }))), ST.styles[i] || '', (v) => { ST.styles[i] = v; CTRL.saveSoon(); }));
      if (st.caracteres) {
        p.append(h('div', { class: 'pop-s' }, 'CARACTÈRE'));
        p.append(seg([{ n: 'LIBRE', v: '' }].concat(st.caracteres.map((x) => ({ n: x.n.toUpperCase(), v: x.id }))), ST.chars[i] || '', (v) => { ST.chars[i] = v; CTRL.saveSoon(); }));
      }
      const list = TB.preset.list(kv.type);
      if (list.length) {
        p.append(h('div', { class: 'pop-s' }, 'PRESETS'));
        p.append(seg(list.map((n) => ({ n, v: n })), kv.preset || '', (n) => { if (kv.type === 'voix') TB.preset.voix(i, n); else TB.preset.animal(i, n); CTRL.audition(i); UI.kitRev++; }));
      }
      if (kv.type === 'voix') {
        const inp = h('input', { class: 'txt', type: 'text', value: kv.p.text || '', placeholder: 'texte chanté (langue ES / EN / JA, paroles = TEXTE)', maxlength: 120 });
        inp.addEventListener('change', () => { TB.setParam(i, 'text', inp.value); TB.commit(); TB.save(); });
        p.append(h('div', { class: 'pop-s' }, 'TEXTE'), inp);
      }
      const row = h('div', { class: 'pop-row' });
      row.append(pbtn('SON DANS LE STYLE', () => { CTRL.fire('rstyle:' + i); UI.kitRev++; }), pbtn('SON ALÉATOIRE', () => { CTRL.fire('rfull:' + i); UI.kitRev++; }),
        pbtn('◀ PRESET', () => { CTRL.fire('preset:' + i + ':-1'); UI.kitRev++; }), pbtn('PRESET ▶', () => { CTRL.fire('preset:' + i + ':+1'); UI.kitRev++; }));
      p.append(row);
    });
  }

  // ---------- tranches ----------
  function head(i) {
    const on = img('bulb_on.png', '', 'bulb-on'), b = h('div', { class: 'bulb' }, img('bulb_off.png', ''), on);
    const pl = h('div', { class: 'pl' }, 'T' + (i + 1) + ' ' + TB.NAMES[i]);
    const hd = h('div', { class: 'shead' }, b, h('div', { class: 'snm' }, pl, h('div', { class: 'cbar', style: 'background:' + COL[i] })));
    press(hd, { tap: () => { CTRL.fire('sel:' + i); }, long: () => menu(hd, 'sel:' + i) });
    hd._bulb = on; return hd;
  }
  function stripEcran(i) {
    const hd = head(i);
    const fimg = img('fader.png', 'display:block;width:122px;height:166px'), cap = img('fcap.png', '', 'fcap'), gh = h('div', { class: 'fghost' });
    const fz = h('div', { class: 'fzone', role: 'slider', 'aria-label': 'Niveau T' + (i + 1) }, fimg, gh, cap);
    drag(fz, () => 'lvl:' + i, { range: 122, axis: 'y' });
    const kE = key(58, 44, 'k_edit', 'k_edit_on', 'EDIT'), kM = key(58, 44, 'k_mute', 'k_mute_on', 'MUTE'), kS = key(58, 44, 'k_solo', 'k_solo_on', 'SOLO'), kR = key(58, 44, 'k_rec', 'k_rec_on', 'REC');
    const bind = (b, id) => press(b, { tap: () => CTRL.fire(id), long: () => menu(b, id) });
    bind(kE, 'sel:' + i); bind(kM, 'mute:' + i); bind(kS, 'solo:' + i); bind(kR, 'arm:' + i);
    const spark = h('canvas', { width: 116, height: 28, class: 'spark' }), lv = h('span', { class: 'otx' });
    const oled = h('div', { class: 'oled small' }, spark, lv, h('div', { class: 'pix' }));
    const rot = h('div', { class: 'rotor' }, h('i')), kn = h('div', { class: 'k62', role: 'slider', 'aria-label': 'Filtre T' + (i + 1) }, img('knob.png', '', ''), rot);
    drag(kn, () => 'cut:' + i, { range: 170 });
    const kv = h('span', { class: 'kv' });
    const el = h('div', { class: 'strip ecran' }, hd, fz, h('div', { class: 'k4' }, kE, kM, kS, kR), oled, h('div', { class: 'kfil' }, kn, h('div', {}, h('span', { class: 'kl' }, 'FILTRE'), kv)));
    let last = '', sel = null, sp = new Float32Array(29), sk = 0, fr = i;
    const sx = spark.getContext('2d');
    return {
      el, i,
      frame(now) {
        hd._bulb.style.opacity = now - ST.flash[i] < 110 ? 1 : 0;
        const isSel = ST.sel === i; if (isSel !== sel) { sel = isSel; fimg.src = UI.src(isSel ? 'fader_sel.png' : 'fader.png'); el.classList.toggle('sel', isSel); }
        kE.setOn(isSel); kM.setOn(ST.userMute[i]); kS.setOn(ST.solo[i]); kR.setOn(ST.arm[i]);
        el.classList.toggle('soloed-out', CTRL.anySolo() && !ST.solo[i]);
        const x = CTRL.get01('lvl:' + i), c = CTRL.get01('cut:' + i), g = MIDI.ghost('lvl:' + i), s = x.toFixed(4) + c.toFixed(4) + g + CTRL.text('cut:' + i);
        if (s !== last) {
          last = s; cap.style.top = (3 + (1 - x) * 122).toFixed(1) + 'px';
          gh.style.display = g == null ? 'none' : 'block'; if (g != null) gh.style.top = (23 + (1 - g) * 122).toFixed(1) + 'px';
          lv.textContent = Math.round(x * 100) + ' %';
          rot.style.transform = 'rotate(' + (-135 + 270 * c).toFixed(1) + 'deg)'; kv.textContent = CTRL.text('cut:' + i);
        }
        if (++fr % 4 === 0) {
          sp[sk] = TB.ctx ? clamp((TB.level(i) + 54) / 48) : 0; sk = (sk + 1) % sp.length;
          sx.clearRect(0, 0, 116, 28); sx.strokeStyle = '#DDF6FF'; sx.lineWidth = 2.4; sx.beginPath();
          for (let k = 0; k < sp.length; k++) { const y = 25 - sp[(sk + k) % sp.length] * 22; k ? sx.lineTo(k * 4, y) : sx.moveTo(0, y); } sx.stroke();
        }
      }
    };
  }
  function pad(label) {
    const off = img('pad_off.png', ''), warm = img('pad_warm.png', '', 'pw'), red = img('pad_red.png', '', 'pr');
    const el = h('button', { class: 'pad', 'aria-label': label }, off, warm, red, h('span', {}, label));
    el._st = ''; el.set = (s) => { if (s === el._st) return; el._st = s; el.classList.toggle('warm', s === 'warm'); el.classList.toggle('red', s === 'red'); };
    return el;
  }
  function stripBranche(i) {
    const hd = head(i);
    const bar = h('div', { class: 'obar-f' }), l1 = h('div', { class: 'otx' }), l2 = h('div', { class: 'otx' }), l3 = h('div', { class: 'otx pre' }), num = h('span', {}, String(i + 1));
    const oled = h('div', { class: 'oled big' }, h('div', { class: 'otx row' }, h('span', {}, 'RETOUR SMC'), num), h('div', { class: 'obar' }, bar), l1, l2, l3, h('div', { class: 'pix' }));
    const pJ = pad('JOUER'), pS = pad('STYLE'), pA = pad('ALÉA'), pM = pad('MOTIF');
    const hitT = [0, 0, 0, 0];
    let held = false;
    press(pJ, { down: () => { held = true; CTRL.fire('trig:' + i); }, up: () => { held = false; CTRL.fire('trig:' + i, false); }, long: () => menu(pJ, 'trig:' + i) });
    press(pS, { tap: () => { hitT[1] = performance.now(); CTRL.fire('rstyle:' + i); UI.kitRev++; }, long: () => sounds(pS, i) });
    press(pA, { tap: () => { hitT[2] = performance.now(); CTRL.fire('rfull:' + i); UI.kitRev++; }, long: () => menu(pA, 'rfull:' + i) });
    press(pM, { tap: () => { hitT[3] = performance.now(); CTRL.fire('rpat:' + i); }, long: () => menu(pM, 'rpat:' + i) });
    const tray = h('div', { class: 'tray' }, img('tray_paper.png', 'display:block;width:122px;height:148px'), pJ, pS, pA, pM);
    const cB = key(58, 44, 'cap_blue', null, '◀', { cls: 'cap', icon: true, aria: 'Preset précédent' }), cT = key(58, 44, 'cap_teal', null, '▶', { cls: 'cap', icon: true, aria: 'Preset suivant' });
    press(cB, { tap: () => { CTRL.fire('preset:' + i + ':-1'); UI.kitRev++; }, long: () => menu(cB, 'preset:' + i + ':-1') });
    press(cT, { tap: () => { CTRL.fire('preset:' + i + ':+1'); UI.kitRev++; }, long: () => menu(cT, 'preset:' + i + ':+1') });
    const el = h('div', { class: 'strip branche' }, hd, oled, tray,
      h('div', { class: 'pres' }, h('span', { class: 'kl' }, 'PRESET'), h('div', { class: 'k2' }, cB, cT)),
      h('div', { class: 'smc-mark' }, h('span', {}, 'TRANCHE ' + (i + 1) + ' DU SMC'), h('i', { class: 'dots' }), h('i', { class: 'arrow' })));
    let last = '';
    return {
      el, i,
      frame(now) {
        hd._bulb.style.opacity = now - ST.flash[i] < 110 ? 1 : 0;
        el.classList.toggle('sel', ST.sel === i);
        el.classList.toggle('soloed-out', CTRL.anySolo() && !ST.solo[i]);
        pJ.set(ST.arm[i] ? 'red' : held || now - ST.flash[i] < 130 ? 'warm' : '');
        pS.set(now - hitT[1] < 260 ? 'warm' : ''); pA.set(now - hitT[2] < 260 ? 'warm' : ''); pM.set(now - hitT[3] < 260 ? 'warm' : '');
        const x = CTRL.get01('lvl:' + i), g = MIDI.ghost(ST.smcSwap ? 'send:' + i : 'lvl:' + i), pn = CTRL.presetName(i);
        const s = x.toFixed(3) + g + CTRL.text('cut:' + i) + pn + ST.userMute[i] + ST.solo[i];
        if (s !== last) {
          last = s; bar.style.width = Math.round(x * 100) + '%';
          l1.textContent = 'NIV ' + Math.round(x * 100) + ' %' + (g != null ? '  ◂ ' + Math.round(g * 100) : '') + (ST.userMute[i] ? '  MUTE' : ST.solo[i] ? '  SOLO' : '');
          l2.textContent = 'FILT ' + CTRL.text('cut:' + i);
          l3.textContent = pn.length > 17 ? pn.slice(0, 16) + '…' : pn;
        }
      }
    };
  }

  function build() {
    const edit = buildEdit();
    const title = h('span', { class: 'sec-t' });
    const cols = h('div', { class: 'cols' });
    const el = h('section', { class: 'scr pistes' }, edit, h('div', { class: 'bottom' }, h('div', { class: 'sec' }, title, h('div', { class: 'rule' })), cols));
    let mode = null;
    function rebuild() {
      mode = ST.smc; cols.textContent = ''; S.length = 0;
      for (let i = 0; i < 8; i++) { const s = mode === 'branche' ? stripBranche(i) : stripEcran(i); S.push(s); cols.append(s.el); }
      title.textContent = mode === 'branche' ? 'EXTENSION DU SMC BRANCHÉ · LES FADERS ET LES V-POTS SONT SUR LE BOÎTIER (V1–V8 = MOLETTES DE L’ÉCRAN)' : 'TRANCHES · LE SMC À L’ÉCRAN';
      el.classList.toggle('mode-branche', mode === 'branche');
    }
    rebuild();
    return {
      el,
      frame(now) { if (mode !== ST.smc) rebuild(); E.frame(now); for (const s of S) s.frame(now); },
      enter() { }
    };
  }
  return { build, sounds };
})();
