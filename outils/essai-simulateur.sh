#!/bin/bash
# Compile MyRando pour le simulateur d'iPhone, l'ouvre avec une position simulée et fait des captures.
# Sur un Mac, après « npm run ios » : bash outils/essai-simulateur.sh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/captures

xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration Debug \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath build/simulateur CODE_SIGNING_ALLOWED=NO -quiet

iphone=$(xcrun simctl list devices available -j | python3 -c "
import json, sys
for liste in json.load(sys.stdin)['devices'].values():
    for d in liste:
        if d['name'].startswith('iPhone'):
            print(d['udid']); sys.exit()
sys.exit('Aucun iPhone simulé disponible')")
xcrun simctl boot "$iphone" || true          # déjà démarré : rien à faire
xcrun simctl bootstatus "$iphone"

appli=fr.baptiste.myrando
xcrun simctl install "$iphone" build/simulateur/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl privacy "$iphone" grant location-always $appli
xcrun simctl location "$iphone" set 44.8450,6.3500
xcrun simctl launch --stdout="$PWD/build/captures/journal.txt" --stderr="$PWD/build/captures/journal.txt" "$iphone" $appli
sleep 40
xcrun simctl io "$iphone" screenshot build/captures/accueil.png
xcrun simctl get_app_container "$iphone" $appli data
xcrun simctl shutdown "$iphone"
