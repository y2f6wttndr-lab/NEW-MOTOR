# TAMBOUR·5 — interface tactile

L'interface iPad (paysage, 1180 × 820) branchée sur le moteur TAMBOUR·5, avec le design GA-1 validé : panneau crème, touches en caoutchouc, écran ambré sous verre, lampes, ampoules et papier millimétré perforé rétroéclairé. Les matières sont des images rendues (dossier `interface/img/`). Le code ne fait que les placer et les animer.

## Lancer

| Où | Comment |
|---|---|
| Ordinateur, le plus simple | Ouvrir `tambour5.html` dans Chrome, Edge ou Opera. Ce fichier unique contient le moteur, l'interface et les images. |
| Ordinateur, version dossier | Dans le dossier `tambour5/`, lancer `python3 -m http.server 8000`, puis ouvrir `http://localhost:8000`. |
| iPad | La page doit être servie en **https**, par exemple sur GitHub Pages ou Netlify (glisser-déposer le dossier), ou via l'aperçu Claude. Le navigateur refuse le moteur temps réel (AudioWorklet) sur une adresse `http://192.168…`. Ensuite : Partager → Sur l'écran d'accueil, pour le plein écran. |

Le son démarre au premier toucher (règle des navigateurs). Le MIDI existe dans Chrome, Edge et Opera (Mac, Windows, Linux, Android). Safari, l'iPad et l'iPhone n'ont pas de MIDI dans le navigateur. Sur iPad, tout se joue au doigt.

## Les quatre écrans

