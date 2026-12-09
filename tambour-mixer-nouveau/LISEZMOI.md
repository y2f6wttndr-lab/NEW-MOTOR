# TAMBOUR MIXER — sampler · fredonne · parole

Même application que `tambour-mixer/` (huit tranches, séquenceur, clavier, effets
globaux, effets DJ, morphing, MIDI learn, réglages audio), avec trois modules en plus :

- **SAMPLER complet** : 4 banques de 16 pads, import de fichier, enregistrement au
  micro, forme d'onde avec début / fin / boucle, sens inversé, accord fin, gain,
  pan, polyphonie, découpe en tranches et écriture du motif ;
- **FREDONNE** : une voix au micro → des notes → le séquenceur ou un fichier `.mid` ;
- **PAROLE (text to speech)** : le module `tts` du moteur, synthèse par formants,
  texte libre ou phrases toutes faites, à la hauteur jouée.

Le son est produit par le **moteur audio isolé** `moteur/engine/` (les briques de
`moteur-audio/`, sans dépendance à l'ancien moteur monolithique).

---

## 1. Lancer

### Version dossier (recommandée)

Le worklet doit être servi en HTTP/HTTPS, pas en `file://` :

```bash
cd tambour-mixer-nouveau
node scripts/servir.js 8080
# puis http://127.0.0.1:8080/
```

Sur iPad, servir le dossier en HTTPS (GitHub Pages, Netlify…) et ajouter la page à
l'écran d'accueil. Le son démarre au premier toucher.

### Version fichier unique

Ouvrir `tambour-mixer-nouveau.html` dans Chrome, Edge ou Opera. Le worklet est
embarqué dans une balise `text/plain` et chargé en Blob/data: : aucun fichier séparé.
Après toute modification de `index.html`, `interface/` ou `moteur/` :

```bash
python3 outils/fichier-unique.py
```

---

## 2. Les écrans

L'application garde exactement l'architecture de `tambour-mixer` :

```
┌────────────────────────────────────────────────────────────┐
│ TAMBOUR MIXER   ▶ ■ BPM SWING PAS   MASTER   MIDI   AUDIO  │
├──────────────────────────────────────┬─────────────────────┤
│ 8 tranches (fader, pan, envoi, drive) │ MODULES             │
│ SÉQUENCEUR 16/32 pas                  │ SAMPLER · FREDONNE  │
│ CLAVIER 3 octaves                     │ PAROLE              │
│                                       │ MASTER FX DJ MORPH  │
│                                       │ MIDI AUDIO          │
└──────────────────────────────────────┴─────────────────────┘
```

Les trois boutons **MODULES** ouvrent un panneau qui prend toute la largeur ; le
bouton **← MIXEUR** revient à l'écran précédent. Les effets DJ et globaux restent
dans les onglets MASTER / FX / DJ, inchangés.

### MIXEUR

- 8 tranches : instrument (BATTERIE, VOIX, FM, BASSLINE, ANIMAUX, 303, NAPPES,
  PAROLE, SAMPLER), niveau, pan, envoi BBD, drive, mute, solo, envoi FX, VU ;
- séquenceur 16 ou 32 pas, swing, accents, note par pas (ALT + clic) ;
- clavier 3 octaves, vélocité, sustain, accord, clavier physique, Web MIDI ;
- master : volume, drive, compresseur, mastering 6 préréglages + 4 macros ;
- effets globaux : BBD stéréo, réverbération, effets de jeu `tb-pfx` ;
- effets DJ : 16 effets en série sur un insert dédié au master ;
- morphing A/B, MIDI learn, réglages audio (tampon 32 → 512, 22 050 → 48 000 Hz).

### SAMPLER

Le sampler n'est plus une réécriture : il utilise **`moteur/modules/module-echantillons.js`**, le module d'origine de TAMBOUR·5 (banques, zones, player). L'écran règle ses zones ; le moteur fait le son.

- **64 pads** : 4 banques A–D de 16 pads, notes MIDI 36 à 51 ;
- **IMPORTER** : fichier audio (WAV, MP3, M4A… selon le navigateur) ;
- **MICRO** : enregistrement de 10 s maximum, MediaRecorder puis repli PCM ;
- **forme d'onde** : début, fin, boucle début / fin, déplaçables au doigt ;
- **réglages du pad** : racine, accord fin (cents), gain, pan, polyphonie 1–8,
  attaque, relâche, filtre, groupe d'étouffement, decay, sens inversé ;
- **boucle** : ONE-SHOT / BOUCLE / TENU, ping-pong, fondu de boucle (crossfade),
  play-thru ;
- **déclenchement de banque** : NOTE, VÉLOCITÉ, HASARD, SUIVANT ; mono ou poly ;
- **pad en sortie MIDI** : canal, note, sortie Web MIDI (le pad devient muet) ;
- **outils** : normaliser, racine automatique, recadrer, effacer ;
- **DÉCOUPER** : 2 à 64 tranches (mode grille), réparties sur les banques suivantes ;
- **VERS LE MOTIF** : écrit les 16 pads dans les 16 premiers pas de la piste active ;
- **JOUER SUR TX** : assigne le sampler à la piste active (notes 36–51).

Chaque voix est un `AudioBufferSourceNode` relié à l'entrée de tranche du moteur :
fader, drive, filtre, envois et effets globaux de la piste s'appliquent normalement.
Le pad en mode TENU s'arrête au relâchement ; en BOUCLE, un pas de séquenceur coupe
la boucle à la fin du pas.

> Les banques, les zones et les sons sont sauvegardés par le module d'origine dans
> **IndexedDB** : ils reviennent d'une séance à l'autre. Les réglages d'écran sont en
> plus dans `localStorage`.

### FREDONNE

Le module `fredonne-midi.js` d'origine fait l'analyse ; l'écran reprend ses fonctions :

- **MÉLODIE / BASSE / BATTERIE** : capture PCM d'une à quatre mesures (compte 4 temps
  facultatif), transcription `TB_FREDONNE` (YIN, tonalité Krumhansl, gamme, octave) ;
  la basse analyse la plage 60–700 Hz, la batterie détecte les attaques → grosse
  caisse (36), caisse claire (38), charleston (42) ;
