/* TAMBOUR MIXER — PAROLE (text to speech)
 *
 * Le module tts du moteur (synthèse par formants) est assigné à la piste active :
 * chaque note prononce le texte depuis le début, à la hauteur jouée. La phrase peut
 * être un texte libre ou un des 7 exemples du module.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
(function (G) {
  'use strict';

  let APP = null;
  const TA = G.TB_AUDIO;
  const VOIX_CLE = 'tambour.mixer.parole.voix';
  const $ = (id) => document.getElementById(id);
  const noms = ['phrase', 'buzz', 'breath', 'formant_q', 'decay', 'cons', 'dist'];

  function toast(m) { if (APP && APP.toast) APP.toast(m); }
  function sauver() { if (APP && APP.sauver) APP.sauver(); }
  function piste() { return APP ? APP.pisteActive : 0; }
  function kv() {
    const p = APP.etat.pistes[piste()];
    if (!p.tts) p.tts = Object.assign({}, APP.logique.TTS_DEFAUT);
    return p.tts;
  }
  function estTts() { return APP && APP.etat.pistes[piste()].instrument === 'tts'; }
  function source() { return APP && APP.sourcePiste ? APP.sourcePiste(piste()) : null; }

  function envoyer(cle, valeur) {
    const n = source();
    if (n && n.regler) { try { n.regler(cle, valeur); } catch (e) {} }
  }

  async function assurerPiste() {
    if (!APP) return false;
    if (!estTts()) {
      await APP.changerInstrument(piste(), 'tts');
      const p = APP.etat.pistes[piste()];
      if (p.root !== 48) { p.root = 48; }
    }
    envoyerTout();
    return true;
  }

  function envoyerTout() {
    if (!estTts()) return;
    const p = kv();
    for (const k of noms) if (k !== 'phrase') envoyer(k, p[k]);
    envoyer('text', p.text || '');
    envoyer('phrase', p.phrase | 0);
  }

  // ---------------------------------------------------------------- actions
  async function dire() {
    if (!APP) return;
    if (!APP.moteur) { await APP.demarrerAudio(); }
    if (APP.ctx && APP.ctx.state !== 'running') { try { await APP.ctx.resume(); } catch (e) {} }
    if (!(await assurerPiste())) return;
    const p = kv();
    envoyerTout();
    const i = piste();
    const src = source();
    if (!src || !src.noteOn) { toast('PISTE PAROLE INDISPONIBLE'); return; }
    const note = APP.etat.pistes[i].root || 48;
    try { src.toutesNotesOff && src.toutesNotesOff(); } catch (e) {}
    src.noteOn(note, 1, APP.ctx.currentTime + 0.02);
    setTimeout(() => { try { src.noteOff(note, APP.ctx.currentTime); } catch (e) {} }, 2400);
    const txt = (p.phrase | 0) > 0 ? APP.logique.TTS_PHRASES[p.phrase] : (p.text || 'a e i o u');
    toast('PAROLE · « ' + txt + ' »');
  }

  function stop() {
    const n = source();
    if (n && n.toutesNotesOff) { try { n.toutesNotesOff(); } catch (e) {} }
    toast('PAROLE ARRÊTÉE');
  }

  function jouerNote(note) {
    const src = source();
    if (!src || !src.noteOn) { dire(); return; }
    if (!APP.ctx) { dire(); return; }
    envoyerTout();
    src.noteOn(note, 1, APP.ctx.currentTime + 0.01);
    setTimeout(() => { try { src.noteOff(note, APP.ctx.currentTime); } catch (e) {} }, 1600);
  }

  // ---------------------------------------------------------------- interface
  function construirePresets() {
    const z = $('tts-presets');
    if (!z) return;
    z.innerHTML = '';
    for (const nom in APP.logique.TTS_PRESETS) {
      const b = document.createElement('button');
      b.className = 'petit';
      b.textContent = nom;
      b.addEventListener('click', () => {
        const p = kv();
        Object.assign(p, APP.logique.TTS_PRESETS[nom]);
        p.text = '';
        const ta = $('tts-texte'); if (ta) ta.value = '';
        majParams();
        if (estTts()) envoyerTout();
        sauver();
        toast('PRÉRÉGLAGE ' + nom);
      });
      z.appendChild(b);
    }
  }

  function majParams() {
    const z = $('tts-params');
    if (!z) return;
    const p = kv();
    z.innerHTML = '';
    const defs = [
      ['phrase', 'PHRASE', 0, 7, 1, (v) => APP.logique.TTS_PHRASES[v | 0]],
      ['buzz', 'VOIX', 0, 100, 1, (v) => v + ' %'],
      ['breath', 'SOUFFLE', 0, 100, 1, (v) => v + ' %'],
      ['formant_q', 'RÉSONANCE', 0, 100, 1, (v) => v + ' %'],
      ['decay', 'DÉBIT', 0, 100, 1, (v) => Math.round(80 + v * 3.2) + ' ms'],
      ['cons', 'CONSONNES', 0, 100, 1, (v) => v + ' %'],
      ['dist', 'DISTORSION', 0, 100, 1, (v) => v + ' %'],
    ];
    defs.forEach(([cle, label, min, max, step, fmt]) => {
      const l = document.createElement('label');
      l.className = 'tts-ligne';
      const val = cle === 'phrase' ? (p.phrase | 0) : Math.round((p[cle] || 0) * 100);
      const mx = cle === 'phrase' ? 7 : 100;
      l.innerHTML = '<span>' + label + '</span><input type="range" min="' + min + '" max="' + mx + '" step="' + step + '" value="' + val + '"><b>' + fmt(val) + '</b>';
      z.appendChild(l);
      const input = l.querySelector('input'), b = l.querySelector('b');
      input.addEventListener('input', () => {
        const v = +input.value;
        b.textContent = fmt(v);
        p[cle] = cle === 'phrase' ? (v | 0) : v / 100;
        if (estTts()) envoyer(cle, p[cle]);
        if (cle === 'phrase') { const ta = $('tts-texte'); if (ta) ta.disabled = (p.phrase | 0) > 0; }
        sauver();
      });
    });
    const ta = $('tts-texte');
    if (ta) { ta.value = p.phrase > 0 ? '' : (p.text || ''); ta.disabled = (p.phrase | 0) > 0; }
    const ti = $('tts-titre');
    if (ti) ti.textContent = 'PAROLE · PISTE ' + (piste() + 1) + (estTts() ? '' : ' · PAS ENCORE TTS');
  }

  function mesVoix() { try { const o = JSON.parse(G.localStorage.getItem(VOIX_CLE) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function garderVoix(o) { try { G.localStorage.setItem(VOIX_CLE, JSON.stringify(o)); return true; } catch (e) { return false; } }

  function construireVoix() {
    const z = $('tts-voix');
    if (!z) return;
    z.innerHTML = '';
    const noms = Object.keys(mesVoix());
    for (const nom of noms) {
      const b = document.createElement('button');
      b.className = 'petit';
      b.textContent = nom;
      b.title = 'VOIX GARDÉE';
      b.addEventListener('click', () => {
        const v = mesVoix()[nom];
        if (!v) return;
        const p = kv();
        for (const k of ['buzz', 'breath', 'formant_q', 'decay', 'cons', 'dist']) if (v[k] != null) p[k] = v[k];
        if (v.text != null) p.text = v.text;
        p.phrase = 0;
        const ta = $('tts-texte'); if (ta) ta.value = p.text || '';
        majParams(); envoyerTout(); sauver();
        toast('VOIX ' + nom);
      });
      z.appendChild(b);
    }
    const g = document.createElement('button');
    g.className = 'petit fort'; g.textContent = 'GARDER LA VOIX';
    g.addEventListener('click', () => {
      const p = kv();
      let nom = (p.text || '').trim().toUpperCase().slice(0, 14) || 'MA VOIX';
      const toutes = mesVoix();
      if (toutes[nom]) nom += ' 2';
      const v = { text: p.text || '' };
      for (const k of ['buzz', 'breath', 'formant_q', 'decay', 'cons', 'dist']) v[k] = p[k];
      toutes[nom] = v;
      if (garderVoix(toutes)) { construireVoix(); toast('VOIX GARDÉE : ' + nom); }
      else toast('VOIX NON GARDÉE (STOCKAGE INDISPONIBLE)');
    });
    z.appendChild(g);
    const d = document.createElement('button');
    d.className = 'petit danger'; d.textContent = 'SUPPR.';
    d.disabled = !noms.length;
    d.addEventListener('click', () => {
      const toutes = mesVoix();
      const noms2 = Object.keys(toutes);
      if (!noms2.length) { toast('AUCUNE VOIX À SUPPRIMER'); return; }
      delete toutes[noms2[noms2.length - 1]];
      garderVoix(toutes); construireVoix(); toast('VOIX SUPPRIMÉE');
    });
    z.appendChild(d);
  }

  function ecrireTexte(t) {
    const p = kv();
    p.text = String(t).slice(0, 120);
    p.phrase = 0;
    const ta = $('tts-texte');
    if (ta) ta.value = p.text;
    if (estTts()) { envoyer('text', p.text); envoyer('phrase', 0); }
    majInfo();
    sauver();
  }

  function construireAzerty() {
    const z = $('tts-azerty');
    if (!z) return;
    z.innerHTML = '';
    const rangs = ['AZERTYUIOP', 'QSDFGHJKLM', 'WXCVBN'];
    const ligne = (chars) => {
      const l = document.createElement('div');
      l.className = 'tts-rang';
      for (const ch of chars) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = ch;
        b.addEventListener('click', () => ecrireTexte((kv().text || '') + ch.toLowerCase()));
        l.appendChild(b);
      }
      z.appendChild(l);
    };
    rangs.forEach(ligne);
    const l = document.createElement('div');
    l.className = 'tts-rang';
    const espace = document.createElement('button'); espace.type = 'button'; espace.textContent = 'ESPACE';
    espace.addEventListener('click', () => ecrireTexte((kv().text || '') + ' '));
    const retour = document.createElement('button'); retour.type = 'button'; retour.textContent = '⌫';
    retour.addEventListener('click', () => ecrireTexte((kv().text || '').slice(0, -1)));
    const vider = document.createElement('button'); vider.type = 'button'; vider.textContent = 'TOUT EFFACER';
    vider.addEventListener('click', () => ecrireTexte(''));
    l.append(espace, retour, vider);
    z.appendChild(l);
  }

  function construirePistes() {
    const z = $('tts-pistes');
    if (!z) return;
    z.innerHTML = '';
    for (let i = 0; i < 8; i++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'petit' + (i === piste() ? ' actif' : ''); b.textContent = 'T' + (i + 1);
      b.title = 'PISTE ' + (i + 1);
      b.addEventListener('click', () => { APP.setPisteActive(i); rafraichir(); });
      z.appendChild(b);
    }
  }

  function majInfo() {
    const info = $('tts-info');
    if (!info) return;
    const p = kv();
    const txt = p.phrase > 0 ? APP.logique.TTS_PHRASES[p.phrase] : (p.text || '(texte libre vide)');
    info.textContent = 'PHRASE : « ' + txt + ' » · PISTE ' + (piste() + 1) + ' · ' +
      (estTts() ? 'module PAROLE actif' : 'touchez DIRE ou SUR LA PISTE ACTIVE pour l’assigner');
  }

  function dureePhrase() {
    const p = kv();
    const t = ((p.phrase | 0) > 0 ? APP.logique.TTS_PHRASES[p.phrase] : (p.text || 'a e i o u')).toLowerCase();
    const nv = (t.match(/[aeiouyàâäéèêëîïôöùûü]+/g) || []).length;
    const nc = (t.match(/[bcdfghjklmnpqrstvwxzç]/g) || []).length;
    return Math.max(0.6, Math.min(10, 0.3 + nv * (0.08 + (p.decay == null ? 0.4 : p.decay) * 0.32) + nc * 0.05));
  }

  async function surPad() {
    if (!APP || !G.SAMPLER || !G.SAMPLER.poserRendu) { toast('SAMPLER INDISPONIBLE'); return; }
    if (!APP.moteur) await APP.demarrerAudio();
    if (!(await assurerPiste())) return;
    try {
      const p = kv();
      const reglages = Object.assign({}, TA.reglagesSynth.pour('tts'), p);
      const sec = Math.min(14, dureePhrase() + 0.5);
      const plan = {
        noeuds: [
          { id: 's', brique: 'source.module', opts: { module: 'tts' }, params: { reglages } },
          { id: 'out', brique: 'bus.sortie', params: { gain: 1 } },
        ],
        liens: [['s.out', 'out.entree']],
      };
      const buf = await TA.rendu.rendre(plan, sec, {
        sampleRate: Math.max(22050, APP.ctx.sampleRate),
        workletUrl: 'moteur/engine/worklet.js',
        workletSource: G.TB_WORKLET_TEXT || null,
        avant: (m, c) => { const s = m.noeud('s'); s.noteOn(48, 0.9, 0.03); s.noteOff(48, 0.03 + dureePhrase()); },
      });
      // coupe le silence au début et à la fin
      const d = buf.getChannelData(0), th = 0.003;
      let a = 0, b = d.length - 1;
      while (a < b && Math.abs(d[a]) < th) a++;
      while (b > a && Math.abs(d[b]) < th) b--;
      a = Math.max(0, a - 64); b = Math.min(buf.length, b + 256);
      const coupe = APP.ctx.createBuffer(buf.numberOfChannels, Math.max(1, b - a), buf.sampleRate);
      for (let ch = 0; ch < buf.numberOfChannels; ch++) coupe.getChannelData(ch).set(buf.getChannelData(ch).subarray(a, b));
      const nom = ((p.phrase | 0) > 0 ? APP.logique.TTS_PHRASES[p.phrase] : (p.text || 'PHRASE')).toUpperCase().slice(0, 20);
      await G.SAMPLER.poserRendu(coupe, nom);
      toast('PHRASE SUR LE PAD ' + (G.SAMPLER.padActif ? G.SAMPLER.padActif().nom : ''));
    } catch (e) {
      toast('PHRASE IMPOSSIBLE');
      if (APP.journaliser) APP.journaliser('parole → pad : ' + (e.message || e));
    }
  }

  function construireClavier() {
    const z = $('tts-clavier');
    if (!z) return;
    z.innerHTML = '';
    const base = 48;
    for (let k = 0; k < 13; k++) {
      const n = base + k;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tts-touche' + ([1, 3, 6, 8, 10].indexOf(n % 12) >= 0 ? ' noire' : '');
      b.textContent = APP.logique.nomNote(n, true);
      b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); jouerNote(n); });
      z.appendChild(b);
    }
  }

  function rafraichir() {
    if (!APP) return;
    majParams(); majInfo(); construireVoix(); construirePistes();
  }

  function init(app) {
    APP = app;
    if (!$('tts-dire')) return;
    construirePresets();
    construireVoix();
    construireAzerty();
    construirePistes();
    construireClavier();
    const ta = $('tts-texte');
    if (ta) ta.addEventListener('input', () => {
      const p = kv();
      const avant = p.phrase | 0;
      p.text = ta.value.slice(0, 120);
      p.phrase = 0;
      if (estTts()) { envoyer('text', p.text); envoyer('phrase', 0); }
      if (avant !== 0) majParams();
      const ti = $('tts-info');
      if (ti) ti.textContent = 'PHRASE : « ' + (p.text || '(texte libre vide)') + ' » · piste ' + (piste() + 1);
      sauver();
    });
    $('tts-dire').addEventListener('click', dire);
    $('tts-pad').addEventListener('click', surPad);
    $('tts-stop').addEventListener('click', stop);
    $('tts-piste').addEventListener('click', async () => {
      if (!APP.moteur) await APP.demarrerAudio();
      await assurerPiste();
      rafraichir();
      toast('PISTE ' + (piste() + 1) + ' EN PAROLE');
    });
    rafraichir();
  }

  G.TTS = { init, rafraichir, dire, stop };
})(typeof window !== 'undefined' ? window : globalThis);
