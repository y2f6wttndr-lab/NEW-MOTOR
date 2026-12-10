/* TAMBOUR·5 — interface : écran CLAVIER (jouer et enregistrer des notes au doigt) et TONALITÉ (note racine + gamme pour toute la séquence)
 * Clavier : 2 octaves + 1 do, plusieurs doigts à la fois, glissando (glisser d'une touche à l'autre), vélocité selon l'endroit touché
 *           (haut de la touche = doux, bas = fort), octave ◀ ▶ par piste, touches hors gamme grisées et ramenées sur la gamme.
 * Enregistrement : EN DIRECT (piste armée, pendant la lecture, la durée tenue devient la durée du pas)
 *                  PAS À PAS (à l'arrêt : chaque note remplit le pas sous le curseur puis le curseur avance).
 * Clavier d'ordinateur (écran CLAVIER) : touches physiques A W S E D F T G Y H U J K O L P ; = do → ré♯ de l'octave suivante,
 *   Z / X = octave − / +  (sur un clavier AZERTY ce sont les touches Q Z S E D F T G Y H U J K O L P et W / X).
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const KEYS = (() => {
  'use strict';
  const { h, key, press, pop, pbtn, seg, toast, clamp } = UI;
  const NW = 15, WPC = [0, 2, 4, 5, 7, 9, 11], BPC = [1, 3, -1, 6, 8, 10, -1];
  const KB = { base: [], step: 0, gt: 1, mode: 0, snap: 1, act: new Map() }; // mode 0 = en direct, 1 = pas à pas
  const GT = [0.25, 0.5, 1, 2, 4, 8];
  const N = () => TB.tonal.NOTES;
  const noteName = (n) => N()[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
  const save = () => { TB.commit(); TB.save(); };
  const baseOf = (i) => {
    if (KB.base[i] != null) return KB.base[i];
    const kv = TB.S.kit.v[i]; return kv.type === 'drum' ? 48 : 12 * Math.floor((kv.root - 6) / 12);
  };
  const tonOn = () => !!TB.tonal.get().on;
  const played = (n) => (tonOn() && KB.snap ? TB.tonal.snap(n) : n);

  // ---------- tonalité (le même panneau sert à l'écran CLAVIER et dans la bulle GAMME du séquenceur) ----------
  function tonalPanel() {
    const el = h('div', { class: 'tonal' });
    let sig = '';
    const build = () => {
      const T = TB.tonal.get(), S = TB.tonal.SCALES; el.textContent = '';
      const set = (o) => { TB.tonal.set(o); TB.save(); CTRL.emit('state', 'ton'); };
      el.append(h('div', { class: 'tn-row' }, h('span', { class: 'tn-k' }, 'ACCORDER LA SÉQUENCE'), seg(['NON', 'OUI'], T.on ? 1 : 0, (v) => set({ on: v })),
        h('span', { class: 'tn-k sm' }, 'BATTERIES AUSSI'), seg(['NON', 'OUI'], T.drums ? 1 : 0, (v) => set({ drums: v }))));
      el.append(h('div', { class: 'tn-row' }, h('span', { class: 'tn-k' }, 'NOTE RACINE'), seg(N().map((n, k) => ({ n, v: k })), T.root, (v) => set({ root: v, on: 1 }))));
      el.append(h('div', { class: 'tn-row top' }, h('span', { class: 'tn-k' }, 'GAMME'), seg(S.map((x, k) => ({ n: x.n.toUpperCase(), v: k })), T.sc, (v) => set({ sc: v, on: 1 }))));
      const sc = S[T.sc].i, cells = h('div', { class: 'tn-strip' + (T.on ? '' : ' off') });
      for (let k = 0; k < 12; k++) {
        const pc = (T.root + k) % 12, inn = sc.includes(k);
        cells.append(h('span', { class: 'tn-c' + (inn ? ' in' : '') + (k === 0 ? ' root' : '') }, N()[pc]));
      }
      el.append(h('div', { class: 'tn-row' }, h('span', { class: 'tn-k' }, 'NOTES'), cells));
      el.append(h('div', { class: 'tn-note' }, T.on
        ? 'Pistes 5 à 8 : chaque note est ramenée sur la gamme à la lecture (les motifs ne sont pas modifiés : couper l’accordage rend les notes d’origine).' + (T.drums ? ' Batteries : hauteur de base posée sur la note de la gamme la plus proche.' : '')
        : 'Choisissez une note racine et une gamme : toute la séquence et les 8 pistes s’y accordent.'));
    };
    el.sync = () => { const T = TB.tonal.get(), s = T.on + '|' + T.root + '|' + T.sc + '|' + T.drums; if (s !== sig) { sig = s; build(); } };
    el.sync();
    return el;
  }
  function tonalPop(anchor) {
    pop(anchor, (p) => {
      p.classList.add('wide', 'xwide');
      p.append(h('div', { class: 'pop-t' }, 'TONALITÉ · TOUTE LA SÉQUENCE'));
      const t = tonalPanel(); p.append(t);
      const tick = () => { if (!p.isConnected) return; t.sync(); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    });
  }

  // ---------- jouer une note ----------
  function start(pid, note, vel) {
    const i = ST.sel, kv = TB.S.kit.v[i], n = played(note);
    if (!TB.ctx) { toast('TOUCHEZ L’ÉCRAN DE DÉMARRAGE POUR ALLUMER LE SON'); return; }
    if (kv.type === 'drum') TB.hit(i, vel, n - 60); else TB.noteOn(i, n, vel);
    let rec = null;
    if (KB.mode === 1 && !TB.playing) stepWrite(i, n, vel);
    else rec = CTRL.record(i, n, vel);
    KB.act.set(pid, { i, n, note, rec, drum: kv.type === 'drum' });
    ST.flash[i] = performance.now();
  }
  function stop(pid) {
    const a = KB.act.get(pid); if (!a) return; KB.act.delete(pid);
    if (!a.drum) TB.noteOff(a.i, a.n);
    if (a.rec) CTRL.recordEnd(a.rec);
  }
  function stepWrite(i, n, vel) {
    const T = TB.S.pat.t[i], kv = TB.S.kit.v[i], L = Math.max(1, T.len), k = KB.step % L, st = T.s[k];
    st.on = 1; st.acc = vel > 0.86 ? 1 : 0; st.nt = clamp(kv.type === 'drum' ? n - 60 : n - kv.root, -24, 24);
    if (kv.type !== 'drum') st.gt = KB.gt;
    KB.step = (k + 1) % L; ST.seqPage = Math.floor(KB.step / 16); save();
  }

  // ---------- écran ----------
  function build() {
    // en-tête : piste jouée, octave, mode d'enregistrement
    const tk = [];
    for (let i = 0; i < 8; i++) {
      const b = key(62, 44, 'k_sel', 'k_sel_on', TB.NAMES[i], { aria: 'Jouer la piste ' + (i + 1) });
      press(b, { tap: () => { CTRL.fire('sel:' + i); CTRL.audition(i); } }); tk.push(b);
    }
    const octV = h('span', { class: 'kb-oct' }, '');
    const oct = (d) => { const i = ST.sel; KB.base[i] = clamp(baseOf(i) + 12 * d, 0, 96); };
    const oL = key(44, 44, 'k_small', 'k_small_on', '◀', { icon: true, aria: 'Octave plus grave' }), oR = key(44, 44, 'k_small', 'k_small_on', '▶', { icon: true, aria: 'Octave plus aiguë' });
    press(oL, { tap: () => oct(-1) }); press(oR, { tap: () => oct(1) });
    const recK = key(70, 44, 'k_rec', 'k_rec_on', 'REC', { aria: 'Armer la piste choisie' });
    press(recK, { tap: () => { CTRL.fire('arm:' + ST.sel); if (ST.arm[ST.sel] && !TB.playing && KB.mode === 0) toast('PISTE ARMÉE · LANCEZ LA LECTURE ▶ POUR ENREGISTRER EN DIRECT (OU PASSEZ EN PAS À PAS)'); } });
    const snapK = key(84, 44, 'k_sel', 'k_sel_on', 'SUR GAMME', { aria: 'Ramener les touches sur la gamme' });
    press(snapK, { tap: () => { KB.snap = KB.snap ? 0 : 1; if (KB.snap && !tonOn()) toast('ACCORDAGE COUPÉ · CHOISISSEZ UNE GAMME À GAUCHE'); } });
    const head = h('div', { class: 'kb-head' }, h('span', { class: 'sec-t' }, 'PISTE'), ...tk, h('div', { class: 'vsep' }),
      h('span', { class: 'sec-t' }, 'OCTAVE'), oL, octV, oR, h('div', { class: 'vsep' }), recK, snapK);

    // panneau tonalité
    const ton = tonalPanel();
    const tTitle = h('div', { class: 'kb-t' }, 'TONALITÉ');
    const tBox = h('div', { class: 'kb-scr tn-scr' }, tTitle, ton, h('div', { class: 'rglass' }));

    // panneau enregistrement
    const modeSeg = h('div', { class: 'kb-slot' });
    const drawMode = () => { modeSeg.textContent = ''; modeSeg.append(seg(['EN DIRECT', 'PAS À PAS'], KB.mode, (v) => { KB.mode = v; drawMode(); })); };
    drawMode();
    const gtSeg = seg(GT.map((g) => ({ n: String(g).replace('0.25', '¼').replace('0.5', '½'), v: g })), KB.gt, (v) => { KB.gt = v; });
    const curV = h('span', { class: 'kb-lcd' }, ''), help = h('div', { class: 'tn-note' }, '');
    const mv = (d) => { const L = Math.max(1, TB.S.pat.t[ST.sel].len); KB.step = ((KB.step + d) % L + L) % L; ST.seqPage = Math.floor(KB.step / 16); };
    const rest = () => { const T = TB.S.pat.t[ST.sel], L = Math.max(1, T.len), k = KB.step % L; T.s[k].on = 0; T.s[k].acc = 0; mv(1); save(); };
    const bL = h('button', { class: 'sbtn' }, '◀'), bR = h('button', { class: 'sbtn' }, '▶'), bS = h('button', { class: 'sbtn' }, 'SILENCE');
    const strip = h('div', { class: 'kb-strip' }), cells = [];
    for (let c = 0; c < 16; c++) {
      const b = h('div', { class: 'kb-cell' }, h('b', {}, String(c + 1)), h('span', {}, ''));
      press(b, { tap: () => { const L = TB.S.pat.t[ST.sel].len, k = Math.floor(KB.step / 16) * 16 + c; if (k < L) KB.step = k; } });
      strip.append(b); cells.push(b);
    }
    const rBox = h('div', { class: 'kb-scr rec-scr' }, h('div', { class: 'kb-t' }, 'ENREGISTREMENT'),
      h('div', { class: 'tn-row' }, h('span', { class: 'tn-k' }, 'MODE'), modeSeg),
      h('div', { class: 'tn-row' }, h('span', { class: 'tn-k' }, 'CURSEUR'), bL, curV, bR, bS),
      strip,
      h('div', { class: 'tn-row' }, h('span', { class: 'tn-k' }, 'DURÉE (PAS)'), gtSeg),
      help, h('div', { class: 'rglass' }));
    press(bL, { tap: () => mv(-1) }); press(bR, { tap: () => mv(1) }); press(bS, { tap: rest });

    // clavier
    const kbd = h('div', { class: 'kbd', role: 'group', 'aria-label': 'Clavier' });
    const W = 1108, HH = 330, ww = W / NW, bw = ww * 0.62, bh = HH * 0.6;
    const keys = [];
    for (let w = 0; w < NW; w++) {
      const e = h('div', { class: 'kw', style: `left:${(w * ww).toFixed(2)}px;width:${(ww - 3).toFixed(2)}px` }, h('i', { class: 'dot' }), h('span', {}, ''));
      kbd.append(e); keys.push({ e, w, black: false, off: 12 * Math.floor(w / 7) + WPC[w % 7], x0: w * ww, x1: (w + 1) * ww });
    }
    for (let w = 0; w < NW - 1; w++) {
      const b = BPC[w % 7]; if (b < 0) continue;
      const x = (w + 1) * ww - bw / 2, e = h('div', { class: 'kb', style: `left:${x.toFixed(2)}px;width:${bw.toFixed(2)}px` }, h('i', { class: 'dot' }));
      kbd.append(e); keys.push({ e, w, black: true, off: 12 * Math.floor(w / 7) + b, x0: x, x1: x + bw });
    }
    kbd.append(h('div', { class: 'kb-felt' }));
    const at = (ev) => {
      const r = kbd.getBoundingClientRect(), x = (ev.clientX - r.left) / UI.scale, y = (ev.clientY - r.top) / UI.scale;
      if (x < 0 || x >= W || y < 0 || y > HH) return null;
      if (y < bh) for (const k of keys) if (k.black && x >= k.x0 && x < k.x1) return { k, vel: 0.3 + 0.7 * clamp(y / bh) };
      for (const k of keys) if (!k.black && x >= k.x0 && x < k.x1) return { k, vel: 0.3 + 0.7 * clamp(y / HH) };
      return null;
    };
    const curKey = new Map();
    kbd.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return; e.preventDefault(); e.stopPropagation();
      try { kbd.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      const a = at(e); if (!a) return;
      curKey.set(e.pointerId, a.k); start(e.pointerId, baseOf(ST.sel) + a.k.off, a.vel);
    });
    kbd.addEventListener('pointermove', (e) => {
      if (!curKey.has(e.pointerId)) return;
      const a = at(e); if (!a || a.k === curKey.get(e.pointerId)) return;
      stop(e.pointerId); curKey.set(e.pointerId, a.k); start(e.pointerId, baseOf(ST.sel) + a.k.off, a.vel);
    });
    const end = (e) => { if (!curKey.has(e.pointerId)) return; curKey.delete(e.pointerId); stop(e.pointerId); };
    kbd.addEventListener('pointerup', end); kbd.addEventListener('pointercancel', end); kbd.addEventListener('lostpointercapture', end);
    kbd.addEventListener('contextmenu', (e) => e.preventDefault());

    // clavier d'ordinateur (positions physiques)
    const CODES = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon'];
    document.addEventListener('keydown', (e) => {
      if (ST.tab !== 'clavier' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code === 'KeyZ') { oct(-1); return; } if (e.code === 'KeyX') { oct(1); return; }
      const k = CODES.indexOf(e.code); if (k < 0) return;
      e.preventDefault(); start('k' + e.code, baseOf(ST.sel) + k, 0.8);
    });
    document.addEventListener('keyup', (e) => { if (KB.act.has('k' + e.code)) stop('k' + e.code); });
    window.addEventListener('blur', () => { for (const pid of [...KB.act.keys()]) stop(pid); curKey.clear(); });

    const mid = h('div', { class: 'kb-mid' }, tBox, rBox);
    const el = h('section', { class: 'scr clav' }, head, mid, h('div', { class: 'kbd-case' }, kbd));
    let lastSig = '';
    return {
      el,
      frame() {
        const i = ST.sel, kv = TB.S.kit.v[i], base = baseOf(i), T = TB.S.pat.t[i], L = Math.max(1, T.len);
        tk.forEach((b, n) => b.setOn(n === i));
        recK.setOn(!!ST.arm[i]); snapK.setOn(!!KB.snap && tonOn());
        octV.textContent = noteName(base) + '–' + noteName(base + 24);
        ton.sync(); { const T0 = TB.tonal.get(), t = 'TONALITÉ · ' + (T0.on ? N()[T0.root] + ' ' + TB.tonal.SCALES[T0.sc].n.toUpperCase() : 'COUPÉE'); if (tTitle.textContent !== t) tTitle.textContent = t; }
        if (KB.step >= L) KB.step = 0;
        curV.textContent = 'PAS ' + (KB.step + 1) + ' / ' + L;
        // touches : gamme, racine, enfoncées
        const pressed = new Set(); for (const a of KB.act.values()) if (a.i === i) pressed.add(a.note);
        const t0 = TB.tonal.get(), sig = [i, base, t0.on, t0.root, t0.sc, KB.snap, [...pressed].join(',')].join('|');
        if (sig !== lastSig) {
          lastSig = sig;
          for (const k of keys) {
            const n = base + k.off, pc = ((n % 12) + 12) % 12, inn = TB.tonal.inKey(n);
            k.e.classList.toggle('on', pressed.has(n));
            k.e.classList.toggle('in', !!t0.on && inn); k.e.classList.toggle('root', !!t0.on && pc === t0.root);
            k.e.classList.toggle('out', !!t0.on && !!KB.snap && !inn);
            if (!k.black) k.e.lastChild.textContent = pc === 0 ? noteName(n) : N()[pc];
          }
        }
        // bande des 16 pas autour du curseur
        const pg = Math.floor(KB.step / 16) * 16, pos = ST.pos[i];
        cells.forEach((c, n) => {
          const k = pg + n, st = T.s[k], inL = k < L;
          const txt = inL && st.on ? (kv.type === 'drum' ? (st.nt ? (st.nt > 0 ? '+' : '') + st.nt : '●') : noteName(TB.tonal.stepNote(i, st.nt || 0))) : '';
          c.lastChild.textContent = txt; c.firstChild.textContent = String(k + 1);
          c.classList.toggle('cur', KB.mode === 1 && k === KB.step); c.classList.toggle('on', inL && !!st.on);
          c.classList.toggle('x', !inL); c.classList.toggle('ph', TB.playing && pos === k);
        });
        help.textContent = KB.mode === 1
          ? (TB.playing ? 'PAS À PAS fonctionne à l’arrêt : arrêtez la lecture (■) pour saisir.' : 'Chaque note jouée remplit le pas sous le curseur, puis le curseur avance. SILENCE = pas vide.')
          : (ST.arm[i] ? (TB.playing ? 'Enregistrement en direct sur T' + (i + 1) + ' : jouez, la durée tenue est gardée.' : 'Piste armée : lancez la lecture ▶ pour enregistrer.') : 'Touchez REC pour armer la piste, puis lancez la lecture ▶.');
      },
      enter() { lastSig = ''; }
    };
  }
  return { build, tonalPop, tonalPanel };
})();
