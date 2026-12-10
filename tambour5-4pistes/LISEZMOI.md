# TAMBOUR·5 — moteur audio sans interface

> **Version « nouveau moteur »** : cette copie garde l'API et l'interface de
> TAMBOUR·5, mais le son est produit par le moteur isolé à briques
> (`moteur/engine/`). Voir `LISEZMOI-NOUVEAU-MOTEUR.md`.

Nouvelle version du moteur de TAMBOUR·4, sans interface graphique. Elle sert de base à la future interface et aux contrôleurs.

## Ouvrir et tester

1. Ouvrir `tambour5-moteur.html` dans **Chrome ou Edge** (sur PC). Safari et l'iPad n'ont pas Web MIDI.
2. Cliquer **Démarrer le son**, puis **Activer le MIDI** (accepter la demande du navigateur).
3. Choisir la piste jouée au clavier MIDI, puis jouer. **▶ Démo** lance le pattern de démonstration.
4. **Son dans le style** et **Son aléatoire complet** tirent un nouveau son sur la piste choisie.
5. **Exporter** fabrique des fichiers WAV sans rien jouer en direct.

## Les 8 pistes

| Piste | Module | Moteur |
|---|---|---|
| 1–4 | Batterie | 17 algorithmes, utilisables sur n'importe quelle piste |
| 5 | VOIX | architecture VOICE de JIANT (formants, mots) |
| 6 | FM | 4 opérateurs, 8 algorithmes |
| 7 | ANIMAUX | architecture ANIMAL de JIANT (CMOS, PULSE, WHSTL, WING, GLOTT) |
| 8 | NAPPES | supersaw, cordes PWM, cristal, drone |

## Batterie (pistes 1 à 4)

