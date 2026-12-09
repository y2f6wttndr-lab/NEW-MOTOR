/* TAMBOUR MIXER — SAMPLER complet (interface + lecture)
 *
 * 4 banques de 16 pads (notes 36 à 51), import de fichier, enregistrement au micro,
 * forme d'onde avec début / fin / boucle, sens inversé, hauteur, gain, pan, polyphonie,
 * découpe en tranches et écriture du motif.
 *
 * Le son est joué dans le fil principal par des AudioBufferSourceNode reliés à
 * l'entrée de tranche du moteur isolé (t1…t8) : le fader, le drive, le filtre, les
 * envois et les effets globaux de la piste s'appliquent normalement.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
(function (G) {
  'use strict';

  let APP = null, ctx = null, moteur = null;
  const buffers = new Map();   // pad global (0–63) → AudioBuffer
  const inverses = new Map();  // pad global → AudioBuffer inversé
  const bruts = new Map();     // pad global → ArrayBuffer d'origine (re-décodage)
  const actifs = [];           // { src, gain, pad, piste, mode, src2 }
  let decoupeN = 16;
  const DECOUPES = [2, 4, 8, 16, 32, 64];
  let drag = null;
  let enregistreur = null, flux = null, morceaux = [], minuterieRec = 0, capture = null, recGain = null;
  let recTime = 0;

  // ------------------------------------------------------------------
  // Moteur d'échantillons d'origine (moteur/modules/module-echantillons.js)
  // Quand il est présent, c'est LUI qui joue : mêmes zones, même polyphonie,
  // mêmes groupes, mêmes boucles ping-pong / fondu, même MIDI de pad.
  // Notre écran ne fait que régler les zones de ses banques.
  // ------------------------------------------------------------------
  const SMP = G.SMP || null;
  const smpBanks = [null, null, null, null];
  let smpReady = false, smpInit = null;
  const sauverSMP = [0, 0, 0, 0];

  function apiSMP(g) {
    const base = {
      bank: smpBanks[banque()] ? smpBanks[banque()].id : '', smp: sel(), map: 1, mode: 0,
      start: 0, end: 1, rev: 0, tune: 0, atk: 0.001, dec: 1, sus: 1, rel: 0.08,
      cut: 20000, res: 0, ftype: 0, vel: 0.7, gain: 1, pan: 0,
      poly: g != null ? Math.max(1, Math.min(8, pad(g).poly | 0 || 1)) : 8,
    };
    return {
      ctx,
      G: { V: Array.from({ length: 8 }, (_, i) => ({ inp: APP.entreePiste(i) })) },
      S: { kit: { v: Array.from({ length: 8 }, (_, i) => ({ type: 'sample', root: APP.etat.pistes[i].root || 60, p: Object.assign({}, base) })) } },
    };
  }

  function syncSMP(g) {
    const b = g >> 4, k = g & 15, B = smpBanks[b];
    if (!B || !B.zones || !B.zones[k]) return;
    const z = B.zones[k], p = pad(g);
    z.a = p.start; z.b = p.end; z.rev = p.reverse ? 1 : 0; z.md = p.mode | 0;
    z.root = p.racine; z.tune = p.tune; z.gain = p.gain; z.pan = p.pan;
    z.atk = p.atk; z.rel = p.rel; z.cut = p.cut; z.grp = p.grp; z.pp = p.pp;
    z.xf = p.xf; z.thru = p.thru; z.dk = p.dk; z.mo = p.mo; z.mch = p.ch; z.mnote = p.mnote;
    clearTimeout(sauverSMP[b]);
    sauverSMP[b] = setTimeout(() => { if (B) SMP.padsSave(B).catch(() => {}); }, 500);
  }

  function chargerBanque(b, B) {
    for (let k = 0; k < 16; k++) {
      const g = b * 16 + k, z = B.zones[k], p = pad(g);
      if (!z || !(z.smp >= 0) || !B.samples[z.smp] || !B.samples[z.smp].buf) continue;
      buffers.set(g, B.samples[z.smp].buf); inverses.delete(g);
      p.nom = (z.n || '').slice(0, 22);
      p.start = z.a == null ? 0 : z.a;
      p.end = z.b == null ? 1 : z.b;
      p.reverse = z.rev ? 1 : 0;
      p.mode = z.md == null ? 1 : z.md;
      p.racine = z.root == null ? 36 + k : z.root;
      p.tune = z.tune || 0;
      p.gain = z.gain == null ? 1 : z.gain;
      p.pan = z.pan || 0;
      p.atk = z.atk == null ? 0.001 : z.atk; p.rel = z.rel == null ? 0.05 : z.rel;
      p.cut = z.cut == null ? 1 : z.cut; p.grp = z.grp | 0; p.pp = z.pp ? 1 : 0;
      p.xf = z.xf || 0; p.thru = z.thru ? 1 : 0; p.dk = z.dk || 0;
      p.mo = z.mo ? 1 : 0; p.ch = z.mch || z.ch || 1; p.mnote = z.mnote == null ? 36 + k : z.mnote;
    }
  }

  function initSMP() {
    if (!SMP || !SMP.player) return Promise.resolve(false);
    if (smpInit) return smpInit;
    smpInit = (async () => {
      try {
        await SMP.load();
        for (let b = 0; b < 4; b++) {
          const nom = 'MIXEUR ' + 'ABCD'[b];
          let B = SMP.list().find((x) => x && x.name === nom) || null;
          if (!B) B = await SMP.padsNew(nom);
          smpBanks[b] = B;
          if (B) { B.trig = S().trig[b] | 0; B.mono = S().mono[b] | 0; }
          chargerBanque(b, B);
        }
        smpReady = true;
        if (!SMP.sortie) SMP.sortie = (m, c) => {
          const acc = G.TB_MIDI && G.TB_MIDI.access;
          if (!acc || !acc.outputs) return;
          const ts = performance.now() + Math.max(0, (m.t - c.currentTime) * 1000);
          const data = [(m.on ? 0x90 : 0x80) | ((m.ch || 0) & 15), (m.n || 0) & 127, (m.v || 0) & 127];
          for (const out of acc.outputs.values()) { try { out.send(data, ts); } catch (e) {} }
        };
        rafraichir();
        return true;
      } catch (e) {
        if (APP && APP.journaliser) APP.journaliser('sampler d’origine indisponible : ' + e.message);
        smpReady = false;
        return false;
      }
    })();
    return smpInit;
  }

  function zoneSMP(g) {
    const b = g >> 4, B = smpBanks[b];
    return B && B.zones ? B.zones[g & 15] : null;
  }

  async function poserSMP(g, buf, nom) {
    if (!(await initSMP())) return false;
    const b = g >> 4, k = g & 15, B = smpBanks[b];
    if (!B) return false;
    const z = B.zones[k];
    if (z && z.smp >= 0 && B.samples[z.smp]) {
      // le pad avait déjà un son : on remplace proprement
      B.samples[z.smp].buf = buf;
      z.smp = B.samples.findIndex((s) => s.buf === buf);
      if (z.smp < 0) { B.samples.push({ n: nom || 'SON', buf }); z.smp = B.samples.length - 1; }
    } else {
      B.samples.push({ n: nom || 'SON', buf });
      z.smp = B.samples.length - 1;
    }
    z.n = (nom || 'SON').toUpperCase().slice(0, 24);
    z.s0 = 0; z.e0 = buf.length; z.a = 0; z.b = 1; z.loop = null;
    await SMP.padsSave(B).catch(() => {});
    return true;
  }

  const S = () => APP.etat.sampler;
  const banque = () => S().bank | 0;
  const sel = () => S().sel | 0;
  const padGlobal = () => banque() * 16 + sel();
  const pads = () => S().pads;
  const pad = (g) => pads()[g];
  const nomNote = (n) => (APP.logique.NOTES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1));
  const pct = (x) => Math.round(x * 100) + ' %';
  const dB = (x) => (x <= 0.001 ? '—' : Math.round(20 * Math.log10(x)) + ' dB');

  function toast(m) { if (APP && APP.toast) APP.toast(m); }
  function sauver() { if (APP && APP.sauver) APP.sauver(); syncSMP(padGlobal()); }

  // ---------------------------------------------------------------- contexte
  function brancher(c, m) {
    ctx = c; moteur = m;
    actifs.splice(0).forEach((v) => { try { v.src.stop(); } catch (e) {} });
    buffers.clear(); inverses.clear();
    // les AudioBuffer peuvent survivre à un changement de contexte, mais on
    // redécode les sons d'origine quand c'est possible (fréquence différente).
    for (const [g, data] of bruts) {
      try {
        ctx.decodeAudioData(data.slice(0), (b) => { buffers.set(g, b); inverses.delete(g); if (g === padGlobal()) rafraichir(); },
          () => { /* illisible : tant pis, le pad reste vide */ });
      } catch (e) { /* ignore */ }
    }
  }

  async function assurerAudio() {
    if (ctx) return true;
    if (APP && APP.demarrerAudio) { await APP.demarrerAudio(); return !!ctx; }
    return false;
  }

  async function assurerPiste() {
    const i = APP.pisteActive;
    if (APP.etat.pistes[i].instrument !== 'sampler') {
      await APP.changerInstrument(i, 'sampler');
      toast('PISTE ' + (i + 1) + ' EN SAMPLER · NOTES 36 À 51');
    }
    return i;
  }

  // ---------------------------------------------------------------- lecture
  function padDeNote(note) {
    return ((note - 36) % 16 + 16) % 16 + banque() * 16;
  }

  function bufferInverse(g) {
    let b = inverses.get(g);
    if (b) return b;
    const src = buffers.get(g);
    if (!src) return null;
    b = ctx.createBuffer(src.numberOfChannels, src.length, src.sampleRate);
    for (let c = 0; c < src.numberOfChannels; c++) {
      const d = src.getChannelData(c), o = b.getChannelData(c);
      for (let i = 0, n = d.length; i < n; i++) o[i] = d[n - 1 - i];
    }
    inverses.set(g, b);
    return b;
  }

  function jouer(piste, note, vel, temps, duree) {
    if (!ctx || !moteur) return false;
    const g = padDeNote(note);
    const p = pad(g);
    const b = buffers.get(g);
    if (!p || !b) return false;
    const entree = APP.entreePiste(piste);
    if (!entree) return false;
    const t = Math.max(temps == null ? ctx.currentTime : temps, ctx.currentTime);
    if (smpReady && SMP && SMP.player) {
      const z = zoneSMP(g);
      if (z && z.smp >= 0) {
        SMP.player.msg(piste, { y: 'on', n: note, v: vel == null ? 1 : vel, t }, apiSMP(g));
        if (duree && temps != null) SMP.player.msg(piste, { y: 'off', n: note, t: temps + Math.max(0.05, duree) }, apiSMP());
        return true;
      }
    }

    const dur = b.duration;
    const debut = Math.max(0, Math.min(dur - 1 / b.sampleRate, p.start * dur));
    const fin = Math.max(debut + 1 / b.sampleRate, Math.min(dur, p.end * dur));
    const lg = Math.max(1 / b.sampleRate, fin - debut);
    const boucleD = Math.max(debut, Math.min(fin - 1 / b.sampleRate, p.loopStart * dur));
    const boucleF = Math.max(boucleD + 1 / b.sampleRate, Math.min(fin, p.loopEnd * dur));
    const source = ctx.createBufferSource();
    source.buffer = p.reverse ? bufferInverse(g) : b;
    const vitesse = Math.pow(2, (note - p.racine + (p.tune || 0) / 100) / 12);
    source.playbackRate.value = Math.max(0.06, Math.min(16, vitesse));
    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, p.pan || 0));
    const v = Math.max(0.001, Math.min(1.5, vel == null ? 1 : vel)) * Math.max(0, p.gain == null ? 1 : p.gain);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(v, t + 0.003);
    source.connect(gain); gain.connect(pan); pan.connect(entree);

    const mode = p.mode | 0;
    if (mode === 1 || mode === 2) {
      source.loop = true;
      source.loopStart = boucleD;
      source.loopEnd = boucleF;
      source.start(t, debut);
      // au séquenceur, un pas a une durée : la boucle s'éteint à la fin du pas.
      if (duree && duree > 0.02) {
        const finPas = t + duree;
        gain.gain.setTargetAtTime(0.0001, finPas, 0.008);
        try { source.stop(finPas + 0.04); } catch (e) {}
      }
    } else {
      source.start(t, debut, lg);
    }

    const voix = { src: source, gain, pad: g, piste, mode, fin: null };
    const coupe = (maintenant) => {
      const tt = Math.max(maintenant, t);
      try {
        gain.gain.cancelScheduledValues(tt);
        gain.gain.setTargetAtTime(0.0001, tt, 0.006);
        source.stop(tt + 0.03);
      } catch (e) { /* déjà arrêtée */ }
    };
    voix.couper = coupe;

    // polyphonie du pad : on coupe la plus ancienne
    const memes = actifs.filter((x) => x.pad === g);
    while (memes.length >= Math.max(1, p.poly | 0)) {
      const vieille = memes.shift();
      if (vieille) vieille.couper(ctx.currentTime);
    }
    source.onended = () => {
      const i = actifs.indexOf(voix);
      if (i >= 0) actifs.splice(i, 1);
      try { pan.disconnect(); } catch (e) {}
      try { gain.disconnect(); } catch (e) {}
    };
    actifs.push(voix);
    return true;
  }

  function relacher(piste, note) {
    if (!ctx) return;
    if (smpReady && SMP && SMP.player) { SMP.player.msg(piste, { y: 'off', n: note, t: ctx.currentTime }, apiSMP()); return; }
    const g = padDeNote(note);
    for (const v of actifs.slice()) {
      if (v.piste === piste && v.pad === g && v.mode === 2) v.couper(ctx.currentTime);
    }
  }

  function arreterPiste(piste) {
    if (!ctx) return;
    if (smpReady && SMP && SMP.player) SMP.player.allOff(apiSMP(), piste);
    for (const v of actifs.slice()) if (v.piste === piste) v.couper(ctx.currentTime);
  }

  function stop() {
    if (!ctx) return;
    if (smpReady && SMP && SMP.player) SMP.player.allOff(apiSMP());
    for (const v of actifs.slice()) v.couper(ctx.currentTime);
  }

  // ---------------------------------------------------------------- import / micro
  async function chargerFichier(f) {
    if (!f) return;
    if (!(await assurerAudio())) { toast('AUDIO INDISPONIBLE'); return; }
    try {
      const data = await f.arrayBuffer();
      const b = await ctx.decodeAudioData(data.slice(0));
      const g = padGlobal();
      buffers.set(g, b); inverses.delete(g); bruts.set(g, data);
      const p = pad(g);
      p.nom = (f.name || 'SON').replace(/\.[^.]+$/, '').slice(0, 22);
      await poserSMP(g, b, p.nom);
      syncSMP(g);
      p.nom = (f.name || 'SON').replace(/\.[^.]+$/, '').slice(0, 22);
      p.start = 0; p.end = 1; p.loopStart = 0.2; p.loopEnd = 0.8;
      p.racine = 36 + (g % 16);
      if (p.mode == null) p.mode = 0;
      sauver(); rafraichir();
      toast('« ' + p.nom + ' » SUR LE PAD ' + nomPad(g));
      if (APP && APP.journaliser) APP.journaliser('sampler : import ' + f.name + ' · ' + b.duration.toFixed(2) + ' s');
    } catch (e) {
      toast('ÉCHANTILLON ILLISIBLE');
      if (APP && APP.journaliser) APP.journaliser('sampler : import impossible · ' + e.message);
    }
  }

  function arreterMicro() {
    clearTimeout(minuterieRec);
    minuterieRec = 0;
    if (enregistreur && enregistreur.state !== 'inactive') { try { enregistreur.stop(); } catch (e) {} return; }
    if (capture) { terminerCapture(); return; }
  }

  async function demarrerMicro() {
    if (enregistreur || capture) { arreterMicro(); return; }
    if (!(await assurerAudio())) { toast('AUDIO INDISPONIBLE'); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('MICRO INDISPONIBLE SUR CET APPAREIL'); return; }
    try {
      flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      toast('MICRO REFUSÉ');
      if (APP && APP.journaliser) APP.journaliser('sampler : micro refusé · ' + e.message);
      return;
    }
    morceaux = []; recTime = 0;
    const M = G.MediaRecorder;
    const mime = M && (M.isTypeSupported && (M.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus'
      : M.isTypeSupported('audio/mp4') ? 'audio/mp4' : M.isTypeSupported('audio/ogg;codecs=opus') ? 'audio/ogg;codecs=opus' : '')) || '';
    if (M) {
      try {
        enregistreur = new M(flux, mime ? { mimeType: mime } : undefined);
        enregistreur.ondataavailable = (ev) => { if (ev.data && ev.data.size) morceaux.push(ev.data); };
        enregistreur.onstop = async () => {
          enregistreur = null;
          const blob = new Blob(morceaux, { type: mime || 'audio/webm' });
          couperFlux();
          if (!blob.size) { toast('RIEN ENREGISTRÉ'); majBoutonMicro(); return; }
          try {
            const data = await blob.arrayBuffer();
            const b = await ctx.decodeAudioData(data.slice(0));
            poserPrise(b, data);
          } catch (e) { toast('PRISE ILLISIBLE'); if (APP && APP.journaliser) APP.journaliser('sampler : prise illisible · ' + e.message); }
        };
        enregistreur.start();
        enregistreur._debut = performance.now();
        clearTimeout(minuterieRec);
        minuterieRec = setTimeout(arreterMicro, 10000);
        majBoutonMicro();
        toast('ENREGISTREMENT · 10 s MAX · TOUCHEZ MICRO POUR ARRÊTER');
        return;
      } catch (e) { enregistreur = null; }
    }
    // repli : capture PCM dans le fil principal (Safari ancien, MediaRecorder absent)
    const source = ctx.createMediaStreamSource(flux);
    capture = ctx.createScriptProcessor(2048, 1, 1);
    recGain = ctx.createGain(); recGain.gain.value = 0;
    const morceauxPCM = [];
    capture._pcm = morceauxPCM;
    capture.onaudioprocess = (ev) => {
      const d = ev.inputBuffer.getChannelData(0);
      morceauxPCM.push(new Float32Array(d));
      recTime += d.length / ctx.sampleRate;
      majNiveauMicro(d);
    };
    source.connect(capture); capture.connect(recGain); recGain.connect(ctx.destination);
    capture._source = source;
    minuterieRec = setTimeout(arreterMicro, 10000);
    majBoutonMicro();
    toast('ENREGISTREMENT (PCM) · 10 s MAX');
  }

  function majNiveauMicro(d) {
    const el = document.getElementById('smp-pad-infos');
    if (!el) return;
    let p = 0; for (let i = 0; i < d.length; i += 8) p = Math.max(p, Math.abs(d[i]));
    el.textContent = 'ENREGISTREMENT · ' + recTime.toFixed(1) + ' s · NIVEAU ' + Math.round(p * 100) + ' %';
  }

  function terminerCapture() {
    if (!capture) return;
    const morceauxPCM = capture._pcm || [];
    try { capture._source.disconnect(); } catch (e) {}
    try { capture.disconnect(); } catch (e) {}
    capture = null;
    if (recGain) { try { recGain.disconnect(); } catch (e) {} recGain = null; }
    let n = 0; morceauxPCM.forEach((x) => { n += x.length; });
    if (!n) { toast('RIEN ENREGISTRÉ'); couperFlux(); majBoutonMicro(); return; }
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    let o = 0; morceauxPCM.forEach((x) => { d.set(x, o); o += x.length; });
    poserPrise(b, null);
    couperFlux();
  }

  function poserPrise(b, data) {
    const g = padGlobal();
    buffers.set(g, b); inverses.delete(g);
    if (data) bruts.set(g, data);
    const p = pad(g);
    p.nom = 'PRISE ' + new Date().toLocaleTimeString('fr-FR', { hour12: false }).slice(0, 5);
    p.start = 0; p.end = 1; p.loopStart = 0.2; p.loopEnd = 0.8;
    p.racine = 36 + (g % 16);
    poserSMP(g, b, p.nom).then(() => syncSMP(g)).catch(() => {});
    sauver(); rafraichir();
    toast('PRISE DE ' + b.duration.toFixed(1) + ' s SUR ' + nomPad(g));
    majBoutonMicro();
  }

  function couperFlux() {
    if (flux) { try { flux.getTracks().forEach((t) => t.stop()); } catch (e) {} flux = null; }
  }

  function majBoutonMicro() {
    const b = document.getElementById('smp-record');
    if (!b) return;
    const actif = !!(enregistreur || capture);
    b.classList.toggle('actif', actif);
    b.textContent = actif ? '■ ARRÊTER' : '● MICRO';
  }

  // ---------------------------------------------------------------- découpe
  async function decouper() {
    if (smpReady && SMP && SMP.padSlice) {
      const b = banque(), B = smpBanks[b], k = sel();
      if (!B || !B.zones[k] || !(B.zones[k].smp >= 0)) { toast('CHARGEZ UN SON DANS CE PAD'); return; }
      const suite = [1, 2, 3].map((d) => smpBanks[(b + d) % 4]).filter(Boolean);
      try {
        const cuts = await SMP.padSlice(B, k, 'grille', decoupeN, suite);
        for (let x = 0; x < 4; x++) if (smpBanks[x]) chargerBanque(x, smpBanks[x]);
        S().sel = 0; rafraichir(); sauver();
        toast(cuts + ' TRANCHES · ' + decoupeN + ' DEMANDÉES');
      } catch (e) { toast('DÉCOUPE IMPOSSIBLE'); }
      return;
    }
    const g = padGlobal();
    const b = buffers.get(g);
    if (!b) { toast('CHARGEZ UN SON DANS CE PAD'); return; }
    const n = Math.max(2, Math.min(16, decoupeN | 0));
    const base = banque() * 16;
    const pSrc = pad(g);
    for (let k = 0; k < n; k++) {
      const p = pads()[base + k];
      p.nom = 'COUPE ' + (k + 1);
      p.start = k / n; p.end = (k + 1) / n;
      p.loopStart = k / n; p.loopEnd = (k + 1) / n;
      p.racine = 36 + k; p.tune = 0; p.gain = pSrc.gain; p.pan = pSrc.pan;
      p.mode = 0; p.reverse = pSrc.reverse;
      buffers.set(base + k, b); inverses.delete(base + k);
      if (bruts.has(g)) bruts.set(base + k, bruts.get(g));
      if (smpReady) { await poserSMP(base + k, b, p.nom); syncSMP(base + k); }
    }
    for (let k = n; k < 16; k++) {
      const g2 = base + k;
      buffers.delete(g2); inverses.delete(g2); bruts.delete(g2);
      pads()[g2].nom = '';
      const z2 = zoneSMP(g2); if (z2) { z2.smp = -1; }
    }
    S().sel = 0;
    sauver(); rafraichir();
    toast(n + ' TRANCHES DANS LA BANQUE ' + 'ABCD'[banque()]);
  }

  function versMotif() {
    const i = APP.pisteActive;
    const m = APP.etat.motif.pistes[i];
    if (!m) return;
    if (APP.etat.pistes[i].instrument !== 'sampler') APP.changerInstrument(i, 'sampler');
    const long = Math.max(16, APP.etat.longueur | 0);
    for (let s = 0; s < long; s++) { const p = m.pas[s]; if (p) { p.on = 0; p.acc = 0; p.note = 36; p.vel = 0.9; } }
    // même logique que l'écran d'origine : les tranches du son du pad choisi,
    // dans l'ordre d'origine, chacune au pas de son heure dans le son.
    const g = padGlobal(), b = g >> 4, B = smpBanks[b], z0 = zoneSMP(g);
    if (smpReady && B && z0 && z0.smp >= 0) {
      const S = z0.smp, sr = B.samples[S] && B.samples[S].buf ? B.samples[S].buf.sampleRate : 48000;
      const sl = B.zones.map((z, k) => ({ z, k })).filter((x) => x.z.smp === S && !x.z.mo).sort((p, q) => (p.z.s0 || 0) - (q.z.s0 || 0));
      const a0 = sl.length ? (sl[0].z.s0 || 0) : 0, fin = sl.length ? Math.max(...sl.map((x) => x.z.e0 || 0)) : 0;
      const dur = 60 / Math.max(30, APP.bpm) / 4;
      let perdus = 0;
      for (const x of sl) {
        const k = Math.round(((x.z.s0 || 0) - a0) / sr / dur);
        if (k >= long) { perdus++; continue; }
        const p = m.pas[k] || (m.pas[k] = APP.logique.etape());
        p.on = 1; p.note = 36 + x.k; p.vel = 0.9; p.acc = 0;
      }
      m.root = 36; APP.etat.pistes[i].root = 36;
      APP.construireSequence(); APP.majSequence(); sauver();
      toast(sl.length + ' TRANCHES ÉCRITES DANS LE MOTIF' + (perdus ? ' · ' + perdus + ' HORS LONGUEUR' : ''));
      return;
    }
    for (let k = 0; k < 16; k++) {
      const p = m.pas[k] || (m.pas[k] = APP.logique.etape());
      p.on = 1; p.note = 36 + k; p.vel = 0.9; p.acc = 0;
    }
    m.root = 36;
    APP.etat.pistes[i].root = 36;
    APP.construireSequence(); APP.majSequence(); sauver();
    toast('16 PADS ÉCRITS DANS LE MOTIF · PISTE ' + (i + 1));
  }

  // ---------------------------------------------------------------- dessin
  function rafraichir() {
    if (!APP) return;
    majPads();
    majParams();
    majLegende();
    dessinerOnde();
  }

  function nomPad(g) {
    return 'ABCD'[Math.floor(g / 16)] + ((g % 16) + 1);
  }

  function majPads() {
    const zone = document.getElementById('smp-pads');
    if (!zone) return;
    const base = banque() * 16;
    zone.innerHTML = '';
    for (let k = 0; k < 16; k++) {
      const g = base + k;
      const p = pads()[g];
      const b = buffers.get(g);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'smp-pad' + (g === padGlobal() ? ' sel' : '') + (b ? ' plein' : '');
      btn.dataset.pad = String(g);
      btn.innerHTML = '<span class="smp-num">' + nomPad(g) + '</span><span class="smp-nom">' +
        (p.nom ? p.nom.slice(0, 12) : (b ? 'SON' : '—')) + '</span><small>' + (b ? b.duration.toFixed(2) + ' s' : 'vide') + '</small>';
      btn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        S().sel = k;
        if (!b) { rafraichir(); return; }
        jouerPad(g, 1);
        btn.classList.add('joue');
      });
      const rel = () => { btn.classList.remove('joue'); if (ctx) relacher(APP.pisteActive, 36 + k); };
      btn.addEventListener('pointerup', rel);
      btn.addEventListener('pointercancel', rel);
      btn.addEventListener('pointerleave', (ev) => { if (ev.buttons) rel(); });
      zone.appendChild(btn);
    }
  }

  function majParams() {
    const zone = document.getElementById('smp-params');
    if (!zone) return;
    const p = pad(padGlobal());
    zone.innerHTML = '';
    const pct1 = (v) => v.toFixed(1) + ' %';
    const ajoute = (label, html, fmt) => {
      const l = document.createElement('label');
      l.className = 'smp-ligne';
      l.innerHTML = '<span>' + label + '</span>' + html + '<b>' + fmt + '</b>';
      zone.appendChild(l);
      return l;
    };
    const curseur = (label, min, max, step, val, fmt, set) => {
      const l = ajoute(label, '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '">', fmt(val));
      const input = l.querySelector('input'), b = l.querySelector('b');
      input.addEventListener('input', () => {
        const v = +input.value;
        b.textContent = fmt(v);
        set(v);
        dessinerOnde(); sauver();
      });
      return input;
    };

    curseur('DÉBUT', 0, 99.5, 0.5, Math.round(p.start * 1000) / 10, pct1, (v) => {
      p.start = v / 100;
      p.end = Math.max(p.end, p.start + 0.005);
      p.loopStart = Math.max(p.start, Math.min(p.loopStart, p.end - 0.005));
      p.loopEnd = Math.max(p.loopStart + 0.005, Math.min(p.loopEnd, p.end));
    });
    curseur('FIN', 0.5, 100, 0.5, Math.round(p.end * 1000) / 10, pct1, (v) => {
      p.end = v / 100;
      p.start = Math.min(p.start, p.end - 0.005);
      p.loopEnd = Math.min(p.end, Math.max(p.loopEnd, p.loopStart + 0.005));
    });
    curseur('ACCORD FIN', -100, 100, 1, p.tune, (v) => (v > 0 ? '+' : '') + v + ' c', (v) => { p.tune = v; });
    curseur('GAIN', 0, 200, 1, Math.round(p.gain * 100), (v) => v + ' %', (v) => { p.gain = v / 100; });
    curseur('PANORAMIQUE', -100, 100, 1, Math.round(p.pan * 100), (v) => (v === 0 ? 'C' : (v < 0 ? 'G ' : 'D ') + Math.abs(v)), (v) => { p.pan = v / 100; });
    curseur('POLYPHONIE', 1, 8, 1, p.poly, (v) => v + ' voix', (v) => { p.poly = v; });

    const lr = ajoute('RACINE', '<input type="number" min="0" max="127" value="' + p.racine + '">', nomNote(p.racine));
    const ir = lr.querySelector('input');
    ir.addEventListener('change', () => {
      p.racine = Math.max(0, Math.min(127, +ir.value | 0));
      ir.value = p.racine; lr.querySelector('b').textContent = nomNote(p.racine); sauver();
    });

    const lm = ajoute('LECTURE', '<select><option value="0">ONE-SHOT</option><option value="1">BOUCLE</option><option value="2">TENU</option></select>', APP.logique.SMODE[p.mode]);
    const im = lm.querySelector('select');
    im.value = String(p.mode);
    im.addEventListener('change', () => { p.mode = +im.value; lm.querySelector('b').textContent = APP.logique.SMODE[p.mode]; sauver(); });

    const lrev = ajoute('SENS INVERSÉ', '<input type="checkbox"' + (p.reverse ? ' checked' : '') + '>', p.reverse ? 'OUI' : 'NON');
    lrev.classList.add('smp-case');
    const ic = lrev.querySelector('input');
    ic.addEventListener('change', () => { p.reverse = ic.checked ? 1 : 0; lrev.querySelector('b').textContent = p.reverse ? 'OUI' : 'NON'; sauver(); dessinerOnde(); });

    curseur('ATTAQUE', 0, 100, 1, Math.round((p.atk - 0.001) / 0.999 * 100), (v) => Math.round(1 + v * 9.99) + ' ms', (v) => { p.atk = 0.001 + (v / 100) * 0.999; });
    curseur('RELÂCHE', 5, 3000, 5, Math.round(p.rel * 1000), (v) => v + ' ms', (v) => { p.rel = v / 1000; });
    curseur('FILTRE', 0, 100, 1, Math.round(p.cut * 100), (v) => (v >= 99 ? 'OUVERT' : Math.round(40 * Math.pow(500, v / 100)) + ' Hz'), (v) => { p.cut = v / 100; });
    curseur('GROUPE', 0, 6, 1, p.grp, (v) => (v ? 'G' + v : 'AUCUN'), (v) => { p.grp = v; });
    curseur('FONDU BOUCLE', 0, 50, 1, Math.round(p.xf * 100), (v) => (v ? v + ' %' : 'AUCUN'), (v) => { p.xf = v / 100; });
    curseur('DECAY', 0, 100, 1, Math.round(p.dk / 2 * 100), (v) => (v ? (v < 50 ? Math.round(v * 20) + ' ms' : (v / 50).toFixed(2).replace('.', ',') + ' s') : 'AUCUN'), (v) => { p.dk = v / 100 * 2; });

    const bascule = (label, cle, texte) => {
      const l = ajoute(label, '<input type="checkbox"' + (p[cle] ? ' checked' : '') + '>', p[cle] ? 'OUI' : 'NON');
      l.classList.add('smp-case');
      const i = l.querySelector('input');
      i.addEventListener('change', () => { p[cle] = i.checked ? 1 : 0; l.querySelector('b').textContent = p[cle] ? 'OUI' : 'NON'; sauver(); });
    };
    bascule('BOUCLE PING-PONG', 'pp');
    bascule('PLAY THRU', 'thru');
    bascule('PAD EN SORTIE MIDI', 'mo');
    const lch = ajoute('CANAL MIDI', '<input type="number" min="1" max="16" value="' + p.ch + '">', 'CH ' + p.ch);
    const ich = lch.querySelector('input');
    ich.addEventListener('change', () => { p.ch = Math.max(1, Math.min(16, +ich.value | 0)); ich.value = p.ch; lch.querySelector('b').textContent = 'CH ' + p.ch; sauver(); });
    const lmn = ajoute('NOTE MIDI', '<input type="number" min="0" max="127" value="' + p.mnote + '">', nomNote(p.mnote));
    const imn = lmn.querySelector('input');
    imn.addEventListener('change', () => { p.mnote = Math.max(0, Math.min(127, +imn.value | 0)); imn.value = p.mnote; lmn.querySelector('b').textContent = nomNote(p.mnote); sauver(); });
    const b0 = banque(), B0 = smpBanks[b0];
    const ltr = ajoute('DÉCLENCHEMENT', '<select><option value="0">NOTE</option><option value="1">VÉLOCITÉ</option><option value="2">HASARD</option><option value="3">SUIVANT</option></select>', ['NOTE', 'VÉLOCITÉ', 'HASARD', 'SUIVANT'][S().trig[b0] | 0]);
    const itr = ltr.querySelector('select'); itr.value = String(S().trig[b0] | 0);
    itr.addEventListener('change', () => { S().trig[b0] = +itr.value | 0; if (B0) B0.trig = S().trig[b0]; ltr.querySelector('b').textContent = ['NOTE', 'VÉLOCITÉ', 'HASARD', 'SUIVANT'][S().trig[b0]]; sauver(); });
    const lmo = ajoute('BANQUE MONO', '<input type="checkbox"' + (S().mono[b0] ? ' checked' : '') + '>', S().mono[b0] ? 'OUI' : 'NON');
    lmo.classList.add('smp-case');
    const imo = lmo.querySelector('input');
    imo.addEventListener('change', () => { S().mono[b0] = imo.checked ? 1 : 0; if (B0) B0.mono = S().mono[b0]; lmo.querySelector('b').textContent = S().mono[b0] ? 'OUI' : 'NON'; sauver(); });
  }

  function majLegende() {
    const z = document.getElementById('smp-pad-infos');
    if (!z) return;
    const g = padGlobal();
    const b = buffers.get(g);
    if (!b) { z.textContent = 'PAD ' + nomPad(g) + ' · AUCUN SON · importez un fichier ou enregistrez au micro'; return; }
    const duree = b.duration;
    z.textContent = 'PAD ' + nomPad(g) + ' · ' + (pad(g).nom || 'SON') + ' · ' + duree.toFixed(2) + ' s · ' +
      b.sampleRate + ' Hz · ' + b.numberOfChannels + ' canal' + (b.numberOfChannels > 1 ? 'x' : '') +
      ' · RACINE ' + nomNote(pad(g).racine) + ' · ' + APP.logique.SMODE[pad(g).mode] +
      (buffers.size ? ' · ' + buffers.size + ' PAD(S) CHARGÉ(S)' : '');
  }

  function dessinerOnde() {
    if (!APP) return;
    const c = document.getElementById('smp-onde');
    if (!c) return;
    const dpr = Math.min(2, G.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(c.clientWidth || 880)), h = 190;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    x.fillStyle = '#090807'; x.fillRect(0, 0, w, h);
    const g = padGlobal(), p = pad(g);
    const b = buffers.get(g);
    const y0 = 24, hh = h - 48;
    x.strokeStyle = '#2c241d'; x.lineWidth = 1;
    x.beginPath(); x.moveTo(0, y0 + hh / 2); x.lineTo(w, y0 + hh / 2); x.stroke();

    if (!b) {
      x.fillStyle = '#5c5147'; x.font = '11px monospace'; x.textAlign = 'center';
      x.fillText('AUCUN SON · IMPORTER OU MICRO', w / 2, y0 + hh / 2 - 12);
      return;
    }
    const data = b.getChannelData(0);
    const n = data.length;
    const pas = n / w;
    x.strokeStyle = '#7fb7d8'; x.globalAlpha = 0.9; x.beginPath();
    for (let px = 0; px < w; px++) {
      let mn = 1, mx = -1;
      const a = Math.floor(px * pas), z = Math.max(a + 1, Math.floor((px + 1) * pas));
      for (let i = a; i < z; i += Math.max(1, Math.floor((z - a) / 40))) {
        const v = data[i];
        if (v < mn) mn = v; if (v > mx) mx = v;
      }
      if (mx < mn) { mn = 0; mx = 0; }
      x.moveTo(px + 0.5, y0 + hh / 2 - mx * hh / 2);
      x.lineTo(px + 0.5, y0 + hh / 2 - mn * hh / 2);
    }
    x.stroke();
    x.globalAlpha = 1;

    // zones hors début/fin et boucle
    const X = (u) => Math.max(0, Math.min(w, u * w));
    x.fillStyle = 'rgba(0,0,0,.55)';
    x.fillRect(0, y0, X(p.start), hh);
    x.fillRect(X(p.end), y0, w - X(p.end), hh);
    // poignées
    const trait = (u, couleur, label) => {
      const px = X(u);
      x.strokeStyle = couleur; x.lineWidth = 2; x.beginPath(); x.moveTo(px, y0 - 8); x.lineTo(px, y0 + hh + 8); x.stroke();
      x.fillStyle = couleur; x.font = '9px monospace'; x.textAlign = 'center';
      x.fillText(label, Math.max(18, Math.min(w - 18, px)), 14);
    };
    trait(p.start, '#e9b44c', 'DÉBUT');
    trait(p.end, '#e9b44c', 'FIN');
  }

  function marqueurProche(ev) {
    const c = document.getElementById('smp-onde');
    const r = c.getBoundingClientRect();
    const w = r.width || 1;
    const u = Math.max(0, Math.min(1, (ev.clientX - r.left) / w));
    const p = pad(padGlobal());
    const choix = [['start', p.start], ['end', p.end], ['loopStart', p.loopStart], ['loopEnd', p.loopEnd]];
    let best = null, bd = 0.035;
    for (const [k, v] of choix) { const d = Math.abs(v - u); if (d < bd) { bd = d; best = k; } }
    return best;
  }

  function deplacerMarqueur(k, u) {
    const p = pad(padGlobal());
    u = Math.max(0, Math.min(1, u));
    if (k === 'start') { p.start = Math.min(u, p.end - 0.005); p.loopStart = Math.max(p.start, p.loopStart); }
    else if (k === 'end') { p.end = Math.max(u, p.start + 0.005); p.loopEnd = Math.min(p.end, p.loopEnd); }
    else if (k === 'loopStart') p.loopStart = Math.max(p.start, Math.min(u, p.loopEnd - 0.005));
    else if (k === 'loopEnd') p.loopEnd = Math.min(p.end, Math.max(u, p.loopStart + 0.005));
    majParams(); dessinerOnde(); sauver();
  }

  // ---------------------------------------------------------------- actions
  function jouerPad(g, vel) {
    if (!ctx) { assurerAudio().then(() => jouerPad(g, vel)); return; }
    const note = 36 + (g % 16);
    const i = APP.pisteActive;
    if (APP.etat.pistes[i].instrument !== 'sampler') {
      APP.changerInstrument(i, 'sampler').then(() => jouer(i, note, vel == null ? 1 : vel, ctx.currentTime));
      return;
    }
    jouer(i, note, vel == null ? 1 : vel, ctx.currentTime);
  }

  // ---------------------------------------------------------------- init DOM
  function init(app) {
    APP = app;
    const $ = (id) => document.getElementById(id);
    if (!$('smp-pads')) return;
    $('smp-import').addEventListener('click', () => $('fichier-sample').click());
    $('smp-record').addEventListener('click', demarrerMicro);
    $('smp-jouer-piste').addEventListener('click', async () => {
      const i = APP.pisteActive;
      if (APP.etat.pistes[i].instrument !== 'sampler') await APP.changerInstrument(i, 'sampler');
      toast('PISTE ' + (i + 1) + ' JOUE LE SAMPLER · NOTES 36 À 51');
      rafraichir();
    });
    $('smp-ecouter').addEventListener('click', () => jouerPad(padGlobal(), 1));
    $('smp-decouper').addEventListener('click', decouper);
    $('smp-vers-motif').addEventListener('click', versMotif);
    const outil = async (nom) => {
      if (!(await initSMP())) { toast('MOTEUR ÉCHANTILLONS INDISPONIBLE'); return; }
      const b = banque(), B = smpBanks[b], k = sel();
      if (!B || !B.zones[k] || !(B.zones[k].smp >= 0)) { toast('PAD VIDE'); return; }
      try {
        if (nom === 'normaliser') { const g = await SMP.padNormalize(B, k); toast('GAIN ' + Math.round((g || 1) * 100) + ' %'); }
        if (nom === 'racine') { const r = await SMP.padDetectRoot(B, k); toast(r ? 'RACINE ' + nomNote(r.note) : 'PAS DE HAUTEUR DÉTECTÉE'); }
        if (nom === 'recadrer') { await SMP.padCrop(B, k); toast('PAD RECADRÉ'); }
        chargerBanque(b, B); rafraichir();
      } catch (e) { toast('OUTIL IMPOSSIBLE'); }
    };
    $('smp-normaliser').addEventListener('click', () => outil('normaliser'));
    $('smp-racine').addEventListener('click', () => outil('racine'));
    $('smp-recadrer').addEventListener('click', () => outil('recadrer'));
    $('smp-effacer').addEventListener('click', async () => {
      const g = padGlobal(), b = g >> 4, k = g & 15;
      if (smpReady && smpBanks[b]) { try { await SMP.padClear(smpBanks[b], k); } catch (e) {} }
      buffers.delete(g); inverses.delete(g); bruts.delete(g);
      const p = pad(g); p.nom = '';
      stop(); rafraichir(); sauver(); toast('PAD ' + nomPad(g) + ' EFFACÉ');
    });
    $('smp-tout-effacer').addEventListener('click', async () => {
      if (smpReady && SMP && SMP.padClear) {
        for (let b = 0; b < 4; b++) if (smpBanks[b]) for (let k = 0; k < 16; k++) { try { await SMP.padClear(smpBanks[b], k); } catch (e) {} }
      }
      buffers.clear(); inverses.clear(); bruts.clear(); stop();
      pads().forEach((p) => { p.nom = ''; });
      rafraichir(); sauver(); toast('SAMPLER EFFACÉ');
    });

    // banque
    const bq = $('smp-banque');
    bq.querySelectorAll('.fleche').forEach((b) => b.addEventListener('click', () => {
      S().bank = (banque() + (+b.dataset.dir || 1) + 4) % 4;
      majPads(); majLegende(); dessinerOnde(); sauver();
    }));
    // découpe
    const dn = $('smp-decoupe-n');
    dn.querySelectorAll('.fleche').forEach((b) => b.addEventListener('click', () => {
      const i = DECOUPES.indexOf(decoupeN);
      decoupeN = DECOUPES[Math.max(0, Math.min(DECOUPES.length - 1, (i < 0 ? 3 : i) + (+b.dataset.dir || 1)))];
      dn.querySelector('.sel-valeur').textContent = decoupeN;
    }));

    // forme d'onde : glisser un marqueur
    const c = $('smp-onde');
    c.addEventListener('pointerdown', (ev) => {
      const k = marqueurProche(ev);
      if (!k) return;
      ev.preventDefault();
      drag = k;
      c.setPointerCapture && c.setPointerCapture(ev.pointerId);
      const r = c.getBoundingClientRect();
      deplacerMarqueur(k, (ev.clientX - r.left) / r.width);
    });
    c.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const r = c.getBoundingClientRect();
      deplacerMarqueur(drag, (ev.clientX - r.left) / Math.max(1, r.width));
    });
    c.addEventListener('pointerup', () => { drag = null; });
    c.addEventListener('pointercancel', () => { drag = null; });

    G.addEventListener('resize', dessinerOnde);
    rafraichir();
    initSMP();
  }

  async function poserRendu(buf, nom) {
    if (!buf) return false;
    if (!(await initSMP())) return false;
    const g = padGlobal();
    const p = pad(g);
    p.nom = String(nom || 'PHRASE').slice(0, 22);
    p.start = 0; p.end = 1; p.racine = 36 + (g % 16); p.mode = 0; p.reverse = 0;
    buffers.set(g, buf); inverses.delete(g);
    await poserSMP(g, buf, p.nom);
    syncSMP(g); sauver(); rafraichir();
    return true;
  }
  function padActif() { return { banque: banque(), k: sel(), nom: 'ABCD'[banque()] + (sel() + 1) }; }

  G.SAMPLER = {
    init, brancher, rafraichir, jouer, relacher, arreterPiste, stop, chargerFichier, selectionnerPiste, sauver,
    // API de service (essais, import programmatique) : pose un AudioBuffer sur un pad
    poserBuffer(g, b) {
      if (!APP || g < 0 || g > 63 || !b) return false;
      buffers.set(g, b); inverses.delete(g);
      const p = pad(g);
      p.nom = 'SON'; p.start = 0; p.end = 1; p.loopStart = 0.2; p.loopEnd = 0.8; p.racine = 36 + (g % 16);
      poserSMP(g, b, p.nom).then(() => syncSMP(g)).catch(() => {});
      sauver(); rafraichir(); return true;
    },
    poserRendu, padActif,
    etat() { return { charges: buffers.size, actifs: actifs.length + (smpReady && SMP && SMP.audit ? (SMP.audit.voix || 0) : 0), pad: padGlobal() }; },
  };

  function selectionnerPiste() { if (APP) { rafraichir(); } }
})(typeof window !== 'undefined' ? window : globalThis);
