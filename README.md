# Transcrever Áudios do WhatsApp Web — 100% local

Transcrição automática de áudios do WhatsApp Web com IA rodando **na sua máquina**.
Nenhum áudio sai do seu computador.

- Chegou áudio novo → aparece transcrito sozinho no balão, estilo nativo
- Áudio antigo ou longo → botão fantasma para transcrever quando quiser
- Captura sem play: lê o áudio direto do download, sem tocar nada
- Servidor fora do ar? Enfileira e transcreve quando voltar
- Tirar o texto: clique nele para copiar
- Funciona no tema claro e escuro, conversa enviada e recebida

## Requisitos

- Mac com Apple Silicon (M1/M2/M3/M4)
- Google Chrome

## Instalação (2 passos)

**1. Servidor local** — rode no Terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/SEU-USUARIO/whatsapp-transcricao/main/install.sh | bash
```

Isso instala Homebrew (se faltar), python, ffmpeg, baixa o modelo Whisper
(~1,6 GB, uma vez só) e registra o serviço — ele sobe sozinho ao ligar o Mac.
Troque `SEU-USUARIO` pela conta onde este repo estiver publicado.

**2. Extensão do Chrome** — instale pela
[Chrome Web Store](COLE_AQUI_O_LINK) (ou temporário:
`chrome://extensions` > modo do desenvolvedor >
*Carregar sem compactação* > pasta `extensao` deste repo).

Recarregue o WhatsApp Web. Pronto.

## Configurações

Clique no ícone da extensão: endereço do servidor, idioma (português, inglês,
espanhol ou detecção automática) e a chave de transcrição automática.

## Privacidade

O áudio vai do Chrome ao servidor na sua própria máquina (`localhost:8000`).
Nada é enviado para nuvem nenhuma. O modelo é o `whisper-large-v3-turbo`
(open-source, roda via MLX no chip da Apple).

## Desinstalar

```bash
./uninstall.sh
```

E remova a extensão em `chrome://extensions`.

## Como funciona

- `server.py` — API local (`POST /transcribe`) com FastAPI + mlx-whisper
- `extensao/` — extensão Manifest V3: captura o áudio no player do WhatsApp,
  envia ao servidor fora do CSP da página e injeta o texto no balão
- `install.sh` — instalador de um comando (dependências + modelo + LaunchAgent)

## Publicar a extensão na Web Store (checklist do mantenedor)

1. Conta de desenvolvedor ([chrome.google.com/webstore/devconsole](https://chrome.google.com/webstore/devconsole), taxa única de US$ 5)
2. `zip -r whatsapp-transcricao-extensao-1.8.zip extensao/` (ignorar `icons/`? não — incluir tudo da pasta)
3. Upload, descrição curta + prints de tela (claro/escuro, balão transcrito, popup)
4. Categoria: Produtividade. Justificativa de `host_permissions`: só `web.whatsapp.com` + `localhost:8000`
5. Aguardar revisão (dias). Depois colar o link neste README no lugar de `COLE_AQUI_O_LINK`
