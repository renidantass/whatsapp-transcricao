#!/bin/bash
# Remove o serviço e os arquivos da transcrição de áudios do WhatsApp.
set -u

launchctl bootout "gui/$(id -u)/com.whatsapp-transcricao" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/com.whatsapp-transcricao.plist"
rm -rf "$HOME/.whatsapp-transcricao"

echo "Removido. (Homebrew, python e ffmpeg foram mantidos.)"
echo "Na extensão: chrome://extensions > Remover."