- piste T1 à T8, racine AUTO ou DO à SI, grille LIBRE / 1/4 / 1/8 / 1/16, gamme
  AUTO / majeur / mineur / pentas / blues / chromatique, octave −2 à +2 ;
- piano-roll et liste des notes, notes douteuses en rouge ;
- **correction** : toucher une note puis −1 / +1 / −12 / +12 / TONIQUE / SUPPRIMER,
  vélocité 0,1 à 1, **↶ ↷** (prises et corrections), **BOUCLE** de lecture ;
- **JOUER** sur la piste active (son de base adapté au rôle), **VERS LE SÉQUENCEUR**
  (quantifié au 1/16), **EXPORT .MID** (SMF format 0), **EXPORT / OUVRIR JSON**
  (notes et brief, sans l'audio), **EFFACER**.

### PAROLE (TTS)

Le module `tts` d'origine (`moteur/modules/module-tts.js`) est chargé dans l'app ;
l'écran reprend ses fonctions :

- piste T1 à T8 ; texte libre (120 caractères) ou 7 phrases du module
  (`A E I O U`, `BONJOUR`, `MOTEUR`, `SYNTHÉ`, `ROBOT`, `ALERTE`, `TAMBOUR`) ;
- **clavier AZERTY à l'écran** pour écrire la phrase (il ne joue aucune note) ;
- réglages : voix (buzz), souffle, résonance des formants, débit, consonnes,
  distorsion ;
- préréglages PAROLE, ROBOT, FANTÔME, ALERTE, **voix à soi** : GARDER / SUPPR.,
  rappelées par leur bouton (localStorage) ;
- **SUR LA PISTE ACTIVE** assigne le module `tts` à la piste, **▶ ÉCOUTER**
  prononce la phrase, le mini-clavier joue des notes ;
- **● SUR LE PAD** rend la phrase hors ligne et la pose sur le pad sampler choisi
  (`SMP.padSet`), jouable ensuite aux pads ou au clavier.

C'est une voix de synthèse par formants (deux filtres + bruit de consonnes), pas un
enregistrement ni la voix du système. Le français est simplifié (ou, eu, au/eau, on/an,
ch, qu, ph, gn) ; les accents sont acceptés.

---

## 3. Architecture

```
tambour-mixer-nouveau/
├── index.html                     page (version dossier)
├── tambour-mixer-nouveau.html     tout-en-un (fabriqué, ne pas modifier à la main)
├── interface/
│   ├── style.css                  thème, écrans, panneaux de modules
│   ├── logique.js                 logique pure : instruments, motif, sampler, TTS, sauvegarde
│   ├── midi.js                    MIDI learn, mappings, entrées, canaux
│   ├── app.js                     application : moteur, 8 tranches, séquenceur, clavier, panneau
│   ├── sampler.js                 SAMPLER (pads, onde, import, micro, découpe, motif)
│   ├── fredonne.js                FREDONNE (capture, transcription, motif, .mid)
│   └── tts.js                     PAROLE (module tts, texte, réglages)
├── moteur/
│   ├── batterie.js                TB_DRUM_DSP (batterie hors ligne)
│   ├── kit-batterie.js            kit GM → algorithmes de batterie
│   ├── fredonne-midi.js           TB_FREDONNE (YIN, tonalité, .mid)
│   ├── modules.js                 registre TB_MODULE (modules d'origine)
│   ├── modules/module-echantillons.js  le sampler d'origine (player + banques)
│   ├── modules/module-tts.js      le module text to speech d'origine
│   └── engine/
│       ├── tambour-audio.js       moteur isolé : briques, plans, contexte, rendu
│       └── worklet.js             processeurs tb-synth, tb-ins, tb-pfx, tb-mst… + DSP tts
├── outils/fichier-unique.py       fabrique le fichier unique
├── essais/                        essais Node, navigateur, audio, micro simulé
├── scripts/servir.js              serveur statique local
├── scripts/build-ipa.sh           compilation IPA non signée (macOS)
├── plugins/audio-ios/             session AVAudioSession lecture + micro
├── .github/workflows/ipa.yml      workflow autonome de compilation
├── package.json / capacitor.config.json
└── LISEZMOI.md
```

### Le moteur

`moteur/engine/tambour-audio.js` est la copie du paquet `moteur-audio/dist/` :

- 18 briques déclaratives (sources, traitements, bus, analyse) ;
- plan standard : 8 tranches, bus batterie, bus FX, BBD, réverbération, compresseurs,
  drive, mastering, limiteur, VU, sortie ;
- `traitement.effets-jeu` (`tb-pfx`) pour les 16 effets de jeu et l'insert DJ ;
- 8 processeurs AudioWorklet, dont `tb-synth` qui contient VOIX, FM, ANIMAUX, NAPPES
  et les modules 303, Bassline, **TTS** ;
- `source.module` permet d'assigner `tts` à n'importe quelle piste.

Le sampler est le module **player** d'origine : il joue des `AudioBufferSourceNode`
dans le fil principal et se branche sur l'entrée de tranche du moteur isolé (`A.G.V`
est construit avec les entrées de tranche). C'est le module qui gère les banques,
les zones, les boucles ping-pong / fondu, les groupes et le MIDI de pad.

