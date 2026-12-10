/* TAMBOUR·5 — interface : MIDI (entrées, routage polyphonique, MIDI learn, profil SMC-Mixer)
 *
 * L'interface ouvre elle-même l'accès MIDI : elle n'appelle pas TB.midi.enable(), pour qu'un message ne soit jamais traité deux fois.
 * Ordre de traitement d'un message :
 *   1. horloge et messages système (0xF8…) : jamais journalisés un par un ; start/stop suivis si l'option est cochée
 *   2. apprentissage en cours : le message est capturé et n'est pas joué
 *   3. affectations apprises (elles passent avant tout le reste, y compris le profil SMC)
 *   4. profil SMC-Mixer (Mackie) si l'entrée est un SMC
 *   5. jeu : notes, sustain, pitch bend, molette, panique
 *
 * Notes tenues : chaque note jouée est notée avec sa piste (entrée + canal + numéro → piste, note).
 * Le note-off va toujours à la piste qui a reçu le note-on, même si la piste choisie a changé entre-temps.
 * Sustain, pitch bend et molette sont suivis par source ; changer de piste remet l'ancienne piste à zéro et reporte l'état sur la nouvelle.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const MIDI = (() => {
  'use strict';
  const NOTEMAP = { 35: 0, 36: 0, 41: 1, 43: 1, 45: 1, 47: 1, 48: 1, 50: 1, 37: 2, 38: 2, 39: 2, 40: 2, 42: 3, 44: 3, 46: 3, 49: 3, 51: 3, 52: 4, 53: 5, 54: 6, 55: 7 };
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const M = {
    acc: null, ok: false, status: navigator.requestMIDIAccess ? 'MIDI inactif · touchez ACTIVER' : 'Web MIDI indisponible sur ce navigateur (Safari, iPad, iPhone). Tout reste jouable au doigt.',
    ins: [], outs: [], maps: [], learn: null, tail: null, mon: [], monRev: 0, clock: 0, act: {}, smcSeen: false
  };
  const owner = new Map();        // 'entrée:canal:note' → { i, n }
  const src = new Map();          // 'entrée:canal' → { sus, susT:Set, pb, mw, pbT:Set, mwT:Set }
  const SMC = { fader: [], vpot: [], leds: new Map() };
  for (let n = 0; n < 8; n++) { SMC.fader.push({ type: 'pb', mode: 'abs', min: 0, max: 1, pickup: true }); SMC.vpot.push({ type: 'cc', mode: 'rel1', min: 0, max: 1, acc: 0 }); }

  // ---------- accès aux ports ----------
  async function enable() {
    if (!navigator.requestMIDIAccess) { M.status = 'Web MIDI indisponible sur ce navigateur (Safari, iPad, iPhone). Tout reste jouable au doigt.'; CTRL.emit('midi'); return false; }
    if (M.acc) { bind(); return true; }
    try { M.acc = await navigator.requestMIDIAccess({ sysex: false }); }
    catch (e) { M.status = 'Accès MIDI refusé (' + (e && e.name || e) + ')'; CTRL.emit('midi'); return false; }
    M.acc.onstatechange = () => bind();
    M.ok = true; bind(); return true;
  }
  function keyed(list) {
    const seen = {}; return list.map((p) => { const n = p.name || 'MIDI'; seen[n] = (seen[n] || 0) + 1; return { port: p, key: seen[n] > 1 ? n + ' #' + seen[n] : n, name: n }; });
  }
  function isSmcName(name) { const o = ST.smcNames && ST.smcNames[name]; return o != null ? !!o : /smc/i.test(name); }
  function bind() {
    if (!M.acc) return;
    const ins = [], outs = [];
    M.acc.inputs.forEach((p) => { if (p.state !== 'disconnected') ins.push(p); });
    M.acc.outputs.forEach((p) => { if (p.state !== 'disconnected') outs.push(p); });
    M.ins = keyed(ins); M.outs = keyed(outs);
    for (const x of M.ins) { const pk = x.key, smc = () => isSmcName(x.name); x.smc = smc(); x.port.onmidimessage = (e) => onMsg(e.data, pk, smc()); }
    const had = M.smcSeen; M.smcSeen = M.ins.some((x) => x.smc);
    if (ST.autoSmc && had !== M.smcSeen) { ST.smc = M.smcSeen ? 'branche' : 'ecran'; CTRL.emit('state', 'smc'); }
    M.status = 'MIDI actif · ' + (M.ins.length ? M.ins.length + ' entrée' + (M.ins.length > 1 ? 's' : '') : 'aucune entrée branchée');
    // les notes des ports débranchés sont relâchées
    for (const [k, o] of owner) if (!M.ins.some((x) => k.startsWith(x.key + ':'))) { TB.noteOff(o.i, o.n); owner.delete(k); }
    SMC.leds.clear(); syncLeds(); CTRL.emit('midi');
  }

  // ---------- routage (comme le moteur) ----------
  function route(ch, note) {
    const Mi = TB.S.midi;
    if (ch === Mi.drumCh && NOTEMAP[note] != null) return { i: NOTEMAP[note], gm: 1 };
    if (Mi.mode === 1 && ch >= 1 && ch <= 8) return { i: ch - 1 };
    return { i: Mi.target };
  }
  function state(k) { let s = src.get(k); if (!s) { s = { sus: 0, susT: new Set(), pb: 0, mw: 0, pbT: new Set(), mwT: new Set() }; src.set(k, s); } return s; }

  // ---------- réception ----------
  function onMsg(data, pk, isSmc) {
    const s = data[0];
    if (s >= 0xF8) {
      if (s === 0xF8) M.clock++;
      else if (ST.clockIn && (s === 0xFA || s === 0xFB)) { if (!TB.playing) CTRL.fire('play'); }
      else if (ST.clockIn && s === 0xFC) { if (TB.playing) CTRL.fire('stop'); }
      return;
    }
    if (s >= 0xF0 || data.length < 2) return;
    const st = s & 0xF0, ch = (s & 15) + 1, d1 = data[1] | 0, d2 = data.length > 2 ? data[2] | 0 : 0;
    let ev = null;
    if (st === 0x90 && d2 > 0) ev = { type: 'note', on: true, num: d1, val: d2 / 127, raw: d2 };
    else if (st === 0x80 || st === 0x90) ev = { type: 'note', on: false, num: d1, val: 0, raw: 0 };
    else if (st === 0xB0) ev = { type: 'cc', num: d1, val: d2 / 127, raw: d2 };
    else if (st === 0xE0) { const r = (d2 << 7) | d1; ev = { type: 'pb', num: 0, val: r / 16383, raw: r }; }
    log(pk, ch, st, d1, d2);
    if (!ev) return;
    ev.pk = pk; ev.ch = ch; ev.smc = isSmc;
    M.act[pk] = performance.now();
    if (TB.ctx && TB.ctx.state !== 'running') TB.ctx.resume().catch(() => {});
    // 2. apprentissage
    if (M.tail && sameSig(M.tail.map, ev) && performance.now() < M.tail.until) { M.tail.vals.push(ev.raw); return; }
    if (M.learn) { if (capture(ev)) return; }
    // 3. affectations apprises
    const m = findMap(ev);
    if (m) { apply(m, ev, m.target); return; }
    // 4. profil SMC
    if (isSmc && ST.smcProfile && smc(ev)) return;
    // 5. jeu
    perform(ev);
  }

  function perform(ev) {
    const sk = ev.pk + ':' + ev.ch;
    if (ev.type === 'note') {
      const k = sk + ':' + ev.num;
      if (ev.on) {
        const prev = owner.get(k); if (prev) { owner.delete(k); TB.noteOff(prev.i, prev.n); }
        if (!TB.ctx) return;
        const r = route(ev.ch, ev.num), vel = Math.pow(ev.val, TB.S.midi.vcurve || 1);
        if (TB.KIND[r.i] === 'drum') { TB.hit(r.i, vel, r.gm ? 0 : ev.num - 60); CTRL.record(r.i, r.gm ? null : ev.num, vel); return; }
        const n = r.gm ? TB.S.kit.v[r.i].root : ev.num;
        TB.noteOn(r.i, n, vel); owner.set(k, { i: r.i, n, rec: CTRL.record(r.i, r.gm ? null : n, vel) });
      } else {
        const o = owner.get(k); if (o) { owner.delete(k); TB.noteOff(o.i, o.n); if (o.rec) CTRL.recordEnd(o.rec); }
      }
      return;
    }
    const s = state(sk), i = route(ev.ch, -1).i;
    if (ev.type === 'pb') {
      s.pb = ev.raw / 8192 - 1; if (Math.abs(s.pb) < 0.002) s.pb = 0;
      TB.ctl(i, 'pb', s.pb * (TB.S.midi.pbr || 2)); if (s.pb) s.pbT.add(i); else s.pbT.delete(i);
      return;
    }
    if (ev.type !== 'cc') return;
    if (ev.num === 1) { s.mw = ev.val; TB.ctl(i, 'mw', s.mw); if (s.mw) s.mwT.add(i); return; }
    if (ev.num === 64) {
      const on = ev.raw >= 64;
      if (on && !s.sus) { s.susT.add(i); TB.ctl(i, 'sus', 1); }
      else if (!on && s.sus) { for (const t of s.susT) TB.ctl(t, 'sus', 0); s.susT.clear(); }
      s.sus = on ? 1 : 0; return;
    }
    if (ev.num === 120 || ev.num === 123) { releaseSource(sk); TB.allOff(); return; }
  }
  function releaseSource(sk) {
    for (const [k, o] of owner) if (k.startsWith(sk + ':')) { TB.noteOff(o.i, o.n); owner.delete(k); }
    const s = src.get(sk); if (s) { for (const t of s.susT) TB.ctl(t, 'sus', 0); s.susT.clear(); s.sus = 0; }
  }
  // changement de piste en mode OMNI : les notes tenues restent à leur piste, l'état des contrôles suit la nouvelle piste
  function retarget(old, nw) {
    const pbr = TB.S.midi.pbr || 2;
    for (const s of src.values()) {
      if (s.sus) { TB.ctl(nw, 'sus', 1); s.susT.add(nw); }
      if (s.pb) { for (const t of s.pbT) TB.ctl(t, 'pb', 0); s.pbT.clear(); TB.ctl(nw, 'pb', s.pb * pbr); s.pbT.add(nw); }
      if (s.mw) { for (const t of s.mwT) TB.ctl(t, 'mw', 0); s.mwT.clear(); TB.ctl(nw, 'mw', s.mw); s.mwT.add(nw); }
    }
  }
  function panic() {
    for (const o of owner.values()) TB.noteOff(o.i, o.n);
    owner.clear();
    for (const s of src.values()) { s.sus = 0; s.susT.clear(); s.pb = 0; s.pbT.clear(); s.mw = 0; s.mwT.clear(); }
    for (let i = 4; i < 8; i++) { TB.ctl(i, 'sus', 0); TB.ctl(i, 'pb', 0); TB.ctl(i, 'mw', 0); }
    TB.allOff();
  }

  // ---------- affectations (MIDI learn) ----------
  const sameSig = (m, ev) => m.type === ev.type && m.num === ev.num && (m.ch === 0 || m.ch === ev.ch) && (m.port === '*' || m.port === ev.pk);
  function findMap(ev) { for (const m of M.maps) if (sameSig(m, ev)) return m; return null; }
  function concrete(target, ch) {
    if (target.indexOf(':ch') < 0) return target;
    return target.replace(/:ch(?=$|:)/, ':' + route(ch, -1).i);
  }
  function keyOf(id) {
    const r = CTRL.resolve(id); if (!r) return '';
    if (r.kind === 'p') return 'p:' + r.i + ':' + r.key;
    if (r.kind === 'fx') return 'fx:' + r.path;
    if (r.kind === 'g') return r.key;
    return id;
  }
  function apply(m, ev, target) {
    const tgt = concrete(target, ev.ch);
    if (CTRL.isAction(tgt)) {
      if (ev.type === 'note') { CTRL.fire(tgt, ev.on); return; }
      const on = ev.val >= 0.5;
      if (on && !m.st) CTRL.fire(tgt, true); else if (!on && m.st) CTRL.fire(tgt, false);
      m.st = on; return;
    }
    const meta = CTRL.meta(tgt); if (!meta) return;
    const lo = m.min == null ? 0 : m.min, hi = m.max == null ? 1 : m.max;
    if (ev.type === 'note') {
      if (m.mode === 'momentary') CTRL.set01(tgt, ev.on ? hi : lo, 'midi');
      else if (ev.on) CTRL.set01(tgt, Math.abs(CTRL.get01(tgt) - hi) < 0.01 ? lo : hi, 'midi');
      return;
    }
    if (m.mode === 'rel1' || m.mode === 'rel2') {
      const r = ev.raw, d = m.mode === 'rel1' ? (r < 64 ? r : -(r - 64)) : (r < 64 ? r : r - 128);
      if (!d) return;
      const a = Math.min(lo, hi), b = Math.max(lo, hi), steps = meta.type === 'enum' || meta.type === 'int' ? PARAMS.count(meta) : 0;
      if (steps && steps <= 32) {
        m.acc = (m.acc || 0) + d; const need = 3;
        if (Math.abs(m.acc) < need) return;
        const dir = Math.sign(m.acc); m.acc = 0;
        CTRL.set01(tgt, clamp(CTRL.get01(tgt) + dir / (steps - 1), a, b), 'midi'); return;
      }
      const speed = Math.abs(d) > 1 ? Math.abs(d) * 1.6 : 1;
      CTRL.set01(tgt, clamp(CTRL.get01(tgt) + Math.sign(d) * speed * (b - a) / 200, a, b), 'midi'); return;
    }
    const x = lo + ev.val * (hi - lo);
    if (m.pickup && !caught(m, tgt, x)) return;
    CTRL.set01(tgt, x, 'midi');
  }
  // reprise douce : la valeur ne bouge qu'une fois que le contrôle physique a rejoint (ou croisé) la valeur actuelle
  function caught(m, tgt, x) {
    const k = keyOf(tgt);
    if (m.ck !== k) { m.ck = k; m.caught = false; m.prev = null; }
    if (!m.caught) {
      const cur = CTRL.get01(tgt);
      if (Math.abs(x - cur) < 0.04 || (m.prev != null && (m.prev - cur) * (x - cur) <= 0)) m.caught = true;
      m.prev = x; m.ghost = x;
      if (!m.caught) { CTRL.emit('ghost', tgt); return false; }
    }
    m.prev = x; return true;
  }
  function uncatch(r) {
    const k = r.kind === 'p' ? 'p:' + r.i + ':' + r.key : r.kind === 'fx' ? 'fx:' + r.path : r.key;
    for (const m of M.maps) if (m.ck === k) m.caught = false;
    for (const m of SMC.fader) if (m.ck === k) m.caught = false;
  }
  function ghost(id) {
    const k = keyOf(id);
    for (const m of SMC.fader) if (m.ck === k && !m.caught && m.prev != null) return m.prev;
    for (const m of M.maps) if (m.ck === k && !m.caught && m.prev != null) return m.prev;
    return null;
  }
  function learnStart(target) {
    M.tail = null; M.learn = { target, t0: performance.now() };
    if (!M.ok) enable();
    CTRL.emit('learn');
  }
  function learnCancel() { M.learn = null; CTRL.emit('learn'); }
  function capture(ev) {
    if (ev.type === 'note' && !ev.on) return false;
    if (ev.type === 'cc' && ev.num >= 120) return false;
    if (ev.type === 'pb' && Math.abs(ev.raw - 8192) < 300 && !ev.smc) return false; // un pitch bend au repos n'est pas un geste
    const target = M.learn.target;
    const act = CTRL.isAction(target);
    let m = M.maps.find((x) => x.port === ev.pk && x.type === ev.type && x.ch === ev.ch && x.num === ev.num);
    if (!m) { m = { port: ev.pk, type: ev.type, ch: ev.ch, num: ev.num }; M.maps.push(m); }
    Object.assign(m, { target, min: 0, max: 1, mode: ev.type === 'note' ? (act || /^trig/.test(target) ? 'momentary' : 'toggle') : 'abs', pickup: ev.type !== 'note' && !act, caught: false, ck: null, prev: null, st: false, builtin: false });
    M.learn = null;
    if (ev.type === 'cc') { M.tail = { map: m, vals: [ev.raw], until: performance.now() + 700 }; setTimeout(() => finishLearn(m), 720); }
    CTRL.emit('learn', target); CTRL.saveSoon();
    return true;
  }
  // un codeur sans fin envoie toujours les mêmes petites valeurs (1, 65, 127…) : il passe en mode relatif
  function finishLearn(m) {
    const t = M.tail; if (!t || t.map !== m) return; M.tail = null;
    if (m.type !== 'cc') return;
    const v = t.vals, uniq = [...new Set(v)];
    const relLike = v.length >= 3 && uniq.length <= 3 && uniq.every((x) => (x >= 1 && x <= 7) || (x >= 57 && x <= 71) || x >= 121);
    if (relLike) { m.mode = uniq.some((x) => x >= 121) ? 'rel2' : 'rel1'; m.pickup = false; }
    CTRL.emit('learn', m.target); CTRL.saveSoon();
  }
  function forget(target) {
    const k = keyOf(target), before = M.maps.length;
    M.maps = M.maps.filter((m) => !(m.target === target || (!/:sel|slot|:ch/.test(m.target) && keyOf(m.target) === k)));
    if (M.maps.length !== before) { CTRL.emit('learn'); CTRL.saveSoon(); }
  }
  function mapsFor(target) { const k = keyOf(target); return M.maps.filter((m) => m.target === target || (!/:sel|slot|:ch/.test(m.target) && keyOf(m.target) === k)); }
  function sigText(m) {
    const t = m.type === 'cc' ? 'CC ' + m.num : m.type === 'note' ? 'NOTE ' + m.num : 'PITCH BEND';
    return t + ' · ' + (m.ch ? 'CANAL ' + m.ch : 'TOUS CANAUX') + ' · ' + (m.port === '*' ? 'TOUTES ENTRÉES' : m.port);
  }
  function defaults() {
    return [
      { port: '*', type: 'cc', ch: 0, num: 7, target: 'lvl:ch', min: 0, max: 1, mode: 'abs', pickup: false, builtin: true },
      { port: '*', type: 'cc', ch: 0, num: 74, target: 'cut:ch', min: 0, max: 1, mode: 'abs', pickup: false, builtin: true },
      { port: '*', type: 'cc', ch: 0, num: 71, target: 'res:ch', min: 0, max: 1, mode: 'abs', pickup: false, builtin: true }];
  }
  M.maps = defaults();
  const exportMaps = () => M.maps.map((m) => ({ port: m.port, type: m.type, ch: m.ch, num: m.num, target: m.target, min: m.min, max: m.max, mode: m.mode, pickup: !!m.pickup, builtin: !!m.builtin }));
  function importMaps(a) { if (!Array.isArray(a)) return; M.maps = a.filter((m) => m && m.type && m.target).map((m) => Object.assign({}, m)); CTRL.emit('learn'); }

  // ---------- profil SMC-Mixer (protocole Mackie Control) ----------
  // faders : pitch bend canaux 1–8 · V-pots : CC 16–23 relatifs · REC 0–7 · SOLO 8–15 · MUTE 16–23 · SELECT 24–31 · V-pot poussé 32–39
  // BANK ◀▶ 46/47 → page d'édition · CHANNEL ◀▶ 48/49 → piste · « » 91/92 → page du séquenceur · STOP 93 · PLAY 94 · REC 95 · molette CC 60 → tempo
  function smc(ev) {
    const br = ST.smc === 'branche', swap = ST.smcSwap;
    if (ev.type === 'pb') {
      const n = ev.ch - 1; if (n < 0 || n > 7) return false;
      apply(SMC.fader[n], ev, br && swap ? 'send:' + n : 'lvl:' + n); return true;
    }
    if (ev.type === 'cc') {
      if (ev.num >= 16 && ev.num <= 23) { const n = ev.num - 16; apply(SMC.vpot[n], ev, br ? 'slot:' + n : 'cut:' + n); return true; }
      if (ev.num === 60) { const d = ev.raw < 64 ? ev.raw : -(ev.raw - 64); CTRL.setValue('bpm', Math.round(TB.S.bpm + d)); return true; }
      return false;
    }
    if (ev.type !== 'note') return false;
    const n = ev.num;
    if (n >= 104 && n <= 112) return true; // capteurs tactiles des faders
    // certains SMC allument eux-mêmes le voyant d'un bouton à l'appui (ou au relâché) : on réimpose l'état réel juste après
    reassert(n);
    if (!ev.on) return n <= 39 || (n >= 46 && n <= 49) || (n >= 91 && n <= 95);
    if (n <= 7) CTRL.fire('arm:' + n);
    else if (n <= 15) CTRL.fire('solo:' + (n - 8));
    else if (n <= 23) CTRL.fire('mute:' + (n - 16));
    else if (n <= 31) { CTRL.fire('sel:' + (n - 24)); if (ST.tab === 'reglages') ST.tab = 'pistes'; }
    else if (n <= 39) CTRL.reset(br ? 'slot:' + (n - 32) : 'cut:' + (n - 32));
    else if (n === 46) CTRL.fire('page:-1');
    else if (n === 47) CTRL.fire('page:+1');
    else if (n === 48) CTRL.fire('sel:-1');
    else if (n === 49) CTRL.fire('sel:+1');
    else if (n === 91 || n === 92) CTRL.fire('seqpage:' + (n === 91 ? '-1' : '+1'));
    else if (n === 93) CTRL.fire('stop');
    else if (n === 94) CTRL.fire('play');
    else if (n === 95) CTRL.fire('rec');
    else return false;
    return true;
  }
  // voyants du SMC (note-on vers la sortie du même nom ; 127 = allumé, 0 = éteint)
  // Appelé à chaque image : seul ce qui a changé est envoyé. Tout est renvoyé toutes les 3 s (SMC rebranché, voyant allumé par l'appareil lui-même).
  // Un bouton que TAMBOUR·5 ne gère pas est éteint après son relâché (sinon un SMC à voyants « locaux » le laisse allumé).
  const smcOuts = () => M.outs.filter((o) => isSmcName(o.name));
  const sendLed = (outs, note, v) => { for (const o of outs) try { o.port.send([0x90, note, v]); } catch (e) { /* sortie fermée */ } };
  let ledT = 0;
  function ledWant() {
    const want = new Map();
    for (let n = 0; n < 8; n++) { want.set(n, ST.arm[n]); want.set(8 + n, ST.solo[n]); want.set(16 + n, ST.userMute[n]); want.set(24 + n, ST.sel === n); want.set(32 + n, 0); }
    want.set(94, TB.playing); want.set(93, !TB.playing); want.set(95, ST.arm[ST.sel]); want.set(91, 0); want.set(92, 0);
    for (const n of [46, 47, 48, 49]) want.set(n, 0);
    return want;
  }
  function syncLeds() {
    if (!M.acc) return;
    const outs = smcOuts(); if (!outs.length) return;
    if (!ST.smcProfile) { if (SMC.leds.size) ledsOff(); return; }
    const now = performance.now(); if (now - ledT > 3000) { ledT = now; SMC.leds.clear(); }
    for (const [note, on] of ledWant()) {
      const v = on ? 127 : 0; if (SMC.leds.get(note) === v) continue; SMC.leds.set(note, v); sendLed(outs, note, v);
    }
    // couronnes des V-pots (CC 48–55, mode « point ») : position du réglage tenu par chaque V-pot
    const br = ST.smc === 'branche';
    for (let n = 0; n < 8; n++) {
      const id = br ? 'slot:' + n : 'cut:' + n, ok = !!CTRL.meta(id), v = ok ? 1 + Math.round(CTRL.get01(id) * 10) : 0, k = 'r' + n;
      if (SMC.leds.get(k) === v) continue; SMC.leds.set(k, v);
      for (const o of outs) try { o.port.send([0xB0, 48 + n, v]); } catch (e) { /* sortie fermée */ }
    }
  }
  function reassert(n) {
    SMC.leds.delete(n);
    setTimeout(() => {
      const outs = smcOuts(); if (!outs.length || !ST.smcProfile) return;
      const w = ledWant(); if (w.has(n)) { const v = w.get(n) ? 127 : 0; SMC.leds.set(n, v); sendLed(outs, n, v); } else if (n < 104 || n > 112) sendLed(outs, n, 0);
    }, 25);
  }
  function ledsOff() {
    const outs = smcOuts();
    for (let n = 0; n < 128; n++) if (n < 104 || n > 112) sendLed(outs, n, 0);
    for (const o of outs) for (let n = 0; n < 8; n++) try { o.port.send([0xB0, 48 + n, 0]); } catch (e) { /* sortie fermée */ }
    SMC.leds.clear();
  }

  // ---------- moniteur ----------
  const NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function log(pk, ch, st, d1, d2) {
    let t;
    switch (st) {
      case 0x90: t = d2 ? 'NOTE ON  ' + NN[d1 % 12] + (Math.floor(d1 / 12) - 1) + ' (' + d1 + ') VÉL ' + d2 : 'NOTE OFF ' + d1; break;
      case 0x80: t = 'NOTE OFF ' + d1; break;
      case 0xB0: t = 'CC ' + d1 + ' = ' + d2; break;
      case 0xE0: t = 'PITCH BEND ' + (((d2 << 7) | d1) - 8192); break;
      case 0xC0: t = 'PROGRAMME ' + d1; break;
      case 0xD0: t = 'AFTERTOUCH ' + d1; break;
      case 0xA0: t = 'AFTERTOUCH NOTE ' + d1 + ' = ' + d2; break;
      default: t = st.toString(16);
    }
    M.mon.push({ pk, ch, t }); if (M.mon.length > 80) M.mon.splice(0, M.mon.length - 80); M.monRev++;
  }
  const active = (pk) => performance.now() - (M.act[pk] || -1e9) < 160;

  return {
    get status() { return M.status; }, get ok() { return M.ok; }, get ins() { return M.ins; }, get outs() { return M.outs; }, get maps() { return M.maps; },
    get learning() { return M.learn; }, get mon() { return M.mon; }, get monRev() { return M.monRev; }, get clock() { return M.clock; }, get smcSeen() { return M.smcSeen; },
    enable, bind, route, retarget, panic, learnStart, learnCancel, forget, mapsFor, sigText, uncatch, ghost, keyOf, syncLeds, ledsOff, active,
    exportMaps, importMaps, resetMaps() { M.maps = defaults(); CTRL.emit('learn'); CTRL.saveSoon(); },
    removeMap(m) { M.maps = M.maps.filter((x) => x !== m); CTRL.emit('learn'); CTRL.saveSoon(); },
    isSmcName, setSmcName(name, on) { ST.smcNames = Object.assign({}, ST.smcNames, { [name]: on }); bind(); CTRL.saveSoon(); },
    test: { onMsg, owner, src } // pour les essais automatiques
  };
})();
