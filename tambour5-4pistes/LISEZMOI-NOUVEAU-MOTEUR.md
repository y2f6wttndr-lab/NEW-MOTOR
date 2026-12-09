# TAMBOUR·5 — même interface, nouveau moteur

Cette version reprend **à l'identique** l'interface et le design de TAMBOUR·5
(`interface/`, `style.css`, images, écrans 8 PISTES / SÉQUENCEUR / CLAVIER /
RÉGLAGES), mais le son est produit par le **moteur audio isolé à briques** de
`moteur-audio/`.

```
tambour5-nouveau/
├── index.html                 même page, charge le nouveau moteur avant moteur.js
├── tambour5.html              tout-en-un rebâti avec le nouveau moteur
├── interface/                 inchangé : design et écrans d'origine
├── package.json               Capacitor 8 + plugin audio local
├── capacitor.config.json     webDir = web (fabriqué par le script IPA)
├── .github/workflows/ipa.yml  workflow autonome de compilation
├── plugins/audio-ios/         session AVAudioSession (tampon/fréquence)
├── scripts/build-ipa.sh       compilation non signée
├── moteur/
│   ├── aleatoire.js           styles/presets (inchangé)
│   ├── moteur.js              état + séquenceur + API, sans aucun nœud audio
│   └── engine/
│       ├── tambour-audio.js   moteur isolé : 18 briques, plan standard
│       ├── worklet.js         8 processeurs + DSP des modules
│       ├── batterie.js        synthèse des batteries (TB_DRUM_DSP)
│       └── pont.js            tout le son : plan, batterie, rendu, mesures
├── outils/fichier-unique.py   fabrique tambour5.html
└── essais/pont.js             essai du pont sans navigateur
```

## Ce qui a changé

Seule la couche audio a été sortie de `moteur/moteur.js` : elle vit maintenant
dans `moteur/engine/pont.js`. `moteur.js` ne contient plus que l'état, le
séquenceur, les presets, l'aléatoire, la tonalité, la sauvegarde et l'API — aucun
nœud Web Audio, aucun worklet, aucun calcul DSP. Tout le reste est conservé :
`TB.S`, le kit, le pattern, le séquenceur, les divisions, le shuffle, le groove,
les locks, la tonalité, les presets, l'aléatoire, l'historique, la sauvegarde,
le MIDI, `TB.render`, `TB.wav`, `TB.scope`, `TB.level`, `TB.meter`.

Le pont :

- crée un `AudioContext` puis charge `moteur/engine/worklet.js` ;
- monte le plan standard du moteur isolé (8 tranches, bus batterie, bus FX,
  BBD, réverbération, compresseurs, drive, volume, limiteur) ;
- crée les 4 sources synthé (`VOIX`, `FM`, `ANIMAUX`, `NAPPES`) avec les réglages
  de `S.kit.v[i].p` ;
- continue à déclencher les 4 pistes batterie avec les tampons rendus hors ligne
  (`drumHit`), mais les branche sur l'entrée de la tranche du nouveau moteur ;
- mappe `S.kit.bbd`, `rev`, `mst`, `bus` sur les briques BBD, réverbération,
  compresseur master, drive, volume et compresseur batterie ;
- laisse le mastering (`tb-mst`) **contourné** (`on:0`), comme dans TAMBOUR·5
  d'origine.

L'interface n'a donc pas eu à être modifiée : elle appelle toujours `TB.setParam`,
`TB.getParam`, `TB.setFx`, `TB.play`, `TB.noteOn`, etc.

## Lancer

Version dossier (le worklet doit être servi en HTTP/HTTPS) :

```bash
cd tambour5-nouveau
python3 -m http.server 8000
# http://localhost:8000
```

Version fichier unique : ouvrir `tambour5.html` dans Chrome/Edge. Le worklet est
embarqué dans une balise `text/plain` et chargé en Blob/data, donc aucun fichier
séparé n'est nécessaire.

## Vérifier

```bash
node essais/pont.js
```

L'essai charge l'ancien moteur (état, séquenceur, API) avec un faux contexte Web
Audio et le nouveau moteur isolé, puis vérifie : init, note synthé, batterie,
setParam/getParam, styles aléatoires, tonalité, tempo, lecture/arrêt, sauvegarde
JSON et rendu hors ligne sans NaN.

## Compiler en IPA

Le dossier contient une enveloppe Capacitor 8 et un workflow GitHub Actions :

```bash
cd tambour5-nouveau
npm install
bash scripts/build-ipa.sh
```

Résultat : `out/TAMBOUR5-NOUVEAU.ipa`, **non signée** (à signer avec Sideloadly
ou Xcode). Le script copie uniquement `index.html`, `interface/` et `moteur/`
dans `web/`, puis laisse Capacitor générer le projet iOS. Le module local
`plugins/audio-ios` règle la session AVAudioSession (lecture, tampon 256,
48 kHz) au premier toucher.

Workflow : `.github/workflows/ipa.yml`. Il vérifie le pont puis compile sur un
runner macOS et publie `TAMBOUR5-NOUVEAU.ipa` en artefact.

> Windows ne peut pas produire l'IPA : Xcode n'existe que sur macOS. Le dépôt
> GitHub peut le faire à votre place.

## Limites

- `moteur/moteur.js` est la couche de contrôle ; `moteur/engine/pont.js` est la
  couche audio. Les deux sont chargés séparément et se parlent par `self.T5` /
  `self.PONT`.
- Le mastering du nouveau moteur est présent mais coupé pour rester fidèle au son
  de TAMBOUR·5 d'origine.
- L'interface, les images et les comportements tactiles sont ceux de la référence ;
  aucune refonte visuelle n'a été faite.
- `tambour5.html` est fabriqué ; ne pas le modifier à la main. Après une
  modification de `index.html`, de `interface/` ou de `moteur/` :
  `python outils/fichier-unique.py`.

Licence : GPL-3.0 (voir `CREDITS.md`).
