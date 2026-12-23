#!/bin/bash
# Prépare MyRando pour iPhone et ouvre Xcode. À lancer sur un Mac : voir docs/installer-iphone.md
cd "$(dirname "$0")" || exit 1
if ! command -v npm >/dev/null; then
    echo "Node.js n'est pas installé : télécharge-le sur https://nodejs.org puis recommence."
    exit 1
fi
echo "Préparation de MyRando pour iPhone (quelques minutes la première fois)..."
if npm install && npm run ios; then
    echo "Terminé. Ouverture de Xcode..."
    npx cap open ios
else
    echo "ERREUR : envoie une capture de cette fenêtre."
    exit 1
fi
