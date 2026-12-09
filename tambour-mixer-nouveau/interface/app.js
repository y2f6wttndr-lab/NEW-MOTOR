/* TAMBOUR·5 MIXEUR — application
 *
 * Assemble le moteur audio isolé (moteur/engine/tambour-audio.js), les 8 tranches,
 * le séquenceur, le clavier, le sampler complet, FREDONNE (la voix → des notes),
 * PAROLE (text to speech), les effets globaux, les effets DJ, le morphing et le
 * panneau AUDIO (tampon 32–512, fréquence 22 050–48 000).
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
(function () {
  'use strict';

  const L = window.TB_MIXER;
  const TA = window.TB_AUDIO;
  const $ = (id) => document.getElementById(id);
  const PFX_NOMS = ['CRUSH', 'PITCH', 'REVERB', 'STUTTER', 'FILTER', 'REVERSE', 'DIRTY', 'COMPRESSOR', 'COMB', 'RING', 'CUTTER', 'TALKBOX', 'VIBROFLANGE', 'DUB', 'TEMPO DELAY', 'GATE'];
  const SELECTEURS = {};

  let etat = L.charger() || L.etatParDefaut();
  normaliserEtat(etat);
  let ctx = null, moteur = null, kit = null, enMarche = false, timerSeq = 0, prochainPas = 0, pasCourant = 0;
  let seq = new L.Sequenceur(etat.motif);
  let morphA = null, morphB = null;
  let journal = [];
  let decroches = 0, charge = 0, dernierAudio = 0, dernierPerf = 0, frames = 0, framesLentes = 0;
  let stressJusqu = 0;
  let chargeTimer = 0;
  let pisteActive = Math.max(0, Math.min(7, (etat.pisteActive || 1) - 1));
  let vueActive = 'mixeur';
  const notesTenues = new Map(); // midi → {source, piste, chord:[midi]}
  const touchesEnfoncees = new Map(); // code clavier → midi
  const pointeurs = new Map(); // pointerId → midi
  const elementsTouches = new Map(); // midi → [elements]
  let sustain = false;
  let accord = false;
  let vues = [];
  let sauverT = 0;

  // =========================================================== démarrage
  function journaliser(message) {
    const d = new Date();
    journal.push(d.toLocaleTimeString('fr-FR', { hour12: false }) + '  ' + message);
    if (journal.length > 80) journal.shift();
    const zone = $('journal-audio');
    if (zone) zone.textContent = journal.join('\n');
  }

  function statut(message) {
    const z = $('statut');
    if (z) z.textContent = message;
  }

  function toast(message) {
    const t = $('toast');
    if (!t) return;
    t.textContent = message;
    t.classList.add('visible');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('visible'), 1800);
  }

  function sauverBientot() {
    clearTimeout(sauverT);
    sauverT = setTimeout(() => L.sauver(etat), 250);
  }

  // ---------- sélecteurs à flèches (aucun menu déroulant) ----------
  function initSelecteur(id, options, index, onChange) {
    const el = $(id);
    if (!el) return null;
    const s = { el, options: options.slice(), index: Math.max(0, Math.min(options.length - 1, index | 0)), onChange };
    SELECTEURS[id] = s;
    if (!el.dataset.lie) {
      el.dataset.lie = '1';
      el.querySelectorAll('.fleche').forEach((b) => {
        b.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const st = SELECTEURS[id];
          if (!st) return;
          const dir = +b.dataset.dir || 1;
          st.index = (st.index + dir + st.options.length) % st.options.length;
          majSelecteur(id);
          if (st.onChange) st.onChange(st.options[st.index].v, st.index);
        });
      });
    }
    majSelecteur(id);
    return s;
  }

  function majSelecteur(id) {
    const s = SELECTEURS[id];
    if (!s) return;
    const o = s.options[s.index];
    const val = s.el.querySelector('.sel-valeur');
    if (val) val.textContent = o ? o.label : '—';
    s.el.dataset.valeur = o ? String(o.v) : '';
  }

  function setSelecteur(id, index) {
    const s = SELECTEURS[id];
    if (!s) return;
    s.index = Math.max(0, Math.min(s.options.length - 1, index | 0));
    majSelecteur(id);
  }

  function setSelecteurValeur(id, valeur) {
    const s = SELECTEURS[id];
    if (!s) return;
    const i = s.options.findIndex((o) => o.v === valeur);
    if (i >= 0) { s.index = i; majSelecteur(id); }
  }

  function indexSelecteur(id) {
    const s = SELECTEURS[id];
    return s ? s.index : 0;
  }

  function normaliserEtat(e) {
    if (!e || typeof e !== 'object') return;
    e.pistes = e.pistes || [];
    while (e.pistes.length < 8) e.pistes.push(L.etatParDefaut().pistes[e.pistes.length]);
    e.pistes.length = 8;
    e.pistes.forEach((p) => {
      if (p.instrument === 'echantillons') p.instrument = 'sampler'; // ancien état de TAMBOUR MIXER
      if (!L.INSTRUMENTS[p.instrument]) p.instrument = 'fm';
      p.volume = p.volume == null ? 0.7 : +p.volume;
      p.pan = p.pan == null ? 0 : +p.pan;
      p.send = p.send == null ? 0.15 : +p.send;
      p.drive = p.drive == null ? 0 : +p.drive;
      p.pfx = p.pfx == null ? 0 : +p.pfx;
      p.mute = p.mute ? 1 : 0;
      p.solo = p.solo ? 1 : 0;
      p.root = p.root == null ? L.INSTRUMENTS[p.instrument].root : +p.root;
      p.tts = Object.assign({}, L.TTS_DEFAUT, p.tts || {});
      p.tts.phrase = Math.max(0, Math.min(7, p.tts.phrase | 0));
      p.tts.text = String(p.tts.text || '').slice(0, 120);
    });
    e.sampler = L.normaliserSampler(e.sampler);
    e.motif = e.motif || L.motifDemo();
    e.motif.pistes = e.motif.pistes || [];
    while (e.motif.pistes.length < 8) e.motif.pistes.push({ pas: Array.from({ length: 32 }, L.etape), root: e.pistes[e.motif.pistes.length].root });
    e.motif.pistes.length = 8;
    e.motif.pistes.forEach((p, i) => {
      p.pas = p.pas || [];
      while (p.pas.length < 32) p.pas.push(L.etape());
      p.pas.length = 32;
      p.root = p.root == null ? e.pistes[i].root : +p.root;
    });
    e.longueur = e.longueur === 32 ? 32 : 16;
    e.motif.longueur = e.longueur;
    e.bpm = Math.max(40, Math.min(240, +e.bpm || 120));
    e.swing = Math.max(0, Math.min(0.45, e.swing == null ? 0.12 : +e.swing));
    e.octave = Math.max(0, Math.min(6, +e.octave || 4));
    e.velocite = Math.max(0.05, Math.min(1, +e.velocite || 0.85));
    e.pisteActive = Math.max(1, Math.min(8, +e.pisteActive || 1));
    e.maitre = Object.assign({ volume: 0.78, drive: 0.08, compSeuil: -12, compAmt: 0.35 }, e.maitre || {});
    e.bbd = Object.assign({ time: 0.45, fb: 0.38, tone: 0.5, ret: 0.45, sync: 1 }, e.bbd || {});
    e.reverb = Object.assign({ size: 0.45, damp: 0.5, pre: 0.15, ret: 0.4 }, e.reverb || {});
    e.mastering = Object.assign({ pre: 0, m0: 0.5, m1: 0.5, m2: 0.5, m3: 0.5 }, e.mastering || {});
    e.mastering.pre = Math.max(0, Math.min(5, +e.mastering.pre || 0));
    e.pfx = Object.assign({ mix: 0.8, att: 0.35, hum: 0.5, sw: 1 }, e.pfx || {});
    e.dj = Object.assign({ mix: 0.9, att: 0.2, hum: 0.3, sw: 1, on: Array(16).fill(0), x: Array(16).fill(0.5), selection: 0 }, e.dj || {});
    e.dj.on = Array.from({ length: 16 }, (_, k) => e.dj.on && e.dj.on[k] ? 1 : 0);
    e.dj.x = Array.from({ length: 16 }, (_, k) => e.dj.x && e.dj.x[k] != null ? +e.dj.x[k] : 0.5);
    if (!L.TAMPONS.includes(+e.tampon)) e.tampon = 128;
    if (!L.FREQUENCES.includes(+e.frequence)) e.frequence = 48000;
    e.tampon = +e.tampon;
    e.frequence = +e.frequence;
    if (!L.LATENCES.some((x) => x.id === e.latence)) e.latence = 'interactive';
    if (!L.QUALITES.some((x) => x.id === e.qualite)) e.qualite = 'haute';
  }

  async function demarrerAudio() {
    try {
      statut('démarrage du moteur audio…');
      arreterSequence();
      if (moteur) { try { moteur.liberer(); } catch (e) {} moteur = null; }
      if (ctx) { try { await ctx.close(); } catch (e) {} ctx = null; }
      await appliquerNatif();
      ctx = TA.contexte.creerContexte({
        sampleRate: etat.frequence,
        qualite: etat.qualite,
        latenceHint: etat.latence,
      });
      const workletSource = (typeof window !== 'undefined' && window.TB_WORKLET_TEXT) || null;
      await TA.worklet.chargerWorklet(ctx, { url: 'moteur/engine/worklet.js', source: workletSource });
      kit = window.TB_MIXER_KIT.creerKitBatterie(ctx);
      moteur = new TA.Moteur(ctx, { qualite: etat.qualite });
      moteur.monter(construirePlan());
      await ctx.resume();
      connecterSources();
      appliquerTout();
      mesurerAudio();
      dernierAudio = ctx.currentTime;
      dernierPerf = performance.now();
      frames = 0;
      framesLentes = 0;
      journaliser('moteur prêt · ' + ctx.sampleRate + ' Hz · tampon demandé ' + etat.tampon);
      statut('moteur audio prêt · ' + ctx.sampleRate + ' Hz');
      $('audio-resume').textContent = ctx.sampleRate + ' Hz · ' + etat.tampon + ' éch.';
      return true;
    } catch (e) {
      journaliser('ERREUR audio : ' + (e && e.message ? e.message : e));
      statut('erreur audio : ' + (e && e.message ? e.message : e));
      toast('Audio indisponible : ' + (e && e.message ? e.message : e));
      return false;
    }
  }

  async function appliquerNatif() {
    const P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AudioReglages;
    if (!P) return null;
    try {
      const r = await P.reglages({ tampon: etat.tampon, frequence: etat.frequence, force: true });
      journaliser('AVAudioSession : ' + JSON.stringify(r));
      return r;
    } catch (e) {
      journaliser('AVAudioSession indisponible : ' + (e && e.message ? e.message : e));
      return null;
    }
  }

  function construirePlan() {
    const p = TA.plan.standard();
    const noeud = (id) => p.noeuds.find((n) => n.id === id);
    const batterie = etat.pistes.map((x) => x.instrument === 'batterie');

    etat.pistes.forEach((piste, i) => {
      const inst = L.INSTRUMENTS[piste.instrument];
      const s = noeud('s' + (i + 1));
      s.brique = inst.brique;
      s.opts = Object.assign({}, inst.opts);
      if (piste.instrument === 'batterie') s.opts.rendre = kit;
      s.params = paramsSource(piste);
      const t = noeud('t' + (i + 1));
      t.opts = { kind: batterie[i] ? 'drum' : 'synthe' };
      t.params = {
        drive: piste.drive, send: piste.send, level: piste.volume, pan: piste.pan,
        pfx: piste.pfx, cutoff: batterie[i] ? 20000 : 20000,
        bpm: etat.bpm,
      };
    });

    const bbd = noeud('bbd');
    bbd.params = Object.assign({ bpm: etat.bpm }, etat.bbd);
    noeud('reverb').params = Object.assign({}, etat.reverb);
    noeud('master.drive').params = { drive: etat.maitre.drive };
    noeud('master.vol').params = { gain: Math.pow(etat.maitre.volume, 2) * 1.1 };
    const ratio = 1 + etat.maitre.compAmt * 11;
    noeud('comp.master').params = {
      threshold: etat.maitre.compSeuil, ratio,
      makeup: Math.pow(10, -etat.maitre.compSeuil * (1 - 1 / ratio) * 0.45 / 20),
    };
    noeud('master.mst').params = Object.assign({ on: 1 }, etat.mastering);
    noeud('fx.jeu').params = Object.assign({}, etat.pfx);
    noeud('retours').params = { fx: 1 };

    // effets DJ : insert dédié sur le master, avant le drive
    p.noeuds.push({
      id: 'fx.dj',
      brique: 'traitement.effets-jeu',
      opts: { on: (etat.dj.on || []).slice(), x: (etat.dj.x || []).slice() },
      params: Object.assign({}, etat.dj),
    });
    p.liens = p.liens.filter(([de, vers]) => !(de === 'master.mk.out' && vers === 'master.drive.entree'));
    p.liens.push(['master.mk.out', 'fx.dj.entree']);
    p.liens.push(['fx.dj.out', 'master.drive.entree']);
    return p;
  }

  function paramsSource(piste) {
    const id = piste.instrument;
    if (id === 'batterie') return { gain: 1, pan: 0 };
    // le sampler joue dans le fil principal (SAMPLER.jouer) et se branche sur l'entrée
    // de tranche : la source du plan reste muette pour ne pas doubler le son.
    if (id === 'sampler') return { gain: 0, racine: 60, boucle: 0 };
    if (id === 'tts') return { reglages: Object.assign({}, L.TTS_DEFAUT, piste.tts || {}) };
    if (L.INSTRUMENTS[id].brique === 'source.module') return { reglages: {} };
    return { reglages: TA.reglagesSynth.pour(L.INSTRUMENTS[id].opts.kind) };
  }

  function connecterSources() {
    if (window.SAMPLER) SAMPLER.brancher(ctx, moteur);
    if (window.FREDONNE) FREDONNE.brancher(ctx);
  }

  // =========================================================== réglages
  function appliquerTout() {
    if (!moteur) return;
    appliquerNiveaux();
    etat.pistes.forEach((piste, i) => {
      moteur.regler('t' + (i + 1), {
        drive: piste.drive, send: piste.send, pan: piste.pan, pfx: piste.pfx, bpm: etat.bpm,
      });
    });
    moteur.regler('master.vol', 'gain', Math.pow(etat.maitre.volume, 2) * 1.1);
    moteur.regler('master.drive', 'drive', etat.maitre.drive);
    moteur.regler('comp.master', {
      threshold: etat.maitre.compSeuil,
      ratio: 1 + etat.maitre.compAmt * 11,
    });
    moteur.regler('master.mst', {
      pre: etat.mastering.pre, m0: etat.mastering.m0, m1: etat.mastering.m1,
      m2: etat.mastering.m2, m3: etat.mastering.m3,
    });
    moteur.regler('bbd', Object.assign({ bpm: etat.bpm }, etat.bbd));
    moteur.regler('reverb', etat.reverb);
    moteur.regler('fx.jeu', { mix: etat.pfx.mix, att: etat.pfx.att, hum: etat.pfx.hum, sw: etat.pfx.sw });
    moteur.regler('fx.dj', { mix: etat.dj.mix, att: etat.dj.att, hum: etat.dj.hum, sw: etat.dj.sw });
    horlogeEffets();
  }

  function appliquerNiveaux() {
    if (!moteur) return;
    const solo = etat.pistes.some((p) => p.solo);
    etat.pistes.forEach((p, i) => {
      const actif = !p.mute && (!solo || p.solo);
      moteur.regler('t' + (i + 1), 'level', actif ? p.volume : 0);
    });
  }

  function horlogeEffets() {
    if (!moteur) return;
    const t0 = ctx ? ctx.currentTime : 0;
    for (const id of ['fx.jeu', 'fx.dj']) {
      try { moteur.envoyer(id, { y: 'clk', bpm: etat.bpm, t0, run: enMarche ? 1 : 0, shuf: etat.swing }); } catch (e) {}
    }
    for (let i = 0; i < 8; i++) {
      try { moteur.noeud('t' + (i + 1)).regler('bpm', etat.bpm); } catch (e) {}
    }
    try { moteur.regler('bbd', 'bpm', etat.bpm); } catch (e) {}
  }

  // =========================================================== séquenceur
  function lancerSequence() {
    if (!moteur) { demarrerAudio().then((ok) => { if (ok) lancerSequence(); }); return; }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    if (enMarche) return;
    enMarche = true;
    pasCourant = 0;
    seq = new L.Sequenceur(etat.motif);
    prochainPas = ctx.currentTime + 0.1;
    vues = [];
    timerSeq = setInterval(pomper, 25);
    pomper();
    horlogeEffets();
    $('btn-play').classList.add('actif');
    statut('lecture');
  }

  function arreterSequence() {
    enMarche = false;
    clearInterval(timerSeq);
    timerSeq = 0;
    vues = [];
    if (moteur) {
      for (let i = 0; i < 8; i++) {
        try { const n = moteur.noeud('s' + (i + 1)); if (n && n.toutesNotesOff) n.toutesNotesOff(); } catch (e) {}
      }
      horlogeEffets();
    }
    if (window.SAMPLER) SAMPLER.stop();
    $('btn-play').classList.remove('actif');
    document.querySelectorAll('.pas.tete').forEach((x) => x.classList.remove('tete'));
    statut('arrêt');
  }

  function pomper() {
    if (!enMarche || !ctx) return;
    const horizon = ctx.currentTime + 0.12;
    let garde = 0;
    while (prochainPas < horizon && garde++ < 64) {
      const duree = seq.dureePas(etat.bpm);
      const evs = seq.evenements(pasCourant, prochainPas, duree, etat);
      for (const ev of evs) jouerEvenement(ev);
      vues.push({ pas: pasCourant, temps: prochainPas });
      prochainPas += duree;
      pasCourant = seq.avancer(pasCourant);
    }
    if (stressJusqu > performance.now()) {
      // charge volontaire : un accord de 8 notes toutes les 40 ms
      if (!pomper._stress || performance.now() - pomper._stress > 40) {
        pomper._stress = performance.now();
        for (let i = 0; i < 8; i++) {
          const midi = 48 + ((i * 5) % 24);
          jouerNote(i, midi, 0.6, ctx.currentTime + 0.01, 0.12);
        }
      }
    }
  }

  function jouerEvenement(ev) {
    const i = ev.piste;
    if (ev.percussion) {
      try { const n = moteur.noeud('s' + (i + 1)); if (n && n.coup) n.coup(ev.note, ev.vel, ev.temps); } catch (e) { journaliser('batterie : ' + e.message); }
      return;
    }
    if (etat.pistes[i].instrument === 'sampler') {
      if (window.SAMPLER) SAMPLER.jouer(i, ev.note, ev.vel, ev.temps, ev.duree);
      return;
    }
    jouerNote(i, ev.note, ev.vel, ev.temps, ev.duree * 0.9);
  }

  function jouerNote(i, midi, vel, temps, duree) {
    const n = moteur.noeud('s' + (i + 1));
    if (!n) return;
    if (n.noteOn) {
      n.noteOn(midi, vel, temps);
      n.noteOff(midi, temps + Math.max(0.03, duree));
    } else if (n.coup) {
      n.coup(midi, vel, temps);
    } else if (n.joue) {
      n.joue(midi, vel, temps);
    }
  }

  function boucleVue() {
    if (ctx && vues.length) {
      const t = ctx.currentTime;
      let dernier = null;
      while (vues.length && vues[0].temps <= t) dernier = vues.shift();
      if (dernier) {
        document.querySelectorAll('.pas.tete').forEach((x) => x.classList.remove('tete'));
        const col = document.querySelectorAll('.seq-ligne .pas');
        const ligne = etat.pistes.length;
        for (let i = 0; i < ligne; i++) {
          const el = document.querySelectorAll('.seq-ligne')[i];
          if (el) {
            const p = el.querySelectorAll('.pas')[dernier.pas];
            if (p) p.classList.add('tete');
          }
        }
        const z = $('seq-position');
        if (z) z.textContent = String(dernier.pas + 1).padStart(2, '0') + ' / ' + etat.longueur;
      }
    }
    requestAnimationFrame(boucleVue);
  }

  // =========================================================== clavier / notes
  function instrumentPiste(i) { return L.INSTRUMENTS[etat.pistes[i].instrument]; }

  function noteOnMidi(midi) {
    if (!moteur) { demarrerAudio().then((ok) => { if (ok) noteOnMidi(midi); }); return; }
    const i = pisteActive;
    const inst = instrumentPiste(i);
    const vel = etat.velocite / 127;
    const accordNotes = accord ? [0, 4, 7] : [0];
    const jouees = accordNotes.map((d) => midi + d);
    for (const n of jouees) {
      notesTenues.set(n, { piste: i });
      const src = moteur.noeud('s' + (i + 1));
      if (!src) continue;
      if (inst.percussion) { try { src.coup(n, vel, ctx.currentTime); } catch (e) {} }
      else if (inst.id === 'sampler') { if (window.SAMPLER) SAMPLER.jouer(i, n, vel, ctx.currentTime); }
      else if (src.noteOn) { src.noteOn(n, vel, ctx.currentTime); }
    }
    marquerTouches(jouees, true);
  }

  function noteOffMidi(midi) {
    const i = pisteActive;
    const inst = instrumentPiste(i);
    const accordNotes = accord ? [0, 4, 7] : [0];
    const jouees = accordNotes.map((d) => midi + d);
    if (sustain) {
      for (const n of jouees) notesTenues.set(n, { piste: i, suspendue: true });
      marquerTouches(jouees, false);
      return;
    }
    for (const n of jouees) {
      notesTenues.delete(n);
      const src = moteur && moteur.noeud('s' + (i + 1));
      if (inst.id === 'sampler') { if (window.SAMPLER) SAMPLER.relacher(i, n); }
      else if (src && src.noteOff && !inst.percussion) {
        try { src.noteOff(n, ctx.currentTime); } catch (e) {}
      }
    }
    marquerTouches(jouees, false);
  }

  function relacherSustain() {
    sustain = false;
    $('sustain').setAttribute('aria-pressed', 'false');
    $('sustain').classList.remove('actif');
    if (!moteur) return;
    for (const [midi, info] of [...notesTenues]) {
      if (!info.suspendue) continue;
      notesTenues.delete(midi);
      const src = moteur.noeud('s' + (info.piste + 1));
      if (info.instrument === 'sampler' || etat.pistes[info.piste].instrument === 'sampler') {
        if (window.SAMPLER) SAMPLER.relacher(info.piste, midi);
      } else if (src && src.noteOff) { try { src.noteOff(midi, ctx.currentTime); } catch (e) {} }
      marquerTouches([midi], false);
    }
  }

  function marquerTouches(midis, actif) {
    for (const midi of midis) {
      const els = document.querySelectorAll('[data-midi="' + midi + '"]');
      els.forEach((e) => e.classList.toggle('actif', actif));
    }
  }

  // =========================================================== DOM : pistes
  function creerPistes() {
    const zone = $('pistes');
    zone.innerHTML = '';
    etat.pistes.forEach((p, i) => {
      const el = document.createElement('div');
      el.className = 'piste';
      el.dataset.i = i;
      el.innerHTML = `
        <div class="piste-tete">
          <span class="piste-num">${i + 1}</span>
          <span class="piste-instr selecteur" data-piste="${i}" title="${L.INSTRUMENTS[p.instrument].nom}">
            <button class="fleche" data-dir="-1" aria-label="Instrument précédent">◀</button>
            <span class="sel-valeur">${L.INSTRUMENTS[p.instrument].court}</span>
            <button class="fleche" data-dir="1" aria-label="Instrument suivant">▶</button>
          </span>
        </div>
        <div class="piste-vu"><i></i><span>${L.INSTRUMENTS[p.instrument].court}</span></div>
        <input class="fader-range" data-cible="t${i + 1}.volume" type="range" min="0" max="1" step=".01" value="${p.volume}" aria-label="Volume piste ${i + 1}">
        <div class="piste-bas">
          <button class="mini m" data-cible="t${i + 1}.mute" title="Muet">M</button>
          <button class="mini s" data-cible="t${i + 1}.solo" title="Solo">S</button>
          <button class="mini fx" data-cible="t${i + 1}.fx" title="Envoi aux effets de jeu">FX</button>
        </div>
        <label class="piste-slider">PAN<input data-cible="t${i + 1}.pan" type="range" min="-1" max="1" step=".01" value="${p.pan}"><b>${p.pan.toFixed(2)}</b></label>
        <label class="piste-slider">SEND<input data-cible="t${i + 1}.send" type="range" min="0" max="1" step=".01" value="${p.send}"><b>${p.send.toFixed(2)}</b></label>
        <label class="piste-slider">DRIVE<input data-cible="t${i + 1}.drive" type="range" min="0" max="1" step=".01" value="${p.drive}"><b>${p.drive.toFixed(2)}</b></label>
        <button class="piste-jouer">JOUER</button>`;
      zone.appendChild(el);

      const select = el.querySelector('.piste-instr');
      const fader = el.querySelector('.fader-range');
      const [pan, send, drive] = el.querySelectorAll('.piste-slider input');
      select.querySelectorAll('.fleche').forEach((b) => b.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const dir = +b.dataset.dir || 1;
        const actuel = L.ORDRE_INSTRUMENTS.indexOf(p.instrument);
        const suivant = L.ORDRE_INSTRUMENTS[(actuel + dir + L.ORDRE_INSTRUMENTS.length) % L.ORDRE_INSTRUMENTS.length];
        changerInstrument(i, suivant);
      }));
      fader.addEventListener('input', () => { p.volume = +fader.value; appliquerNiveaux(); sauverBientot(); });
      pan.addEventListener('input', () => { p.pan = +pan.value; pan.nextElementSibling.textContent = p.pan.toFixed(2); if (moteur) moteur.regler('t' + (i + 1), 'pan', p.pan); sauverBientot(); });
      send.addEventListener('input', () => { p.send = +send.value; send.nextElementSibling.textContent = p.send.toFixed(2); if (moteur) moteur.regler('t' + (i + 1), 'send', p.send); sauverBientot(); });
      drive.addEventListener('input', () => { p.drive = +drive.value; drive.nextElementSibling.textContent = p.drive.toFixed(2); if (moteur) moteur.regler('t' + (i + 1), 'drive', p.drive); sauverBientot(); });
      el.querySelector('.m').addEventListener('click', () => { p.mute = p.mute ? 0 : 1; majPistes(); appliquerNiveaux(); sauverBientot(); });
      el.querySelector('.s').addEventListener('click', () => { p.solo = p.solo ? 0 : 1; majPistes(); appliquerNiveaux(); sauverBientot(); });
      el.querySelector('.fx').addEventListener('click', () => { p.pfx = p.pfx ? 0 : 1; majPistes(); if (moteur) moteur.regler('t' + (i + 1), 'pfx', p.pfx); sauverBientot(); });
      el.querySelector('.piste-jouer').addEventListener('click', () => { pisteActive = i; etat.pisteActive = i + 1; majPistes(); dessinerClavier(); sauverBientot(); });
      el.addEventListener('pointerdown', (ev) => {
        if (ev.target.closest('button,select,input')) return;
        pisteActive = i; etat.pisteActive = i + 1; majPistes(); dessinerClavier();
      });
    });
    majPistes();
    dessinerClavier();
    $('clavier-piste').textContent = 'piste ' + (pisteActive + 1) + ' · ' + L.INSTRUMENTS[etat.pistes[pisteActive].instrument].nom;
  }

  function majPistes() {
    document.querySelectorAll('.piste').forEach((el, i) => {
      const p = etat.pistes[i];
      el.classList.toggle('mute', !!p.mute);
      el.classList.toggle('solo', !!p.solo);
      el.classList.toggle('focus', i === pisteActive);
      const m = el.querySelector('.m'); m.classList.toggle('m-on', !!p.mute);
      const s = el.querySelector('.s'); s.classList.toggle('s-on', !!p.solo);
      const fx = el.querySelector('.fx'); fx.classList.toggle('fx-on', !!p.pfx);
      const sel = el.querySelector('.piste-instr');
      if (sel) {
        sel.title = L.INSTRUMENTS[p.instrument].nom;
        const v = sel.querySelector('.sel-valeur');
        if (v) v.textContent = L.INSTRUMENTS[p.instrument].court;
      }
      const court = el.querySelector('.piste-vu span');
      if (court) court.textContent = L.INSTRUMENTS[p.instrument].court;
    });
    const titre = $('clavier-piste');
    if (titre) titre.textContent = 'piste ' + (pisteActive + 1) + ' · ' + L.INSTRUMENTS[etat.pistes[pisteActive].instrument].nom;
    const pp = $('page-parole');
    if (pp && pp.classList.contains('actif') && window.TTS) TTS.rafraichir();
  }

  async function changerInstrument(i, id) {
    const p = etat.pistes[i];
    if (p.instrument === 'sampler' && window.SAMPLER) SAMPLER.arreterPiste(i);
    p.instrument = id;
    p.root = id === 'sampler' ? 36 : L.INSTRUMENTS[id].root;
    etat.motif.pistes[i].root = p.root;
    if (moteur) {
      const inst = L.INSTRUMENTS[id];
      const opts = Object.assign({}, inst.opts);
      if (id === 'batterie') opts.rendre = kit;
      try {
        moteur.remplacer('s' + (i + 1), inst.brique, Object.assign({}, opts, { params: paramsSource(p) }));
      } catch (e) { journaliser('changement d’instrument : ' + e.message); toast('Instrument indisponible : ' + e.message); }
    }
    if (id === 'sampler' && window.SAMPLER) SAMPLER.selectionnerPiste(i);
    majPistes();
    dessinerClavier();
    construireSequence();
    sauverBientot();
  }

  // =========================================================== DOM : séquence
  function construireSequence() {
    const zone = $('seq-grille');
    zone.innerHTML = '';
    etat.motif.pistes.forEach((tp, i) => {
      const ligne = document.createElement('div');
      ligne.className = 'seq-ligne' + (etat.longueur > 16 ? ' ouverte' : '');
      const nom = document.createElement('div');
      nom.className = 'seq-nom';
      nom.innerHTML = `<span>${L.INSTRUMENTS[etat.pistes[i].instrument].court}</span><input type="number" min="0" max="127" value="${tp.root}" aria-label="Note de base piste ${i + 1}">`;
      nom.querySelector('input').addEventListener('change', (ev) => {
        tp.root = Math.max(0, Math.min(127, +ev.target.value | 0));
        etat.pistes[i].root = tp.root;
        sauverBientot();
      });
      ligne.appendChild(nom);
      for (let s = 0; s < etat.longueur; s++) {
        const pas = tp.pas[s] || (tp.pas[s] = L.etape());
        const b = document.createElement('button');
        b.className = 'pas';
        b.dataset.piste = i; b.dataset.pas = s;
        b.title = 'pas ' + (s + 1);
        b.addEventListener('click', (ev) => clicPas(i, s, ev));
        ligne.appendChild(b);
      }
      zone.appendChild(ligne);
    });
    majSequence();
  }

  function clicPas(i, s, ev) {
    const pas = etat.motif.pistes[i].pas[s];
    if (ev.altKey) {
      pas.note = Math.max(0, Math.min(127, (pas.note || etat.motif.pistes[i].root) + (ev.shiftKey ? -1 : 1)));
    } else if (ev.shiftKey) {
      pas.acc = pas.acc ? 0 : 1;
      pas.on = 1;
    } else {
      pas.on = pas.on ? 0 : 1;
      if (pas.on) pas.note = etat.motif.pistes[i].root;
    }
    majSequence();
    sauverBientot();
  }

  function majSequence() {
    document.querySelectorAll('.seq-ligne').forEach((ligne, i) => {
      const tp = etat.motif.pistes[i];
      const label = ligne.querySelector('.seq-nom span');
      if (label) label.textContent = L.INSTRUMENTS[etat.pistes[i].instrument].court;
      const root = ligne.querySelector('.seq-nom input');
      if (root) root.value = tp.root;
      ligne.querySelectorAll('.pas').forEach((b, s) => {
        const pas = tp.pas[s];
        b.classList.toggle('on', !!pas.on);
        b.classList.toggle('acc', !!pas.acc);
        b.textContent = pas.on ? L.nomNote(pas.note || tp.root, false) : '';
      });
    });
    const z = $('seq-position');
    if (z && !enMarche) z.textContent = '—';
  }

  function changerLongueur(n) {
    etat.longueur = n === 32 ? 32 : 16;
    etat.motif.longueur = etat.longueur;
    etat.motif.pistes.forEach((p) => {
      while (p.pas.length < 32) p.pas.push(L.etape());
      p.pas.length = 32;
    });
    construireSequence();
    sauverBientot();
  }

  // =========================================================== DOM : clavier
  function dessinerClavier() {
    const zone = $('clavier');
    if (!zone) return;
    const touches = L.clavier(etat.octave, 3);
    const blanches = touches.filter((t) => !t.noire);
    const largeur = 100 / blanches.length;
    zone.innerHTML = '';
    let wi = 0;
    touches.forEach((t) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.dataset.midi = t.midi;
      if (t.noire) {
        el.className = 'touche-noire';
        el.style.left = (wi * largeur - largeur * 0.3) + '%';
        el.style.width = (largeur * 0.6) + '%';
      } else {
        el.className = 'touche-blanche';
        el.style.left = (wi * largeur) + '%';
        el.style.width = (largeur * 0.98) + '%';
        wi++;
      }
      const inst = instrumentPiste(pisteActive);
      const pad = inst.percussion && kit ? kit.presets.find((x) => x.note === t.midi) : null;
      el.textContent = pad ? pad.nom : (t.noire ? '' : L.nomNote(t.midi, true));
      el.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        el.setPointerCapture && el.setPointerCapture(ev.pointerId);
        pointeurs.set(ev.pointerId, t.midi);
        noteOnMidi(t.midi);
      });
      const relacher = (ev) => {
        if (pointeurs.get(ev.pointerId) === t.midi) {
          pointeurs.delete(ev.pointerId);
          noteOffMidi(t.midi);
        }
      };
      el.addEventListener('pointerup', relacher);
      el.addEventListener('pointercancel', relacher);
      el.addEventListener('pointerleave', (ev) => { if (ev.buttons) relacher(ev); });
      zone.appendChild(el);
    });
    $('octave-val').textContent = 'C' + etat.octave;
  }

  // =========================================================== DOM : panneau
  function construirePads() {
    const zone = $('dj-pads');
    zone.innerHTML = '';
    const on = etat.dj.on || Array(16).fill(0);
    etat.dj.on = on;
    PFX_NOMS.forEach((nom, k) => {
      const b = document.createElement('button');
      b.className = 'pad-dj' + (on[k] ? ' on' : '');
      b.dataset.k = k;
      b.dataset.cible = 'dj.pad' + (k + 1);
      b.innerHTML = `${k + 1}. ${nom}<small>${k < 8 ? 'STRAWBERRY' : 'VANILLA'}</small>`;
      b.addEventListener('click', () => {
        on[k] = on[k] ? 0 : 1;
        b.classList.toggle('on', !!on[k]);
        if (moteur) { try { moteur.noeud('fx.dj').activer(k, !!on[k]); } catch (e) {} }
        etat.dj.selection = k;
        $('dj-x').value = (etat.dj.x && etat.dj.x[k] != null) ? etat.dj.x[k] : 0.5;
        $('dj-x-v').textContent = Math.round($('dj-x').value * 100);
        sauverBientot();
      });
      zone.appendChild(b);
    });
  }

  function lierSimple(id, cible, cle, facteur, apres) {
    const el = $(id);
    if (!el) return;
    const b = $(id + '-v');
    const appliquer = () => {
      const v = el.type === 'checkbox' ? (el.checked ? 1 : 0) : +el.value;
      cible[cle] = el.type === 'checkbox' ? !!el.checked : v;
      if (b) b.textContent = facteur === 1 ? String(Math.round(v)) : String(Math.round(v * facteur));
      if (apres) apres(cible[cle]);
      sauverBientot();
    };
    el.addEventListener('input', appliquer);
    if (el.type === 'checkbox') el.addEventListener('change', appliquer);
    return el;
  }

  function reglagesVersUI() {
    const set = (id, v) => { const e = $(id); if (e) e.value = v; const b = $(id + '-v'); if (b) b.textContent = typeof v === 'number' ? String(Math.round(v * 100)) : v; };
    set('mst-m0', etat.mastering.m0); set('mst-m1', etat.mastering.m1); set('mst-m2', etat.mastering.m2); set('mst-m3', etat.mastering.m3);
    setSelecteur('mst-preset', etat.mastering.pre);
    set('mst-vol', etat.maitre.volume); set('mst-drive', etat.maitre.drive);
    $('mst-thr').value = etat.maitre.compSeuil; $('mst-thr-v').textContent = etat.maitre.compSeuil;
    set('mst-amt', etat.maitre.compAmt);
    set('bbd-time', etat.bbd.time); set('bbd-fb', etat.bbd.fb); set('bbd-tone', etat.bbd.tone); set('bbd-ret', etat.bbd.ret);
    $('bbd-sync').checked = !!etat.bbd.sync;
    set('rev-size', etat.reverb.size); set('rev-damp', etat.reverb.damp); set('rev-pre', etat.reverb.pre); set('rev-ret', etat.reverb.ret);
    set('pfx-mix', etat.pfx.mix); set('pfx-att', etat.pfx.att); set('pfx-hum', etat.pfx.hum);
    set('dj-mix', etat.dj.mix); set('dj-att', etat.dj.att); set('dj-hum', etat.dj.hum);
    $('dj-x').value = (etat.dj.x && etat.dj.x[etat.dj.selection || 0] != null) ? etat.dj.x[etat.dj.selection || 0] : 0.5;
    $('dj-x-v').textContent = Math.round($('dj-x').value * 100);
    $('bpm').value = etat.bpm;
    $('swing').value = Math.round(etat.swing * 100);
    $('swing-val').textContent = Math.round(etat.swing * 100);
    setSelecteur('longueur', etat.longueur === 32 ? 1 : 0);
    $('velocite').value = Math.round(etat.velocite * 127);
    $('octave-val').textContent = 'C' + etat.octave;
    setSelecteurValeur('audio-tampon', etat.tampon);
    setSelecteurValeur('audio-frequence', etat.frequence);
    setSelecteurValeur('audio-latence', etat.latence);
    setSelecteurValeur('audio-qualite', etat.qualite);
    majInfoMaster();
    majMorphDesc();
  }

  function majInfoMaster() {
    const z = $('info-master');
    if (!z) return;
    const ratio = 1 + etat.maitre.compAmt * 11;
    z.textContent = 'compresseur : seuil ' + etat.maitre.compSeuil + ' dB · ratio ' + ratio.toFixed(2) +
      '\nvolume master : ' + Math.round(etat.maitre.volume * 100) + ' %' +
      '\nmastering : préréglage ' + (etat.mastering.pre + 1) + ' / 6' +
      '\nBPM : ' + etat.bpm + ' · swing ' + Math.round(etat.swing * 100) + ' %';
  }

  // =========================================================== morphing
  function majMorphDesc() {
    const a = $('morph-a-desc'), b = $('morph-b-desc');
    if (a) a.textContent = morphA ? resumeMorph(morphA) : 'non figé';
    if (b) b.textContent = morphB ? resumeMorph(morphB) : 'non figé';
  }
  function resumeMorph(m) {
    return m.pistes.map((p, i) => (i + 1) + ' vol ' + Math.round(p.volume * 100) + ' pan ' + p.pan.toFixed(2)).join('\n');
  }
  function appliquerMorphUI() {
    if (!morphA || !morphB) return;
    const u = +$('morph').value;
    $('morph-val').textContent = Math.round(u * 100) + ' %';
    L.appliquerMorph(etat, morphA, morphB, u);
    appliquerTout();
    reglagesVersUI();
    majPistes();
    const faders = document.querySelectorAll('.piste');
    faders.forEach((el, i) => {
      const p = etat.pistes[i];
      const inputs = el.querySelectorAll('.piste-slider input');
      if (inputs[0]) inputs[0].value = p.pan;
      if (inputs[1]) inputs[1].value = p.send;
      if (inputs[2]) inputs[2].value = p.drive;
      const f = el.querySelector('.fader-range');
      if (f) f.value = p.volume;
    });
    sauverBientot();
  }

  // =========================================================== audio / mesures
  function initSelecteursAudio() {
    const tampons = () => L.TAMPONS.map((x) => ({ v: x, label: x + ' éch. · ' + L.msTampon(x, etat.frequence).toFixed(1) + ' ms' }));
    initSelecteur('audio-tampon', tampons(), Math.max(0, L.TAMPONS.indexOf(etat.tampon)), (v) => {
      etat.tampon = +v;
      const s = SELECTEURS['audio-tampon'];
      if (s) { s.options = tampons(); majSelecteur('audio-tampon'); }
      sauverBientot();
    });
    initSelecteur('audio-frequence', L.FREQUENCES.map((x) => ({ v: x, label: x.toLocaleString('fr-FR') + ' Hz' })), Math.max(0, L.FREQUENCES.indexOf(etat.frequence)), (v) => {
      etat.frequence = +v;
      const s = SELECTEURS['audio-tampon'];
      if (s) { s.options = tampons(); majSelecteur('audio-tampon'); }
      sauverBientot();
    });
    initSelecteur('audio-latence', L.LATENCES.map((x) => ({ v: x.id, label: x.nom })), Math.max(0, L.LATENCES.findIndex((x) => x.id === etat.latence)), (v) => { etat.latence = v; sauverBientot(); });
    initSelecteur('audio-qualite', L.QUALITES.map((x) => ({ v: x.id, label: x.nom })), Math.max(0, L.QUALITES.findIndex((x) => x.id === etat.qualite)), (v) => { etat.qualite = v; sauverBientot(); });
    initSelecteur('longueur', [{ v: 16, label: '16' }, { v: 32, label: '32' }], etat.longueur === 32 ? 1 : 0, (v) => changerLongueur(+v));
    initSelecteur('mst-preset', [
      { v: 0, label: 'ÉQUILIBRÉ' }, { v: 1, label: 'PUNCH' }, { v: 2, label: 'CLUB' },
      { v: 3, label: 'LO-FI CHAUD' }, { v: 4, label: 'AMBIENT' }, { v: 5, label: 'RADIO' },
    ], etat.mastering.pre, (v) => {
      etat.mastering.pre = +v;
      if (moteur) moteur.regler('master.mst', 'pre', etat.mastering.pre);
      majInfoMaster(); sauverBientot();
    });
  }

  async function appliquerAudio() {
    journaliser('application : ' + etat.frequence + ' Hz · tampon ' + etat.tampon + ' · ' + etat.latence + ' · ' + etat.qualite);
    const ok = await demarrerAudio();
    if (ok) toast('Audio relancé : ' + ctx.sampleRate + ' Hz');
  }

  function mesurerAudio() {
    if (!ctx) return;
    const sr = ctx.sampleRate;
    const base = ctx.baseLatency != null ? ctx.baseLatency : null;
    const sortie = ctx.outputLatency != null ? ctx.outputLatency : null;
    const tamponReel = base != null ? Math.round(base * sr) : null;
    $('mes-freq').textContent = sr + ' Hz';
    $('mes-tampon-demande').textContent = etat.tampon + ' éch. (' + L.msTampon(etat.tampon, etat.frequence).toFixed(1) + ' ms)';
    $('mes-tampon-reel').textContent = tamponReel != null ? tamponReel + ' éch. (~' + (base * 1000).toFixed(1) + ' ms)' : 'non exposé';
    $('mes-base').textContent = base != null ? (base * 1000).toFixed(2) + ' ms' : '—';
    $('mes-sortie').textContent = sortie != null ? (sortie * 1000).toFixed(2) + ' ms' : '—';
    $('mes-etat').textContent = ctx.state;
    $('mes-charge').textContent = charge ? Math.round(charge * 100) + ' %' : '—';
    $('mes-decroches').textContent = String(decroches);
    $('mes-decroches').className = decroches ? 'alerte' : 'bon';
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AudioReglages) {
      window.Capacitor.Plugins.AudioReglages.etat().then((r) => {
        $('mes-natif').textContent = (r.tamponMs != null ? r.tamponMs.toFixed(1) + ' ms · ' : '') + (r.frequence != null ? r.frequence + ' Hz' : '—');
        journaliser('état natif : ' + JSON.stringify(r));
      }).catch(() => { $('mes-natif').textContent = 'indisponible'; });
    } else {
      $('mes-natif').textContent = 'web uniquement';
    }
    $('audio-resume').textContent = sr + ' Hz · ' + etat.tampon + ' éch.';
  }

  function boucleMesures() {
    if (moteur && ctx) {
      for (let i = 0; i < 8; i++) {
        try {
          const n = moteur.noeud('t' + (i + 1));
          const db = TA.analyse.niveau(n.sorties.vu);
          const h = Math.max(0, Math.min(100, (db + 60) / 60 * 100));
          const el = document.querySelector('.piste[data-i="' + i + '"] .piste-vu i');
          if (el) el.style.height = h + '%';
        } catch (e) {}
      }
      try {
        const db = TA.analyse.niveau(moteur.noeud('master.vu').sorties.out);
        const h = Math.max(0, Math.min(100, (db + 60) / 60 * 100));
        $('vu-master').style.width = h + '%';
        $('master-db').textContent = db <= -60 ? '−∞' : db.toFixed(1);
      } catch (e) {}
    }
    requestAnimationFrame(boucleMesures);
  }

  function boucleCharge() {
    chargeTimer = 0;
    const maintenant = performance.now();
    if (dernierPerf) {
      const dt = maintenant - dernierPerf;
      frames++;
      if (dt > 50) framesLentes++;
      charge = Math.min(1, framesLentes / Math.max(1, frames) * 3);
      $('mes-charge').textContent = Math.round(charge * 100) + ' %';
    }
    dernierPerf = maintenant;
    if (ctx) {
      const dtAudio = ctx.currentTime - dernierAudio;
      if (dernierAudio > 0.25 && dtAudio > 0 && dtAudio < 0.82) { decroches++; journaliser('décrochage audio (horloge +' + dtAudio.toFixed(3) + ' s)'); }
      dernierAudio = ctx.currentTime;
    }
    if (!document.hidden) chargeTimer = setTimeout(boucleCharge, 1000);
  }

  function testCharge() {
    if (!moteur) { toast('Démarrez le moteur audio'); return; }
    if (!enMarche) lancerSequence();
    stressJusqu = performance.now() + 8000;
    journaliser('test de charge 8 s démarré');
    toast('Test de charge 8 s');
    setTimeout(() => { stressJusqu = 0; journaliser('test de charge terminé · décrochages ' + decroches); }, 8100);
  }

  // =========================================================== MIDI
  // =========================================================== MIDI
  function majPlage(id, v, libelle) {
    const e = $(id);
    if (e) e.value = v;
    const b = $(id + '-v');
    if (b) b.textContent = libelle != null ? libelle : String(Math.round(v * 100));
  }

  function majFaderPiste(i, v) {
    const e = document.querySelector('.piste[data-i="' + i + '"] .fader-range');
    if (e) e.value = v;
  }

  function majSlidersPiste(i) {
    const p = etat.pistes[i];
    const el = document.querySelector('.piste[data-i="' + i + '"]');
    if (!el) return;
    const [pan, send, drive] = el.querySelectorAll('.piste-slider input');
    if (pan) { pan.value = p.pan; pan.nextElementSibling.textContent = p.pan.toFixed(2); }
    if (send) { send.value = p.send; send.nextElementSibling.textContent = p.send.toFixed(2); }
    if (drive) { drive.value = p.drive; drive.nextElementSibling.textContent = p.drive.toFixed(2); }
  }

  function definirCiblesMIDI() {
    const M = window.TB_MIDI;
    const def = (id, nom, groupe, get, set, bouton) => M.definir({ id, nom, groupe, get, set, bouton: !!bouton });
    const pct = (v) => Math.round(v * 100);
    for (let i = 0; i < 8; i++) {
      const p = etat.pistes[i], n = i + 1;
      def('t' + n + '.volume', 'Piste ' + n + ' · niveau', 'PISTES', () => p.volume, (u) => {
        p.volume = Math.max(0, Math.min(1, u)); majFaderPiste(i, p.volume); appliquerNiveaux(); sauverBientot();
      });
      def('t' + n + '.pan', 'Piste ' + n + ' · pan', 'PISTES', () => (p.pan + 1) / 2, (u) => {
        p.pan = Math.max(-1, Math.min(1, u * 2 - 1)); majSlidersPiste(i);
        if (moteur) moteur.regler('t' + n, 'pan', p.pan); sauverBientot();
      });
      def('t' + n + '.send', 'Piste ' + n + ' · envoi BBD', 'PISTES', () => p.send, (u) => {
        p.send = Math.max(0, Math.min(1, u)); majSlidersPiste(i);
        if (moteur) moteur.regler('t' + n, 'send', p.send); sauverBientot();
      });
      def('t' + n + '.drive', 'Piste ' + n + ' · drive', 'PISTES', () => p.drive, (u) => {
        p.drive = Math.max(0, Math.min(1, u)); majSlidersPiste(i);
        if (moteur) moteur.regler('t' + n, 'drive', p.drive); sauverBientot();
      });
      def('t' + n + '.mute', 'Piste ' + n + ' · mute', 'PISTES', () => p.mute, (v) => {
        p.mute = v ? 1 : 0; majPistes(); appliquerNiveaux(); sauverBientot();
      }, true);
      def('t' + n + '.solo', 'Piste ' + n + ' · solo', 'PISTES', () => p.solo, (v) => {
        p.solo = v ? 1 : 0; majPistes(); appliquerNiveaux(); sauverBientot();
      }, true);
      def('t' + n + '.fx', 'Piste ' + n + ' · envoi FX', 'PISTES', () => p.pfx, (v) => {
        p.pfx = v ? 1 : 0; majPistes();
        if (moteur) moteur.regler('t' + n, 'pfx', p.pfx); sauverBientot();
      }, true);
    }

    def('master.volume', 'Master · volume', 'MASTER', () => etat.maitre.volume, (u) => {
      etat.maitre.volume = Math.max(0, Math.min(1, u)); majPlage('mst-vol', etat.maitre.volume);
      if (moteur) moteur.regler('master.vol', 'gain', etat.maitre.volume * etat.maitre.volume * 1.1);
      majInfoMaster(); sauverBientot();
    });
    def('master.drive', 'Master · drive', 'MASTER', () => etat.maitre.drive, (u) => {
      etat.maitre.drive = Math.max(0, Math.min(1, u)); majPlage('mst-drive', etat.maitre.drive);
      if (moteur) moteur.regler('master.drive', 'drive', etat.maitre.drive); sauverBientot();
    });
    def('master.compSeuil', 'Master · seuil comp.', 'MASTER', () => (etat.maitre.compSeuil + 40) / 40, (u) => {
      etat.maitre.compSeuil = Math.round(-40 + Math.max(0, Math.min(1, u)) * 40);
      $('mst-thr').value = etat.maitre.compSeuil; $('mst-thr-v').textContent = etat.maitre.compSeuil;
      if (moteur) moteur.regler('comp.master', 'threshold', etat.maitre.compSeuil);
      majInfoMaster(); sauverBientot();
    });
    def('master.compAmt', 'Master · amount comp.', 'MASTER', () => etat.maitre.compAmt, (u) => {
      etat.maitre.compAmt = Math.max(0, Math.min(1, u)); majPlage('mst-amt', etat.maitre.compAmt);
      if (moteur) moteur.regler('comp.master', 'ratio', 1 + etat.maitre.compAmt * 11);
      majInfoMaster(); sauverBientot();
    });
    def('mastering.preset', 'Mastering · préréglage', 'MASTERING', () => etat.mastering.pre / 5, (u) => {
      etat.mastering.pre = Math.max(0, Math.min(5, Math.round(u * 5)));
      setSelecteur('mst-preset', etat.mastering.pre);
      if (moteur) moteur.regler('master.mst', 'pre', etat.mastering.pre);
      majInfoMaster(); sauverBientot();
    });
    for (const [k, nom] of [['m0', 'macro 1'], ['m1', 'macro 2'], ['m2', 'macro 3'], ['m3', 'macro 4']]) {
      def('mastering.' + k, 'Mastering · ' + nom, 'MASTERING', () => etat.mastering[k], (u) => {
        etat.mastering[k] = Math.max(0, Math.min(1, u)); majPlage('mst-' + k, etat.mastering[k]);
        if (moteur) moteur.regler('master.mst', k, etat.mastering[k]); sauverBientot();
      });
    }

    const params = [
      ['bbd.time', 'BBD · temps', 'BBD', 'bbd', 'time', 'bbd-time', 'bbd'],
      ['bbd.fb', 'BBD · rétroaction', 'BBD', 'bbd', 'fb', 'bbd-fb', 'bbd'],
      ['bbd.tone', 'BBD · tonalité', 'BBD', 'bbd', 'tone', 'bbd-tone', 'bbd'],
      ['bbd.ret', 'BBD · retour', 'BBD', 'bbd', 'ret', 'bbd-ret', 'bbd'],
      ['reverb.size', 'Réverb · taille', 'RÉVERBÉRATION', 'reverb', 'size', 'rev-size', 'reverb'],
      ['reverb.damp', 'Réverb · amortissement', 'RÉVERBÉRATION', 'reverb', 'damp', 'rev-damp', 'reverb'],
      ['reverb.pre', 'Réverb · pré-retard', 'RÉVERBÉRATION', 'reverb', 'pre', 'rev-pre', 'reverb'],
      ['reverb.ret', 'Réverb · retour', 'RÉVERBÉRATION', 'reverb', 'ret', 'rev-ret', 'reverb'],
      ['pfx.mix', 'FX globaux · mix', 'EFFETS', 'pfx', 'mix', 'pfx-mix', 'fx.jeu'],
      ['pfx.att', 'FX globaux · attaque', 'EFFETS', 'pfx', 'att', 'pfx-att', 'fx.jeu'],
      ['pfx.hum', 'FX globaux · humain', 'EFFETS', 'pfx', 'hum', 'pfx-hum', 'fx.jeu'],
    ];
    for (const [id, nom, groupe, objet, cle, ui, noeud] of params) {
      def(id, nom, groupe, () => etat[objet][cle], (u) => {
        etat[objet][cle] = Math.max(0, Math.min(1, u)); majPlage(ui, etat[objet][cle]);
        if (moteur) moteur.regler(noeud, cle, etat[objet][cle]); sauverBientot();
      });
    }
    def('bbd.sync', 'BBD · sync tempo', 'BBD', () => etat.bbd.sync ? 1 : 0, (v) => {
      etat.bbd.sync = v ? 1 : 0; $('bbd-sync').checked = !!v;
      if (moteur) moteur.regler('bbd', 'sync', etat.bbd.sync); sauverBientot();
    }, true);

    def('dj.mix', 'DJ · mix', 'DJ', () => etat.dj.mix, (u) => {
      etat.dj.mix = Math.max(0, Math.min(1, u)); majPlage('dj-mix', etat.dj.mix);
      if (moteur) moteur.regler('fx.dj', 'mix', etat.dj.mix); sauverBientot();
    });
    def('dj.att', 'DJ · attaque', 'DJ', () => etat.dj.att, (u) => {
      etat.dj.att = Math.max(0, Math.min(1, u)); majPlage('dj-att', etat.dj.att);
      if (moteur) moteur.regler('fx.dj', 'att', etat.dj.att); sauverBientot();
    });
    def('dj.hum', 'DJ · humain', 'DJ', () => etat.dj.hum, (u) => {
      etat.dj.hum = Math.max(0, Math.min(1, u)); majPlage('dj-hum', etat.dj.hum);
      if (moteur) moteur.regler('fx.dj', 'hum', etat.dj.hum); sauverBientot();
    });
    def('dj.intensite', 'DJ · intensité du pad choisi', 'DJ', () => etat.dj.x[etat.dj.selection || 0], (u) => {
      const k = etat.dj.selection || 0;
      etat.dj.x[k] = Math.max(0, Math.min(1, u));
      $('dj-x').value = etat.dj.x[k]; $('dj-x-v').textContent = Math.round(etat.dj.x[k] * 100);
      if (moteur) { try { moteur.noeud('fx.dj').quantite(k, etat.dj.x[k]); } catch (e) {} }
      sauverBientot();
    });
    PFX_NOMS.forEach((nom, k) => {
      def('dj.pad' + (k + 1), 'DJ · pad ' + (k + 1) + ' ' + nom, 'DJ', () => etat.dj.on[k], (v) => {
        etat.dj.on[k] = v ? 1 : 0;
        const b = document.querySelector('.pad-dj[data-k="' + k + '"]');
        if (b) b.classList.toggle('on', !!v);
        if (moteur) { try { moteur.noeud('fx.dj').activer(k, !!v); } catch (e) {} }
        sauverBientot();
      }, true);
    });

    def('morph.position', 'Morphing · position A/B', 'MORPH', () => +$('morph').value, (u) => {
      $('morph').value = u; appliquerMorphUI();
    });
    def('transport.play', 'Transport · lecture', 'TRANSPORT', () => (enMarche ? 1 : 0), (v) => {
      if (v && !enMarche) lancerSequence();
    }, true);
    def('transport.stop', 'Transport · arrêt', 'TRANSPORT', () => (enMarche ? 0 : 1), (v) => {
      if (v) arreterSequence();
    }, true);
    def('tempo', 'Transport · tempo', 'TRANSPORT', () => (etat.bpm - 40) / 200, (u) => {
      etat.bpm = Math.round(40 + Math.max(0, Math.min(1, u)) * 200);
      $('bpm').value = etat.bpm; horlogeEffets(); majInfoMaster(); sauverBientot();
    });
    def('swing', 'Transport · swing', 'TRANSPORT', () => etat.swing / 0.45, (u) => {
      etat.swing = Math.max(0, Math.min(0.45, u * 0.45)); etat.motif.swing = etat.swing;
      $('swing').value = Math.round(etat.swing * 100); $('swing-val').textContent = $('swing').value;
      sauverBientot();
    });
  }

  function construireListeCiblesMIDI() {
    const zone = $('midi-cibles');
    if (!zone) return;
    const M = window.TB_MIDI;
    zone.innerHTML = '';
    const groupes = {};
    for (const c of M.lister()) (groupes[c.groupe] = groupes[c.groupe] || []).push(c);
    for (const g in groupes) {
      const titre = document.createElement('div');
      titre.className = 'midi-groupe';
      titre.textContent = g;
      zone.appendChild(titre);
      for (const c of groupes[g]) {
        const m = M.texteMapping(c.id);
        const row = document.createElement('div');
        row.className = 'cible' + (M.learn === c.id ? ' apprentissage' : '');
        row.innerHTML = `<div class="cible-nom"><b>${c.nom}</b><small class="${m ? 'mappe' : ''}">${m || 'non mappé'}</small></div>
          <div class="cible-actions"><button class="apprendre" type="button">APPRENDRE</button>${m ? '<button class="effacer" type="button">×</button>' : ''}</div>`;
        row.querySelector('.apprendre').addEventListener('click', (ev) => {
          ev.preventDefault(); ev.stopPropagation();
          M.armer(c.id); majMIDI();
        });
        const eff = row.querySelector('.effacer');
        if (eff) eff.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); M.supprimer(c.id); });
        zone.appendChild(row);
      }
    }
  }

  function majMIDI() {
    const M = window.TB_MIDI;
    const etatEl = $('midi-etat-apprentissage');
    if (etatEl) {
      etatEl.textContent = M.etat();
      etatEl.classList.toggle('actif', !!(M.learn || M.modeApprendre));
    }
    const b = $('midi-learn');
    if (b) {
      b.classList.toggle('actif', !!M.modeApprendre);
      b.textContent = M.modeApprendre ? 'ANNULEZ / TOUCHEZ' : 'APPRENDRE';
    }
    const q = $('midi-learn-rapide');
    if (q) {
      q.classList.toggle('actif', !!M.modeApprendre || !!M.learn);
      q.textContent = M.modeApprendre ? 'TOUCHEZ…' : M.learn ? 'MIDI…' : 'MIDI LEARN';
    }
    const e = $('midi-etat');
    if (e) e.textContent = M.access ? ('MIDI · ' + (M.entrees.length ? M.entrees.length + ' entrée(s)' : 'aucune entrée')) : 'MIDI · non initialisé';
  }

  function rebuildEntreesMIDI() {
    const M = window.TB_MIDI;
    const opts = [{ v: -1, label: 'TOUTES (' + M.entrees.length + ')' }];
    M.entrees.forEach((e, i) => opts.push({ v: i, label: e.name || ('ENTRÉE ' + (i + 1)) }));
    if (M.entreeIndex >= M.entrees.length) M.entreeIndex = -1;
    initSelecteur('midi-entree', opts, Math.max(0, M.entreeIndex + 1), (v) => {
      M.entreeIndex = +v; majMIDI();
    });
  }

  function initMIDI() {
    const M = window.TB_MIDI;
    definirCiblesMIDI();
    M.surMessage = (info) => {
      const z = $('midi-moniteur');
      if (z) z.textContent = 'dernier message : ' + info.texte;
    };
    M.surChangement = () => { rebuildEntreesMIDI(); construireListeCiblesMIDI(); majMIDI(); };
    M.surNoteNonMappee = (info) => {
      if (info.type === 'note') noteOnMidi(info.num);
      else if (info.type === 'note-off') noteOffMidi(info.num);
    };
    M.surBrut = (data) => {
      if ((data[0] & 0xF0) === 0xE0) {
        const v = ((data[2] << 7) | data[1]) / 8192 - 1;
        const src = moteur && moteur.noeud('s' + (pisteActive + 1));
        if (src && src.ctl) { try { src.ctl('pb', v * 2); } catch (e) {} }
      }
    };
    M.surCcNonMappe = (info) => {
      if (info.type === 'cc' && info.num === 1) {
        const src = moteur && moteur.noeud('s' + (pisteActive + 1));
        if (src && src.ctl) { try { src.ctl('mw', info.valeur / 127); } catch (e) {} }
      }
    };

    initSelecteur('midi-canal', [{ v: 0, label: 'TOUS' }, ...Array.from({ length: 16 }, (_, i) => ({ v: i + 1, label: String(i + 1) }))], M.canal, (v) => {
      M.canal = +v; M.sauver(); majMIDI();
    });
    rebuildEntreesMIDI();
    construireListeCiblesMIDI();
    majMIDI();

    $('midi-learn').addEventListener('click', () => { M.modeLearn(); majMIDI(); });
    $('midi-stop-learn').addEventListener('click', () => { M.annuler(); majMIDI(); });
    $('midi-effacer').addEventListener('click', () => { M.toutEffacer(); majMIDI(); toast('mappings MIDI effacés'); });
    $('midi-learn-rapide').addEventListener('click', () => { M.modeLearn(); majMIDI(); });

    // mode « touchez un contrôle » : on capture avant que le curseur ne bouge
    document.addEventListener('pointerdown', (ev) => {
      if (!M.modeApprendre) return;
      const el = ev.target && ev.target.closest ? ev.target.closest('[data-cible]') : null;
      if (el) { M.choisir(el.dataset.cible); majMIDI(); }
    }, true);

    if (!navigator.requestMIDIAccess) {
      $('midi-moniteur').textContent = 'Web MIDI indisponible : utilisez un navigateur compatible (Safari récent, Chrome).';
      majMIDI();
      return;
    }
    navigator.requestMIDIAccess().then((acces) => {
      M.associer(acces);
      rebuildEntreesMIDI();
      majMIDI();
      $('midi-moniteur').textContent = 'Web MIDI prêt · ' + M.entrees.length + ' entrée(s)';
    }).catch((e) => {
      $('midi-moniteur').textContent = 'MIDI refusé : ' + (e && e.message ? e.message : e);
      majMIDI();
    });
  }

  // =========================================================== liaisons DOM
  function lierControles() {
    $('btn-play').addEventListener('click', () => { if (enMarche) arreterSequence(); else lancerSequence(); });
    $('btn-stop').addEventListener('click', arreterSequence);
    $('btn-audio').addEventListener('click', () => activerPanneau('audio'));
    $('bpm').addEventListener('change', () => { etat.bpm = Math.max(40, Math.min(240, +$('bpm').value || 120)); horlogeEffets(); majInfoMaster(); sauverBientot(); });
    $('swing').addEventListener('input', () => { etat.swing = +$('swing').value / 100; etat.motif.swing = etat.swing; $('swing-val').textContent = $('swing').value; sauverBientot(); });
    $('btn-clear').addEventListener('click', () => {
      etat.motif.pistes.forEach((p) => p.pas.forEach((s) => { s.on = 0; s.acc = 0; }));
      majSequence(); sauverBientot(); toast('motif effacé');
    });
    $('btn-demo').addEventListener('click', () => {
      etat.motif = L.motifDemo(); etat.longueur = 16; seq = new L.Sequenceur(etat.motif);
      setSelecteur('longueur', 0); construireSequence(); sauverBientot(); toast('démo rechargée');
    });

    $('oct-moins').addEventListener('click', () => { etat.octave = Math.max(0, etat.octave - 1); dessinerClavier(); sauverBientot(); });
    $('oct-plus').addEventListener('click', () => { etat.octave = Math.min(6, etat.octave + 1); dessinerClavier(); sauverBientot(); });
    $('velocite').addEventListener('input', () => { etat.velocite = +$('velocite').value / 127; sauverBientot(); });
    $('sustain').addEventListener('click', () => {
      sustain = !sustain;
      $('sustain').setAttribute('aria-pressed', sustain ? 'true' : 'false');
      $('sustain').classList.toggle('actif', sustain);
      if (!sustain) relacherSustain();
    });
    $('clavier-accord').addEventListener('click', () => {
      accord = !accord;
      $('clavier-accord').setAttribute('aria-pressed', accord ? 'true' : 'false');
      $('clavier-accord').classList.toggle('actif', accord);
    });

    document.querySelectorAll('.onglet').forEach((b) => b.addEventListener('click', () => activerPanneau(b.dataset.panneau)));
    $('audio-appliquer').addEventListener('click', appliquerAudio);
    $('audio-defaut').addEventListener('click', () => {
      etat.tampon = 128; etat.frequence = 48000; etat.latence = 'interactive'; etat.qualite = 'haute';
      setSelecteurValeur('audio-tampon', etat.tampon);
      setSelecteurValeur('audio-frequence', etat.frequence);
      setSelecteurValeur('audio-latence', etat.latence);
      setSelecteurValeur('audio-qualite', etat.qualite);
      appliquerAudio();
    });
    $('audio-test').addEventListener('click', testCharge);
    $('audio-journal-vider').addEventListener('click', () => { journal = []; $('journal-audio').textContent = ''; });
    $('charger-sample').addEventListener('click', () => activerPanneau('sampler'));

    // master
    lierSimple('mst-m0', etat.mastering, 'm0', 100, () => moteur && moteur.regler('master.mst', 'm0', etat.mastering.m0));
    lierSimple('mst-m1', etat.mastering, 'm1', 100, () => moteur && moteur.regler('master.mst', 'm1', etat.mastering.m1));
    lierSimple('mst-m2', etat.mastering, 'm2', 100, () => moteur && moteur.regler('master.mst', 'm2', etat.mastering.m2));
    lierSimple('mst-m3', etat.mastering, 'm3', 100, () => moteur && moteur.regler('master.mst', 'm3', etat.mastering.m3));
    lierSimple('mst-vol', etat.maitre, 'volume', 100, (v) => { if (moteur) moteur.regler('master.vol', 'gain', v * v * 1.1); majInfoMaster(); });
    lierSimple('mst-drive', etat.maitre, 'drive', 100, (v) => { if (moteur) moteur.regler('master.drive', 'drive', v); });
    $('mst-thr').addEventListener('input', () => { etat.maitre.compSeuil = +$('mst-thr').value; $('mst-thr-v').textContent = etat.maitre.compSeuil; if (moteur) moteur.regler('comp.master', 'threshold', etat.maitre.compSeuil); majInfoMaster(); sauverBientot(); });
    lierSimple('mst-amt', etat.maitre, 'compAmt', 100, (v) => { if (moteur) moteur.regler('comp.master', 'ratio', 1 + v * 11); majInfoMaster(); });

    // FX
    for (const [id, cle, facteur] of [['bbd-time', 'time', 100], ['bbd-fb', 'fb', 100], ['bbd-tone', 'tone', 100], ['bbd-ret', 'ret', 100]]) {
      lierSimple(id, etat.bbd, cle, facteur, () => { if (moteur) moteur.regler('bbd', cle, etat.bbd[cle]); });
    }
    $('bbd-sync').addEventListener('change', () => { etat.bbd.sync = $('bbd-sync').checked ? 1 : 0; if (moteur) moteur.regler('bbd', 'sync', etat.bbd.sync); sauverBientot(); });
    for (const [id, cle] of [['rev-size', 'size'], ['rev-damp', 'damp'], ['rev-pre', 'pre'], ['rev-ret', 'ret']]) {
      lierSimple(id, etat.reverb, cle, 100, () => { if (moteur) moteur.regler('reverb', cle, etat.reverb[cle]); });
    }
    for (const [id, cle] of [['pfx-mix', 'mix'], ['pfx-att', 'att'], ['pfx-hum', 'hum']]) {
      lierSimple(id, etat.pfx, cle, 100, () => { if (moteur) moteur.regler('fx.jeu', cle, etat.pfx[cle]); });
    }

    // DJ
    for (const [id, cle] of [['dj-mix', 'mix'], ['dj-att', 'att'], ['dj-hum', 'hum']]) {
      lierSimple(id, etat.dj, cle, 100, () => { if (moteur) moteur.regler('fx.dj', cle, etat.dj[cle]); });
    }
    $('dj-x').addEventListener('input', () => {
      const k = etat.dj.selection || 0;
      const v = +$('dj-x').value;
      etat.dj.x = etat.dj.x || Array(16).fill(0.5);
      etat.dj.x[k] = v;
      $('dj-x-v').textContent = Math.round(v * 100);
      if (moteur) { try { moteur.noeud('fx.dj').quantite(k, v); } catch (e) {} }
      sauverBientot();
    });
    $('dj-kill').addEventListener('click', () => {
      etat.dj.on = Array(16).fill(0);
      if (moteur) { try { moteur.noeud('fx.dj').kill(); } catch (e) {} }
      construirePads(); toast('effets DJ coupés');
    });

    // morph
    $('morph-a').addEventListener('click', () => { morphA = L.capturer(etat); majMorphDesc(); toast('état A figé'); });
    $('morph-b').addEventListener('click', () => { morphB = L.capturer(etat); majMorphDesc(); toast('état B figé'); });
    $('morph-echange').addEventListener('click', () => { const t = morphA; morphA = morphB; morphB = t; majMorphDesc(); });
    $('morph').addEventListener('input', appliquerMorphUI);
    $('morph-reset').addEventListener('click', () => { $('morph').value = '0'; appliquerMorphUI(); });
  }

  function marquerCiblesGlobales() {
    const map = {
      'mst-m0': 'mastering.m0', 'mst-m1': 'mastering.m1', 'mst-m2': 'mastering.m2', 'mst-m3': 'mastering.m3',
      'mst-vol': 'master.volume', 'mst-drive': 'master.drive', 'mst-thr': 'master.compSeuil', 'mst-amt': 'master.compAmt',
      'mst-preset': 'mastering.preset',
      'bbd-time': 'bbd.time', 'bbd-fb': 'bbd.fb', 'bbd-tone': 'bbd.tone', 'bbd-ret': 'bbd.ret', 'bbd-sync': 'bbd.sync',
      'rev-size': 'reverb.size', 'rev-damp': 'reverb.damp', 'rev-pre': 'reverb.pre', 'rev-ret': 'reverb.ret',
      'pfx-mix': 'pfx.mix', 'pfx-att': 'pfx.att', 'pfx-hum': 'pfx.hum',
      'dj-mix': 'dj.mix', 'dj-att': 'dj.att', 'dj-hum': 'dj.hum', 'dj-x': 'dj.intensite',
      'morph': 'morph.position',
      'btn-play': 'transport.play', 'btn-stop': 'transport.stop',
      'bpm': 'tempo', 'swing': 'swing',
    };
    for (const id in map) {
      const e = $(id);
      if (e && !e.dataset.cible) e.dataset.cible = map[id];
    }
  }

  function activerPanneau(nom) {
    const modules = ['sampler', 'fredonne', 'parole'];
    const estModule = modules.indexOf(nom) >= 0;
    if (!estModule) dernierPanneau = nom;
    const atelier = $('atelier');
    atelier.classList.toggle('module-ouvert', estModule);
    $('module-fermer').hidden = !estModule;
    document.querySelectorAll('.module-btn').forEach((b) => b.classList.toggle('actif', b.dataset.module === nom));
    document.querySelectorAll('.onglet').forEach((b) => b.classList.toggle('actif', b.dataset.panneau === nom));
    document.querySelectorAll('.panneau-page').forEach((p) => p.classList.toggle('actif', p.dataset.page === nom));
    if (nom === 'audio') mesurerAudio();
    requestAnimationFrame(() => {
      if (nom === 'sampler' && window.SAMPLER) SAMPLER.rafraichir();
      if (nom === 'fredonne' && window.FREDONNE) FREDONNE.rafraichir();
      if (nom === 'parole' && window.TTS) TTS.rafraichir();
    });
  }

  // =========================================================== clavier physique
  function clavierPhysique(ev) {
    const cible = ev.target;
    if (cible && /INPUT|SELECT|TEXTAREA/.test(cible.tagName)) return;
    if (ev.code === 'Space') { ev.preventDefault(); if (enMarche) arreterSequence(); else lancerSequence(); return; }
    if (ev.code === 'BracketLeft') { etat.octave = Math.max(0, etat.octave - 1); dessinerClavier(); return; }
    if (ev.code === 'BracketRight') { etat.octave = Math.min(6, etat.octave + 1); dessinerClavier(); return; }
    const offset = L.CLAVIER_ORDI[ev.code];
    if (offset == null || ev.repeat) return;
    if (touchesEnfoncees.has(ev.code)) return;
    const midi = (etat.octave + 1) * 12 + offset;
    touchesEnfoncees.set(ev.code, midi);
    noteOnMidi(midi);
  }
  function clavierPhysiqueRelacher(ev) {
    const midi = touchesEnfoncees.get(ev.code);
    if (midi == null) return;
    touchesEnfoncees.delete(ev.code);
    noteOffMidi(midi);
  }

  // =========================================================== init
  async function init() {
    initSelecteursAudio();
    creerPistes();
    construireSequence();
    dessinerClavier();
    construirePads();
    lierControles();
    reglagesVersUI();
    marquerCiblesGlobales();
    initMIDI();
    document.addEventListener('keydown', clavierPhysique);
    document.addEventListener('keyup', clavierPhysiqueRelacher);
    window.addEventListener('blur', () => { touchesEnfoncees.clear(); pointeurs.clear(); relacherSustain(); if (window.SAMPLER) SAMPLER.stop(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) arreterSequence();
      else if (!chargeTimer) chargeTimer = setTimeout(boucleCharge, 1000);
    });
    $('fichier-sample').addEventListener('change', async (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      if (window.SAMPLER) await SAMPLER.chargerFichier(f);
      ev.target.value = '';
    });
    // un appui sur la page débloque l'audio iOS
    document.addEventListener('pointerdown', function debloquer() {
      if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
    }, { once: false });
    requestAnimationFrame(boucleVue);
    requestAnimationFrame(boucleMesures);
    chargeTimer = setTimeout(boucleCharge, 1000);
    initModules();
    const ok = await demarrerAudio();
    if (ok) journaliser('TAMBOUR MIXER prêt');
    setTimeout(mesurerAudio, 1200);
  }

  // =========================================================== modules (sampler, fredonne, parole)
  let dernierPanneau = 'master';

  function initModules() {
    window.APP = API;
    if (window.SAMPLER) SAMPLER.init(API);
    if (window.FREDONNE) FREDONNE.init(API);
    if (window.TTS) TTS.init(API);
    document.querySelectorAll('.module-btn').forEach((b) => {
      b.addEventListener('click', () => activerPanneau(b.dataset.module));
    });
    $('module-fermer').addEventListener('click', () => activerPanneau(dernierPanneau));
    $('charger-sample').addEventListener('click', () => { activerPanneau('sampler'); setTimeout(() => $('fichier-sample').click(), 60); });
  }

  function entreePiste(i) {
    if (!moteur) return null;
    try { return moteur.noeud('t' + (i + 1)).entree; } catch (e) { return null; }
  }

  function sourcePiste(i) {
    if (!moteur) return null;
    try { return moteur.noeud('s' + (i + 1)); } catch (e) { return null; }
  }

  function jouerNotePiste(i, midi, vel, temps, duree) {
    const src = sourcePiste(i);
    if (!src) return false;
    if (etat.pistes[i].instrument === 'sampler') {
      if (window.SAMPLER) SAMPLER.jouer(i, midi, vel, temps, duree);
      return true;
    }
    if (src.noteOn) {
      src.noteOn(midi, vel, temps == null ? ctx.currentTime : temps);
      src.noteOff(midi, (temps == null ? ctx.currentTime : temps) + Math.max(0.03, duree || 0.2));
      return true;
    }
    if (src.joue) { src.joue(midi, vel, temps == null ? ctx.currentTime : temps); return true; }
    if (src.coup) { src.coup(midi, vel, temps == null ? ctx.currentTime : temps); return true; }
    return false;
  }

  const API = {
    get ctx() { return ctx; },
    get moteur() { return moteur; },
    get etat() { return etat; },
    get enMarche() { return enMarche; },
    get bpm() { return etat.bpm; },
    get pisteActive() { return pisteActive; },
    get logique() { return L; },
    entreePiste, sourcePiste, jouerNotePiste,
    changerInstrument,
    noteOnMidi, noteOffMidi,
    demarrerAudio, lancerSequence, arreterSequence,
    construireSequence, majSequence,
    toast, journaliser,
    sauver: sauverBientot,
    setPisteActive(i) {
      pisteActive = Math.max(0, Math.min(7, i | 0));
      etat.pisteActive = pisteActive + 1;
      majPistes(); dessinerClavier(); sauverBientot();
    },
    reglerPiste(i, nom, valeur) { if (moteur) { try { moteur.regler('t' + (i + 1), nom, valeur); } catch (e) {} } },
    reglerSource(i, nom, valeur) {
      const n = sourcePiste(i);
      if (n && n.regler) { try { n.regler(nom, valeur); } catch (e) {} }
    },
    envoyerSource(i, message) {
      const n = sourcePiste(i);
      if (n && n.envoyer) { try { n.envoyer(message); } catch (e) {} }
    },
    activerPanneau,
  };

  window.addEventListener('DOMContentLoaded', init);
})();

