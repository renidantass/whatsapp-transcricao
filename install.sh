#!/bin/bash
#
# Instalador da transcricao automatica de audios do WhatsApp Web.
# Requisito: Mac com Apple Silicon (M1/M2/M3/M4) + Google Chrome.
#
# Uso:
#   curl -fsSL https://raw.githubusercontent.com/SEU-USUARIO/whatsapp-transcricao/main/install.sh | bash
#   ou, com o repo clonado:  ./install.sh [url-do-repo]
#
set -euo pipefail

REPO="${1:-https://github.com/SEU-USUARIO/whatsapp-transcricao}"
APP_DIR="$HOME/.whatsapp-transcricao"
PLIST="$HOME/Library/LaunchAgents/com.whatsapp-transcricao.plist"

fail() { echo "ERRO: $*" >&2; exit 1; }

[ "$(uname)" = "Darwin" ] || fail "só funciona no macOS."
[ "$(uname -m)" = "arm64" ] || fail "só funciona em Mac com Apple Silicon (M1 ou mais novo)."

if ! command -v brew >/dev/null 2>&1; then
  echo "→ Instalando Homebrew (pode pedir sua senha)..."
  NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  eval "$(/opt/homebrew/bin/brew shellenv)"
fi

echo "→ Instalando dependências (python, ffmpeg)..."
brew install python@3.13 ffmpeg >/dev/null 2>&1 || brew install python@3.13 ffmpeg

if [ -f "$APP_DIR/server.py" ]; then
  echo "→ Atualizando $APP_DIR..."
  git -C "$APP_DIR" pull --ff-only >/dev/null 2>&1 || true
else
  echo "→ Baixando para $APP_DIR..."
  git clone --depth 1 "$REPO" "$APP_DIR"
fi

PY=/opt/homebrew/bin/python3.13
[ -x "$PY" ] || fail "python3.13 não encontrado no Homebrew."

if [ ! -d "$APP_DIR/.venv" ]; then
  echo "→ Criando ambiente..."
  "$PY" -m venv "$APP_DIR/.venv"
fi
"$APP_DIR/.venv/bin/pip" install -q --upgrade pip
"$APP_DIR/.venv/bin/pip" install -q mlx-whisper fastapi "uvicorn[standard]" python-multipart

echo "→ Baixando modelo de transcrição (~1,6 GB, só na primeira vez)..."
"$APP_DIR/.venv/bin/python" -c "from huggingface_hub import snapshot_download; snapshot_download('mlx-community/whisper-large-v3-turbo')"

echo "→ Registrando serviço (sobe sozinho ao ligar o Mac)..."
launchctl bootout "gui/$(id -u)/com.whatsapp-transcricao" 2>/dev/null || true
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.whatsapp-transcricao</string>
    <key>ProgramArguments</key>
    <array>
        <string>$APP_DIR/.venv/bin/python</string>
        <string>-m</string>
        <string>uvicorn</string>
        <string>server:app</string>
        <string>--host</string>
        <string>127.0.0.1</string>
        <string>--port</string>
        <string>8000</string>
    </array>
    <key>WorkingDirectory</key>
    <string>$APP_DIR</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>PATH</key>
        <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>$HOME/Library/Logs/whatsapp-transcricao.out.log</string>
    <key>StandardErrorPath</key>
    <string>$HOME/Library/Logs/whatsapp-transcricao.err.log</string>
</dict>
</plist>
EOF
launchctl bootstrap "gui/$(id -u)" "$PLIST"
sleep 5
curl -fsS http://127.0.0.1:8000/health >/dev/null || fail "o servidor não respondeu. Veja $HOME/Library/Logs/whatsapp-transcricao.err.log"

echo ""
echo "Pronto! Servidor rodando em http://127.0.0.1:8000"
echo ""
echo "Falta só a extensão do Chrome:"
echo "  1. Instale pela Chrome Web Store: COLE_AQUI_O_LINK"
echo "  2. Ou temporário: chrome://extensions > modo do desenvolvedor > Carregar sem compactação > $APP_DIR/extensao"
echo "  3. Recarregue o WhatsApp Web. Áudios novos chegam transcritos sozinhos."
