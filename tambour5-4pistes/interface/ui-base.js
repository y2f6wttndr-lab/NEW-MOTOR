/* TAMBOUR·5 — interface : outils communs (éléments, gestes tactiles, menus, MIDI learn, boucle d'affichage, barre du haut)
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const UI = (() => {
  'use strict';
  const IMG = 'interface/img/';
  const COL = ['#C9614F', '#D98A3A', '#D2AE45', '#7FA86A', '#9A82BE', '#5F95BF', '#5FA899', '#C47A9E'];
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  // version en un seul fichier : les images sont dans window.TB_IMAGES (nom → data:)
  const src = (name) => (window.TB_IMAGES && window.TB_IMAGES[name]) || IMG + name;
  const U = { scale: 1, app: null, screens: {}, q: [], dirty: true, kitRev: 0, beat: 0, IMG, COL, clamp, src };

  // ---------- fabrication d'éléments ----------
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'style') e.style.cssText = v; else if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
    return e;
  }
  const img = (name, style, cls) => h('img', { src: src(name), alt: '', draggable: 'false', 'aria-hidden': 'true', class: cls, style });
  // touche dessinée : image rendue 10 px plus grande de chaque côté (ombre et rebord), étiquette par-dessus
  function key(w, hh, off, on, label, opt = {}) {
    const b = h('button', { class: 'key ' + (opt.cls || ''), style: `width:${w}px;height:${hh}px;${opt.style || ''}`, 'aria-label': opt.aria || (typeof label === 'string' ? label : '') });
    const im = img(off + '.png', `left:-10px;top:-10px;width:${w + 20}px;height:${hh + 20}px`);
    const sp = h('span', { class: opt.icon ? 'ico' : '' }, label);
    b.append(im, sp);
    b._on = false;
    b.setOn = (v) => { v = !!v; if (b._on === v) return; b._on = v; if (on) im.src = src((v ? on : off) + '.png'); b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); };
    b.setLabel = (t) => { if (sp.textContent !== t) sp.textContent = t; };
    return b;
  }
  function preload(names) { for (const n of names) { const i = new Image(); i.src = src(n); } }

  // ---------- coordonnées dans l'appareil (1180 × 820) ----------
  function local(el) {
    const r = el.getBoundingClientRect(), a = U.app.getBoundingClientRect(), s = U.scale;
    return { x: (r.left - a.left) / s, y: (r.top - a.top) / s, w: r.width / s, h: r.height / s };
  }
  function fit() {
    const W = window.innerWidth, H = window.innerHeight, s = Math.min(W / 1180, H / 820);
    U.scale = s;
    U.app.style.transform = `translate(${Math.round((W - 1180 * s) / 2)}px, ${Math.round((H - 820 * s) / 2)}px) scale(${s})`;
  }

  // ---------- gestes ----------
  // appui simple : tap (relâché sans bouger), down/up immédiats, appui long → menu (MIDI learn…)
  function press(el, o) {
    let st = null, lt = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      st = { id: e.pointerId, x: e.clientX, y: e.clientY, long: false, moved: false };
      el.classList.add('down');
      if (o.down) o.down(e);
      if (o.long) { clearTimeout(lt); lt = setTimeout(() => { if (st && !st.moved) { st.long = true; el.classList.remove('down'); o.long(e); } }, 520); }
    });
    el.addEventListener('pointermove', (e) => { if (st && e.pointerId === st.id && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10 * U.scale) { st.moved = true; clearTimeout(lt); } });
    const end = (e, cancel) => {
      if (!st || e.pointerId !== st.id) return;
      clearTimeout(lt); el.classList.remove('down');
      const s = st; st = null;
      if (o.up) o.up(e);
      if (!cancel && !s.long && !s.moved && o.tap) o.tap(e);
    };
    el.addEventListener('pointerup', (e) => end(e, false));
    el.addEventListener('pointercancel', (e) => end(e, true));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // réglage continu : glisser (vertical par défaut), 2e doigt ou Maj = réglage fin, double tap = valeur par défaut, appui long = menu
  function drag(el, getId, o = {}) {
    const range = o.range || 160;
    let st = null, lt = 0, lastTap = 0, fingers = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      fingers++;
      if (st) { st.fine = true; return; }
      const id = getId(); if (!id) return;
      st = { pid: e.pointerId, id, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, v0: CTRL.get01(id), acc: 0, moved: false, fine: e.shiftKey };
      el.classList.add('touch');
      clearTimeout(lt);
      lt = setTimeout(() => { if (st && !st.moved) { const s = st; st = null; el.classList.remove('touch'); menu(el, s.id, o.menu); } }, 520);
    });
    el.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.pid) return;
      const s = U.scale, dy = (st.ly - e.clientY) / s, dx = (e.clientX - st.lx) / s;
      st.lx = e.clientX; st.ly = e.clientY;
      if (!st.moved && Math.hypot(e.clientX - st.x0, e.clientY - st.y0) / s > 5) { st.moved = true; clearTimeout(lt); }
      if (!st.moved) return;
      const fine = st.fine || e.shiftKey;
      const d = (o.axis === 'x' ? dx : o.axis === 'y' ? dy : dy + dx * 0.6) / range * (fine ? 0.12 : 1);
      st.acc += d;
      CTRL.set01(st.id, clamp(st.v0 + st.acc), 'ui');
      if (o.onMove) o.onMove();
    });
    const end = (e) => {
      fingers = Math.max(0, fingers - 1);
      if (!st || e.pointerId !== st.pid) return;
      clearTimeout(lt); el.classList.remove('touch');
      const s = st; st = null;
      if (s.moved) { CTRL.gestureEnd(); return; }
      const now = performance.now();
      if (now - lastTap < 330) { lastTap = 0; CTRL.reset(s.id); toast(CTRL.label(s.id) + ' · VALEUR PAR DÉFAUT'); }
      else { lastTap = now; if (o.tap) o.tap(); }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => { const id = getId(); if (!id) return; e.preventDefault(); CTRL.set01(id, clamp(CTRL.get01(id) - Math.sign(e.deltaY) * (e.shiftKey ? 0.005 : 0.02)), 'ui'); CTRL.gestureEnd(); }, { passive: false });
  }

  // ---------- menus (bulles) ----------
  let popEl = null;
  function closePop() { if (popEl) { popEl.remove(); popEl = null; } }
  function pop(anchor, build, o = {}) {
    closePop();
    const p = h('div', { class: 'pop ' + (o.cls || ''), role: 'dialog' });
    build(p);
    U.app.append(p); popEl = p;
    const a = anchor ? local(anchor) : { x: 590, y: 300, w: 0, h: 0 };
    const pw = p.offsetWidth, ph = p.offsetHeight;
    let x = a.x + a.w / 2 - pw / 2, y = a.y + a.h + 8;
    if (y + ph > 810) y = a.y - ph - 8;
    if (y < 8) y = Math.max(8, Math.min(810 - ph, 410 - ph / 2));
    p.style.left = Math.round(clamp(x, 8, 1172 - pw)) + 'px'; p.style.top = Math.round(y) + 'px';
    return p;
  }
  // menu d'un réglage : MIDI learn, oubli, valeur par défaut
  function menu(anchor, id, extra) {
    pop(anchor, (p) => {
      const act = CTRL.isAction(id);
      p.append(h('div', { class: 'pop-t' }, CTRL.label(id)));
      if (!act) p.append(h('div', { class: 'pop-v' }, CTRL.text(id)));
      const maps = MIDI.mapsFor(id);
      for (const m of maps) p.append(h('div', { class: 'pop-m' }, '◂ ' + MIDI.sigText(m)));
      const row = h('div', { class: 'pop-row' });
      row.append(pbtn('APPRENDRE MIDI', () => { closePop(); MIDI.learnStart(id); }));
      if (extra && extra.slot != null) row.append(pbtn('APPRENDRE LA MOLETTE ' + (extra.slot + 1), () => { closePop(); MIDI.learnStart('slot:' + extra.slot); }));
      if (maps.length) row.append(pbtn('OUBLIER MIDI', () => { closePop(); MIDI.forget(id); toast('AFFECTATION MIDI SUPPRIMÉE'); }));
      if (!act) row.append(pbtn('PAR DÉFAUT', () => { CTRL.reset(id); closePop(); }));
      p.append(row);
      if (extra && extra.more) extra.more(p);
    });
  }
  const pbtn = (label, fn, cls) => { const b = h('button', { class: 'pbtn ' + (cls || '') }, label); press(b, { tap: fn }); return b; };
  // rangée de choix (segment) dans une bulle
  function seg(opts, cur, fn) {
    const r = h('div', { class: 'seg' });
    opts.forEach((o, k) => { const v = o.v != null ? o.v : k; const b = h('button', { class: 'sbtn' + (v === cur ? ' on' : '') }, o.n != null ? o.n : o); press(b, { tap: () => { fn(v); [...r.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); } }); r.append(b); });
    return r;
  }
  let toastT = 0;
  function toast(t) {
    const el = document.getElementById('toast'); if (!el) return;
    el.textContent = t; el.classList.add('vis'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('vis'), 1600);
  }

  // ---------- bandeau MIDI learn ----------
  function learnBanner() {
    const b = document.getElementById('learn'); const L = MIDI.learning;
    if (!L) { b.classList.remove('vis'); return; }
    b.classList.add('vis');
    const no = !navigator.requestMIDIAccess;
    b.firstChild.textContent = no ? 'MIDI LEARN IMPOSSIBLE ICI : CE NAVIGATEUR N’A PAS LE MIDI (UTILISEZ CHROME SUR ORDINATEUR)' :
      'MIDI LEARN · ' + CTRL.label(L.target) + ' · BOUGEZ UN BOUTON, UN FADER OU JOUEZ UNE NOTE';
  }

  // ---------- barre du haut ----------
  function topbar() {
    const top = h('header', { class: 'top' });
    const tabs = h('div', { class: 'tabs', role: 'tablist' });
    const T = { seq: key(96, 44, 'tab_seq_off', 'tab_seq_on', 'SÉQUENCEUR'), pistes: key(80, 44, 'tab_8p_off', 'tab_8p_on', '8 PISTES'), clavier: key(80, 44, 'tab_8p_off', 'tab_8p_on', 'CLAVIER'), reglages: key(88, 44, 'tab_reg_off', 'tab_reg_on', 'RÉGLAGES') };
    for (const k in T) { T[k].setAttribute('role', 'tab'); press(T[k], { tap: () => show(k) }); tabs.append(T[k]); }
    const tubes = h('div', { class: 'tubes' }, img('tubes.png', 'display:block;width:200px;height:64px;margin-left:-69px', ''), h('div', { class: 'tube-glow' }), h('div', { class: 'tube-flicker' }));
    const brand = h('div', { class: 'brand tx-paper' }, h('div', { class: 'b1' }, 'TAMBOUR·5'), h('div', { class: 'b2' }, '8 PISTES · MIDI'));
    const s1 = key(80, 44, 'smc_ecr_off', 'smc_ecr_on', 'À L’ÉCRAN'), s2 = key(76, 44, 'smc_br_off', 'smc_br_on', 'BRANCHÉ');
    press(s1, { tap: () => { ST.smc = 'ecran'; CTRL.emit('state', 'smc'); CTRL.saveSoon(); } });
    press(s2, { tap: () => { ST.smc = 'branche'; CTRL.emit('state', 'smc'); CTRL.saveSoon(); } });
    const smcLed = h('i', { class: 'smc-led', title: 'SMC-Mixer détecté' });
    const smc = h('div', { class: 'smc-grp', role: 'group', 'aria-label': 'Mode du SMC-Mixer' }, h('span', { class: 'lbl' }, 'SMC', smcLed), s1, s2);
    const tr = (n, icon, id, aria, cls) => { const b = key(42, 42, n, null, icon, { cls: 'tr ' + (cls || ''), icon: true, aria }); press(b, { tap: () => CTRL.fire(id), long: () => menu(b, id) }); return b; };
    const play = tr('tr_play', '▶', 'playstop', 'Lecture'), stop = tr('tr_stop', '■', 'stop', 'Stop'), rec = tr('tr_rec', '●', 'rec', 'Enregistrer sur la piste choisie', 'rec'), und = tr('tr_loop', '↶', 'undo', 'Annuler');
    const bpmV = h('span', { class: 'v' }, '120'), beat = h('i', { class: 'beat' });
    const bpm = h('div', { class: 'bpm lcd', role: 'slider', 'aria-label': 'Tempo' }, h('span', { class: 'k' }, 'BPM'), bpmV, beat, h('div', { class: 'glare' }));
    drag(bpm, () => 'bpm', { range: 400, axis: 'y' });
    top.append(tabs, tubes, brand, smc, h('div', { class: 'transport' }, play, stop, rec, und, bpm));
    const glow = tubes.children[1];
    let lastB = '';
    U.top = {
      el: top,
      frame(now) {
        for (const k in T) T[k].setOn(ST.tab === k);
        s1.setOn(ST.smc === 'ecran'); s2.setOn(ST.smc === 'branche');
        smcLed.classList.toggle('on', MIDI.smcSeen);
        play.classList.toggle('lit', !!TB.playing); rec.classList.toggle('lit', !!ST.arm[ST.sel]);
        const b = String(Math.round(TB.S.bpm)); if (b !== lastB) { bpmV.textContent = b; lastB = b; }
        beat.classList.toggle('on', TB.playing && now - U.beat < 90);
        const db = TB.ctx ? TB.meter() : -120, g = clamp((db + 42) / 36);
        glow.style.opacity = (0.15 + g * 0.85).toFixed(3);
      }
    };
    return top;
  }
  function show(tab) {
    ST.tab = tab; for (const k in U.screens) U.screens[k].el.classList.toggle('hidden', k !== tab);
    closePop(); if (U.screens[tab] && U.screens[tab].enter) U.screens[tab].enter();
  }

  // ---------- boucle ----------
  function onEngine(e) {
    if (e.type === 'pos') { CTRL.onPos(e); U.q.push(e); }
    else if (e.type === 'hit' || e.type === 'on' || e.type === 'beat') U.q.push(e);
    else if (e.type === 'kit') U.kitRev++;
    if (U.q.length > 4000) U.q.splice(0, U.q.length - 2000);
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (TB.ctx) {
      const ct = TB.ctx.currentTime - (TB.ctx.outputLatency || 0);
      if (U.q.length) {
        const keep = [];
        for (const e of U.q) {
          if (e.t > ct) { keep.push(e); continue; }
          if (e.type === 'pos') ST.pos[e.v] = e.pos;
          else if (e.type === 'beat') U.beat = now;
          else ST.flash[e.v] = now;
        }
        U.q = keep;
      }
    }
    if (!TB.playing && ST.pos[0] !== -1) ST.pos.fill(-1);
    U.top.frame(now);
    const s = U.screens[ST.tab]; if (s) s.frame(now);
    learnBanner();
    U.dirty = false; MIDI.syncLeds();
  }

  // ---------- démarrage ----------
  async function start() {
    const ov = document.getElementById('start');
    ov.querySelector('.st2').textContent = 'DÉMARRAGE DU MOTEUR…';
    try {
      if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch (e) { /* rien */ }
      await TB.init();
      if (TB.ctx.state !== 'running') await TB.ctx.resume().catch(() => {});
    } catch (e) { ov.querySelector('.st2').textContent = 'ERREUR AUDIO : ' + e.message; return; }
    ov.classList.add('gone'); setTimeout(() => ov.remove(), 600);
    if (navigator.requestMIDIAccess && localStorage.getItem('tambour5.midi') !== 'non') MIDI.enable();
  }
  function boot() {
    U.app = document.getElementById('app');
    CTRL.loadUI();
    try { TB.restoreLocal(); } catch (e) { console.warn(e); }
    if (TB.S.midi.mode === 0) TB.S.midi.target = ST.sel;
    CTRL.applyMutes();
    if (ST.light) document.body.classList.add('leger');
    preload(['tab_seq_on.png', 'tab_8p_off.png', 'tab_reg_on.png', 'smc_ecr_off.png', 'smc_br_on.png', 'k_edit_on.png', 'k_mute_on.png', 'k_solo_on.png', 'k_rec_on.png', 'k_sel_on.png',
      'k_small_on.png', 'key_wide_on.png', 'pad_warm.png', 'pad_red.png', 'step_on.png', 'step_acc.png', 'step_dim.png', 'bulb_on.png', 'fader_sel.png']);
    const main = h('main', { class: 'screen' });
    U.app.prepend(topbar(), main);
    U.screens.pistes = PISTES.build(); U.screens.seq = SEQ.build(); U.screens.clavier = KEYS.build(); U.screens.reglages = REG.build();
    for (const k in U.screens) main.append(U.screens[k].el);
    show(['reglages', 'seq', 'clavier'].includes(ST.tab) ? ST.tab : 'pistes');
    fit(); window.addEventListener('resize', fit);
    TB.on(onEngine);
    ST.listeners.push((what) => { U.dirty = true; if (what === 'all') U.kitRev++; });
    // tout geste relance l'audio si le navigateur l'a mis en pause ; un tap hors d'une bulle la ferme
    U.app.addEventListener('pointerdown', (e) => {
      if (TB.ctx && TB.ctx.state !== 'running') TB.ctx.resume().catch(() => {});
      if (popEl && !popEl.contains(e.target)) closePop();
    }, true);
    document.getElementById('learn').addEventListener('pointerdown', (e) => { e.stopPropagation(); MIDI.learnCancel(); });
    document.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape') { closePop(); if (MIDI.learning) MIDI.learnCancel(); }
      else if (e.code === 'Space') { e.preventDefault(); CTRL.fire('playstop'); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); CTRL.fire(e.shiftKey ? 'redo' : 'undo'); }
    });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    window.addEventListener('pagehide', () => { TB.save(); CTRL.saveUI(); try { MIDI.ledsOff(); } catch (e) { /* rien */ } });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { TB.save(); CTRL.saveUI(); } });
    const ov = document.getElementById('start');
    ov.addEventListener('pointerup', start, { once: true });
    requestAnimationFrame(frame);
  }
  return Object.assign(U, { h, img, key, press, drag, pop, closePop, menu, pbtn, seg, toast, local, show, boot });
})();
