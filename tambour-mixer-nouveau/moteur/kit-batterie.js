/* TAMBOUR MIXER — kit de batterie pour la piste 1
 *
 * Réutilise le moteur de batterie de TAMBOUR (www/moteur/batterie.js → TB_DRUM_DSP)
 * et expose UN fournisseur de rendu pour la brique source.batterie : une note MIDI
 * (36, 38, 42…) devient un algorithme + des réglages, rendus hors ligne puis mis en
 * cache. Aucun sample externe n'est nécessaire.
 *
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
(function (G) {
  'use strict';
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const RK = ['tune', 'decay', 'p1', 'p2', 'click', 'punch', 'pcurve', 'sat', 'noise', 'ndec', 'ncol', 'crush'];

  const DEFAUT = { tune: 0.5, decay: 0.4, p1: 0.5, p2: 0.5, click: 0, punch: 0, pcurve: 0.5, sat: 0, noise: 0, ndec: 0.3, ncol: 0.6, crush: 0 };

  // notes General MIDI → algorithme et caractère du kit
  const PRESETS = [
    { note: 36, nom: 'KICK', algo: 'fold', mode: 1, p: { tune: 0.28, decay: 0.5, p1: 0.2, p2: 0.45, punch: 0.35, click: 0.08, sat: 0.2 } },
    { note: 38, nom: 'SNARE', algo: 'reso', mode: 0, p: { tune: 0.56, decay: 0.3, p1: 0.62, p2: 0.42, click: 0.06, sat: 0.12 } },
    { note: 39, nom: 'CLAP', algo: 'clap', mode: 1, p: { tune: 0.52, decay: 0.28, p1: 0.55, p2: 0.42 } },
    { note: 42, nom: 'HAT F.', algo: 'nhat', mode: 1, p: { tune: 0.55, decay: 0.12, p1: 0.6, p2: 0 } },
    { note: 46, nom: 'HAT O.', algo: 'achat', mode: 1, p: { tune: 0.55, decay: 0.5, p1: 0.5, p2: 0.3 } },
    { note: 45, nom: 'TOM', algo: 'complex', mode: 0, p: { tune: 0.38, decay: 0.4, p1: 0.3, p2: 0.4 } },
    { note: 37, nom: 'RIM', algo: 'snap', mode: 2, p: { tune: 0.62, decay: 0.16, p1: 0.55, p2: 0.35 } },
    { note: 49, nom: 'CRASH', algo: 'metal', mode: 1, p: { tune: 0.55, decay: 0.72, p1: 0.5, p2: 0.55 } },
    { note: 56, nom: 'COWBELL', algo: 'bois', mode: 0, p: { tune: 0.48, decay: 0.3, p1: 0.5, p2: 0.45 } },
    { note: 70, nom: 'SHAKER', algo: 'nhat', mode: 0, p: { tune: 0.62, decay: 0.1, p1: 0.4, p2: 0.2 } },
    { note: 60, nom: 'PERC', algo: 'zap', mode: 0, p: { tune: 0.5, decay: 0.24, p1: 0.5, p2: 0.4 } },
  ];

  function presetPour(note) {
    let best = PRESETS[0], ecart = Infinity;
    for (const p of PRESETS) {
      const d = Math.abs(p.note - note);
      if (d < ecart) { ecart = d; best = p; }
    }
    return best;
  }

  function creerKitBatterie(ctx, options) {
    if (typeof G.TB_DRUM_DSP !== 'function') throw new Error('TB_DRUM_DSP absent : charger engine/batterie.js avant engine/kit-batterie.js');
    const dsp = G.TB_DRUM_DSP();
    const cache = new Map();
    const surcharge = (options && options.presets) || null;
    const presets = surcharge || PRESETS;

    function rendre(note, velocite) {
      const preset = presetPour(note);
      const P = Object.assign({}, DEFAUT, preset.p, { algo: dsp.AI[preset.algo], mode: preset.mode | 0, nt: 0, q: 0 });
      const sr = ctx.sampleRate;
      const cle = [sr, P.algo, P.mode, P.nt, ...RK.map((k) => Math.round((P[k] || 0) * 400))].join(',');
      let buffer = cache.get(cle);
      if (!buffer) {
        const donnees = dsp.render(P, sr);
        buffer = ctx.createBuffer(1, Math.max(1, donnees.length), sr);
        buffer.copyToChannel(donnees, 0);
        cache.set(cle, buffer);
        if (cache.size > 192) cache.delete(cache.keys().next().value);
      }
      return buffer;
    }

    // signature attendue par source.batterie
    const fournisseur = (note, velocite) => rendre(note, velocite);
    fournisseur.presets = presets;
    fournisseur.notes = presets.map((p) => ({ note: p.note, nom: p.nom }));
    fournisseur.rendre = rendre;
    fournisseur.tailleCache = () => cache.size;
    return fournisseur;
  }

  G.TB_MIXER_KIT = { creerKitBatterie, PRESETS, presetPour, RK };
})(globalThis);
