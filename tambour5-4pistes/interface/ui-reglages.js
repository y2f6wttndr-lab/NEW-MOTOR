/* TAMBOUR·5 — interface : écran RÉGLAGES (audio, MIDI, MIDI learn, SMC-Mixer, mémoire, aide)
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const REG = (() => {
  'use strict';
  const { h, key, press, drag, menu, pop, pbtn, seg, toast, clamp } = UI;
  const SECTIONS = [['audio', 'AUDIO'], ['midi', 'MIDI'], ['learn', 'MIDI LEARN'], ['smc', 'SMC-MIXER'], ['memoire', 'MÉMOIRE'], ['aide', 'AIDE']];
  let body = null, live = [], cur = null, rev = -1;
  const keys = {};

  const line = (label, ...ctl) => h('div', { class: 'rl' }, h('span', { class: 'rk' }, label), h('div', { class: 'rv' }, ...ctl));
  const btn = (label, fn, cls) => { const b = h('button', { class: 'rbtn ' + (cls || '') }, label); press(b, { tap: fn }); return b; };
  function slider(id, w = 320) {
    const fill = h('i'), val = h('span', { class: 'sv' }), bar = h('div', { class: 'hs', style: 'width:' + w + 'px', role: 'slider', 'aria-label': CTRL.label(id) }, fill);
    drag(bar, () => id, { axis: 'x', range: w });
    let last = '';
    live.push(() => { const x = CTRL.get01(id), t = CTRL.text(id); if (x + t === last) return; last = x + t; fill.style.width = (x * 100).toFixed(1) + '%'; val.textContent = t; });
    return h('span', { class: 'hsw' }, bar, val);
  }
  function stepper(get, set, fmt, lo, hi) {
    const v = h('span', { class: 'stv' });
    const upd = () => { v.textContent = fmt(get()); };
    const b1 = btn('−', () => { set(clamp(get() - 1, lo, hi)); upd(); }), b2 = btn('+', () => { set(clamp(get() + 1, lo, hi)); upd(); });
    upd(); return h('span', { class: 'stp' }, b1, v, b2);
  }
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function pickFile(accept, fn) {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept;
    i.onchange = () => { const f = i.files && i.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => fn(String(r.result)); r.readAsText(f); };
    i.click();
  }
  const saveMidi = () => { TB.save(); };

  // ---------- sections ----------
  const R = {
    audio() {
      const st = h('span', { class: 'rtxt' });
      live.push(() => {
        const c = TB.ctx;
        const ms = (x) => Math.round((x || 0) * 1000);
        st.textContent = c ? (c.state === 'running' ? 'ACTIF' : 'EN PAUSE (TOUCHEZ L’ÉCRAN)') + ' · ' + c.sampleRate + ' Hz · LATENCE ' + ms((c.baseLatency || 0) + (c.outputLatency || 0)) + ' ms' : 'NON DÉMARRÉ';
        lat.textContent = c ? 'TAMPON DU NAVIGATEUR ' + ms(c.baseLatency) + ' ms · SORTIE (SYSTÈME, CARTE SON) ' + ms(c.outputLatency) + ' ms · TRAITEMENT TAMBOUR·5 0 ms' : '';
      });
      const lat = h('span', { class: 'rnote' });
      const LV = ['min', 'normale', 'stable'], cur = TB.latency.get();
      const latSeg = seg(['MINIMALE', 'NORMALE', 'STABLE'], Math.max(0, LV.indexOf(cur)), (v) => {
        TB.latency.set(LV[v]); TB.save(); CTRL.saveUI();
        if (TB.ctx) pop(latSeg, (p) => { p.append(h('div', { class: 'pop-t' }, 'RELANCER LE MOTEUR AUDIO ?'), h('div', { class: 'pop-v' }, 'Le réglage de latence s’applique au démarrage du son. Le motif et les sons sont gardés.'),
          h('div', { class: 'pop-row' }, pbtn('RELANCER MAINTENANT', () => location.reload()), pbtn('PLUS TARD', UI.closePop))); });
      });
      return [
        line('MOTEUR AUDIO', st),
        line('LATENCE', latSeg, lat),
        h('p', { class: 'rpara' }, 'MINIMALE demande au navigateur le plus petit tampon possible (si le son craque, passez en NORMALE ou STABLE). Les compresseurs et le limiteur de TAMBOUR·5 n’anticipent pas : ils n’ajoutent aucun retard. La part SORTIE dépend du système : sur ordinateur, un casque filaire et la carte son intégrée ou une interface USB donnent le moins de retard ; un casque Bluetooth ajoute 100 à 250 ms.'),
        line('VOLUME GÉNÉRAL', slider('fx:mst.vol')),
        line('DRIVE MASTER', slider('fx:mst.drive')),
        line('COMPRESSEUR', slider('fx:mst.thr', 150), slider('fx:mst.amt', 150)),
        line('BUS BATTERIE', slider('fx:bus.thr', 150), slider('fx:bus.amt', 150)),
        line('TEMPO', slider('bpm')),
        line('MODE LÉGER', seg(['NON', 'OUI'], ST.light ? 1 : 0, (v) => { ST.light = !!v; document.body.classList.toggle('leger', ST.light); CTRL.saveSoon(); }),
          h('span', { class: 'rnote' }, 'moins de lueurs et d’animations, pour les tablettes plus anciennes')),
        line('SÉCURITÉ', btn('PANIQUE · TOUT COUPER', () => { MIDI.panic(); toast('TOUTES LES NOTES SONT COUPÉES'); }, 'warn'), btn('ÉCOUTER LA PISTE CHOISIE', () => CTRL.audition(ST.sel))),
        h('p', { class: 'rpara' }, 'Sur iPad : si rien ne sort, vérifiez le volume et le bouton silencieux, puis touchez l’écran une fois. Pour un plein écran, ajoutez la page à l’écran d’accueil (Partager → Sur l’écran d’accueil).')
      ];
    },
    midi() {
      const M = TB.S.midi;
      const status = h('span', { class: 'rtxt' }), ins = h('div', { class: 'ports' }), mon = h('pre', { class: 'mon' }), clk = h('span', { class: 'rtxt' });
      let pr = -1, mr = -1, lastClock = 0, clockOn = false, lastT = 0, leds = [];
      live.push(() => { for (const f of leds) f(); });
      const drawPorts = () => {
        ins.textContent = ''; leds = [];
        if (!MIDI.ins.length) ins.append(h('div', { class: 'rnote' }, MIDI.ok ? 'Aucune entrée MIDI. Branchez un clavier ou un contrôleur (USB, ou Bluetooth appairé dans le système).' : '—'));
        for (const x of MIDI.ins) {
          const led = h('i', { class: 'led' });
          leds.push(() => led.classList.toggle('on', MIDI.active(x.key)));
          ins.append(h('div', { class: 'port' }, led, h('span', { class: 'pn' }, x.key), h('span', { class: 'rk2' }, 'PROFIL SMC'),
            seg(['NON', 'OUI'], MIDI.isSmcName(x.name) ? 1 : 0, (v) => MIDI.setSmcName(x.name, !!v))));
        }
        if (MIDI.outs.length) ins.append(h('div', { class: 'rnote' }, 'Sorties (voyants du SMC) : ' + MIDI.outs.map((o) => o.key).join(', ')));
      };
      live.push(() => {
        status.textContent = MIDI.status;
        const sig = MIDI.ins.map((x) => x.key + MIDI.isSmcName(x.name)).join('|') + MIDI.outs.length;
        if (sig !== pr) { pr = sig; drawPorts(); }
        if (MIDI.monRev !== mr) { mr = MIDI.monRev; mon.textContent = MIDI.mon.slice(-11).map((m) => m.pk.slice(0, 18).padEnd(18) + '  CH' + String(m.ch).padEnd(3) + m.t).join('\n') || '(rien reçu)'; }
        const now = performance.now(); if (now - lastT > 500) { clockOn = MIDI.clock !== lastClock; lastClock = MIDI.clock; lastT = now; clk.textContent = clockOn ? 'HORLOGE MIDI REÇUE' : 'PAS D’HORLOGE MIDI'; }
      });
      return [
        line('ÉTAT', status, btn(MIDI.ok ? 'RELIRE LES PORTS' : 'ACTIVER LE MIDI', () => { localStorage.setItem('tambour5.midi', 'oui'); MIDI.enable().then(() => { rev = -1; }); }),
          MIDI.ok ? btn('DÉSACTIVER AU DÉMARRAGE', () => { localStorage.setItem('tambour5.midi', 'non'); toast('LE MIDI NE S’OUVRIRA PLUS TOUT SEUL'); }) : null),
        h('div', { class: 'rl col' }, h('span', { class: 'rk' }, 'ENTRÉES'), ins),
        line('ROUTAGE DES NOTES', seg(['OMNI → PISTE CHOISIE', 'CANAL 1–8 → PISTE 1–8'], M.mode, (v) => { M.mode = v; if (!v) M.target = ST.sel; saveMidi(); })),
        line('CANAL BATTERIE (GM)', stepper(() => M.drumCh, (v) => { M.drumCh = v; saveMidi(); }, (v) => (v ? 'CANAL ' + v : 'AUCUN'), 0, 16),
          h('span', { class: 'rnote' }, 'notes 35–51 → pistes 1–4, 52–55 → pistes 5–8')),
        line('PITCH BEND', stepper(() => M.pbr, (v) => { M.pbr = v; saveMidi(); }, (v) => '± ' + v + ' DEMI-TONS', 1, 24)),
        line('VÉLOCITÉ', seg([{ n: 'DOUCE', v: 0.6 }, { n: 'LINÉAIRE', v: 1 }, { n: 'DURE', v: 1.6 }], M.vcurve, (v) => { M.vcurve = v; saveMidi(); })),
        line('HORLOGE MIDI', seg(['IGNORER', 'SUIVRE START / STOP'], ST.clockIn ? 1 : 0, (v) => { ST.clockIn = !!v; CTRL.saveSoon(); }), clk),
        h('div', { class: 'rl col' }, h('span', { class: 'rk' }, 'MONITEUR'), mon),
        h('p', { class: 'rpara' }, 'Le MIDI fonctionne dans Chrome, Edge ou Opera sur ordinateur (Mac, Windows, Linux) et sur Android. Safari, l’iPad et l’iPhone n’ont pas de MIDI dans le navigateur : sur iPad, tout se joue au doigt. Les notes tenues restent attachées à leur piste : changer de piste pendant qu’une touche est enfoncée ne laisse plus de note bloquée.')
      ];
    },
    learn() {
      const tbl = h('div', { class: 'maps' });
      const MODES = { cc: ['abs', 'rel1', 'rel2'], note: ['toggle', 'momentary'], pb: ['abs'] };
      const ML = { abs: 'ABSOLU', rel1: 'RELATIF 1', rel2: 'RELATIF 2', toggle: 'BASCULE', momentary: 'MOMENTANÉ' };
      const draw = () => {
        tbl.textContent = '';
        tbl.append(h('div', { class: 'mrow mh' }, h('span', {}, 'SOURCE'), h('span', {}, 'CIBLE'), h('span', {}, 'MODE'), h('span', {}, 'PLAGE'), h('span', {}, 'REPRISE'), h('span', {}, '')));
        for (const m of MIDI.maps) {
          const tgt = m.target.replace(':ch', ':sel');
          const lab = CTRL.label(tgt).replace(/^T\d \S+ · /, m.target.includes(':ch') ? 'PISTE DU CANAL · ' : m.target.includes(':sel') ? 'PISTE CHOISIE · ' : '$&');
          const mb = btn(ML[m.mode] || m.mode, () => { const L = MODES[m.type] || ['abs']; m.mode = L[(L.indexOf(m.mode) + 1) % L.length]; mb.textContent = ML[m.mode]; CTRL.saveSoon(); });
          const rb = btn(Math.round((m.min || 0) * 100) + '–' + Math.round((m.max == null ? 1 : m.max) * 100) + ' %', () => rangePop(rb, m));
          const pb = btn(m.pickup ? 'OUI' : 'NON', () => { m.pickup = !m.pickup; pb.textContent = m.pickup ? 'OUI' : 'NON'; CTRL.saveSoon(); });
          tbl.append(h('div', { class: 'mrow' + (m.builtin ? ' bi' : '') }, h('span', { class: 'src' }, MIDI.sigText(m)), h('span', { class: 'tg' }, lab), mb, rb, m.type === 'cc' || m.type === 'pb' ? pb : h('span', {}, '—'),
            btn('✕', () => MIDI.removeMap(m), 'x')));
        }
      };
      const rangePop = (a, m) => pop(a, (p) => {
        p.append(h('div', { class: 'pop-t' }, 'PLAGE DE ' + MIDI.sigText(m)));
        const v = h('span', { class: 'pop-big' });
        const upd = () => { v.textContent = Math.round(m.min * 100) + ' % → ' + Math.round(m.max * 100) + ' %'; CTRL.saveSoon(); rev = -1; };
        if (m.min == null) m.min = 0; if (m.max == null) m.max = 1; upd();
        p.append(v, h('div', { class: 'pop-s' }, 'MINIMUM'), seg([0, 10, 25, 50, 75].map((x) => ({ n: x + ' %', v: x / 100 })), m.min, (x) => { m.min = x; upd(); }),
          h('div', { class: 'pop-s' }, 'MAXIMUM'), seg([25, 50, 75, 90, 100].map((x) => ({ n: x + ' %', v: x / 100 })), m.max, (x) => { m.max = x; upd(); }),
          h('div', { class: 'pop-row' }, pbtn('INVERSER', () => { const t = m.min; m.min = m.max; m.max = t; upd(); UI.closePop(); })));
      });
      draw(); let r = -1;
      live.push(() => { const s = MIDI.maps.length + '|' + MIDI.maps.map((m) => m.target + m.num + m.mode).join(); if (s !== r) { r = s; draw(); } });
      const nb = btn('NOUVELLE AFFECTATION…', () => targetPicker(nb));
      return [
        h('p', { class: 'rpara' }, 'Tout se règle en MIDI : appui long sur un bouton, un fader, une molette ou un pad, puis APPRENDRE MIDI, et bougez le contrôle de votre clavier ou contrôleur. Les codeurs sans fin sont reconnus tout seuls (mode relatif). « Reprise » : la valeur ne saute pas, elle attend que le contrôle physique la rejoigne.'),
        h('div', { class: 'rl' }, nb, btn('EXPORTER', () => download(new Blob([JSON.stringify(MIDI.exportMaps(), null, 1)], { type: 'application/json' }), 'tambour5-midi-learn.json')),
          btn('IMPORTER', () => pickFile('.json,application/json', (t) => { try { MIDI.importMaps(JSON.parse(t)); CTRL.saveSoon(); toast('AFFECTATIONS IMPORTÉES'); } catch (e) { toast('FICHIER ILLISIBLE'); } })),
          btn('PAR DÉFAUT', () => MIDI.resetMaps())),
        tbl
      ];
    },
    smc() {
      const det = h('span', { class: 'rtxt' });
      live.push(() => { const s = MIDI.ins.filter((x) => x.smc).map((x) => x.key); det.textContent = s.length ? 'SMC BRANCHÉ : ' + s.join(', ') : MIDI.ok ? 'AUCUN SMC DÉTECTÉ' : 'MIDI NON ACTIVÉ (VOIR MIDI)'; });
      const m = (a, b) => h('div', { class: 'mrow smc' }, h('span', {}, a), h('span', {}, b));
      return [
        line('DÉTECTION', det),
        line('MODE', seg(['À L’ÉCRAN', 'BRANCHÉ'], ST.smc === 'branche' ? 1 : 0, (v) => { ST.smc = v ? 'branche' : 'ecran'; CTRL.saveSoon(); })),
        line('BASCULE AUTOMATIQUE', seg(['NON', 'OUI'], ST.autoSmc ? 1 : 0, (v) => { ST.autoSmc = !!v; CTRL.saveSoon(); }), h('span', { class: 'rnote' }, 'passe en BRANCHÉ quand le SMC apparaît, revient À L’ÉCRAN quand il disparaît')),
        line('PROFIL MACKIE', seg(['NON', 'OUI'], ST.smcProfile ? 1 : 0, (v) => { ST.smcProfile = !!v; CTRL.saveSoon(); }), h('span', { class: 'rnote' }, 'NON = le SMC se comporte comme un contrôleur ordinaire (MIDI learn seulement)')),
        line('FADERS EN MODE BRANCHÉ', seg(['NIVEAU', 'ENVOI FX'], ST.smcSwap ? 1 : 0, (v) => { ST.smcSwap = !!v; CTRL.saveSoon(); })),
        line('VOYANTS', btn('TESTER LES VOYANTS', () => { MIDI.syncLeds(); toast('VOYANTS MIS À JOUR'); })),
        h('div', { class: 'maps' },
          m('FADER 1–8', 'niveau de la piste (reprise douce : un repère bleu montre où est le fader physique)'),
          m('V-POT 1–8', 'À L’ÉCRAN : filtre de la piste · BRANCHÉ : molettes V1–V8 de l’écran d’édition (page affichée)'),
          m('V-POT POUSSÉ', 'remet la valeur par défaut'),
          m('M · S · R · SELECT', 'sourdine · solo · enregistrement · choix de la piste (et édition)'),
          m('BANK ◀ ▶ · CHANNEL ◀ ▶', 'page d’édition précédente / suivante · piste précédente / suivante'),
          m('« » · ■ · ▶ · ●', 'page du séquenceur · stop · lecture · armer la piste choisie'),
          m('AFFECTATIONS APPRISES', 'passent avant le profil : n’importe quel contrôle du SMC peut être réaffecté')),
        h('p', { class: 'rpara' }, 'Le profil suppose le mode DAW (Mackie Control) du SMC-Mixer. Si un contrôle ne réagit pas, regardez le moniteur dans MIDI : il montre ce que le boîtier envoie vraiment, et le MIDI learn s’adapte à tout.')
      ];
    },
    memoire() {
      const bars = { v: 4 }, st = h('span', { class: 'rtxt' }, '');
      return [
        line('CETTE TABLETTE', btn('SAUVER MAINTENANT', () => { TB.save(); CTRL.saveUI(); toast('PROJET SAUVÉ DANS LE NAVIGATEUR'); }),
          btn('RECHARGER LA SAUVEGARDE', () => { if (TB.restoreLocal()) { CTRL.syncFromPattern(); toast('SAUVEGARDE RECHARGÉE'); } else toast('AUCUNE SAUVEGARDE'); })),
        h('p', { class: 'rpara' }, 'Chaque modification est sauvée automatiquement dans le navigateur. Exportez un fichier pour garder une copie ou passer d’un appareil à l’autre.' +
          (window.top !== window.self ? ' Dans l’aperçu Claude, les téléchargements sont bloqués : exportez depuis la version installée (dossier ou tambour5.html).' : '')),
        line('FICHIER PROJET', btn('EXPORTER (.json)', () => download(new Blob([CTRL.projectJSON()], { type: 'application/json' }), 'tambour5-projet.json')),
          btn('IMPORTER', () => pickFile('.json,application/json', (t) => { try { CTRL.loadProject(t); toast('PROJET CHARGÉ'); } catch (e) { toast('FICHIER ILLISIBLE : ' + e.message); } }))),
        line('EXPORT AUDIO', seg([1, 2, 4, 8, 16].map((n) => ({ n: n + (n > 1 ? ' MESURES' : ' MESURE'), v: n })), bars.v, (v) => { bars.v = v; }),
          btn('EXPORTER EN WAV', async () => {
            const sec = bars.v * 4 * 60 / TB.S.bpm + 1.5;
            st.textContent = 'RENDU EN COURS…';
            try { const b = await TB.render(sec, { pattern: true }); download(TB.wav(b), 'tambour5-' + bars.v + 'mesures.wav'); st.textContent = 'WAV PRÊT · ' + sec.toFixed(1) + ' s'; }
            catch (e) { st.textContent = 'ERREUR : ' + e.message; }
          }), st),
        line('NOUVEAU', btn('MOTIF DE DÉMO', () => { TB.seq.demo(); TB.save(); toast('MOTIF DE DÉMO'); }),
          btn('NOUVEAU PROJET…', (e) => pop(e.currentTarget || null, (p) => {
            p.append(h('div', { class: 'pop-t' }, 'REPARTIR DES SONS ET DU MOTIF D’ORIGINE ?'), h('div', { class: 'pop-v' }, 'Annuler (↶) permet de revenir en arrière.'),
              h('div', { class: 'pop-row' }, pbtn('OUI', () => { TB.commit(); TB.load({ bpm: 120, kit: TB.defaults.kit(), pat: TB.defaults.pat() }); CTRL.syncFromPattern(); TB.save(); UI.closePop(); toast('NOUVEAU PROJET'); }, 'warn'), pbtn('NON', UI.closePop)));
          }), 'warn'))
      ];
    },
    aide() {
      const t = (a, b) => h('div', { class: 'mrow smc' }, h('span', {}, a), h('span', {}, b));
      return [h('div', { class: 'maps' },
        t('GLISSER', 'molettes et faders : glisser vers le haut ou le bas (la molette suit le doigt, elle ne saute pas)'),
        t('DEUX DOIGTS / MAJ', 'réglage fin pendant qu’on glisse'),
        t('DOUBLE TAP', 'valeur par défaut'),
        t('APPUI LONG', 'menu du contrôle : MIDI learn, oubli, valeur par défaut'),
        t('SÉQUENCEUR', 'tap = pas allumé/éteint · glisser le long de la rangée = peindre · vers le haut = accent · appui long = réglages du pas · ⚙ = longueur, vitesse, sens'),
        t('PADS (BRANCHÉ)', 'JOUER (tenir pour les notes longues) · STYLE (appui long : choix du style) · ALÉA · MOTIF'),
        t('ÉCRAN D’ÉDITION', 'ÉDITION · Tn ouvre les sons (styles, presets, texte chanté) · ◀ ▶ change de page · EFFETS édite le delay, la réverb, le master'),
        t('CLAVIER', 'espace = lecture/stop · Ctrl/Cmd+Z = annuler · Maj+Ctrl/Cmd+Z = rétablir · Échap = fermer'),
        t('ENREGISTRER', 'REC sur une tranche arme la piste : pendant la lecture, ce que vous jouez (pad JOUER ou clavier MIDI) s’écrit dans les pas'))];
    }
  };

  function open(sec) {
    cur = sec; ST.regSection = sec; live = []; body.textContent = '';
    for (const [k] of SECTIONS) keys[k].setOn(k === sec);
    body.append(h('div', { class: 'rtitle' }, SECTIONS.find((s) => s[0] === sec)[1]), ...R[sec]().filter(Boolean));
    body.scrollTop = 0;
  }
  function build() {
    const nav = h('nav', { class: 'rnav' });
    for (const [k, n] of SECTIONS) { const b = key(170, 52, 'key_wide', 'key_wide_on', n); press(b, { tap: () => open(k) }); keys[k] = b; nav.append(b); }
    nav.append(h('div', { class: 'ver tx-paper' }, h('b', {}, 'TAMBOUR·5'), h('span', {}, 'moteur + interface tactile'), h('span', {}, 'GPL-3.0')));
    body = h('div', { class: 'rbody' });
    const el = h('section', { class: 'scr reg' }, nav, h('div', { class: 'rscreen' }, body, h('div', { class: 'rglass' })));
    ST.listeners.push((what) => { if (what === 'midi' || (what === 'state' && cur === 'smc')) rev = -1; });
    return {
      el,
      frame() { if (rev === -1 && cur) { rev = 0; if (cur === 'midi' || cur === 'smc') open(cur); } for (const f of live) f(); },
      enter() { open(ST.regSection && R[ST.regSection] ? ST.regSection : 'midi'); }
    };
  }

  // ---------- choix d'une cible pour une nouvelle affectation ----------
  function targetPicker(anchor) {
    pop(anchor, (p) => {
      p.classList.add('picker');
      p.append(h('div', { class: 'pop-t' }, 'NOUVELLE AFFECTATION · CHOISISSEZ LA CIBLE'));
      const srcs = h('div', { class: 'pk-src' }), list = h('div', { class: 'pk-list' });
      p.append(h('div', { class: 'pk' }, srcs, list));
      const go = (id) => { UI.closePop(); MIDI.learnStart(id); };
      const item = (id, label) => { const b = h('button', { class: 'pk-i' }, label || CTRL.label(id)); press(b, { tap: () => go(id) }); return b; };
      const group = (title, ids) => { list.append(h('div', { class: 'pop-s' }, title)); const g = h('div', { class: 'pk-g' }); ids.forEach((x) => g.append(Array.isArray(x) ? item(x[0], x[1]) : item(x))); list.append(g); };
      const show = (s) => {
        list.textContent = ''; [...srcs.children].forEach((c) => c.classList.toggle('on', c._s === s));
        if (s === 'sel') {
          group('PISTE CHOISIE (SUIT LA SÉLECTION)', [['lvl:sel', 'NIVEAU'], ['cut:sel', 'FILTRE'], ['send:sel', 'ENVOI FX'], ['res:sel', 'RÉSONANCE (SYNTHÉS)']]);
          group('MOLETTES DE L’ÉCRAN D’ÉDITION (SUIVENT LA PAGE)', [...Array(8)].map((_, k) => ['slot:' + k, 'MOLETTE ' + (k + 1)]));
        } else if (s === 'fx') {
          group('EFFETS ET SORTIE', Object.keys(PARAMS.FX).map((k) => ['fx:' + k, PARAMS.FX[k].lbl]));
        } else if (s === 'gen') {
          group('GÉNÉRAL', [['bpm', 'TEMPO'], ['shuf', 'SHUFFLE'], ['grv', 'GROOVE']]);
          group('TRANSPORT ET NAVIGATION', [['playstop', 'LECTURE / STOP'], ['play', 'LECTURE'], ['stop', 'STOP'], ['rec', 'ARMER LA PISTE CHOISIE'], ['undo', 'ANNULER'], ['redo', 'RÉTABLIR'],
            ['sel:-1', 'PISTE PRÉCÉDENTE'], ['sel:+1', 'PISTE SUIVANTE'], ['page:-1', 'PAGE D’ÉDITION ◀'], ['page:+1', 'PAGE D’ÉDITION ▶'], ['fxmode', 'PAGE EFFETS'], ['seqpage:0', 'SÉQUENCEUR 1–16'], ['seqpage:1', 'SÉQUENCEUR 17–32'], ['seqpage:2', 'SÉQUENCEUR 33–48'], ['seqpage:3', 'SÉQUENCEUR 49–64'], ['seqpage:-1', 'PAGE SÉQ. ◀'], ['seqpage:+1', 'PAGE SÉQ. ▶']]);
        } else {
          const i = +s;
          group('BOUTONS DE LA PISTE', [['trig:' + i, 'JOUER'], ['mute:' + i, 'SOURDINE'], ['solo:' + i, 'SOLO'], ['arm:' + i, 'ENREGISTREMENT'], ['sel:' + i, 'SÉLECTIONNER'],
            ['rstyle:' + i, 'SON DANS LE STYLE'], ['rfull:' + i, 'SON ALÉATOIRE'], ['rpat:' + i, 'MOTIF ALÉATOIRE'], ['preset:' + i + ':-1', 'PRESET ◀'], ['preset:' + i + ':+1', 'PRESET ▶']]);
          for (const pg of PARAMS.pages(i)) group(pg.n, pg.k.filter(Boolean).map((k) => { const m = PARAMS.meta(i, k); return ['p:' + i + ':' + k, m ? m.lbl : k]; }));
        }
      };
      const src = (s, n) => { const b = h('button', { class: 'pk-s' }, n); b._s = s; press(b, { tap: () => show(s) }); srcs.append(b); };
      src('sel', 'PISTE CHOISIE'); for (let i = 0; i < 8; i++) src(String(i), 'T' + (i + 1) + ' ' + TB.NAMES[i]); src('fx', 'EFFETS'); src('gen', 'GÉNÉRAL');
      show('sel');
    });
  }
  return { build };
})();