- **8 PISTES**
  - En haut, l'écran d'édition de la piste choisie : forme d'onde en direct, une courbe, et 8 molettes ambrées par page.
    - La courbe montre ce que règle la page affichée et bouge avec chaque molette : enveloppe ADSR (avec le filtre en pointillé), enveloppes des 4 opérateurs FM (l'opérateur de la page en clair), LFO + enveloppe 2, decay de la batterie (decay, click, punch, courbure, bruit, saturation, crush, hauteur), filtre de la batterie, delay, réverb + compresseur, compresseur du bus.
    - Sur une enveloppe ADSR ou d'opérateur, les trois points se tirent au doigt : attaque, decay + sustain, relâche.
    - Les pages dépendent de la piste : principal, couches et mix pour la batterie ; mots, filtre/env, modulation, voix et mix pour les synthés ; opérateurs 1 à 4 pour la FM.
    - EFFETS donne accès au delay BBD, à la réverb, au master et au bus batterie.
    - ÉDITION · Tn ouvre les sons : styles, caractères, presets, texte chanté.
  - En dessous, les 8 tranches. Deux modes, choisis en haut avec **SMC : À L'ÉCRAN / BRANCHÉ** :
    - **À l'écran** : le SMC est dessiné. Chaque tranche a un fader de niveau, EDIT, MUTE, SOLO, REC, un OLED avec le niveau en direct, et une molette de filtre.
    - **Branché** : les faders et les V-pots sont sur le boîtier, et l'écran devient leur prolongement. Chaque tranche a :
      - un OLED « RETOUR SMC » (niveau, filtre, preset, position du fader physique tant qu'il n'a pas rattrapé la valeur) ;
      - 4 pads en caoutchouc : JOUER, STYLE, ALÉA, MOTIF (ALÉA reste dans le type choisi : le style choisi dans les sons, sinon celui du son actuel, sinon la famille de la batterie — un kick reste un kick, une cloche FM reste une cloche — avec des réglages beaucoup plus écartés que STYLE) ;
      - PRESET ◀ ▶.
      
      Les molettes de l'écran sont numérotées V1 à V8 : ce sont les V-pots du boîtier.
- **SÉQUENCEUR** : 8 rangées de 16 grosses ampoules (52 px, zone de toucher 56 × 72 px) sur papier perforé, en 4 pages : 1–16, 17–32, 33–48, 49–64. Le petit voyant d'une page s'allume quand la lecture y passe ; une page au-delà de la longueur de la piste choisie est grisée. SUIT = la page suit la lecture (choisir une page à la main coupe SUIT). Shuffle, groove, GAMME (tonalité), générer, polyrythmie, ×2, effacer, annuler/rétablir. Le ⚙ de chaque piste règle longueur, division, multiplication, sens, groove, décalage.
  - GÉNÉRER / POLY / MOTIF : chaque tirage choisit un caractère (grille, euclidien, épars, dense, cassé), un genre pour kick et caisse claire (droit, quatre temps, cassé, lent) et une densité de 0,4 à 1,6, avec une petite cellule mélodique variée pour les synthés. Deux tirages ne se ressemblent plus.
- **CLAVIER** : jouer et enregistrer des notes au doigt.
  - 2 octaves + 1 do, plusieurs doigts, glissando, vélocité selon l'endroit touché (haut de la touche = doux, bas = fort), octave ◀ ▶ par piste, choix de la piste (les 8, la batterie aussi : la touche règle la hauteur).
  - TONALITÉ : note racine (do à si) et gamme (majeur, mineur, mineur harmonique, dorien, phrygien, lydien, mixolydien, penta majeure et mineure, blues, hijaz, japonaise, par tons, chromatique). ACCORDER LA SÉQUENCE = à la lecture, chaque note des pistes 5 à 8 est ramenée sur la gamme ; les motifs ne sont pas réécrits, couper l'accordage rend les notes d'origine. BATTERIES AUSSI = la hauteur de base des batteries est posée sur la note de la gamme la plus proche, et leurs décalages de pas suivent la gamme. Le même panneau s'ouvre depuis GAMME dans le séquenceur. Générer utilise la gamme choisie.
  - Les touches de la gamme ont un point ambré, la racine un point plus gros. SUR GAMME : une touche hors gamme est grisée et joue la note de la gamme la plus proche.
  - ENREGISTREMENT EN DIRECT : REC arme la piste ; pendant la lecture, chaque note s'écrit au pas le plus proche, et la durée tenue devient la durée du pas (aussi depuis un clavier MIDI).
  - PAS À PAS (à l'arrêt) : chaque note remplit le pas sous le curseur, puis le curseur avance. ◀ ▶ déplacent le curseur, SILENCE vide le pas, DURÉE règle la longueur des notes. La bande de 16 cases montre les notes et le curseur ; toucher une case y place le curseur.
  - Clavier d'ordinateur (écran CLAVIER) : rangée A W S E D F T G Y H U J K O L P (positions physiques ; sur AZERTY : Q Z S E D F T G Y H U J K O L P), Z / X (AZERTY : W / X) = octave − / +.
- **RÉGLAGES** : audio (dont la LATENCE), MIDI (entrées, routage, canal batterie, pitch bend, vélocité, horloge, moniteur), MIDI LEARN (tableau des affectations), SMC-MIXER, MÉMOIRE (sauvegarde, export/import du projet, export WAV), AIDE.

## Gestes

| Geste | Effet |
|---|---|
| Glisser une molette ou un fader | La valeur suit le doigt sans sauter. |
| 2e doigt posé, ou Maj | Réglage fin. |
| Double tap | Valeur par défaut. |
| Appui long sur n'importe quel contrôle | Menu : APPRENDRE MIDI, OUBLIER MIDI, PAR DÉFAUT. Sur une molette de l'écran : APPRENDRE LA MOLETTE n, qui suit la page affichée. |
| Séquenceur | Tap = pas allumé/éteint. Glisser le long de la rangée = peindre. Glisser vers le haut = accent, vers le bas = sans accent. Appui long = réglages du pas (accent, ratchet, probabilité, condition, note, durée, verrous). |
| REC sur une tranche | Arme la piste. Pendant la lecture, le pad JOUER et le clavier MIDI écrivent dans les pas. |
| Clavier d'ordinateur | Espace = lecture/stop, Ctrl/Cmd+Z = annuler, Maj+Ctrl/Cmd+Z = rétablir. |

## MIDI

- **Toutes les valeurs sont apprenables.**
  - Tous les réglages des 8 pistes, les effets, le tempo, le shuffle et le groove.
  - Toutes les actions : lecture, stop, armement, annuler, piste ±, page ±, sourdine, solo, jouer, sons aléatoires, presets.
  - Le contrôle peut être un CC, une note ou le pitch bend.
  - Les codeurs sans fin sont reconnus tout seuls : ils passent en mode relatif.
  - Chaque affectation a :
    - un mode : absolu, relatif 1 ou 2, bascule, momentané ;
    - une plage ;
    - une **reprise douce** : la valeur attend que le contrôle physique la rejoigne.
  - Les affectations se sauvent avec le projet et s'exportent en JSON.
  - CC 7, 74 et 71 (niveau, filtre, résonance de la piste du canal) sont des affectations par défaut, modifiables.
- **Polyphonie sans note bloquée.**
  - Chaque note jouée reste attachée à la piste qui l'a reçue : changer de piste avec une touche enfoncée ne bloque plus rien.
  - Sustain, pitch bend et molette sont suivis par source. Au changement de piste, l'ancienne repart à zéro et la nouvelle reprend l'état.
  - Une note tenue au clavier n'est plus coupée par la même note jouée par le séquenceur : le moteur compte les notes.
  - Un double note-on est rééquilibré.
  - Débrancher un clavier relâche ses notes.
  - CC 120 et 123, ainsi que le bouton PANIQUE, coupent tout.
- **Horloge** : les 48 messages par seconde ne sont plus journalisés. Option « suivre START / STOP ».
- **Ordre de traitement** : apprentissage en cours → affectations apprises → profil SMC → jeu.

## SMC-Mixer (protocole Mackie, mode DAW du boîtier)

| Contrôle | À l'écran | Branché |
|---|---|---|
| Fader 1–8 | Niveau de la piste | Niveau (ou envoi FX, au choix dans RÉGLAGES) |
| V-pot 1–8 | Filtre de la piste | Molettes V1–V8 de l'écran d'édition |
| V-pot poussé | Valeur par défaut | Valeur par défaut |
| M · S · R · SELECT | Sourdine · solo · enregistrement · choix de la piste | idem |
| BANK ◀ ▶ · CHANNEL ◀ ▶ | Page d'édition · piste précédente/suivante | idem |
| « » · ■ · ▶ · ● | Page du séquenceur · stop · lecture · armer | idem |

Les voyants du boîtier suivent l'état : sourdine, solo, enregistrement, sélection, lecture/stop, et les couronnes des V-pots montrent la position du réglage tenu. L'état est vérifié à chaque image (plus seulement après un geste à l'écran) et tout est renvoyé toutes les 3 secondes. Après chaque bouton du boîtier, TAMBOUR·5 réimpose l'état réel du voyant : un SMC qui allume lui-même ses voyants à l'appui ne garde plus de voyant allumé à tort, et un bouton que TAMBOUR·5 n'utilise pas est éteint au relâché. Les voyants s'éteignent quand on ferme la page ou qu'on coupe le profil SMC. Le SMC est reconnu à son nom. RÉGLAGES → MIDI permet de déclarer n'importe quelle entrée comme SMC. La bascule automatique passe en BRANCHÉ quand le boîtier apparaît. Si un contrôle ne réagit pas comme prévu, le moniteur montre ce que le boîtier envoie, et le MIDI learn le réaffecte : les affectations apprises passent avant le profil.

## Latence

RÉGLAGES → AUDIO → LATENCE : MINIMALE (par défaut : le plus petit tampon que le navigateur accepte), NORMALE, STABLE (si le son craque). Le changement s'applique au redémarrage du son (bouton RELANCER). La ligne en dessous détaille le retard : tampon du navigateur, sortie (système et carte son), traitement TAMBOUR·5.
- Les trois compresseurs (master, bus batterie, limiteur) étaient des `DynamicsCompressorNode`, qui retardent tout le signal de 6 ms chacun : 18 ms pour la batterie, 12 ms pour les synthés, en plus de ce qu'affiche le navigateur. Ils sont remplacés par un compresseur sans anticipation dans le worklet (`tb-dyn`) : aucun retard. Le limiteur garde la sécurité avec un écrêtage doux au-dessus de −1 dB.
- La part « sortie » dépend du système. Sur Windows, Chrome passe par le mixeur Windows (souvent 20 à 40 ms) ; un Mac ou une interface USB descend plus bas ; un casque Bluetooth ajoute 100 à 250 ms.

## Fichiers

```
index.html                 page de l'interface (version dossier)
tambour5.html              tout en un seul fichier (fabriqué par outils/fichier-unique.py)
interface/params.js        description de chaque réglage : plage, nom, pages
interface/controle.js      état de l'interface, cibles réglables, actions, enregistrement en direct, sauvegarde
interface/midi.js          entrées MIDI, routage polyphonique, MIDI learn, profil SMC, voyants, moniteur
interface/ui-base.js       touches, gestes, bulles, bandeau MIDI learn, barre du haut, boucle d'affichage
interface/ui-pistes.js     écran 8 PISTES (édition + tranches, deux modes SMC)
interface/ui-seq.js        écran SÉQUENCEUR
interface/ui-clavier.js    écran CLAVIER et panneau TONALITÉ
interface/ui-reglages.js   écran RÉGLAGES
interface/style.css        mise en page et matières
interface/img/             matières rendues (caoutchouc, papier, verre, lampes, ampoules)
moteur/                    moteur TAMBOUR·5 (voir LISEZMOI.md)
outils/                    fichier-unique.py, module-worklet.js
```

## Modifications du moteur (petites, marquées `[interface]`)

- `synthe-worklet.js` : chaque note est comptée. Le note-off d'une source ne coupe plus la même note tenue par une autre source.
- `moteur.js` :
  - un analyseur par piste, avec `TB.scope(i)` (forme d'onde) et `TB.level(i)` (niveau en dB) ;
  - `TB.ctl(i, 'pb' | 'mw' | 'sus' | 'all', v)` pour piloter une piste synthé directement ;
  - tonalité : `TB.tonal` (gammes, `set({on, root, sc, drums})`, `snap(note)`, `stepNote(piste, nt)`), rangée dans le motif (`S.pat.ton`, annulable) ; appliquée à la lecture dans `stepTrack` ;
  - `TB.latency.get/set('min' | 'normale' | 'stable')`, lu au démarrage du son ;
  - compresseurs et limiteur sans anticipation (`tb-dyn` dans `synthe-worklet.js`) ;
  - aléatoire : `TB.random.full(piste, style, caractère)` reste dans le type ; `randStyle` élargit les plages du style (`STY.wval`) ; nouveaux motifs aléatoires (`genTrack` : caractère, genre, euclidien) ;
  - un 3e chargement possible du module temps réel, depuis `moteur/tb-synth-module.js`, pour les pages hébergées qui refusent `blob:` et `data:`. Après toute modification du worklet, relancer `node outils/module-worklet.js`.

## Vérifié

Les tests automatiques ont été faits dans Chrome sans écran :
- note tenue + changement de piste ;
- sustain, pitch bend, double note-on, canal 10 GM ;
- horloge non journalisée ;
- learn absolu avec reprise, learn relatif détecté, learn d'une note vers une action ;
- profil SMC : faders avec reprise, mute, V-pots, select, V-pots en mode branché ;
- séquenceur : tap, peinture, accent, bulle de pas ;
- enregistrement en direct ;
- molettes, faders, pads, menus ;
- les 8 pistes × toutes les pages : aller-retour de chaque réglage ;
- rendu hors ligne ;
- page servie avec une politique de sécurité stricte, et version fichier unique ;
- clavier : touche, glissando, pas à pas (touches et clavier d'ordinateur), enregistrement en direct avec durée tenue, gamme (la mineur : do♯ → do, sol♯ → sol…) ;
- courbe de l'écran d'édition sur chaque type de page, poignées d'enveloppe au doigt ;
- SMC simulé : voyants PLAY/STOP après un départ différé, REC armé puis désarmé, bouton non géré éteint, couronnes des V-pots ;
- son ALÉA d'un kick : reste un kick (fold, wavetable, simple, résonant).

Les essais avec un vrai SMC-Mixer et un vrai clavier restent à faire de votre côté. Le moniteur MIDI est là pour ça.

## Pas encore fait

- Synchro du tempo sur l'horloge MIDI : seuls START et STOP sont suivis.
- Pont réseau PC ↔ iPad, pour jouer l'iPad avec le MIDI de l'ordinateur.
- Création de verrous de paramètres par pas : on peut les voir et les effacer, pas encore les écrire.
- Polices : Barlow Semi Condensed et Share Tech Mono viennent de Google Fonts. Hors ligne, des polices proches les remplacent.
