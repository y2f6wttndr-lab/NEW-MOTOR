/* TAMBOUR MIXER — logique pure (sans DOM, sans audio)
 *
 * Tout ce qui peut être testé sans navigateur : instruments, notes, clavier,
 * séquenceur, morphing, réglages audio, sauvegarde du motif. app.js ne garde que
 * le DOM et le branchement au moteur.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
(function (G) {
  'use strict';

  const INSTRUMENTS = {
    batterie: { id: 'batterie', nom: 'BATTERIE', court: 'BAT', brique: 'source.batterie', couleur: '#e9b44c', percussion: true, root: 36 },
    voix: { id: 'voix', nom: 'VOIX', court: 'VOX', brique: 'source.synthe', opts: { kind: 'voix' }, couleur: '#ff8fbe', root: 57 },
    fm: { id: 'fm', nom: 'FM', court: 'FM', brique: 'source.synthe', opts: { kind: 'fm' }, couleur: '#6fd3f2', root: 48 },
    bassline: { id: 'bassline', nom: 'BASSLINE', court: 'BLN', brique: 'source.module', opts: { module: 'bassline' }, couleur: '#b98cff', root: 36 },
    animaux: { id: 'animaux', nom: 'ANIMAUX', court: 'ANI', brique: 'source.synthe', opts: { kind: 'animal' }, couleur: '#7cf59a', root: 60 },
    acid: { id: 'acid', nom: '303', court: '303', brique: 'source.module', opts: { module: 'acid' }, couleur: '#ff6b5e', root: 36 },
    nappes: { id: 'nappes', nom: 'NAPPES', court: 'NAP', brique: 'source.synthe', opts: { kind: 'nappe' }, couleur: '#5ac8b4', root: 60 },
    tts: { id: 'tts', nom: 'PAROLE', court: 'TTS', brique: 'source.module', opts: { module: 'tts' }, couleur: '#ffd166', root: 48 },
    sampler: { id: 'sampler', nom: 'SAMPLER', court: 'SMP', brique: 'source.echantillons', couleur: '#dce9ff', root: 36 },
  };
  const ORDRE_INSTRUMENTS = ['batterie', 'voix', 'fm', 'bassline', 'animaux', 'acid', 'nappes', 'tts', 'sampler'];
  const DEFAUT_PISTES = ['batterie', 'voix', 'fm', 'bassline', 'animaux', 'acid', 'nappes', 'sampler'];

  // Text to speech : mêmes réglages que le module tts de TAMBOUR·5 (moteur/modules/module-tts.js).
  const TTS_DEFAUT = {
    phrase: 2, text: '', buzz: 0.8, breath: 0.15, formant_q: 0.6, decay: 0.4, cons: 0.6, dist: 0.15,
    atk: 0.005, dec: 0.3, sus: 1, rel: 0.12, vel: 0.3,
  };
  const TTS_PHRASES = ['TEXTE LIBRE', 'A E I O U', 'BONJOUR', 'MOTEUR', 'SYNTHÉ', 'ROBOT', 'ALERTE', 'TAMBOUR'];
  const TTS_PRESETS = {
    PAROLE: { phrase: 2, buzz: 0.8, breath: 0.15, formant_q: 0.6, decay: 0.4, cons: 0.6, dist: 0.1 },
    ROBOT: { phrase: 5, buzz: 0.95, breath: 0, formant_q: 0.9, decay: 0.25, cons: 0.5, dist: 0.7 },
    'FANTÔME': { phrase: 7, buzz: 0.15, breath: 0.85, formant_q: 0.5, decay: 0.7, cons: 0.8, dist: 0 },
    ALERTE: { phrase: 6, buzz: 0.9, breath: 0.1, formant_q: 0.75, decay: 0.2, cons: 0.7, dist: 0.45 },
  };

  // Sampler : 4 banques de 16 pads. Les réglages se sauvent ; les sons, non (voir LISEZMOI).
  const SAMPLER_BANQUES = ['A', 'B', 'C', 'D'];
  const SMODE = ['ONE-SHOT', 'BOUCLE', 'TENU'];
  function padDefaut(n) {
    return {
      nom: '', start: 0, end: 1, loopStart: 0.25, loopEnd: 0.75,
      racine: 36 + (n | 0), tune: 0, gain: 1, pan: 0, reverse: 0, mode: 0, poly: 1,
      atk: 0.001, rel: 0.05, cut: 1, grp: 0, pp: 0, xf: 0, thru: 0, dk: 0,
      mo: 0, ch: 1, mnote: 36 + (n | 0),
    };
  }
  function samplerDefaut() {
    return { bank: 0, sel: 0, trig: [0, 0, 0, 0], mono: [0, 0, 0, 0], pads: Array.from({ length: 64 }, (_, i) => padDefaut(i)) };
  }

  const TAMPONS = [32, 64, 96, 128, 192, 256, 384, 512];
  const FREQUENCES = [22050, 24000, 32000, 44100, 48000];
  const LATENCES = [
    { id: 'interactive', nom: 'MINIMALE' },
    { id: 'balanced', nom: 'ÉQUILIBRÉE' },
    { id: 'playback', nom: 'LARGE' },
  ];
  const QUALITES = [
    { id: 'basse', nom: 'BASSE (éco)' },
    { id: 'moyenne', nom: 'MOYENNE' },
    { id: 'haute', nom: 'HAUTE' },
  ];

  const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const NOTES_FR = ['DO', 'DO#', 'RÉ', 'RÉ#', 'MI', 'FA', 'FA#', 'SOL', 'SOL#', 'LA', 'LA#', 'SI'];
  const nomNote = (midi, fr) => (fr ? NOTES_FR : NOTES)[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  const frequence = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
  const estNoire = (midi) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
  const msTampon = (tampon, frequence) => (tampon / frequence) * 1000;

  // clavier AZERTY/QWERTY : deux rangées, demi-tons 0→16 (comme un piano)
  const CLAVIER_ORDI = {
    KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7,
    KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16,
    KeyQ: 17, KeyZ: 18, KeyX: 19, KeyC: 20, KeyV: 21, KeyB: 22, KeyN: 23, Comma: 24,
  };

  function clavier(octave, nbOctaves) {
    nbOctaves = nbOctaves || 3;
    const debut = (octave + 1) * 12; // C4 = 60 avec octave 4
    const touches = [];
    for (let i = 0; i < nbOctaves * 12; i++) {
      const midi = debut + i;
      touches.push({ midi, nom: nomNote(midi, true), noire: estNoire(midi), index: i });
    }
    return touches;
  }

  function etape() {
    return { on: 0, note: 60, vel: 0.8, acc: 0 };
  }

  function motifDemo() {
    const pistes = [];
    for (let i = 0; i < 8; i++) pistes.push({ pas: Array.from({ length: 16 }, etape), root: INSTRUMENTS[DEFAUT_PISTES[i]].root });
    const poser = (p, i, note, vel) => { const s = pistes[p].pas[i]; s.on = 1; s.note = note; s.vel = vel == null ? 0.8 : vel; };
    // batterie : une seule piste, plusieurs notes du kit
    [[0, 36, 1], [8, 36, 1], [4, 38, 0.9], [12, 38, 0.9], [2, 42, 0.55], [6, 42, 0.55], [10, 42, 0.55], [14, 42, 0.55], [15, 46, 0.6]].forEach(([i, n, v]) => poser(0, i, n, v));
    // bassline
    [[0, 36, 0.9], [3, 36, 0.7], [6, 43, 0.8], [8, 36, 0.9], [11, 39, 0.7], [14, 43, 0.8]].forEach(([i, n, v]) => poser(3, i, n, v));
    // 303
    [[0, 36, 1], [4, 48, 0.7], [7, 39, 0.8], [10, 36, 0.9], [13, 43, 0.75]].forEach(([i, n, v]) => poser(5, i, n, v));
    // nappes : accord long
    [[0, 60, 0.7], [8, 63, 0.7]].forEach(([i, n, v]) => poser(6, i, n, v));
    // voix / fm / animaux : ponctuations
    [[6, 60, 0.8], [14, 67, 0.7]].forEach(([i, n, v]) => poser(1, i, n, v));
    [[2, 72, 0.6], [10, 75, 0.6]].forEach(([i, n, v]) => poser(2, i, n, v));
    [[9, 72, 0.7]].forEach(([i, n, v]) => poser(4, i, n, v));
    return { bpm: 120, swing: 0.12, longueur: 16, pistes };
  }

  function etatParDefaut() {
    return {
      version: 1,
      bpm: 120,
      swing: 0.12,
      longueur: 16,
      pisteActive: 1,
      octave: 4,
      velocite: 0.85,
      sustain: 0,
      tampon: 128,
      frequence: 48000,
      latence: 'interactive',
      qualite: 'haute',
      maitre: { volume: 0.78, drive: 0.08, compSeuil: -12, compAmt: 0.35 },
      bbd: { time: 0.45, fb: 0.38, tone: 0.5, ret: 0.45, sync: 1 },
      reverb: { size: 0.45, damp: 0.5, pre: 0.15, ret: 0.4 },
      mastering: { pre: 0, m0: 0.5, m1: 0.5, m2: 0.5, m3: 0.5 },
      pfx: { mix: 0.8, att: 0.35, hum: 0.5, sw: 1 },
      dj: { mix: 0.9, att: 0.2, hum: 0.3, sw: 1 },
      pistes: DEFAUT_PISTES.map((id, i) => ({
        instrument: id,
        volume: [0.8, 0.62, 0.68, 0.7, 0.55, 0.65, 0.5, 0.7][i],
        pan: [0, -0.18, 0.12, 0, 0.22, -0.12, 0, 0][i],
        send: [0.05, 0.28, 0.08, 0.12, 0.3, 0.15, 0.4, 0.15][i],
        drive: [0.18, 0.05, 0.12, 0.1, 0.05, 0.18, 0.02, 0][i],
        pfx: 0,
        mute: 0,
        solo: 0,
        root: INSTRUMENTS[id].root,
        tts: Object.assign({}, TTS_DEFAUT, { text: '' }),
      })),
      sampler: samplerDefaut(),
      motif: motifDemo(),
    };
  }

  // remise en ordre d'un état chargé (localStorage, ancien export)
  function normaliserSampler(e) {
    if (!e || typeof e !== 'object') e = {};
    const d = samplerDefaut();
    e.bank = Math.max(0, Math.min(3, e.bank | 0));
    e.sel = Math.max(0, Math.min(15, e.sel | 0));
    e.trig = Array.from({ length: 4 }, (_, b) => Math.max(0, Math.min(3, e.trig && e.trig[b] | 0)));
    e.mono = Array.from({ length: 4 }, (_, b) => (e.mono && e.mono[b] ? 1 : 0));
    e.pads = Array.isArray(e.pads) ? e.pads : [];
    while (e.pads.length < 64) e.pads.push(d.pads[e.pads.length]);
    e.pads.length = 64;
    e.pads.forEach((p, i) => {
      if (!p || typeof p !== 'object') p = e.pads[i] = d.pads[i];
      const q = d.pads[i];
      for (const k in q) if (p[k] == null) p[k] = q[k];
      p.nom = String(p.nom || '');
      p.start = Math.max(0, Math.min(0.999, +p.start || 0));
      p.end = Math.max(p.start + 0.001, Math.min(1, +p.end || 1));
      p.loopStart = Math.max(p.start, Math.min(p.end - 0.001, +p.loopStart || p.start));
      p.loopEnd = Math.max(p.loopStart + 0.001, Math.min(p.end, +p.loopEnd || p.end));
      p.racine = Math.max(0, Math.min(127, +p.racine || 36 + i));
      p.tune = Math.max(-100, Math.min(100, +p.tune || 0));
      p.gain = Math.max(0, Math.min(2, p.gain == null ? 1 : +p.gain));
      p.pan = Math.max(-1, Math.min(1, +p.pan || 0));
      p.reverse = p.reverse ? 1 : 0;
      p.mode = Math.max(0, Math.min(2, p.mode | 0));
      p.poly = Math.max(1, Math.min(8, p.poly | 0));
      p.atk = Math.max(0.001, Math.min(1, +p.atk || 0.001));
      p.rel = Math.max(0.005, Math.min(3, +p.rel || 0.05));
      p.cut = Math.max(0, Math.min(1, p.cut == null ? 1 : +p.cut));
      p.grp = Math.max(0, Math.min(6, p.grp | 0));
      p.pp = p.pp ? 1 : 0;
      p.xf = Math.max(0, Math.min(0.5, +p.xf || 0));
      p.thru = p.thru ? 1 : 0;
      p.dk = Math.max(0, Math.min(2, +p.dk || 0));
      p.mo = p.mo ? 1 : 0;
      p.ch = Math.max(1, Math.min(16, p.ch | 0 || 1));
      p.mnote = Math.max(0, Math.min(127, p.mnote == null ? 36 + i : p.mnote | 0));
    });
    return e;
  }

  class Sequenceur {
    constructor(motif) {
      this.motif = motif || motifDemo();
      this.enMarche = false;
      this.pas = 0;
      this.prochainTemps = 0;
      this.file = [];
    }
    dureePas(bpm) { return 60 / Math.max(20, bpm || 120) / 4; }
    // le swing retarde les pas impairs d'une fraction de pas
    decalage(index, duree, swing) {
      const s = Math.max(0, Math.min(0.45, swing == null ? 0.12 : swing));
      return (index & 1) ? duree * s : 0;
    }
    // événements d'un pas : tient compte mute/solo et du mode percussion
    evenements(index, temps, duree, etat) {
      const out = [];
      const pistes = etat.pistes;
      const solo = pistes.some((p) => p.solo);
      for (let i = 0; i < this.motif.pistes.length; i++) {
        const p = pistes[i];
        if (!p || p.mute || (solo && !p.solo)) continue;
        const pas = this.motif.pistes[i].pas[index];
        if (!pas || !pas.on) continue;
        const instr = INSTRUMENTS[p.instrument];
        const note = pas.note || this.motif.pistes[i].root || instr.root;
        out.push({
          piste: i,
          instrument: p.instrument,
          note,
          vel: Math.max(0.05, Math.min(1.5, pas.acc ? Math.min(1.5, pas.vel * 1.45) : pas.vel)),
          temps: temps + this.decalage(index, duree, this.motif.swing),
          duree: duree * (instr && instr.percussion ? 1 : 0.9),
          percussion: !!(instr && instr.percussion),
        });
      }
      return out;
    }
    avancer(index) { return (index + 1) % Math.max(1, this.motif.longueur | 0 || 16); }
  }

  // ---------- morphing ----------
  function estNombre(x) { return typeof x === 'number' && isFinite(x); }
  function interpoler(a, b, u) {
    if (estNombre(a) && estNombre(b)) return a + (b - a) * u;
    if (Array.isArray(a) && Array.isArray(b)) return a.map((x, i) => interpoler(x, b[i] == null ? x : b[i], u));
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const o = {};
      for (const k in a) o[k] = interpoler(a[k], b[k] == null ? a[k] : b[k], u);
      return o;
    }
    return u < 0.5 ? a : b;
  }
  function capturer(etat) {
    return {
      pistes: etat.pistes.map((p) => ({
        volume: p.volume, pan: p.pan, send: p.send, drive: p.drive, root: p.root,
      })),
      maitre: Object.assign({}, etat.maitre),
      bbd: Object.assign({}, etat.bbd),
      reverb: Object.assign({}, etat.reverb),
      mastering: Object.assign({}, etat.mastering),
      pfx: Object.assign({}, etat.pfx),
      dj: Object.assign({}, etat.dj),
    };
  }
  function appliquerMorph(etat, a, b, u) {
    const m = interpoler(a, b, Math.max(0, Math.min(1, u)));
    m.pistes.forEach((p, i) => {
      const cible = etat.pistes[i];
      if (!cible) return;
      Object.assign(cible, p);
    });
    Object.assign(etat.maitre, m.maitre);
    Object.assign(etat.bbd, m.bbd);
    Object.assign(etat.reverb, m.reverb);
    Object.assign(etat.mastering, m.mastering);
    Object.assign(etat.pfx, m.pfx);
    Object.assign(etat.dj, m.dj);
    return etat;
  }

  // ---------- sauvegarde ----------
  const CLE = 'tambour.mixer.etat.v1';
  function sauver(etat) {
    try { G.localStorage.setItem(CLE, JSON.stringify(etat)); return true; } catch (e) { return false; }
  }
  function charger() {
    try {
      const t = G.localStorage.getItem(CLE);
      if (!t) return null;
      const e = JSON.parse(t);
      if (!e || !Array.isArray(e.pistes) || e.pistes.length !== 8) return null;
      return e;
    } catch (e) { return null; }
  }
  function oublier() { try { G.localStorage.removeItem(CLE); } catch (e) {} }

  const API = {
    INSTRUMENTS, ORDRE_INSTRUMENTS, DEFAUT_PISTES,
    TAMPONS, FREQUENCES, LATENCES, QUALITES, NOTES, NOTES_FR,
    TTS_DEFAUT, TTS_PHRASES, TTS_PRESETS, SAMPLER_BANQUES, SMODE, padDefaut, samplerDefaut, normaliserSampler,
    nomNote, frequence, estNoire, msTampon, CLAVIER_ORDI, clavier,
    etape, motifDemo, etatParDefaut, Sequenceur,
    interpoler, capturer, appliquerMorph, sauver, charger, oublier, CLE,
  };
  G.TB_MIXER = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(globalThis);