### La batterie

`moteur/batterie.js` est le moteur `TB_DRUM_DSP` d'origine ; `moteur/kit-batterie.js`
traduit les notes GM en algorithmes. Le rendu se fait hors ligne, en cache, et les
coups sont déclenchés sur l'entrée de tranche.

---

## 4. Compiler l'IPA

Prérequis : macOS, Xcode 26+, Node 22+.

```bash
cd tambour-mixer-nouveau
npm install
bash scripts/build-ipa.sh
```

Résultat : `out/TAMBOUR-MIXER.ipa`, **non signée** (à signer avec Sideloadly ou Xcode).

Le script :

1. copie `index.html`, `interface/` et `moteur/` dans `web/` ;
2. installe les dépendances (Capacitor 8 + plugin audio local) ;
3. crée le projet iOS si besoin (`npx cap add ios`), synchronise ;
4. ajoute `NSMicrophoneUsageDescription` dans `Info.plist` (micro du sampler et de
   FREDONNE) ;
5. compile en Release sans signature et empaquette l'IPA.

Le module `plugins/audio-ios` règle la session `AVAudioSession` en
`playAndRecord` + `defaultToSpeaker`, tampon et fréquence préférés ; c'est
indispensable pour que le micro fonctionne pendant que le moteur joue.

