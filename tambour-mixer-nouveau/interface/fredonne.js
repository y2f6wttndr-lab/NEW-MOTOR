/* TAMBOUR MIXER — FREDONNE : une voix au micro → des notes
 *
 * Capture PCM au micro (avec compte 4 temps facultatif), transcription par
 * TB_FREDONNE (YIN, tonalité, grille), affichage en piano-roll, écoute, écriture
 * dans le séquenceur de la piste active et export .mid.
 * Mode BEATBOX : détection des attaques → grosse caisse, caisse claire, charleston.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
(function (G) {
  'use strict';

  const FM = G.TB_FREDONNE;
  let APP = null, ctx = null;
  let flux = null, capture = null, recGain = null, source = null;
  let morceaux = [], decalage = 0, recTime = 0, recMax = 0, minuterie = 0, compte = true;
  let niveau = 0, niveauTimer = 0;
  let role = 0, mesures = 2, racine = -1, grille = 3, gamme = 0, octave = 0;
  let result = null, mono = null, timers = [];
  let enregistrement = false, sel = -1, boucle = 0;
  let pile = [], refaire = [];
  let boucleTimer = 0;

  const ROLES = ['MÉLODIE', 'BASSE', 'BATTERIE'];
  const MESURES = [1, 2, 4];
  const GRILLES = [{ n: 'LIBRE', d: 0 }, { n: '1/4', d: 1 }, { n: '1/8', d: 2 }, { n: '1/16', d: 4 }];
  const GAMMES = [
    { n: 'AUTO', s: null }, { n: 'MAJEUR', s: 'maj' }, { n: 'MINEUR', s: 'min' },
    { n: 'PENTA MAJ', s: 'pmaj' }, { n: 'PENTA MIN', s: 'pmin' }, { n: 'BLUES', s: 'blues' }, { n: 'CHROMATIQUE', s: 'chrom' },
  ];
  const OCTAVES = [-2, -1, 0, 1, 2];

  const $ = (id) => document.getElementById(id);
  const nomNote = (n) => (APP ? FM.nn(n) : String(n));
  const beat = () => 60 / Math.max(30, APP ? APP.bpm : 120);
  const dureePrise = () => mesures * 4 * beat();
  const piste = () => (APP ? APP.pisteActive : 0);
  const pasGrille = () => { const g = GRILLES[grille].d; return g ? beat() / g : 0; };

  function toast(m) { if (APP && APP.toast) APP.toast(m); }

  // ---------------------------------------------------------------- sélecteurs
  function cycle(id, liste, get, set, fmt) {
    const el = $(id);
    if (!el) return;
    el.querySelectorAll('.fleche').forEach((b) => b.addEventListener('click', () => {
      const dir = +b.dataset.dir || 1;
      set((get() + dir + liste.length) % liste.length);
      el.querySelector('.sel-valeur').textContent = fmt(get());
      if (id === 'fred-grille' || id === 'fred-gamme' || id === 'fred-octave') raffraichir();
    }));
    el.querySelector('.sel-valeur').textContent = fmt(get());
  }

  // ---------------------------------------------------------------- micro
  function clic(t) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 1400; o.type = 'sine';
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.25, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + 0.06);
  }

  function arreter() {
    clearTimeout(minuterie); minuterie = 0;
    cancelAnimationFrame(niveauTimer); niveauTimer = 0;
    if (enregistrement && (capture || source)) {
      enregistrement = false;
      terminer();
    }
    timers.forEach((t) => clearTimeout(t)); timers = [];
    clearTimeout(boucleTimer); boucleTimer = 0;
    if (APP && APP.moteur) {
      for (let i = 0; i < 8; i++) {
        const n = APP.sourcePiste && APP.sourcePiste(i);
        if (n && n.toutesNotesOff) { try { n.toutesNotesOff(); } catch (e) {} }
      }
    }
  }

  async function demarrer() {
    if (enregistrement) { arreter(); return; }
    if (!(await assurerAudio())) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('MICRO INDISPONIBLE'); return; }
    try {
      flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) { toast('MICRO REFUSÉ'); if (APP) APP.journaliser('fredonne : micro refusé · ' + e.message); return; }
    morceaux = []; recTime = 0; result = null; mono = null;
    decalage = compte ? 4 * beat() : 0;
    recMax = dureePrise() + decalage;
    source = ctx.createMediaStreamSource(flux);
    capture = ctx.createScriptProcessor(2048, 1, 1);
    recGain = ctx.createGain(); recGain.gain.value = 0;
    capture.onaudioprocess = (ev) => {
      if (!enregistrement) return;
      const d = ev.inputBuffer.getChannelData(0);
      morceaux.push(new Float32Array(d));
      recTime += d.length / ctx.sampleRate;
      let p = 0; for (let i = 0; i < d.length; i += 4) p = Math.max(p, Math.abs(d[i]));
      niveau = niveau * 0.7 + p * 0.3;
      if (recTime >= recMax) arreter();
    };
    source.connect(capture); capture.connect(recGain); recGain.connect(ctx.destination);
    enregistrement = true;
    majBoutons();
    jouerCompte();
    minuterie = setTimeout(arreter, recMax * 1000 + 80);
    boucleNiveau();
    $('fred-infos').textContent = 'ENREGISTREMENT · ' + mesures + ' MESURE' + (mesures > 1 ? 'S' : '') + (compte ? ' APRÈS 4 TEMPS' : '') + ' · fredonnez';
    $('fred-liste').innerHTML = '';
    dessinerOnde();
    dessinerNotes();
  }

  async function assurerAudio() {
    if (!ctx && APP && APP.ctx) ctx = APP.ctx;
    if (ctx) return true;
    if (APP && APP.demarrerAudio) { await APP.demarrerAudio(); ctx = APP.ctx; return !!ctx; }
    return false;
  }

  function jouerCompte() {
    if (!compte || !ctx) return;
    const t0 = ctx.currentTime + 0.08, b = beat();
    for (let k = 0; k < 4; k++) clic(t0 + k * b);
  }

  function terminer() {
    if (!capture) return;
    try { capture.onaudioprocess = null; capture.disconnect(); } catch (e) {}
    try { source.disconnect(); } catch (e) {}
    try { recGain.disconnect(); } catch (e) {}
    capture = null; source = null; recGain = null;
    if (flux) { try { flux.getTracks().forEach((t) => t.stop()); } catch (e) {} flux = null; }
    cancelAnimationFrame(niveauTimer); niveauTimer = 0;
    majBoutons();

    let n = 0; morceaux.forEach((x) => { n += x.length; });
    if (!n) { toast('RIEN ENREGISTRÉ'); return; }
    const total = ctx.sampleRate;
    const b = ctx.createBuffer(1, n, total);
    const d = b.getChannelData(0);
    let o = 0; morceaux.forEach((x) => { d.set(x, o); o += x.length; });
    // enlève le compte
    const coupe = Math.min(n - 1, Math.floor(decalage * total));
    mono = coupe > 0 ? d.slice(coupe) : d.slice(0);
    morceaux = [];
    const niv = FM.niveau(mono);
    if (niv.crete < 0.04) { toast('PRISE TROP FAIBLE'); mono = null; dessinerOnde(); return; }
    if (niv.crete < 0.75) mono = FM.normaliser(mono, 0.9);
    analyser();
  }

  function analyser() {
    if (!mono || !mono.length) return;
    const sr = ctx.sampleRate;
    const g = pasGrille();
    try {
      if (role === 2) {
        const notes = FM.drums(mono, sr, { grid: g });
        result = { notes, key: null, scale: null, keys: [], role: 2, grid: g, duree: mono.length / sr };
      } else {
        const sc = GAMMES[gamme].s;
        const r = FM.transcribe(mono, sr, {
          lo: role === 1 ? 60 : 80, hi: role === 1 ? 700 : 1100,
          key: racine >= 0 ? racine : null, scale: sc, oct: OCTAVES[octave], grid: g, minD: 0.08,
        });
        result = Object.assign({}, r, { role, grid: g, duree: mono.length / sr });
      }
    } catch (e) {
      toast('ANALYSE IMPOSSIBLE');
      if (APP) APP.journaliser('fredonne : ' + e.message);
      return;
    }
    const notes = result.notes || [];
    const niv = FM.niveau(mono);
    if (!notes.length) {
      toast('AUCUNE NOTE · RECOMMENCEZ PLUS PRÈS DU MICRO');
      $('fred-infos').textContent = 'aucune note trouvée · crête ' + Math.round(niv.crete * 100) + ' %' +
        (niv.sature > 0.02 ? ' · prise saturée' : '');
    } else {
      const k = result.role === 2 ? null : result.key;
      $('fred-infos').textContent = notes.length + ' note' + (notes.length > 1 ? 's' : '') +
        (result.role === 2 ? ' · batterie' : (k != null ? ' · tonalité ' + FM.NAMES[k] + ' ' + result.scale : '')) +
        ' · crête ' + Math.round(niv.crete * 100) + ' %' +
        (niv.sature > 0.02 ? ' · SATURÉ' : '') +
        (notes.some((x) => x.doute) ? ' · notes douteuses en rouge' : '');
    }
    sel = -1;
    dessinerOnde(); dessinerNotes(); majListe(); majBoutons(); majEdition();
  }

  function boucleNiveau() {
    const z = $('fred-niveau');
    if (z) z.style.width = Math.min(100, niveau * 160) + '%';
    if (enregistrement) niveauTimer = requestAnimationFrame(boucleNiveau);
  }

  function majBoutons() {
    const b = $('fred-micro');
    if (b) { b.classList.toggle('actif', enregistrement); b.textContent = enregistrement ? '■ ARRÊTER' : '● MICRO'; }
    const s = $('fred-stop');
    if (s) s.disabled = !enregistrement && !timers.length;
    ['fred-jouer', 'fred-vers-motif', 'fred-midi'].forEach((id) => { const e = $(id); if (e) e.disabled = !result || !result.notes.length; });
  }

  // ---------------------------------------------------------------- notes : sélection, correction, undo
  function photo() {
    return JSON.stringify({
      notes: result ? result.notes.map((n) => Object.assign({}, n)) : [],
      key: result ? result.key : 0, scale: result ? result.scale : 'maj', role,
      mesures, racine, gamme, octave, sel,
    });
  }
  function memo() {
    if (!result) return;
    pile.push(photo()); if (pile.length > 40) pile.shift(); refaire = [];
  }
  function poserPhoto(str) {
    const o = JSON.parse(str);
    if (!result) result = { notes: [], key: 0, scale: 'maj', role, grid: pasGrille(), duree: 0 };
    result.notes = o.notes; result.key = o.key; result.scale = o.scale;
    role = o.role; mesures = o.mesures; racine = o.racine; gamme = o.gamme; octave = o.octave; sel = o.sel;
    dessinerNotes(); majListe(); majEdition();
  }
  function annuler() { if (!pile.length) { toast('RIEN À ANNULER DANS FREDONNE'); return; } refaire.push(photo()); poserPhoto(pile.pop()); }
  function retablir() { if (!refaire.length) { toast('RIEN À RÉTABLIR'); return; } pile.push(photo()); poserPhoto(refaire.pop()); }
  function noteSel() { return result && sel >= 0 ? result.notes[sel] : null; }
  function selectionner(k) {
    sel = (k >= 0 && result && k < result.notes.length) ? k : -1;
    dessinerNotes(); majListe(); majEdition();
  }
  function corriger(delta) {
    const n = noteSel(); if (!n) { toast('TOUCHEZ UNE NOTE'); return; }
    memo(); n.p = Math.max(0, Math.min(127, Math.round(n.p) + delta)); n.doute = false;
    dessinerNotes(); majListe(); majEdition();
  }
  function tonic() {
    const n = noteSel(); if (!n || !result) return;
    const sc = result.scale || GAMMES[gamme].s || 'maj';
    memo(); n.p = Math.max(0, Math.min(127, FM.snap(n.p, result.key | 0, sc))); n.doute = false;
    dessinerNotes(); majListe(); majEdition();
  }
  function supprimerNote() {
    if (!noteSel()) { toast('TOUCHEZ UNE NOTE'); return; }
    memo(); result.notes.splice(sel, 1); sel = -1;
    dessinerNotes(); majListe(); majEdition(); majBoutons();
  }
  function velocite(v) {
    const n = noteSel(); if (!n) return;
    n.v = Math.max(0.1, Math.min(1, v / 100));
  }
  function majEdition() {
    const n = noteSel();
    const z = $('fred-sel'); if (z) z.textContent = n ? 'NOTE ' + (sel + 1) + ' · ' + nomNote(n.p) + (n.doute ? ' · À VÉRIFIER' : '') : 'NOTE —';
    const vel = $('fred-vel'); if (vel && n) { const v = Math.round((n.v == null ? 0.9 : n.v) * 100); vel.value = v; const b = $('fred-vel-v'); if (b) b.textContent = v; }
    ['fred-moins', 'fred-plus', 'fred-oct-moins', 'fred-oct-plus', 'fred-tonique', 'fred-suppr'].forEach((id) => { const e = $(id); if (e) e.disabled = !n; });
    const b = $('fred-boucle'); if (b) b.classList.toggle('actif', !!boucle);
  }

  // ---------------------------------------------------------------- JSON
  function exporterJSON() {
    if (!result) { toast('AUCUNE PRISE'); return; }
    const o = { format: 'fredonne', version: 1, bpm: APP.bpm, role, mesures, racine, gamme, octave, key: result.key, scale: result.scale, notes: result.notes };
    const blob = new Blob([JSON.stringify(o, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'fredonne.json';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 600);
    toast('FREDONNE EXPORTÉ EN JSON');
  }
  function ouvrirJSON(f) {
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const o = JSON.parse(r.result);
        if (!o || !Array.isArray(o.notes)) throw new Error('format');
        role = Math.max(0, Math.min(2, o.role | 0)); mesures = MESURES.includes(o.mesures) ? o.mesures : 2;
        racine = o.racine == null ? -1 : o.racine | 0; gamme = o.gamme | 0; octave = o.octave | 0;
        result = { notes: o.notes, key: o.key | 0, scale: o.scale || 'maj', role, grid: pasGrille(), duree: 0 };
        sel = -1; pile = []; refaire = [];
        dessinerOnde(); dessinerNotes(); majListe(); majEdition(); majBoutons();
        toast('FREDONNE OUVERT · ' + o.notes.length + ' NOTES');
      } catch (e) { toast('FICHIER FREDONNE INVALIDE'); }
    };
    r.readAsText(f);
  }

  function assurerInstrument() {
    const i = piste(), id = APP.etat.pistes[i].instrument;
    if (role === 2) { if (id !== 'batterie') APP.changerInstrument(i, 'batterie'); }
    else if (role === 1) { if (id !== 'bassline' && id !== 'acid' && id !== 'fm') APP.changerInstrument(i, 'bassline'); }
    else if (id === 'batterie' || id === 'sampler') APP.changerInstrument(i, 'fm');
  }

  function jouer() {
    if (!ctx || !result || !result.notes.length) return;
    arreter();
    const i = piste();
    assurerInstrument();
    const t0 = ctx.currentTime + 0.15;
    const notes = result.notes;
    notes.forEach((n) => {
      const t = t0 + n.t;
      const d = Math.max(0.06, n.d || 0.12);
      const ok = APP.jouerNotePiste(i, Math.max(0, Math.min(127, Math.round(n.p))), n.v == null ? 0.9 : n.v, t, d);
      if (!ok) return;
    });
    const fin = Math.max.apply(null, notes.map((n) => n.t + n.d));
    const z = setTimeout(() => { timers = []; majBoutons(); }, (fin + 0.3) * 1000);
    timers.push(z);
    if (boucle) boucleTimer = setTimeout(() => { if (boucle) jouer(); }, Math.max(0.5, fin + 0.2) * 1000);
    toast('LECTURE · PISTE ' + (i + 1) + ' · ' + notes.length + ' NOTES');
  }

  function versMotif() {
    if (!result || !result.notes.length) { toast('AUCUNE NOTE À ÉCRIRE'); return; }
    const i = piste();
    const motif = APP.etat.motif.pistes[i];
    if (!motif) return;
    const long = Math.max(16, APP.etat.longueur | 0);
    for (let s = 0; s < long; s++) { const p = motif.pas[s]; if (p) { p.on = 0; p.acc = 0; } }
    const pas = (60 / Math.max(30, APP.bpm)) / 4;
    let ecrites = 0;
    for (const n of result.notes) {
      if (n.t < 0) continue;
      const s = Math.round(n.t / pas) % long;
      const p = motif.pas[s] || (motif.pas[s] = APP.logique.etape());
      p.on = 1; p.note = Math.max(0, Math.min(127, Math.round(n.p))); p.vel = 0.9; p.acc = 0;
      ecrites++;
    }
    assurerInstrument();
    APP.construireSequence(); APP.majSequence(); APP.sauver();
    toast(ecrites + ' NOTES ÉCRITES DANS LA PISTE ' + (i + 1));
  }

  function exporterMidi() {
    if (!result || !result.notes.length) { toast('AUCUNE NOTE À EXPORTER'); return; }
    try {
      const data = FM.encodeMidi(result.notes, APP.bpm);
      const blob = new Blob([data], { type: 'audio/midi' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'fredonne-' + APP.bpm + 'bpm.mid';
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
      toast('FICHIER .MID EXPORTÉ');
    } catch (e) { toast('EXPORT IMPOSSIBLE'); }
  }

  function effacer() {
    arreter();
    result = null; mono = null; morceaux = []; sel = -1; pile = []; refaire = []; boucle = 0;
    const l = $('fred-liste'); if (l) l.innerHTML = '';
    const i = $('fred-infos'); if (i) i.textContent = 'aucune prise · touchez MICRO pour fredonner';
    dessinerOnde(); dessinerNotes(); majBoutons(); majEdition();
  }

  // ---------------------------------------------------------------- dessin
  function dessinerOnde() {
    const c = $('fred-onde');
    if (!c) return;
    const dpr = Math.min(2, G.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(c.clientWidth || 880)), h = 70;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.fillStyle = '#090807'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#2c241d'; x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke();
    if (!mono || !mono.length) {
      x.fillStyle = '#5c5147'; x.font = '10px monospace'; x.textAlign = 'center';
      x.fillText(enregistrement ? 'ENREGISTREMENT…' : 'AUCUNE PRISE', w / 2, h / 2 - 7);
      return;
    }
    const pas = mono.length / w;
    x.strokeStyle = '#7fb7d8'; x.beginPath();
    for (let px = 0; px < w; px++) {
      let mn = 1, mx = -1;
      const a = Math.floor(px * pas), z = Math.max(a + 1, Math.floor((px + 1) * pas));
      for (let i = a; i < z; i += Math.max(1, Math.floor((z - a) / 40))) {
        const v = mono[i]; if (v < mn) mn = v; if (v > mx) mx = v;
      }
      if (mx < mn) { mn = 0; mx = 0; }
      x.moveTo(px + 0.5, h / 2 - mx * h * 0.42);
      x.lineTo(px + 0.5, h / 2 - mn * h * 0.42);
    }
    x.stroke();
  }

  function dessinerNotes() {
    const c = $('fred-notes');
    if (!c) return;
    const dpr = Math.min(2, G.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(c.clientWidth || 880)), h = 230;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.fillStyle = '#090807'; x.fillRect(0, 0, w, h);
    const notes = result && result.notes ? result.notes : [];
    if (!notes.length) {
      x.fillStyle = '#5c5147'; x.font = '11px monospace'; x.textAlign = 'center';
      x.fillText('LES NOTES APPARAISSENT ICI', w / 2, h / 2);
      return;
    }
    let mn = 127, mx = 0, tmax = 0.01;
    notes.forEach((n) => { mn = Math.min(mn, n.p); mx = Math.max(mx, n.p); tmax = Math.max(tmax, n.t + n.d); });
    mn = Math.max(0, mn - 2); mx = Math.min(127, mx + 2);
    const gr = pasGrille();
    // grille
    x.strokeStyle = '#241d17'; x.lineWidth = 1;
    for (let t = 0; t <= tmax + 1e-6; t += (gr || tmax / 8)) {
      const px = (t / tmax) * w;
      x.beginPath(); x.moveTo(px, 0); x.lineTo(px, h); x.stroke();
    }
    const y = (p) => h - 14 - ((p - mn) / Math.max(1, mx - mn)) * (h - 28);
    // noms de notes (quelques lignes)
    x.font = '8px monospace'; x.textAlign = 'left';
    for (let p = mx; p >= mn; p--) {
      if (p % 12 !== 0) continue;
      x.fillStyle = '#3a3028'; x.fillRect(0, y(p), 26, 1);
      x.fillStyle = '#6a5a46'; x.fillText(nomNote(p), 2, y(p) - 2);
    }
    // notes
    notes.forEach((n, i) => {
      const px = (n.t / tmax) * w, pw = Math.max(3, (n.d / tmax) * w - 1);
      const py = y(n.p);
      x.fillStyle = n.doute ? '#c05a4a' : (n.p % 12 === 0 ? '#e9b44c' : '#7fb7d8');
      x.fillRect(px, py - 5, pw, 10);
      x.strokeStyle = n.doute ? '#ff8f6a' : '#1a1410'; x.lineWidth = 1; x.strokeRect(px + 0.5, py - 4.5, pw - 1, 9);
      if (i === sel) { x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(px + 1, py - 5.5, pw - 2, 11); }
    });
    // légende temps
    x.fillStyle = '#6a5a46'; x.font = '8px monospace'; x.textAlign = 'right';
    x.fillText(tmax.toFixed(1) + ' s', w - 4, h - 4);
  }

  function majListe() {
    const z = $('fred-liste');
    if (!z) return;
    const notes = result && result.notes ? result.notes : [];
    z.innerHTML = '';
    if (!notes.length) return;
    notes.slice(0, 48).forEach((n, i) => {
      const d = document.createElement('div');
      d.className = 'fred-note' + (n.doute ? ' doute' : '') + (i === sel ? ' sel' : '');
      d.innerHTML = '<span>' + String(i + 1).padStart(2, '0') + '</span><b>' + nomNote(Math.round(n.p)) + '</b><small>' +
        n.t.toFixed(2) + ' s · ' + Math.round((n.d || 0) * 1000) + ' ms' + (n.doute ? ' · À VÉRIFIER' : '') + '</small>';
      d.addEventListener('click', () => selectionner(i));
      z.appendChild(d);
    });
    if (notes.length > 48) {
      const d = document.createElement('div');
      d.className = 'fred-note'; d.innerHTML = '<span>…</span><b>' + (notes.length - 48) + ' AUTRES</b><small></small>';
      z.appendChild(d);
    }
  }

  // ---------------------------------------------------------------- init
  function init(app) {
    APP = app;
    if (!$('fred-micro')) return;
    cycle('fred-mode', ROLES, () => role, (v) => { role = v; }, (v) => ROLES[v]);
    cycle('fred-duree', MESURES, () => MESURES.indexOf(mesures), (v) => { mesures = MESURES[v]; }, (v) => v + ' MESURE' + (v > 1 ? 'S' : ''));
    const RACINES = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    cycle('fred-racine', RACINES, () => RACINES.indexOf(racine), (v) => { racine = v; }, (v) => (v < 0 ? 'AUTO' : FM.NAMES[v]));
    const PISTES = [0, 1, 2, 3, 4, 5, 6, 7];
    cycle('fred-piste', PISTES, () => piste(), (v) => { APP.setPisteActive(v); }, (v) => 'T' + (v + 1));
    cycle('fred-grille', GRILLES, () => grille, (v) => { grille = v; }, (v) => GRILLES[v].n);
    cycle('fred-gamme', GAMMES, () => gamme, (v) => { gamme = v; }, (v) => GAMMES[v].n);
    cycle('fred-octave', OCTAVES, () => OCTAVES.indexOf(octave), (v) => { octave = OCTAVES[v]; }, (v) => (v > 0 ? '+' : '') + v);
    $('fred-compte').checked = compte;
    $('fred-compte').addEventListener('change', () => { compte = $('fred-compte').checked; });
    $('fred-micro').addEventListener('click', demarrer);
    $('fred-stop').addEventListener('click', arreter);
    $('fred-jouer').addEventListener('click', jouer);
    $('fred-vers-motif').addEventListener('click', versMotif);
    $('fred-midi').addEventListener('click', exporterMidi);
    $('fred-effacer').addEventListener('click', effacer);
    $('fred-moins').addEventListener('click', () => corriger(-1));
    $('fred-plus').addEventListener('click', () => corriger(1));
    $('fred-oct-moins').addEventListener('click', () => corriger(-12));
    $('fred-oct-plus').addEventListener('click', () => corriger(12));
    $('fred-tonique').addEventListener('click', tonic);
    $('fred-suppr').addEventListener('click', supprimerNote);
    $('fred-vel').addEventListener('input', () => { velocite(+$('fred-vel').value); const b = $('fred-vel-v'); if (b) b.textContent = $('fred-vel').value; });
    $('fred-boucle').addEventListener('click', () => { boucle = boucle ? 0 : 1; majEdition(); toast(boucle ? 'BOUCLE ACTIVÉE' : 'BOUCLE COUPÉE'); });
    $('fred-undo').addEventListener('click', annuler);
    $('fred-redo').addEventListener('click', retablir);
    $('fred-json').addEventListener('click', exporterJSON);
    $('fred-ouvrir').addEventListener('click', () => $('fred-json-file').click());
    $('fred-json-file').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) ouvrirJSON(f); e.target.value = ''; });
    G.addEventListener('resize', () => { dessinerOnde(); dessinerNotes(); });
    majBoutons(); majEdition();
  }

  function rafraichir() {
    if (!APP) return;
    dessinerOnde(); dessinerNotes(); majBoutons(); majEdition();
  }

  G.FREDONNE = {
    init, rafraichir,
    get result() { return result; },
    get mono() { return mono; },
    brancher(c) { ctx = c; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
