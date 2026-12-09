# TAMBOUR SYNTHE — 8 pistes assignables

Application complète reprise de `www/` : **même interface TAMBOUR·5**, mêmes écrans,
même séquenceur, même clavier, mêmes pages FREDONNE / PAROLE / SAMPLER / DJ / RÉGLAGES.
La différence : les **8 pistes sont des pistes synthé assignables** et leurs sources
sont recâblées sur le **moteur audio isolé** `moteur/engine/`.

## Lancer

Version dossier (worklet servi en HTTP) :

```bash
cd tambour5-synthe
node scripts/servir.js 8080
# http://127.0.0.1:8080/
```

Version fichier unique : ouvrir [tambour5-synthe.html](tambour5-synthe.html). Il contient
le moteur, le worklet, l'interface, les images et les polices. Après modification :

```bash
python3 outils/fichier-unique.py
```

Sur iPad, servir le dossier en HTTPS (GitHub Pages, Netlify…) puis ajouter à l'écran
d'accueil. Le son démarre au premier toucher.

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

Le choix se fait avec **ÉDITION · Tn › SONS** : la liste `TB.types(i)` contient les
modules d'origine (FM, VOIX, ANIMAUX, NAPPES, 303, BASSLINE, TTS, échantillons).
**FREDONNE reste une page séparée**, comme avant : elle transcrit la voix et écrit dans
la piste choisie ; elle n'est pas un moteur de son.

## Moteur

- `moteur/engine/worklet.js` : le worklet du moteur isolé (8 processeurs + DSP des
  modules) est chargé par URL au démarrage.
- `moteur/engine/tambour-audio.js` : le paquet `moteur-audio`, chargé dans la page.
- Les **8 sources synthé** ne sont plus des `tb-synth` créés à la main : `mkNode()`
  appelle `TB_AUDIO.creerSynthe()` (`source.synthe` / `source.module`), branche sa
  sortie sur l'entrée de tranche, et `post()`, `syncNode()`, `allOff`, `actApply()`
  passent par les méthodes du nouveau moteur.
- `TB.preview()` a été basculé sur le rendu hors ligne du nouveau worklet (les aperçus
  FM, VOIX, 303, TTS fonctionnent).
- Les bus, effets, retours et master utilisent encore la **structure de l'ancien
  graphe**, mais leurs processeurs sont ceux du worklet isolé. Le sampler, le
  séquenceur, le clavier, FREDONNE, la parole, les pads, la mémoire et le MIDI
  passent par l'API `TB` d'origine.

## Vérifications effectuées

- démarrage complet de l'app avec le worklet isolé ;
- 8 pistes par défaut : `fm, voix, acid, bassline, nappe, animal, tts, fm` ;
- assignation testée : FM → TTS → 303, sans erreur ;
- notes simultanées sur les 8 pistes : master **−14,8 dB**, niveaux par piste ;
- 12 écrans ouverts sans erreur (pistes, seq, clavier, effets, réglages, DJ, sampler,
  fredonne, parole, pads, sons, mémoire) ;
- `TB.render(1)` : `nan: 0`, crête 0,54 ;
- aperçus TTS et FM par le nouveau worklet : buffers non vides ;
- sampler d'origine : banque créée, pad joué, master **−16,7 dB** ;
- fichier unique reconstruit et testé : l'app démarre, joue, aucune erreur.

## Compiler l'IPA

macOS + Xcode 26+, Node 22+ :

```bash
npm install
bash scripts/build-ipa.sh
# out/TAMBOUR-SYNTHE.ipa (non signée)
```

Le workflow [.github/workflows/ipa.yml](.github/workflows/ipa.yml) fait la même chose
sur GitHub Actions et publie l'IPA non signée en artefact. Il ajoute la clé
`NSMicrophoneUsageDescription` (FREDONNE / parole).

> Windows ne peut pas produire l'IPA : Xcode n'existe que sur macOS.

## Limites

- Le **graphe** bus/effets/master est encore celui de l'ancien moteur ; seuls les
  processeurs et les sources sont ceux du moteur isolé. Une migration complète du
  graphe reste à faire si l'on veut supprimer totalement l'ancien routage.
- Le sampler utilise encore son player d'origine branché sur l'entrée de tranche.
- L'IPA n'est pas signée.
- L'interface est celle de `www/` ; les textes encodés d'origine n'ont pas été
  réécrits.

Licence : GPL-3.0 (voir `LICENSE`, `CREDITS.md`).
