#!/usr/bin/env bash
# TAMBOUR BATTERIE — compilation d'une IPA NON SIGNÉE sur macOS.
#   bash scripts/build-ipa.sh   → out/TAMBOUR-BATTERIE.ipa
# Prérequis : macOS, Xcode 26+, Node 22+.
# Licence : GPL-3.0.
set -euo pipefail
cd "$(dirname "$0")/.."
RACINE="$(pwd)"

echo "── préparation du dossier web"
rm -rf web out build
mkdir -p web
cp index.html web/
cp -R interface web/
cp -R moteur web/
cp -R fonts web/
cp midi-ios.js web/
node -e "const fs=require('fs'),p=require('path');for(const f of ['moteur/moteur.js','moteur/engine/tambour-audio.js','moteur/engine/worklet.js','interface/ui-base.js','fonts/polices.css'])if(!fs.existsSync(p.join('web',f))){console.error('manque '+f);process.exit(1)}"

echo "── dépendances"
npm install

echo "── projet iOS"
if [ ! -d ios/App ]; then npx cap add ios; fi
npx cap sync ios

# le micro sert à FREDONNE et à la page PAROLE
PLIST="ios/App/App/Info.plist"
if [ -f "$PLIST" ]; then
  /usr/libexec/PlistBuddy -c "Add :NSMicrophoneUsageDescription string 'TAMBOUR BATTERIE enregistre votre voix pour FREDONNE et la parole.'" "$PLIST" 2>/dev/null || \
  /usr/libexec/PlistBuddy -c "Set :NSMicrophoneUsageDescription 'TAMBOUR BATTERIE enregistre votre voix pour FREDONNE et la parole.'" "$PLIST"
fi

echo "── compilation (sans signature)"
cd ios/App
set +e
xcodebuild -project App.xcodeproj -scheme App -configuration Release -sdk iphoneos \
  -destination 'generic/platform=iOS' -derivedDataPath "$RACINE/build" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" \
  CURRENT_PROJECT_VERSION=1 build
STATUT=$?
if [ $STATUT -ne 0 ]; then
  xcodebuild -project App.xcodeproj -target App -configuration Release -sdk iphoneos \
    -destination 'generic/platform=iOS' -derivedDataPath "$RACINE/build" \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
  STATUT=$?
fi
set -e
cd "$RACINE"
[ $STATUT -eq 0 ] || { echo "✗ compilation impossible : ouvrir ios/App/App.xcodeproj dans Xcode"; exit 1; }

APP="build/Build/Products/Release-iphoneos/App.app"
[ -d "$APP" ] || { echo "✗ App.app introuvable"; exit 1; }
mkdir -p out/Payload
cp -R "$APP" out/Payload/
cd out && zip -qry TAMBOUR-BATTERIE.ipa Payload
ls -lh TAMBOUR-BATTERIE.ipa
echo "✓ out/TAMBOUR-BATTERIE.ipa (non signée)"
