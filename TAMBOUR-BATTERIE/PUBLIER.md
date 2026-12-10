# Publier TAMBOUR BATTERIE sur GitHub

Le dossier est prêt : l'app, le workflow `.github/workflows/ipa.yml`, les scripts et la documentation.
**Aucun dépôt git n'a été créé** (c'est volontaire) : les commandes ci-dessous le font, ou vous
pouvez utiliser GitHub Desktop.

## 1. Créer le dépôt git local

Depuis le dossier `TAMBOUR-BATTERIE` :

```bash
git init -b main
git add .
git commit -m "TAMBOUR BATTERIE — application, workflow IPA et documentation"
```

`.gitignore` écarte déjà `node_modules/`, `web/`, `ios/`, `build/`, `out/` et
`tambour-batterie.html` : ce sont des sorties de compilation.

## 2. Créer un dépôt vide sur GitHub

Sur <https://github.com/new> :

- **Repository name** : `TAMBOUR-BATTERIE` (ou le nom de votre choix) ;
- **Visibility** : public ou privé, au choix — les artefacts Actions fonctionnent dans les deux cas ;
- **ne cochez rien** : ni README, ni `.gitignore`, ni licence (le projet les a déjà).

## 3. Relier et pousser

Remplacez `<compte>` par votre compte GitHub :

```bash
git remote add origin https://github.com/<compte>/TAMBOUR-BATTERIE.git
git push -u origin main
```

Si Git demande un mot de passe, utilisez un **token personnel** (PAT) à la place : GitHub →
Settings → Developer settings → Personal access tokens. Pour pousser un workflow, le token doit avoir
la permission **`workflow`** en plus de `repo` (les tokens « classiques » l'ont avec la case `workflow` ;
les tokens fine-grained doivent autoriser « Actions » en écriture).

GitHub Desktop fait aussi l'affaire : **File → Add local repository**, puis **Publish repository**.

## 4. Lancer la compilation

1. Onglet **Actions** du dépôt.
2. Autorisez les workflows si GitHub le demande (premier lancement sur un dépôt fraîchement poussé).
3. **IPA — TAMBOUR BATTERIE** → **Run workflow** → **Run workflow**.
4. Au bout de quelques minutes, ouvrez l'exécution terminée et téléchargez l'artefact
   `TAMBOUR-BATTERIE-1.0-<numéro>`.

Chaque push sur `main` relance la compilation automatiquement.

## 5. Faire une release (facultatif)

```bash
git tag v1.0.0
git push origin v1.0.0
```

Le workflow compile l'IPA et crée la release `v1.0.0` avec `TAMBOUR-BATTERIE.ipa`,
`SHA256SUMS` et `version.txt` attachés.

## En cas de problème

| Symptôme | Cause probable | Solution |
|---|---|---|
| `refusing to allow a Personal Access Token to create or update workflow` | Le token n'a pas la permission `workflow`. | Recréer le token avec `workflow`, ou pousser depuis GitHub Desktop. |
| Le job `Vérifier les sources` échoue | Un fichier, une image, une police ou un script manque, ou une référence sort de `web/`. | Le journal liste le fichier exact ; le corriger puis repousser. |
| Le job `Compiler l'IPA` échoue | Erreur Xcode, SPM ou Capacitor. | Ouvrir le journal : les lignes `error:` indiquent la cause ; relancer avec **Run workflow**. |
| `macos-26` indisponible | Runner GitHub momentanément retiré. | Changer `runs-on` pour un autre runner macOS (l'IPA demande Xcode 26). |
| L'IPA ne s'installe pas | Elle n'est pas signée. | La resigner avec Sideloadly, AltStore ou TrollStore (voir README). |

Le workflow n'utilise aucun secret : rien à configurer dans **Settings → Secrets and variables**.
