/* TAMBOUR·5 — interface : état de l'interface et cibles réglables
 * Tout ce qui se règle (au doigt, au MIDI, au SMC-Mixer) passe par CTRL, avec un identifiant de cible :
 *   p:<piste|sel>:<réglage>   un réglage d'une piste (sel = piste sélectionnée)
 *   lvl:<piste|sel>  cut:<…>  send:<…>  res:<…>   niveau, filtre, envoi, résonance (batterie ou synthé)
 *   slot:<0..7>      le n-ième réglage de la page affichée de la piste sélectionnée
 *   fx:<chemin>      effets (bbd.time, rev.size, mst.vol…)   bpm  shuf  grv   réglages généraux
 *   actions : play stop playstop rec undo redo  mute:<p> solo:<p> arm:<p> sel:<p|+1|-1> trig:<p>
 *             rstyle:<p> rfull:<p> rpat:<p> preset:<p>:<+1|-1> page:<+1|-1> seqpage:<0..3|+1|-1> fxmode reset:<cible>
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const ST = {
  tab: 'pistes', sel: 5, smc: 'ecran', page: 0, fxMode: false, seqPage: 0,
  userMute: [0, 0, 0, 0, 0, 0, 0, 0], solo: [0, 0, 0, 0, 0, 0, 0, 0], arm: [0, 0, 0, 0, 0, 0, 0, 0],
  styles: [], chars: [], smcNames: {}, light: false, autoSmc: true, smcProfile: true, smcSwap: false, clockIn: false,
  pos: [-1, -1, -1, -1, -1, -1, -1, -1], flash: [0, 0, 0, 0, 0, 0, 0, 0], regSection: 'midi',
  listeners: [], dirty: false
};
const CTRL = (() => {
  'use strict';
  let DEF = null;
  const DIVS = [1, 2, 4, 4 / 3, 3 / 2], MULS = [1, 2, 3, 4, 8];
  const G = {
    bpm: { type: 'lin', min: 40, max: 240, lbl: 'TEMPO', fmt: (x) => Math.round(x) + ' BPM' },
    shuf: { type: 'lin', min: 0, max: 1, lbl: 'SHUFFLE', fmt: (x) => Math.round(x * 100) + ' %' },
    grv: { type: 'lin', min: 0, max: 1, lbl: 'GROOVE', fmt: (x) => Math.round(x * 100) + ' %' }
  };
  const emit = (what, id) => { for (const f of ST.listeners) try { f(what, id); } catch (e) { console.error(e); } };
  const track = (a) => (a === 'sel' || a == null ? ST.sel : +a);
  function resolve(id) {
    if (!id) return null;
    const a = String(id).split(':');
    switch (a[0]) {
      case 'p': return { kind: 'p', i: track(a[1]), key: a.slice(2).join(':') };
      case 'lvl': case 'cut': case 'send': case 'res': {
        const i = track(a[1]), drum = TB.KIND[i] === 'drum';
        const key = { lvl: drum ? 'level' : 'mix.level', cut: drum ? 'cutoff' : 'cut', send: drum ? 'send' : 'mix.send', res: drum ? null : 'res' }[a[0]];
        return key ? { kind: 'p', i, key } : null;
      }
      case 'slot': {
        if (ST.fxMode) { const pg = PARAMS.FXPAGES[Math.min(ST.page, PARAMS.FXPAGES.length - 1)], k = pg.k[+a[1]]; return k ? { kind: 'fx', path: k } : null; }
        const pgs = PARAMS.pages(ST.sel), pg = pgs[Math.min(ST.page, pgs.length - 1)], key = pg.k[+a[1]];
        return key ? { kind: 'p', i: ST.sel, key } : null;
      }
      case 'fx': return { kind: 'fx', path: a[1] };
      case 'bpm': case 'shuf': case 'grv': return { kind: 'g', key: a[0] };
      default: return { kind: 'act', name: a[0], arg: a[1], arg2: a[2] };
    }
  }
  function meta(r) {
    if (!r) return null;
    if (r.kind === 'p') return PARAMS.meta(r.i, r.key);
    if (r.kind === 'fx') return PARAMS.fxMeta(r.path);
    if (r.kind === 'g') return G[r.key];
    return null;
  }
  function getV(r) {
    if (r.kind === 'p') return TB.getParam(r.i, r.key);
    if (r.kind === 'fx') { const [x, y] = r.path.split('.'); return TB.S.kit[x][y]; }
    if (r.key === 'bpm') return TB.S.bpm;
    if (r.key === 'shuf') return TB.S.pat.shuf;
    if (r.key === 'grv') return TB.S.pat.grv;
  }
  function setV(r, v) {
    if (r.kind === 'p') {
      TB.setParam(r.i, r.key, v);
      if (r.key === 'algo') { const kv = TB.S.kit.v[r.i]; if (kv.mode >= TB.ALGOS[v].modes.length) TB.setParam(r.i, 'mode', 0); }
      return;
    }
    if (r.kind === 'fx') { TB.setFx(r.path, v); return; }
    if (r.key === 'bpm') TB.setBpm(v); else if (r.key === 'shuf') TB.S.pat.shuf = v; else if (r.key === 'grv') TB.S.pat.grv = v;
  }
  function getPath(o, k) { const ks = k.split('.'); if (ks.length === 2) { const m = ks[0].match(/^op(\d)$/); if (m) return o.ops[+m[1] - 1][ks[1]]; return o[ks[0]][ks[1]]; } return o[k]; }
  function defaultOf(r) {
    if (!DEF) DEF = TB.defaults.kit();
    if (r.kind === 'p') { const kv = DEF.v[r.i]; if (kv.type === 'drum') return r.key in kv ? kv[r.key] : kv.p[r.key]; if (r.key.startsWith('mix.')) return kv.mix[r.key.slice(4)]; if (r.key === 'root') return kv.root; return getPath(kv.p, r.key); }
    if (r.kind === 'fx') { const [x, y] = r.path.split('.'); return DEF[x][y]; }
    return { bpm: 120, shuf: 0, grv: 0 }[r.key];
  }
  // ---- validation des modifications (annuler / rétablir) ----
  let commitT = 0;
  function commitSoon(ms) { clearTimeout(commitT); commitT = setTimeout(() => { TB.commit(); TB.save(); saveSoon(); }, ms == null ? 450 : ms); }
  const api = {
    resolve, meta: (id) => meta(resolve(id)),
    isAction: (id) => { const r = resolve(id); return !!r && r.kind === 'act'; },
    get: (id) => { const r = resolve(id); return r && r.kind !== 'act' ? getV(r) : null; },
    get01(id) { const r = resolve(id), m = meta(r); if (!m) return 0; return PARAMS.to01(m, getV(r)); },
    set01(id, x, src) {
      const r = resolve(id), m = meta(r); if (!m) return;
      const v = PARAMS.from01(m, x); if (v === getV(r)) return;
      setV(r, v);
      if (src !== 'midi' && typeof MIDI !== 'undefined') MIDI.uncatch(r);
      emit('value', id); if (src === 'midi') commitSoon(600);
    },
    setValue(id, v) { const r = resolve(id); if (!r || r.kind === 'act') return; setV(r, v); emit('value', id); commitSoon(); },
    nudge(id, d) { this.set01(id, this.get01(id) + d, 'midi'); },
    text(id) { const r = resolve(id), m = meta(r); return m ? PARAMS.fmt(m, getV(r)) : ''; },
    label(id) {
      const r = resolve(id); if (!r) return '—';
      if (r.kind === 'act') return actLabel(r);
      const m = meta(r); if (!m) return '—';
      return (r.kind === 'p' ? 'T' + (r.i + 1) + ' ' + TB.NAMES[r.i] + ' · ' : '') + m.lbl;
    },
    reset(id) { const r = resolve(id); if (!r || r.kind === 'act') return; let d = defaultOf(r); if (d == null) { const m = meta(r); d = m && m.def; } if (d == null) return; setV(r, d); emit('value', id); commitSoon(); },
    gestureEnd() { commitSoon(80); },
    fire, emit, commitSoon, DIVS, MULS
  };
  function actLabel(r) {
    const t = r.arg != null && !isNaN(+r.arg) ? ' T' + (+r.arg + 1) : '';
    const L = { play: 'LECTURE', stop: 'STOP', playstop: 'LECTURE / STOP', rec: 'ARMER LA PISTE CHOISIE', undo: 'ANNULER', redo: 'RÉTABLIR', mute: 'SOURDINE', solo: 'SOLO',
      arm: 'ENREGISTREMENT', sel: 'SÉLECTION', trig: 'JOUER', rstyle: 'SON DANS LE STYLE', rfull: 'SON ALÉATOIRE', rpat: 'MOTIF ALÉATOIRE', preset: 'PRESET',
      page: 'PAGE D’ÉDITION', seqpage: 'PAGE DU SÉQUENCEUR', fxmode: 'PAGE EFFETS', reset: 'VALEUR PAR DÉFAUT' };
    return (L[r.name] || r.name.toUpperCase()) + t + (r.name === 'preset' || r.name === 'page' ? ' ' + (r.arg2 || r.arg) : '');
  }
  // ---- actions (boutons) ----
  const held = new Map();
  function fire(id, on) {
    const r = resolve(id); if (!r || r.kind !== 'act') return;
    const i = r.arg != null && !isNaN(+r.arg) ? +r.arg : ST.sel;
    if (on === false) { if (r.name === 'trig') release(i); return; }
    switch (r.name) {
      case 'play': TB.play(); break;
      case 'stop': TB.stop(); ST.pos.fill(-1); break;
      case 'playstop': if (TB.playing) { TB.stop(); ST.pos.fill(-1); } else TB.play(); break;
      case 'rec': ST.arm[ST.sel] = ST.arm[ST.sel] ? 0 : 1; break;
      case 'undo': if (TB.undo()) { syncFromPattern(); TB.save(); } break;
      case 'redo': if (TB.redo()) { syncFromPattern(); TB.save(); } break;
      case 'mute': ST.userMute[i] = ST.userMute[i] ? 0 : 1; applyMutes(); commitSoon(); break;
      case 'solo': ST.solo[i] = ST.solo[i] ? 0 : 1; applyMutes(); break;
      case 'arm': ST.arm[i] = ST.arm[i] ? 0 : 1; break;
      case 'sel': { const n = r.arg === '+1' ? (ST.sel + 1) % 8 : r.arg === '-1' ? (ST.sel + 7) % 8 : i; select(n); break; }
      case 'trig': trigger(i); break;
      case 'rstyle': TB.random.style(i, ST.styles[i], ST.chars[i]); audition(i); break;
      case 'rfull': TB.random.full(i, ST.styles[i], ST.chars[i]); audition(i); break;
      case 'rpat': TB.random.pattern(i); break;
      case 'preset': presetStep(i, r.arg2 === '-1' ? -1 : 1); break;
      case 'page': { const n = ST.fxMode ? PARAMS.FXPAGES.length : PARAMS.pages(ST.sel).length; ST.page = (ST.page + (r.arg === '-1' ? -1 : 1) + n) % n; break; }
      case 'seqpage': ST.seqPage = r.arg === '+1' ? (ST.seqPage + 1) % 4 : r.arg === '-1' ? (ST.seqPage + 3) % 4 : Math.max(0, Math.min(3, +r.arg | 0)); ST.follow = false; break;
      case 'fxmode': ST.fxMode = !ST.fxMode; ST.page = 0; break;
      case 'reset': api.reset(id.slice(6)); return;
    }
    emit('state', id); saveSoon();
  }
  function select(n) {
    const old = ST.sel; if (n === old) return;
    ST.sel = n; ST.page = 0; ST.fxMode = false;
    if (TB.S.midi.mode === 0) { TB.S.midi.target = n; if (typeof MIDI !== 'undefined') MIDI.retarget(old, n); }
  }
  function applyMutes() {
    const anySolo = ST.solo.some((x) => x);
    TB.S.pat.t.forEach((T, i) => { T.mute = ST.userMute[i] || (anySolo && !ST.solo[i]) ? 1 : 0; });
  }
  function syncFromPattern() {
    // après annuler / chargement : les sourdines du motif redeviennent les sourdines de l'interface
    ST.solo.fill(0); TB.S.pat.t.forEach((T, i) => { ST.userMute[i] = T.mute ? 1 : 0; });
    emit('all');
  }
  function audition(i) {
    const kv = TB.S.kit.v[i]; if (!TB.ctx) return;
    if (kv.type === 'drum') TB.hit(i, 0.95); else { const n = TB.tonal.stepNote(i, 0); TB.noteOn(i, n, 0.85); setTimeout(() => TB.noteOff(i, n), 650); }
  }
  function trigger(i) {
    const kv = TB.S.kit.v[i]; if (!TB.ctx) return;
    if (kv.type === 'drum') { TB.hit(i, 0.95); record(i, null, 0.95, true); }
    else { if (held.has(i)) TB.noteOff(i, held.get(i)); const n = TB.tonal.stepNote(i, 0); held.set(i, n); TB.noteOn(i, n, 0.85); record(i, null, 0.85, true); }
  }
  function release(i) { if (held.has(i)) { TB.noteOff(i, held.get(i)); held.delete(i); } }
  function presetStep(i, dir) {
    const kv = TB.S.kit.v[i];
    if (kv.type === 'drum') { const n = TB.ALGOS.length, a = (kv.algo + dir + n) % n; TB.setParam(i, 'algo', a); TB.setParam(i, 'mode', 0); TB.commit(); audition(i); return; }
    if (kv.type === 'voix' || kv.type === 'animal') {
      const list = TB.preset.list(kv.type), k = list.indexOf(kv.preset), n = list[(k + dir + list.length) % list.length];
      if (kv.type === 'voix') TB.preset.voix(i, n); else TB.preset.animal(i, n); audition(i); return;
    }
    if (kv.type === 'fm') { TB.setParam(i, 'alg', (((kv.p.alg | 0) + dir) % 8 + 8) % 8); TB.commit(); audition(i); return; }
    TB.setParam(i, 'eng', (((kv.p.eng | 0) + dir) % 4 + 4) % 4); TB.commit(); audition(i);
  }
  api.presetName = (i) => {
    const kv = TB.S.kit.v[i];
    if (kv.type === 'drum') return TB.ALGOS[kv.algo].n.toUpperCase() + ' · ' + (TB.ALGOS[kv.algo].modes[kv.mode] || '').toUpperCase();
    if (kv.type === 'voix' || kv.type === 'animal') return kv.preset || (kv.style ? 'STYLE ' + kv.style.toUpperCase() : (kv.type === 'animal' ? TB.AMODES[kv.p.mode | 0] : 'VOIX LIBRE'));
    if (kv.type === 'fm') return 'FM · ALGO ' + ((kv.p.alg | 0) + 1);
    return ['SUPERSAW', 'CORDES PWM', 'CRISTAL', 'DRONE'][kv.p.eng | 0] + ' · ' + TB.CHORDS_N[kv.p.chord | 0].toUpperCase();
  };
  api.presetStep = presetStep; api.select = select; api.applyMutes = applyMutes; api.syncFromPattern = syncFromPattern; api.audition = audition;
  api.anySolo = () => ST.solo.some((x) => x);
  api.mutedNow = (i) => !!TB.S.pat.t[i].mute;

  // ---- enregistrement en direct dans les pas (pistes armées, pendant la lecture) ----
  const hist = Array.from({ length: 8 }, () => []);
  api.onPos = (e) => { const h = hist[e.v]; h.push({ pos: e.pos, t: e.t }); if (h.length > 6) h.shift(); };
  function record(i, note, vel, fromPad) {
    if (!TB.playing || !ST.arm[i] || !TB.ctx) return;
    const h = hist[i]; if (!h.length) return;
    const now = TB.ctx.currentTime; let best = h[0];
    for (const x of h) if (Math.abs(x.t - now) < Math.abs(best.t - now)) best = x;
    const T = TB.S.pat.t[i], dur = 60 / TB.S.bpm / 4 * DIVS[T.div] / MULS[T.mul], len = Math.max(1, T.len);
    const k = ((best.pos + Math.round((now - best.t) / dur)) % len + len) % len, st = T.s[k], kv = TB.S.kit.v[i];
    st.on = 1; st.acc = vel > 0.86 ? 1 : 0;
    if (note != null) st.nt = Math.max(-24, Math.min(24, kv.type === 'drum' ? note - 60 : note - kv.root));
    if (kv.type !== 'drum') st.gt = 1;
    emit('pattern', i); commitSoon(300);
    return { i, k, t: now, dur, st };
  }
  // fin d'une note enregistrée : sa durée tenue devient la durée du pas (synthés)
  const GTS = [0.25, 0.5, 1, 2, 3, 4, 8, 16];
  function recordEnd(r) {
    if (!r || !TB.ctx || TB.KIND[r.i] === 'drum') return;
    const n = (TB.ctx.currentTime - r.t) / r.dur; let best = 1, bd = 1e9;
    for (const g of GTS) { const d = Math.abs(Math.log(Math.max(0.05, n) / g)); if (d < bd) { bd = d; best = g; } }
    r.st.gt = best; emit('pattern', r.i); commitSoon(300);
  }
  api.record = record; api.recordEnd = recordEnd;

  // ---- sauvegarde de l'interface (le motif et les sons sont sauvés par le moteur) ----
  const KEY = 'tambour5.interface.v1';
  let saveT = 0;
  function saveSoon() { clearTimeout(saveT); saveT = setTimeout(saveUI, 800); }
  function saveUI() {
    try {
      const o = { sel: ST.sel, smc: ST.smc, smcNames: ST.smcNames, styles: ST.styles, chars: ST.chars, light: ST.light, autoSmc: ST.autoSmc, smcProfile: ST.smcProfile, smcSwap: ST.smcSwap,
        clockIn: ST.clockIn, userMute: ST.userMute, maps: typeof MIDI !== 'undefined' ? MIDI.exportMaps() : [] };
      localStorage.setItem(KEY, JSON.stringify(o));
    } catch (e) { /* stockage indisponible : on continue sans */ }
  }
  function loadUI() {
    try {
      const s = localStorage.getItem(KEY); if (!s) return false; const o = JSON.parse(s);
      for (const k of ['sel', 'smc', 'smcNames', 'styles', 'chars', 'light', 'autoSmc', 'smcProfile', 'smcSwap', 'clockIn', 'userMute']) if (o[k] != null) ST[k] = o[k];
      if (o.maps && typeof MIDI !== 'undefined') MIDI.importMaps(o.maps);
      return true;
    } catch (e) { return false; }
  }
  api.saveSoon = saveSoon; api.saveUI = saveUI; api.loadUI = loadUI;
  api.projectJSON = () => JSON.stringify({ format: 'tambour5-projet', version: 1, moteur: JSON.parse(TB.toJSON()),
    interface: { styles: ST.styles, chars: ST.chars, maps: typeof MIDI !== 'undefined' ? MIDI.exportMaps() : [] } }, null, 1);
  api.loadProject = (str) => {
    const j = JSON.parse(str);
    if (j.format === 'tambour5-projet') { TB.load(j.moteur); if (j.interface) { if (j.interface.styles) ST.styles = j.interface.styles; if (j.interface.chars) ST.chars = j.interface.chars; if (j.interface.maps && typeof MIDI !== 'undefined') MIDI.importMaps(j.interface.maps); } }
    else TB.load(j);
    syncFromPattern(); saveUI();
  };
  return api;
})();
