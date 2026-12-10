# TAMBOUR BATTERIE — 8 pistes assignables

Application complète : **interface TAMBOUR·5**, mêmes écrans, même séquenceur, même clavier,
mêmes pages FREDONNE / PAROLE / SAMPLER / DJ / RÉGLAGES. La différence : les **8 pistes sont des
pistes synthé assignables** et leurs sources sont recâblées sur le **moteur audio isolé**
`moteur/engine/`.

## Lancer

Version dossier (le worklet exige HTTP, pas `file://`) :

```bash
npm run servir
# http://127.0.0.1:8080/
```

Version fichier unique : fabriquer puis ouvrir `tambour-batterie.html` (il contient le moteur, le
worklet, l'interface, les images et les polices) :

```bash
python3 outils/fichier-unique.py
```

Sur iPad, servir le dossier en HTTPS (GitHub Pages, Netlify…) puis ajouter à l'écran d'accueil.
Le son démarre au premier toucher. La page `audiotester.html` mesure le tampon et la fréquence
réellement accordés par iOS, sans passer par l'interface.

## Les 8 pistes

Chaque piste est un synthé **assignable**. Par défaut :

| Piste | Module | Type moteur |
|---|---|---|
| T1 | FM | `fm` |
| T2 | VOIX | `voix` |
| T3 | 303 | `acid` (module d'origine) |
| T4 | BASSLINE | `bassline` (module d'origine) |
| T5 | NAPPES | `nappe` |
| T6 | ANIMAUX | `animal` |
| T7 | TTS | `tts` (module d'origine) |
| T8 | FM | `fm` |

Le choix se fait avec **ÉDITION · Tn › SONS** : la liste `TB.types(i)` contient les modules d'origine
(FM, VOIX, ANIMAUX, NAPPES, 303, BASSLINE, TTS, échantillons). **FREDONNE reste une page séparée**,
comme avant : elle transcrit la voix et écrit dans la piste choisie ; elle n'est pas un moteur de son.

## Faceplate portrait

Dans **RÉGLAGES › SKIN**, choisir **FACEPLATE PORTRAIT**. L'app passe en mode 4 PISTES portrait et
garde la façade réelle sur **toutes les pages** :

- boîtier et façade toujours visibles ;
- l'écran CRT contient **quatre fenêtres** : 303, BLN, SAMPLES et TTS ;
- chaque fenêtre affiche sa piste, son type, son niveau et ses pas ;
- **ÉDITER** (en haut à droite de l'écran) rend les quatre fenêtres déplaçables et redimensionnables
  sur la grille de 20 px ; **TERMINER** enregistre la disposition dans le navigateur ;
- le bouton **⇄** de chaque fenêtre change son module ;
- quatre tranches en bas, comme l'objet ;
- pages A (T1–T4) et B (T5–T8) ;
- pas de fenêtre déroulante ni de texte long dans ce mode : on touche une page, elle change ; les
  notes explicatives sont masquées ;
- aucune surcouche au-dessus de la façade : les fenêtres sont **dans** l'écran CRT.

Le skin reste actif tant qu'on ne choisit pas un autre skin.

### Les quatre modes de l'écran

Dans la façade portrait, la barre en haut de l'écran propose :

- **16 PADS** : grille 4 × 4, notes 48–63 sur la piste sélectionnée ;
- **MATRICE** : 8 pistes × 16 pas, toucher une case l'allume ou l'éteint ;
- **CLAVIER** : deux octaves, notes jouées sur la piste sélectionnée ;
- **ÉDITION** : les quatre fenêtres 303, BLN, SAMPLES et TTS, déplaçables et redimensionnables sur la
  grille de 20 px, avec sauvegarde automatique.

Le mode est retenu par l'appareil. Les couches de vitre du kit (`verre-bord.svg`, `verre-reflets.svg`)
sont posées dans l'écran ; la façade photo reste dessous.

## Mode 4 PISTES · pages A et B

En portrait, le mode **4 PISTES** affiche quatre tranches à la fois, en deux pages :

- **PAGE A** : pistes T1–T4 ;
- **PAGE B** : pistes T5–T8.

Le choix se fait dans **RÉGLAGES › PAGES DU SMC › PAGE A · T1–T4 / PAGE B · T5–T8**, ou en touchant
le chip **PAGE A / PAGE B** en haut de l'écran 4 PISTES. La page ne bascule plus automatiquement quand
on change de piste : elle reste celle choisie.

## Écran DUO (platine + matrice)

Le bouton **DUO** de la barre du haut ouvre un module coupé en deux verticalement :

- **à gauche, PLATINE A** : chargement d'un morceau, lecture, cue, sync, pitch, volume ;
- **à droite, MATRICE 8×8** : lignes T1–T8, colonnes 1–8 ; toucher une case charge la mémoire de motif
  de la piste, appui long l'enregistre, toucher un numéro de colonne lance la scène (les huit pistes) ;
- bouton central **⇄ INVERSER** ;
- **deux modules seulement** : PLATINE A et MATRICE. Ils s'activent ou se coupent dans
  **RÉGLAGES › DÉVELOPPEUR › MODULES DUO**. Quand un module est coupé, sa moitié affiche « COUPÉ » et
  n'est pas utilisée.

Le module DJ complet (deux platines, pads, crossfader) reste disponible via la touche **DJ**.

## Moteur

- `moteur/engine/worklet.js` : le worklet du moteur isolé (8 processeurs + DSP des modules) est chargé
  par URL au démarrage.
- `moteur/engine/tambour-audio.js` : le paquet `moteur-audio`, chargé dans la page.
- `buildGraph()` monte le **plan complet** du moteur isolé : 8 tranches, bus batterie et bus FX, BBD,
  réverbération, compresseurs, drive, mastering, limiteur, VU, sortie. Il rend un objet `G` compatible
  avec l'interface : `G.V[i].inp`, `G.pfx`, `G.mst`, `G.an`, `G.sum`, `G.djb`, `G.djfxIn`.
- Les **8 sources synthé** sont créées par `TB_AUDIO.creerSynthe()` (`source.synthe` ou
  `source.module`) et branchées sur les entrées de tranche du plan ; `post()`, `syncNode()`, `allOff`,
  `actApply()` passent par les méthodes du nouveau moteur.
- `applyParams()` règle directement les briques (`regler`) : tranches, BBD, réverbération,
  compresseurs batterie/master, drive, mastering, volume, retours et FX de jeu.
- `TB.preview()` et `TB.render()` passent par le nouveau worklet hors ligne.
- Le sampler, les platines DJ (nœuds `tb-deck`), l'enregistreur (`tb-rec`) et les analyseurs sont
  branchés sur ce `G` : entrées de tranche, VU de tranche, somme, entrée FX DJ, analyseur master.

## Contrôles effectués

- démarrage complet de l'app avec le worklet isolé ;
- 8 pistes par défaut : `fm, voix, acid, bassline, nappe, animal, tts, fm` ;
- assignation testée : FM → TTS → 303, sans erreur ;
- notes simultanées sur les 8 pistes : master **−15,2 dB**, niveaux par piste ;
- 12 écrans ouverts sans erreur (pistes, seq, clavier, effets, réglages, DJ, sampler, fredonne,
  parole, pads, sons, mémoire) ;
- `TB.render(1)` : `nan: 0`, crête 0,571 ;
- aperçus TTS et FM par le nouveau worklet : buffers non vides ;
- sampler d'origine : banque créée, pad joué, master **−16,3 dB** ;
- platine DJ : nœud `tb-deck` créé ; enregistreur : prise `srec` de 0,3 s rendue ;
- écran DUO : 64 cases, chargement d'une mémoire de motif et lancement d'une scène, activation/coupure
  des deux modules depuis DÉVELOPPEUR ;
- fichier unique reconstruit et testé : l'app démarre, joue, aucune erreur.

## Compiler l'IPA

Voir [README.md](README.md) : workflow GitHub Actions (recommandé, sans Mac) ou, sur macOS,

```bash
npm run verifier
bash scripts/build-ipa.sh        # → out/TAMBOUR-BATTERIE.ipa (non signée)
```

macOS + Xcode 26+, Node 22+. Le workflow
[`.github/workflows/ipa.yml`](.github/workflows/ipa.yml) fait la même chose sur GitHub Actions et
publie l'IPA non signée en artefact. `NSMicrophoneUsageDescription` est ajoutée (FREDONNE / PAROLE).

> Windows ne peut pas produire l'IPA : Xcode n'existe que sur macOS.

## Limites

- Le player du sampler est celui du module d'origine, branché sur l'entrée de tranche.
- Les 8 modules sont assignables ; FREDONNE et PAROLE restent des pages.
- L'IPA n'est pas signée.
- L'interface est celle de TAMBOUR·5 d'origine ; les textes encodés d'origine n'ont pas été réécrits.

Licence : GPL-3.0 (voir `LICENSE`, `CREDITS.md`).