- **Algorithmes** : Fold drum, Wavetable, Simple drum, Complex drum, Resonant, Slap, Karplus, Noise hat, Noise/tone, Acoustic hats (TAMBOUR·4, son identique) ; **nouveaux** : Clap, Snap, Métal, Bois, Foley, Beatbox (formants), Perc synth.
- **Réglages** : `tune`, `decay`, `p1`, `p2` (selon l'algorithme), `cutoff`, `drive`, `send`, `level`, et les nouvelles couches :
  `click` (clic d'attaque), `noise` / `ndec` / `ncol` (couche de bruit : équilibre corps / bruit), `punch`, `pcurve` (chute de hauteur douce ou sèche), `sat`, `crush` (lo-fi), `var` (variation à chaque coup), `velb` (vélocité → brillance), `pan`.
- **Piste** : `choke` (groupe d'étouffement 1–4 : un hat fermé coupe l'ouvert), `poly` (1 = coupe le son précédent, jusqu'à 8 coups superposés).
- **Bus batterie** : compresseur dédié (`bus.thr`, `bus.amt`).
- **Styles** (aléatoire guidé) : kick, snare, clap, hit, tom, hat, snap, beatbox, métal, bois, rim, perc, foley, perc synth ; plus un **caractère** : sec, rond, électro, vintage, lo-fi, acoustique.

## VOIX (piste 5) — architecture JIANT VOICE

- Page VOWELS : `vowel`, `vowel2`, `talk`, `shift`. Page SOURCE : `buzz`, `breath`, `reso`, `rand`.
- Page WORDS : `lang` (0 OFF, 1 ES, 2 EN, 3 JA), `lyric` (0 TEXT, 1–8 scat S1–S8), `text`, `cons`, `pos` (0 AUTO, 1–127), `artic`, `loop` (0 FREE, 1, 2, 4, 8).
- Chaque note chante la syllabe suivante ; note tenue = voyelle tenue ; relâchement = consonnes de fin. « - » tient la voyelle une note de plus, « _ » lie deux mots.
- Vibrato 5,5 Hz ±20 cents après 0,3 s, jamais pendant un glissé ; `buzz` tout en haut = voix machine sans vibrato.
- Plusieurs notes à la fois = chœur sur la même syllabe.
- Presets : CANTOR ES, CANTORA ES, SINGER EN, UTA JA, WORD CHOIR, SCAT EN, ROBOT EN, WHISPER JA.

## ANIMAUX (piste 7) — architecture JIANT ANIMAL

- Page CREATURE : `mode`, `press`, `chaos`, `size`. Page HABITS : `sweep`, `rate`, `group`, `temp`. Les boutons changent de nom selon le mode (voir `TB.labels(6)`).
- **CMOS** (TOUCH, COUPLE, CAP / HYST, RATE, GROUP, FM) · **PULSE** (CLICK, Q, SIZE / DETUNE…) · **WHSTL** (PRESS, CHAOS, SIZE / SWEEP…) · **WING** (BUZZ, DRIFT, SIZE / DOPPLR…) · **GLOTT** (MOUTH, ROUGH, SIZE / … AIR).
- La touche donne la tension (hauteur), la vélocité la pression, chaque note lance un appel. `temp` accélère les insectes (loi de Dolbear). Changer de mode fait un fondu de 0,6 s.
- 24 presets : CMOS BIRD, CMOS TRILL, CMOS MONKEY, CMOS BUG, CRICKET, TREE CRICKT, KATYDID, CICADA, TREEFROG, TOAD, BULLFROG, CANARY, CARDINAL, DOVE, OWL, PEEPER, BAT, MOSQUITO, BEE, FLY, WOLF, DOG BARK, ROAR, PURR.

## NAPPES (piste 8)

`eng` (0 supersaw, 1 cordes PWM, 2 cristal, 3 drone), `chord` (15 accords), `inv`, `spread`, `uni` (1–9 voix), `det` (cents), `width`, `sub`, `mid`, `tex`, `evo`, `evoAmt`, `fbreath` (filtre lent qui respire), `chorus`. Les notes tenues débordent du pas (durée de gate `gt` par pas).

## FM (piste 6)

`alg` (8 algorithmes), `bright`, `ks`, et pour chaque opérateur `op1` à `op4` : `ratio`, `fix`/`fhz` (fréquence fixe), `det`, `lvl`, `a` `d` `s` `r`, `fb` (feedback), `vel` (vélocité → index), `wave`.

## Réglages communs des pistes 5 à 8 (comme sur JIANT)

FILTER `ftype` (LP, HP, BP, COMB, COMB-, MS20, LP24), `cut`, `res`, `keytrk` · ENV `atk` `dec` `sus` `rel` + `envDest` / `envAmt` · ENV 2 `a2` `d2` `s2` `r2` · LFO `lfoRate`, `lfoWave` (sinus, triangle, scie, carré, S&H, DRIFT), `lfoMode` (TRIG/FREE), `lfoFade`, `lfoDest`, `lfoDepth` · voix `vmode` (POLY, MONO, LEG, UNI), `poly`, `glide`, `prio`, `uniN`, `uniDet`, `vel` · matrice `mods` · niveleur `lev`.

## MIDI

- Mode Omni (par défaut) : le clavier joue la piste choisie (`TB.S.midi.target`). Mode canaux : canal 1–8 = piste 1–8.
- Canal 10 : carte batterie GM (36 kick, 38 snare, 42 hat…).
- CC1 molette, CC64 sustain, CC7 volume, CC74 cutoff, CC71 résonance, pitch bend ±2 demi-tons.

## API (pour l'interface à venir)

```js
await TB.init();                       // à appeler sur un clic
TB.noteOn(piste, note, vélocité);  TB.noteOff(piste, note);
TB.setParam(piste, 'cut', 2000);   TB.setParam(5, 'op2.ratio', 3.5);
TB.random.style(0, 'kick', 'vintage');  TB.random.full(7);
TB.preset.animal(6, 'CRICKET');    TB.preset.voix(4, 'SINGER EN');
TB.play();  TB.stop();  TB.setBpm(128);  TB.undo();  TB.redo();
const buf = await TB.render(8, {pattern:true});  const wav = TB.wav(buf);
```

## Limites connues

- Pas d'interface graphique : c'est volontaire, elle viendra ensuite.
- Le chant lit le texte par règles d'orthographe : très bon en espagnol et en japonais (romaji), approximatif en anglais (pas de dictionnaire).
- Les réglages des presets ne sont pas ceux de JIANT (non publiés hors du code) : ce sont les nôtres, à comparer à l'oreille.
- Synchro MIDI/Link, chaînage de patterns et banques de mémoire de TAMBOUR·4 ne sont pas encore reportés.