### Workflow GitHub Actions

Le dossier contient son propre workflow : `.github/workflows/ipa.yml`.
Pour un dépôt autonome, le contenu de `tambour-mixer-nouveau/` doit être à la racine
du dépôt (le workflow devient `.github/workflows/ipa.yml`).

Un second workflow, pour le monorepo TAMBOUR, est fourni à la racine du dépôt :
`.github/workflows/ipa-tambour-mixer-nouveau.yml` (même compilation, avec
`working-directory: tambour-mixer-nouveau`).

Il exécute :

- `verifications` : `node --check` sur tous les scripts et `node essais/lancer.js` ;
- `ipa` (macOS 26) : copie web, `npm install`, `npm test`, `npx cap add ios`,
  `npx cap sync`, ajout de la clé micro, `xcodebuild` sans signature, IPA en
  artefact `TAMBOUR-MIXER.ipa`.

> Depuis Windows, on ne peut pas produire l'IPA : Xcode n'existe que sur macOS.
> Le workflow GitHub le fait à votre place ; le fichier est ensuite à signer.

---

## 5. Vérifier

```bash
node essais/lancer.js        # logique, sampler, FREDONNE (sans navigateur)
```

Avec Chrome headless et le serveur local :

```bash
node scripts/servir.js 8099
# autre terminal, Chrome avec --remote-debugging-port=9222
node essais/navigateur.js    # 24 vérifications d'interface
node essais/audio.js         # RMS réel de la sortie master (sampler, TTS, batterie)
```

Pour le micro simulé (fichier `essais/melodie.wav`) :

```bash
# Chrome avec --use-file-for-fake-audio-capture=... --remote-debugging-port=9223
node essais/micro.js         # transcription FREDONNE + enregistrement sampler
```

Les essais navigateur et audio passent aussi sur le fichier unique :

```bash
TB_URL=http://127.0.0.1:8099/tambour-mixer-nouveau.html node essais/navigateur.js
TB_URL=http://127.0.0.1:8099/tambour-mixer-nouveau.html node essais/audio.js
```

Résultats obtenus : 16 essais Node, 24 essais navigateur, 9 essais sampler avancé,
10 essais TTS, 12 essais FREDONNE, 7 essais audio (RMS sampler 0,15 · TTS 0,15 ·
batterie 0,11, aucun NaN), 7 essais micro simulé.

---

## 6. Limites

- Le micro dépend du navigateur et de l'autorisation ; sur iPad, la catégorie
  `playAndRecord` et la clé `NSMicrophoneUsageDescription` sont nécessaires.
- Le module sampler d'origine utilise IndexedDB ; sur certains navigateurs en
  `file://`, le stockage peut être refusé : la séance reste utilisable, sans rappel.
- FREDONNE est monophonique (une voix à la fois), comme son nom l'indique.
- Le TTS est un synthétiseur de parole français simplifié, pas un moteur de synthèse
  vocale complet ; l'anglais et le japonais ne sont pas gérés par ce module.
- Le fichier unique embarque le worklet : il fonctionne sans serveur, mais le
  navigateur doit accepter les Blob/data: pour l'AudioWorklet.
- L'IPA est non signée ; la signature reste à faire.

Licence : GPL-3.0 (voir `LICENSE` et `CREDITS.md`).
