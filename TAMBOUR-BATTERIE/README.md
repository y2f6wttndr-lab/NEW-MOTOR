# TAMBOUR BATTERIE

**Boîte à rythmes et synthétiseur tactiles pour iPad — 8 pistes assignables, interface TAMBOUR·5, compilés en IPA par GitHub Actions.**

Huit pistes synthé que l'on peut assigner librement (FM, VOIX, 303, BASSLINE, NAPPES, ANIMAUX,
TTS, échantillons), un séquenceur 8 × 64 pas, un clavier, des effets, un sampler, un module DJ,
et le moteur audio isolé à briques (`moteur/engine/`) recâblé sous l'interface d'origine.

L'app est une page HTML/JavaScript emballée dans [Capacitor](https://capacitorjs.com/) : le workflow
GitHub la transforme en **IPA non signée**, sans compte développeur Apple et sans Mac sur votre bureau.

> L'IPA produite n'est **pas signée**. iOS ne l'installe pas telle quelle : il faut la resigner
> (Sideloadly, AltStore, TrollStore…) — voir [Installer l'IPA](#installer-lipa).

---

## Ce que contient l'app

| Écran | Rôle |
|---|---|
| **MIXEUR** | Les 8 tranches : niveau, filtre, panoramique, envoi FX, sourdine, solo, armement, sélection. |
| **ÉDITION** | Réglages du son de la piste (pages par module), FX de piste, FX globaux, presets, aléatoire par style. |
| **SÉQUENCEUR** | 8 rangées × 64 pas en 4 pages : accents, ratchets, probabilités, durée de gate, groove, polyrythmie, génération. |
| **CLAVIER** | Jeu au doigt, vélocité, gammes, notes de la rangée, enregistrement en direct. |
| **EFFETS** | Effets de jeu sur tout le mix (BUS BATTERIE pour T1–T4, retour par les FX de jeu), latches. |
| **MORPHING** | Deux sons par piste (A et B) et un fader pour passer de l'un à l'autre. |
| **RÉGLAGES** | Audio et latence, MIDI et MIDI Learn, SMC-Mixer, mémoire, export du projet et WAV, aide. |
| **DJ / DUO** | Deux platines, crossfader, pads ; ou platine A + matrice 8 × 8 de scènes. |
| **SAMPLER / PADS** | 4 banques de 16 pads, forme d'onde, accordage, matrice et clavier. |
| **FREDONNE / PAROLE** | Transcription de la voix (FREDONNE) et du texte (PAROLE) vers une piste. |
| **MÉMOIRE / SONS** | Bibliothèque de sons, kits, motifs, séquences, skins ; assignation des 8 modules. |
| **SKINS** | Dont **FACEPLATE PORTRAIT** : la façade réelle et ses quatre fenêtres dans l'écran. |

### Les 8 pistes par défaut

| Piste | T1 | T2 | T3 | T4 | T5 | T6 | T7 | T8 |
|---|---|---|---|---|---|---|---|---|
| Module | FM | VOIX | 303 | BASSLINE | NAPPES | ANIMAUX | TTS | FM |
| Type moteur | `fm` | `voix` | `acid` | `bassline` | `nappe` | `animal` | `tts` | `fm` |

Le choix se fait dans **ÉDITION · Tn › SONS** (liste `TB.types(i)`). FREDONNE reste une page
séparée : elle transcrit la voix et écrit dans la piste choisie, ce n'est pas un moteur de son.

## Compiler l'IPA

### Avec GitHub Actions (recommandé)

1. Poussez le projet sur GitHub (voir [PUBLIER.md](PUBLIER.md)).
2. Onglet **Actions** → **IPA — TAMBOUR BATTERIE** → **Run workflow**.
3. À la fin, téléchargez l'artefact `TAMBOUR-BATTERIE-<version>-<build>` : il contient
   `TAMBOUR-BATTERIE.ipa`, son empreinte SHA-256 et le détail de version.

Chaque push sur `main` (ou `master`) relance la compilation. Un tag `v1.2.0` crée en plus une
**release GitHub** avec l'IPA attachée.

Le workflow :

- vérifie d'abord que l'app est complète (`node outils/verifier.js`) sur un runner Linux ;
- compile sur `macos-26` (Xcode 26, requis par Capacitor 8) ;
- génère le projet iOS avec **Swift Package Manager**, copie `web/`, compile en `Release` **sans signature** ;
- contrôle le contenu de l'IPA (`Payload/App.app/Info.plist`) ;
- publie l'artefact pendant 30 jours, et la release si un tag `v*` a été poussé.

Aucun secret, certificat ni compte Apple n'est nécessaire.

### Sur un Mac, en local

Prérequis : macOS, Xcode 26+, Node 22+.

```bash
npm run verifier          # fichiers, CSS, images, syntaxe JS, configuration
bash scripts/build-ipa.sh # → out/TAMBOUR-BATTERIE.ipa
```

Variables utiles :

```bash
BUILD_NUMBER=42 MARKETING_VERSION=1.2.0 bash scripts/build-ipa.sh
REFAIRE_IOS=1 bash scripts/build-ipa.sh   # repart d'un projet ios/ neuf
```

Le script ajoute `NSMicrophoneUsageDescription` (FREDONNE et PAROLE) puis compile avec
`CODE_SIGNING_ALLOWED=NO`.

## Installer l'IPA

L'IPA est **non signée** : elle ne s'installe pas par double-clic ni via l'app Fichiers. Trois voies :

| Outil | Principe | Compte Apple |
|---|---|---|
| **Sideloadly** (Windows/macOS) | Resigne l'IPA avec votre identifiant Apple et l'installe par USB. | Gratuit (7 jours) ou développeur (1 an). |
| **AltStore / SideStore** | Resigne et installe sans fil, renouvellement automatique. | Gratuit (7 jours) ou développeur. |
| **TrollStore** | Installe directement l'IPA non signée, sans resignature, sur les iOS compatibles. | Aucun. |

Dans Sideloadly : glisser `TAMBOUR-BATTERIE.ipa`, saisir l'identifiant Apple, **Start**. L'app
apparaît sur l'écran d'accueil. L'interface est prévue pour l'iPad en paysage (1180 × 820).

L'app n'est pas distribuée sur l'App Store : ce dépôt ne contient que le projet et le workflow de
compilation.

## Structure du dépôt

```
index.html                  page de l'app (point d'entrée)
audiotester.html            page autonome d'essai audio (tampon, fréquence)
midi-ios.js                 pont Web MIDI pour l'app iOS
interface/                  interface tactile : écrans, gestes, MIDI, styles, images, matières
moteur/                     moteur audio : modules, séquenceur, worklet isolé (moteur/engine/)
fonts/                      polices WOFF2 et feuille @font-face
plugins/audio-ios/          plugin Capacitor natif (AVAudioSession, SPM)
outils/verifier.js          contrôle de complétude avant compilation
outils/fichier-unique.py    fabrique tambour-batterie.html (app en un seul fichier)
scripts/build-ipa.sh        compilation macOS → out/*.ipa
scripts/servir.js           serveur statique local (worklet en HTTP)
capacitor.config.json       appId, nom, dossier web
.github/workflows/ipa.yml   workflow GitHub Actions → artefact IPA / release
```

`web/`, `ios/`, `build/`, `out/`, `node_modules/` et `tambour-batterie.html` sont générés : ils ne
sont pas versionnés.

## Développement local (sans Mac)

L'AudioWorklet refuse `file://` : servir le dossier en HTTP.

```bash
npm run servir
# http://127.0.0.1:8080/
```

Le son démarre au premier toucher (règle des navigateurs). MIDI : Chrome, Edge ou Opera sur
ordinateur ; sur iPad, tout se joue au doigt. Pour une version autonome en un seul fichier :

```bash
python3 outils/fichier-unique.py   # → tambour-batterie.html
```

## Licence et crédits

Projet distribué sous **GPL-3.0** (voir [LICENSE](LICENSE)). Il reprend l'interface et le moteur de
TAMBOUR·5 / TAMBOUR·4, eux-mêmes nourris de JIANT, Felucca et klattsch : les attributions complètes
sont dans [CREDITS.md](CREDITS.md). Le détail de l'app (faceplate, écran DUO, câblage du moteur) est
dans [LISEZMOI.md](LISEZMOI.md).
