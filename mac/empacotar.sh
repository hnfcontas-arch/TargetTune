#!/bin/zsh
# Monta dist/TargetTune-Mac-<versão>.dmg (app universal com servidor embutido).
# Uso: ./mac/empacotar.sh      versão em português
#      ./mac/empacotar.sh en   versão em inglês (gerada antes por node ferramentas/ingles.js)
#      (precisa das Command Line Tools da Apple)
set -euo pipefail
raiz="${0:A:h:h}"; cd "$raiz"
if [[ "${1:-}" == en ]]; then fonte=en; idioma=en; sufixo=-English; manual=MANUAL.md; leiame="ingles/pacote/READ ME MAC.txt"; aplicativos=Applications
else fonte=.; idioma=pt-BR; sufixo=; manual=LEIAME.md; leiame="mac/LEIA-ME MAC.txt"; aplicativos=Aplicativos; fi
versao=$(sed -nE 's/.*dsp\.js\?v=([0-9.]+).*/\1/p' $fonte/index.html | head -1)
[[ -n "$versao" ]] || { echo "versão não encontrada no index.html"; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
app="$tmp/dmg/TargetTune.app"; c="$app/Contents"
mkdir -p "$c/MacOS" "$c/Resources/app/icons" dist

for arq in arm64 x86_64; do xcrun swiftc -O -swift-version 5 -target $arq-apple-macos13.0 $fonte/mac/TargetTune.swift -o "$tmp/tt-$arq"; done
lipo -create "$tmp/tt-arm64" "$tmp/tt-x86_64" -output "$c/MacOS/TargetTune"
xcrun swift mac/gerar_icone.swift icons/icon.svg "$tmp/TargetTune.iconset"
iconutil -c icns "$tmp/TargetTune.iconset" -o "$c/Resources/TargetTune.icns"

for f in index.html app.js dsp.js xover.js manifest.webmanifest $manual; do cp "$fonte/$f" "$c/Resources/app/"; done
cp LICENSE "$c/Resources/app/"
cp icons/icon.svg icons/icon-192.png icons/icon-512.png "$c/Resources/app/icons/"
cat > "$c/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>TargetTune</string>
<key>CFBundleDisplayName</key><string>TargetTune</string>
<key>CFBundleIdentifier</key><string>io.github.hnfcontas-arch.targettune</string>
<key>CFBundleExecutable</key><string>TargetTune</string>
<key>CFBundleIconFile</key><string>TargetTune</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$versao</string>
<key>CFBundleVersion</key><string>$versao</string>
<key>CFBundleDevelopmentRegion</key><string>$idioma</string>
<key>NSHumanReadableCopyright</key><string>© 2026 Helthon Neves Farias · MIT + Commons Clause</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.music</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
P
xattr -cr "$app"
codesign --force --sign - "$app"   # assinatura local: exigida no Apple Silicon, não substitui a da Apple
codesign --verify --strict "$app"
cp "$leiame" LICENSE "$tmp/dmg/"; ln -s /Applications "$tmp/dmg/$aplicativos"
saida="dist/TargetTune-Mac$sufixo-$versao.dmg"; rm -f "$saida"
hdiutil create -quiet -volname "TargetTune $versao" -srcfolder "$tmp/dmg" -fs HFS+ -format UDZO "$saida"
echo "$saida $(du -h "$saida" | cut -f1)"
