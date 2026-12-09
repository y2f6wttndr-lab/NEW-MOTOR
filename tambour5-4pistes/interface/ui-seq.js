/* TAMBOUR·5 — interface : écran SÉQUENCEUR (8 pistes × 64 pas en 4 pages de 16, ampoules sur papier perforé rétroéclairé)
 * Pas de 52 px (cible de 56 × 72 px au doigt), groupés par 4.
 * Gestes sur les pas : tap = allumer/éteindre · glisser le long de la rangée = peindre · glisser vers le haut = accent, vers le bas = sans accent
 *                      appui long = réglages du pas (accent, ratchet, proba, condition, note, durée, verrous)
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const SEQ = (() => {
  'use strict';
  const { h, img, key, press, drag, menu, pop, pbtn, seg, toast, clamp, COL } = UI;
  const NPG = 16, NPAGES = 4, PITCH = 56, GROUP = 241, X0 = 0, SZ = 52;
  const cx = (c) => X0 + Math.floor(c / 4) * GROUP + (c % 4) * PITCH + PITCH / 2;
  const PROBS = ['100 %', '90 %', '50 %', '25 %', '10 %'], ODDS = ['1:1', '1:2', '1:3', '1:4', '3:4', '7:8', '1:8'];
  const DIVL = ['1/16', '1/8', '1/4', '1/12', '3/32'], MULL = ['×1', '×2', '×3', '×4', '×8'], MODEL = ['→', '←', '↔', '?'];
  const GAL = ['GRV A', 'GRV B', 'GRV C', 'GRV ALÉA'];
  const R = [];
  const save = () => { TB.commit(); TB.save(); };

  function colAt(el, e) {
    const L = UI.local(el), x = (e.clientX - el.getBoundingClientRect().left) / UI.scale - X0;
    const g = clamp(Math.floor(x / GROUP), 0, NPG / 4 - 1), j = clamp(Math.floor((x - g * GROUP) / PITCH), 0, 3);
    return g * 4 + j + (L ? 0 : 0);
  }
  function stepText(st) {
    const t = [];
    if (st.odds) t.push(ODDS[st.odds]); else if (st.pr) t.push(PROBS[st.pr].replace(' ', ''));
    if (st.rat > 1) t.push('×' + st.rat);
    if (st.nt) t.push((st.nt > 0 ? '+' : '') + st.nt);
    if (st.lk && Object.keys(st.lk).length) t.push('L');
    return t.slice(0, 2).join(' ');
  }

  function row(i) {
    const bon = img('bulb_on.png', '', 'bulb-on'), bulb = h('div', { class: 'bulb' }, img('bulb_off.png', ''), bon);
    const pl = h('div', { class: 'pl' }, 'T' + (i + 1) + ' ' + TB.NAMES[i]);
    const info = h('span', { class: 'rinfo' }), gear = key(44, 36, 'k_small', 'k_small_on', '⚙', { icon: true, aria: 'Réglages de la piste ' + (i + 1) });
    const left = h('div', { class: 'rleft' }, h('div', { class: 'shead' }, bulb, h('div', { class: 'snm' }, pl, h('div', { class: 'cbar', style: 'background:' + COL[i] }))), h('div', { class: 'rinf' }, info, gear));
    press(left.firstChild, { tap: () => { CTRL.fire('sel:' + i); CTRL.audition(i); }, long: () => menu(left.firstChild, 'sel:' + i) });
    press(gear, { tap: () => trackPop(gear, i) });
    const steps = h('div', { class: 'steps' });
    const cells = [];
    for (let c = 0; c < NPG; c++) {
      const im = img('step_off.png', `left:${cx(c) - SZ / 2}px`, 'sb'), tx = h('span', { class: 'stx', style: `left:${cx(c) - 27}px` });
      steps.append(im, tx); cells.push({ im, tx, k: '', t: '' });
    }
    const el = h('div', { class: 'srow' }, left, steps);
    // gestes sur les pas
    let g = null, lt = 0;
    steps.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return; e.preventDefault();
      try { steps.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      const c = colAt(steps, e), k = ST.seqPage * NPG + c, T = TB.S.pat.t[i];
      g = { pid: e.pointerId, c0: c, k0: k, x0: e.clientX, y0: e.clientY, mode: null, last: c, val: !T.s[k].on, T };
      clearTimeout(lt);
      lt = setTimeout(() => { if (g && !g.mode) { g.mode = 'long'; stepPop(cells[c].im, i, k); } }, 460);
    });
    steps.addEventListener('pointermove', (e) => {
      if (!g || e.pointerId !== g.pid) return;
      const dx = (e.clientX - g.x0) / UI.scale, dy = (e.clientY - g.y0) / UI.scale;
      if (!g.mode) {
        if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx) * 1.4) { g.mode = 'acc'; clearTimeout(lt); }
        else if (Math.abs(dx) > 14) { g.mode = 'paint'; clearTimeout(lt); paint(g, g.c0); }
      }
      if (g.mode === 'paint') { const c = colAt(steps, e); if (c !== g.last) { const a = Math.min(c, g.last), b = Math.max(c, g.last); for (let q = a; q <= b; q++) paint(g, q); g.last = c; } }
      if (g.mode === 'acc') g.dy = dy;
    });
    function paint(G, c) { const k = ST.seqPage * NPG + c; if (k >= G.T.len) return; const st = G.T.s[k]; st.on = G.val ? 1 : 0; if (!G.val) st.acc = 0; }
    const end = (e, cancel) => {
      if (!g || e.pointerId !== g.pid) return; clearTimeout(lt);
      const G = g; g = null; if (cancel) return;
      const T = G.T, st = T.s[G.k0];
      if (G.mode === 'long') return;
      if (G.k0 >= T.len && G.mode !== 'paint') { toast('AU-DELÀ DE LA LONGUEUR (' + T.len + ' PAS) · ⚙ POUR L’ALLONGER'); return; }
      if (!G.mode) { st.on = st.on ? 0 : 1; if (!st.on) st.acc = 0; else if (!TB.playing) CTRL.audition(i); }
      else if (G.mode === 'acc') { if (G.dy < 0) { st.on = 1; st.acc = 1; } else st.acc = 0; }
      save();
    };
    steps.addEventListener('pointerup', (e) => end(e, false));
    steps.addEventListener('pointercancel', (e) => end(e, true));
    steps.addEventListener('contextmenu', (e) => e.preventDefault());
    let lastInfo = '';
    return {
      el, i,
      frame(now) {
        bon.style.opacity = now - ST.flash[i] < 110 ? 1 : 0;
        el.classList.toggle('sel', ST.sel === i);
        el.classList.toggle('muted', !!TB.S.pat.t[i].mute);
        const T = TB.S.pat.t[i], pos = ST.pos[i], base = ST.seqPage * NPG;
        const inf = T.len + ' PAS · ' + DIVL[T.div] + (T.mul ? ' ' + MULL[T.mul] : '') + ' ' + MODEL[T.mode];
        if (inf !== lastInfo) { lastInfo = inf; info.textContent = inf; }
        for (let c = 0; c < NPG; c++) {
          const k = base + c, st = T.s[k], C = cells[c], inLen = k < T.len, ph = k === pos;
          const name = !inLen ? 'off' : st.on ? (st.acc || ph ? 'acc' : 'on') : ph ? 'dim' : 'off';
          const ky = name + (inLen ? '' : 'x') + (ph ? 'p' : '');
          if (ky !== C.k) { C.k = ky; C.im.src = UI.src('step_' + name + '.png'); C.im.classList.toggle('out', !inLen); C.im.classList.toggle('ph', ph && st.on); }
          const t = inLen && st.on ? stepText(st) : '';
          if (t !== C.t) { C.t = t; C.tx.textContent = t; }
        }
      }
    };
  }

  // ---------- bulle : réglages de piste ----------
  function trackPop(anchor, i) {
    const T = TB.S.pat.t[i];
    const resync = () => { TB.seq.resync(i); save(); };
    pop(anchor, (p) => {
      p.classList.add('wide');
      p.append(h('div', { class: 'pop-t' }, 'PISTE T' + (i + 1) + ' ' + TB.NAMES[i]));
      const lenV = h('span', { class: 'pop-big' }, String(T.len));
      const setLen = (n) => { T.len = clamp(Math.round(n), 1, 64); lenV.textContent = T.len; resync(); };
      p.append(h('div', { class: 'pop-s' }, 'LONGUEUR'), h('div', { class: 'pop-row' }, pbtn('−', () => setLen(T.len - 1)), lenV, pbtn('+', () => setLen(T.len + 1)),
        seg([4, 8, 12, 16, 24, 32, 48, 64].map((n) => ({ n: String(n), v: n })), T.len, setLen)));
      p.append(h('div', { class: 'pop-s' }, 'DIVISION (DURÉE D’UN PAS)'), seg(DIVL, T.div, (v) => { T.div = v; resync(); }));
      p.append(h('div', { class: 'pop-s' }, 'MULTIPLICATION (VITESSE)'), seg(MULL, T.mul, (v) => { T.mul = v; resync(); }));
      p.append(h('div', { class: 'pop-s' }, 'SENS DE LECTURE'), seg(['AVANT →', 'ARRIÈRE ←', 'PING-PONG ↔', 'HASARD ?'], T.mode, (v) => { T.mode = v; save(); }));
      p.append(h('div', { class: 'pop-s' }, 'GROOVE GÉNÉRAL SUR CETTE PISTE'), seg(['NON', 'OUI'], T.grv ? 1 : 0, (v) => { T.grv = v; save(); }));
      const rot = (d) => { const L = T.len, a = T.s.slice(0, L); T.s.splice(0, L, ...a.map((_, k) => a[(k - d + L) % L])); save(); };
      p.append(h('div', { class: 'pop-row' },
        pbtn('◀ DÉCALER', () => rot(-1)), pbtn('DÉCALER ▶', () => rot(1)),
        pbtn('GÉNÉRER', () => CTRL.fire('rpat:' + i)),
        pbtn('EFFACER', () => { T.s = Array.from({ length: 64 }, TB.seq.newStep); save(); }),
        pbtn(ST.userMute[i] ? 'RÉACTIVER' : 'SOURDINE', () => { CTRL.fire('mute:' + i); UI.closePop(); })));
    });
  }
  // ---------- bulle : réglages d'un pas ----------
  function stepPop(anchor, i, k) {
    const T = TB.S.pat.t[i], st = T.s[k], kv = TB.S.kit.v[i], syn = kv.type !== 'drum';
    const ch = () => { save(); };
    pop(anchor, (p) => {
      p.classList.add('wide');
      p.append(h('div', { class: 'pop-t' }, 'T' + (i + 1) + ' ' + TB.NAMES[i] + ' · PAS ' + (k + 1) + (k >= T.len ? ' (HORS LONGUEUR)' : '')));
      p.append(h('div', { class: 'pop-row' }, h('span', { class: 'pop-s' }, 'ACTIF'), seg(['NON', 'OUI'], st.on ? 1 : 0, (v) => { st.on = v; ch(); }),
        h('span', { class: 'pop-s' }, 'ACCENT'), seg(['NON', 'OUI'], st.acc ? 1 : 0, (v) => { st.acc = v; if (v) st.on = 1; ch(); })));
      p.append(h('div', { class: 'pop-s' }, 'RATCHET (RÉPÉTITIONS DANS LE PAS)'), seg(['1', '2', '3', '4'], st.rat - 1, (v) => { st.rat = v + 1; ch(); }));
      p.append(h('div', { class: 'pop-s' }, 'PROBABILITÉ'), seg(PROBS, st.pr, (v) => { st.pr = v; ch(); }));
      p.append(h('div', { class: 'pop-s' }, 'CONDITION (JOUE N FOIS SUR M PASSAGES)'), seg(ODDS, st.odds, (v) => { st.odds = v; ch(); }));
      const nv = h('span', { class: 'pop-big' }, (st.nt > 0 ? '+' : '') + st.nt);
      const setN = (n) => {
        st.nt = clamp(n, -24, 24); nv.textContent = (st.nt > 0 ? '+' : '') + st.nt; ch();
        if (TB.ctx) { if (syn) { const n2 = TB.tonal.stepNote(i, st.nt); TB.noteOn(i, n2, 0.8); setTimeout(() => TB.noteOff(i, n2), 300); } else TB.hit(i, 0.9, TB.tonal.stepNote(i, st.nt)); }
      };
      p.append(h('div', { class: 'pop-s' }, syn ? 'NOTE (DEMI-TONS AU-DESSUS DE LA NOTE DE BASE ' + PARAMS.note(kv.root) + ')' : 'HAUTEUR (DEMI-TONS)'),
        h('div', { class: 'pop-row' }, pbtn('−12', () => setN(st.nt - 12)), pbtn('−1', () => setN(st.nt - 1)), nv, pbtn('+1', () => setN(st.nt + 1)), pbtn('+12', () => setN(st.nt + 12)), pbtn('0', () => setN(0))));
      if (syn) { const G = [0.25, 0.5, 1, 2, 4, 8, 16]; p.append(h('div', { class: 'pop-s' }, 'DURÉE DE LA NOTE (EN PAS)'), seg(G.map((x) => ({ n: String(x).replace('.', ','), v: x })), st.gt || 1, (v) => { st.gt = v; ch(); })); }
      const n = st.lk ? Object.keys(st.lk).length : 0;
      if (n) p.append(h('div', { class: 'pop-row' }, pbtn('EFFACER LES VERROUS (' + n + ')', () => { st.lk = null; ch(); UI.closePop(); })));
      p.append(h('div', { class: 'pop-row' }, pbtn('PAS PAR DÉFAUT', () => { Object.assign(st, TB.seq.newStep()); ch(); UI.closePop(); })));
    });
  }

  function build() {
    const pgs = [];
    for (let n = 0; n < NPAGES; n++) {
      const b = key(48, 40, 'k_small', 'k_small_on', (n * NPG + 1) + '–' + (n * NPG + NPG), { cls: 'pgk', aria: 'Pas ' + (n * NPG + 1) + ' à ' + (n * NPG + NPG) });
      b.append(h('i', { class: 'pgled' }));
      press(b, { tap: () => CTRL.fire('seqpage:' + n), long: () => menu(b, 'seqpage:' + n) }); pgs.push(b);
    }
    const fol = key(44, 40, 'k_small', 'k_small_on', 'SUIT');
    const ton = key(76, 44, 'k_sel', 'k_sel_on', 'GAMME', { aria: 'Tonalité et gamme' });
    press(ton, { tap: () => KEYS.tonalPop(ton) });
    press(fol, { tap: () => { ST.follow = !ST.follow; } });
    const mini = (id, lab) => {
      const rot = h('div', { class: 'rotor' }, h('i')), kn = h('div', { class: 'k62' }, img('knob.png', '', ''), rot), v = h('span', { class: 'kv' });
      drag(kn, () => id, { range: 170 });
      const el = h('div', { class: 'kfil' }, kn, h('div', {}, h('span', { class: 'kl' }, lab), v));
      let last = '';
      el.sync = () => { const x = CTRL.get01(id), t = CTRL.text(id); if (t + x === last) return; last = t + x; rot.style.transform = 'rotate(' + (-135 + 270 * x).toFixed(1) + 'deg)'; v.textContent = t; };
      return el;
    };
    const shuf = mini('shuf', 'SHUFFLE'), grv = mini('grv', 'GROOVE');
    const gal = key(58, 44, 'k_sel', 'k_sel_on', 'GRV A');
    press(gal, { tap: () => { TB.S.pat.galgo = (TB.S.pat.galgo + 1) % 4; save(); } });
    const act = (label, fn, aria, id, w) => { const b = key(w || 58, 44, 'k_sel', 'k_sel_on', label, { aria }); press(b, { tap: fn, long: id ? () => menu(b, id) : null }); return b; };
    const bGen = act('GÉNÉRER', () => TB.random.all(false), 'Générer toutes les pistes', null, 70);
    const bPoly = act('POLY', () => TB.random.all(true), 'Générer avec des longueurs différentes (polyrythmie)', null, 52);
    const bDbl = act('×2', () => { TB.seq.double(); TB.save(); }, 'Doubler les motifs', null, 42);
    const bClr = act('EFFACER', () => { pop(bClr, (p) => { p.append(h('div', { class: 'pop-t' }, 'EFFACER TOUS LES PAS ?'), h('div', { class: 'pop-row' }, pbtn('OUI, EFFACER', () => { TB.seq.clear(); TB.save(); UI.closePop(); }, 'warn'), pbtn('NON', UI.closePop))); }); }, 'Effacer tous les pas', null, 70);
        const bU = act('↶', () => CTRL.fire('undo'), 'Annuler', 'undo', 40), bR = act('↷', () => CTRL.fire('redo'), 'Rétablir', 'redo', 40);
    const head = h('div', { class: 'seq-head' }, h('span', { class: 'sec-t' }, 'PAGE'), ...pgs, fol, h('div', { class: 'vsep' }), shuf, grv, gal, ton, h('div', { class: 'vsep' }), bGen, bPoly, bDbl, bClr, bU, bR);
    const ruler = h('div', { class: 'ruler' });
    for (let c = 0; c < NPG; c++) ruler.append(h('span', { class: c % 4 ? 'm' : '', style: `left:${cx(c) - SZ / 2}px` }, ''));
    const rows = h('div', { class: 'rows' });
    for (let i = 0; i < 8; i++) { const r = row(i); R.push(r); rows.append(r.el); }
    const body = h('div', { class: 'seq-body' }, h('div', { class: 'paper' }), h('div', { class: 'ruler-row' }, h('span', { class: 'sec-t' }, 'PISTES'), ruler), rows);
    const el = h('section', { class: 'scr seq' }, head, body);
    let lastPage = -1;
    return {
      el,
      frame(now) {
        const ps = ST.pos[ST.sel], pp = TB.playing && ps >= 0 ? Math.floor(ps / NPG) : -1;
        if (ST.follow && pp >= 0) ST.seqPage = pp;
        const L = TB.S.pat.t[ST.sel].len;
        pgs.forEach((b, n) => { b.setOn(ST.seqPage === n); b.classList.toggle('play', pp === n); b.classList.toggle('vide', n * NPG >= L); });
        fol.setOn(!!ST.follow);
        const T0 = TB.tonal.get(); ton.setLabel(T0.on ? TB.tonal.NOTES[T0.root] + ' ' + TB.tonal.SCALES[T0.sc].s : 'GAMME'); ton.setOn(!!T0.on);
        if (lastPage !== ST.seqPage) { lastPage = ST.seqPage; [...ruler.children].forEach((s, c) => { s.textContent = String(ST.seqPage * NPG + c + 1); }); }
        shuf.sync(); grv.sync(); gal.setLabel(GAL[TB.S.pat.galgo | 0]); gal.setOn(TB.S.pat.grv > 0);
        for (const r of R) r.frame(now);
      },
      enter() { }
    };
  }
  return { build };
})();
