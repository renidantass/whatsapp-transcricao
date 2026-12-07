// Roda no mundo MAIN da pagina (document_start via registerContentScripts):
// enxerga o `window.Audio` e o `URL.createObjectURL` reais do WhatsApp.
// Rede fica no content.js.
(function () {
  "use strict";
  if (window.__waTrInjected) return;
  window.__waTrInjected = true;

  const bootTime = Date.now();
  const HISTORY_GRACE_MS = 10000; // baloes ja na tela no carregamento = historico (manual)
  const AUTO_MAX_SECONDS = 180; // auto so em audios de ate 3 min; resto fica manual
  const TOLERANCE_S = 2;

  let autoMode = true;
  let makingTempUrl = false;

  // 1. Mapa de blobs de audio: url -> {blob, time, used}. Nunca revoga nada.
  window.__waTrBlobs = new Map();
  const OrigCUO = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (obj, ...rest) {
    const url = OrigCUO(obj, ...rest);
    try {
      if (
        !makingTempUrl &&
        obj instanceof Blob &&
        (obj.type || "").startsWith("audio") &&
        !window.__waTrBlobs.has(url)
      ) {
        window.__waTrBlobs.set(url, { blob: obj, time: Date.now(), used: false });
        if (window.__waTrBlobs.size > 120) {
          window.__waTrBlobs.delete([...window.__waTrBlobs.keys()][0]);
        }
      }
    } catch (e) {}
    return url;
  };

  // 2. Hook do player (fallback): captura `new Audio()`; nasce mudo ao capturar.
  const OrigAudio = window.Audio;
  window.__lastWAaudio = null;
  window.__waTrMuteNext = false;
  window.Audio = function (...args) {
    const el = new OrigAudio(...args);
    if (window.__waTrMuteNext) {
      try {
        el.muted = true;
      } catch (e) {}
    }
    window.__lastWAaudio = el;
    return el;
  };
  window.Audio.prototype = OrigAudio.prototype;

  let reqSeq = 0;
  const pending = {};

  window.addEventListener("message", (ev) => {
    if (ev.source !== window) return;
    const msg = ev.data;
    if (!msg || !msg.__waTr) return;
    if (msg.__waTr === "settings" && typeof msg.auto === "boolean") {
      autoMode = msg.auto;
      return;
    }
    if (msg.__waTr !== "res" || !pending[msg.reqId]) return;
    if (msg.queued) {
      pending[msg.reqId].resolve({ queued: true });
      return; // mantem aberto: o resultado final chega depois
    }
    pending[msg.reqId].resolve(msg);
    delete pending[msg.reqId];
  });
  window.postMessage({ __waTr: "getSettings" }, "*");

  function waitNewAudio(prev, timeoutMs) {
    return new Promise((resolve) => {
      const t0 = Date.now();
      const timer = setInterval(() => {
        const el = window.__lastWAaudio;
        if (el && el !== prev && (el.currentSrc || el.src)) {
          clearInterval(timer);
          resolve(el);
        } else if (Date.now() - t0 > timeoutMs) {
          clearInterval(timer);
          resolve(null);
        }
      }, 50);
    });
  }

  function blobDuration(blob) {
    return new Promise((resolve) => {
      let url = null;
      try {
        makingTempUrl = true;
        url = OrigCUO(blob);
      } catch (e) {
        makingTempUrl = false;
        resolve(null);
        return;
      }
      makingTempUrl = false;
      const a = new OrigAudio();
      a.preload = "metadata";
      const done = (v) => {
        try {
          URL.revokeObjectURL(url);
        } catch (e) {}
        resolve(v);
      };
      const timer = setTimeout(() => done(null), 4000);
      a.onloadedmetadata = () => {
        clearTimeout(timer);
        done(isFinite(a.duration) ? a.duration : null);
      };
      a.onerror = () => {
        clearTimeout(timer);
        done(null);
      };
      a.src = url;
    });
  }

  // Estilo fantasma: icone herdando a cor do balao, sem fundo nem borda,
  // como os controles secundarios do proprio WhatsApp.
  function ensureStyle() {
    if (document.getElementById("wa-tr-style")) return;
    const st = document.createElement("style");
    st.id = "wa-tr-style";
    st.textContent =
      ".wa-tr-btn{background:none;border:none;padding:4px;margin:0 10px 6px 8px;cursor:pointer;" +
      "color:inherit;opacity:.55;display:block;line-height:0;}" +
      ".wa-tr-btn:hover{opacity:1 !important;}" +
      ".wa-tr-btn:disabled{cursor:default;opacity:.35;}" +
      ".wa-tr-text{margin:2px 12px 8px 12px;font-size:13.5px;line-height:1.45;" +
      "color:inherit;white-space:pre-wrap;}" +
      ".wa-tr-loading{font-style:italic;opacity:.6;animation:wa-tr-pulse 1.2s ease-in-out infinite;}" +
      ".wa-tr-done{cursor:pointer;}" +
      ".wa-tr-error{cursor:pointer;color:#ff8a80;}" +
      ".wa-tr-warn{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:999999;" +
      "background:#fff;color:#111;border-radius:10px;padding:10px 14px;font-size:13px;" +
      "box-shadow:0 8px 30px rgba(0,0,0,.35);max-width:min(480px,90vw);}" +
      "@keyframes wa-tr-pulse{0%,100%{opacity:.3;}50%{opacity:.7;}}";
    document.head.appendChild(st);
  }

  const ICON_TRANSCRIBE =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/>' +
    '<line x1="4" y1="12" x2="16" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>';

  // Sobe do botao de play ate a caixa mais externa do balao (ultimo ancestral
  // com largura de balao, antes da linha da mensagem que e mais larga).
  function bubbleOf(playBtn) {
    let anchor = null;
    let node = playBtn;
    for (let i = 0; i < 10 && node && node !== document.body; i++) {
      node = node.parentElement;
      if (!node) break;
      if (node.offsetWidth >= 200 && node.offsetWidth <= 360) anchor = node;
      else if (node.offsetWidth > 360) break;
    }
    return anchor;
  }

  // Linha do player (play + waveform + velocidade): o botao vira um controle dela.
  const ROW_BTN_CSS =
    "background:none;border:none;padding:4px;margin:0 6px 0 8px;cursor:pointer;" +
    "color:inherit;opacity:.6;line-height:0;align-self:center;flex:0 0 auto;";
  function playerRowOf(playBtn) {
    let node = playBtn.parentElement;
    for (let i = 0; i < 5 && node && node !== document.body; i++) {
      try {
        if (
          window.getComputedStyle(node).display === "flex" &&
          node.offsetWidth > 0 &&
          node.offsetWidth <= 320
        ) {
          return node;
        }
      } catch (e) {}
      node = node.parentElement;
    }
    return null;
  }

  function unmute(el) {
    try {
      if (el) el.muted = false;
    } catch (e) {}
  }

  function somethingPlaying() {
    if (document.querySelector('button[aria-label*="Pausar mensagem de voz"]')) return true;
    const el = window.__lastWAaudio;
    try {
      return !!(el && !el.paused && !el.ended && el.currentSrc);
    } catch (e) {
      return false;
    }
  }

  function longestSeconds(bubble) {
    let max = 0;
    const m = (bubble.innerText || "").match(/(\d+):(\d{2})/g);
    if (m) {
      for (const t of m) {
        const [mm, ss] = t.split(":").map(Number);
        max = Math.max(max, mm * 60 + ss);
      }
    }
    return max;
  }

  // Captura sem play: acha o blob do audio pela duracao do balao.
  // Retorna {url} ou {dbg} com o motivo (exibido no erro para diagnostico).
  async function captureNoPlay(bubble, freshOnly, allowUsed) {
    const target = longestSeconds(bubble);
    const now = Date.now();
    const entries = [...window.__waTrBlobs.entries()]
      .sort((a, b) => b[1].time - a[1].time)
      .slice(0, 12);
    if (!entries.length) return { dbg: "map:0 alvo:" + target + "s" };
    let measured = 0;
    for (const [url, e] of entries) {
      if (now - e.time > 30 * 60 * 1000) continue;
      if (freshOnly && now - e.time > 120000) continue;
      if (e.used && !allowUsed) continue;
      const d = await blobDuration(e.blob);
      if (d == null) continue;
      measured++;
      if (target > 0 ? Math.abs(d - target) <= TOLERANCE_S : now - e.time < 120000) {
        e.used = true;
        return { url };
      }
    }
    return { dbg: "map:" + entries.length + " medidos:" + measured + " alvo:" + target + "s" };
  }

  async function srcDuration(src) {
    try {
      const blob = await (await fetch(src)).blob();
      return await blobDuration(blob);
    } catch (e) {
      return null;
    }
  }

  // Fallback: play mutado (elemento nasce mudo, pausa imediata).
  // So aceita elemento NOVO; reaproveitado so se a duracao bater com o balao
  // (evita transcrever o audio errado).
  async function captureMutedPlay(playBtn, bubble) {
    const target = longestSeconds(bubble);
    window.__waTrMuteNext = true;
    const prev = window.__lastWAaudio;
    if (prev) {
      try {
        prev.muted = true;
      } catch (e) {}
    }
    try {
      playBtn.click();
      const audioEl = await waitNewAudio(prev, 3000);
      if (audioEl && audioEl !== prev) {
        try {
          audioEl.pause();
        } catch (e) {}
        const src = audioEl.currentSrc || audioEl.src;
        unmute(audioEl);
        unmute(prev);
        return src ? { url: src } : { dbg: "sem-src" };
      }
      const stale = window.__lastWAaudio;
      const ssrc = stale && (stale.currentSrc || stale.src);
      if (ssrc && target > 0) {
        const d = await srcDuration(ssrc);
        if (d != null && Math.abs(d - target) <= TOLERANCE_S) {
          try {
            stale.pause();
          } catch (e) {}
          return { url: ssrc };
        }
        return { dbg: "audio-trocado" };
      }
      return { dbg: "sem-audio-novo" };
    } finally {
      window.__waTrMuteNext = false;
      unmute(prev);
    }
  }

  // Fila: uma transcricao por vez (a captura com play e global na pagina).
  let busy = false;
  const queue = [];
  function runNext() {
    if (busy) return;
    const job = queue.shift();
    if (!job) return;
    busy = true;
    job().finally(() => {
      busy = false;
      runNext();
    });
  }
  function enqueue(job) {
    queue.push(job);
    runNext();
  }

  async function onTranscribe(btn, box, playBtn, bubble, auto) {
    const text = box.querySelector(".wa-tr-text");
    const retry = box.dataset.tried === "1";
    box.dataset.tried = "1";
    btn.disabled = true;
    text.className = "wa-tr-text wa-tr-loading";
    text.innerText = "Transcrevendo áudio…";
    text.onclick = null;

    try {
      // 1. Sem play: direto do blob baixado.
      const cap = await captureNoPlay(bubble, auto, retry);
      let src = cap.url;
      let dbg = cap.dbg;
      // 2. Fallback (so no manual): play mutado.
      if (!src && !auto) {
        const m = await captureMutedPlay(playBtn, bubble);
        src = m.url;
        dbg = m.dbg;
      }
      if (!src) throw new Error("fail|" + dbg);

      const reqId = ++reqSeq;
      const res = await new Promise((resolve) => {
        pending[reqId] = { resolve };
        window.postMessage({ __waTr: "req", kind: "tr", reqId, src }, "*");
      });
      if (res.queued) {
        text.className = "wa-tr-text wa-tr-loading";
        text.innerText = "Servidor offline — tento de novo sozinho…";
        const final = await new Promise((resolve) => {
          pending[reqId] = {
            resolve: (m) => {
              delete pending[reqId];
              resolve(m);
            },
          };
        });
        if (final.error) throw new Error(final.error);
        showDone(box, text, btn, final.text);
        return;
      }
      if (res.error === "offline") throw new Error("offline");
      if (res.error) throw new Error(res.error);
      showDone(box, text, btn, res.text);
    } catch (e) {
      const code = String((e && e.message) || e).split("|")[1] || "?";
      text.className = "wa-tr-text wa-tr-error";
      text.innerText = "Falhou (" + code + ") — toque para tentar de novo";
      text.title = "Servidor local rodando? Veja o popup da extensão.";
      text.onclick = () => enqueue(() => onTranscribe(btn, box, playBtn, bubble, false));
      btn.disabled = false;
      btn.style.display = "";
      btn.style.opacity = "";
      btn.title = "Transcrever de novo";
    }
  }

  function showDone(box, text, btn, result) {
    text.className = "wa-tr-text wa-tr-done";
    text.innerText = result;
    text.title = "Clique para copiar";
    text.onclick = () => navigator.clipboard.writeText(text.innerText).catch(() => {});
    // Mantem o botao como retry (texto errado? clica de novo).
    btn.disabled = false;
    btn.style.display = "";
    btn.style.opacity = ".35";
    btn.title = "Transcrever de novo";
  }

  let emptyScans = 0;
  let maxSeen = 0;
  let warned = false;

  function warnLayout() {
    const w = document.createElement("div");
    w.className = "wa-tr-warn";
    const t = document.createElement("div");
    t.style.cssText = "font-size:13px;font-weight:700;color:#00a884;margin-bottom:6px;";
    t.innerText = "As transcrições sumiram?";
    const p = document.createElement("div");
    p.style.cssText = "font-size:13px;line-height:1.45;margin-bottom:10px;";
    p.innerText =
      "Havia áudios transcrevendo aqui e eles desapareceram — o WhatsApp pode ter atualizado. Recarregue a página; se não voltar, a extensão precisa de ajuste.";
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:8px;";
    const go = document.createElement("button");
    go.innerText = "Recarregar página";
    go.style.cssText =
      "flex:1;padding:7px;border:none;border-radius:8px;background:#00a884;color:#fff;" +
      "font-size:13px;font-weight:600;cursor:pointer;";
    go.onclick = () => location.reload();
    const no = document.createElement("button");
    no.innerText = "Fechar";
    no.style.cssText =
      "padding:7px 14px;border:1px solid #d1d7db;border-radius:8px;background:#fff;" +
      "font-size:13px;cursor:pointer;";
    no.onclick = () => w.remove();
    row.appendChild(go);
    row.appendChild(no);
    w.appendChild(t);
    w.appendChild(p);
    w.appendChild(row);
    document.body.appendChild(w);
  }

  function scan() {
    ensureStyle();
    const isHistoryPhase = Date.now() - bootTime < HISTORY_GRACE_MS;
    const buttons = document.querySelectorAll('button[aria-label*="mensagem de voz"]');
    if (buttons.length === 0) {
      emptyScans++;
      // Vigilancia: JA houve botoes nesta pagina e sumiram por 1 min
      // = algo quebrou (ex. layout novo). Conversa so de texto nunca avisa.
      if (!warned && maxSeen > 0 && emptyScans >= 40) {
        warned = true;
        warnLayout();
      }
    } else {
      emptyScans = 0;
      maxSeen = Math.max(maxSeen, buttons.length);
    }
    buttons.forEach((playBtn) => {
      if (playBtn.dataset.transcricaoOk) return;
      playBtn.dataset.transcricaoOk = "1";
      const bubble = bubbleOf(playBtn);
      if (!bubble || bubble.querySelector(".wa-tr-box")) return;

      const box = document.createElement("div");
      box.className = "wa-tr-box";

      const btn = document.createElement("button");
      btn.className = "wa-tr-btn";
      btn.innerHTML = ICON_TRANSCRIBE;
      btn.title = "Transcrever áudio";

      const text = document.createElement("div");
      text.className = "wa-tr-text";
      text.style.display = "none";

      box.appendChild(text);
      bubble.appendChild(box);

      // Botao vira controle da linha do player (ao lado da velocidade);
      // se nao achar a linha, cai no balao como antes.
      const row = playerRowOf(playBtn);
      if (row) {
        btn.style.cssText = ROW_BTN_CSS;
        // Antes do ultimo controle (velocidade), com respiro dos dois lados.
        if (row.lastChild && row.childNodes.length > 1) {
          row.insertBefore(btn, row.lastChild);
        } else {
          row.appendChild(btn);
        }
      } else {
        box.insertBefore(btn, text);
      }
      btn.onclick = () => enqueue(() => onTranscribe(btn, box, playBtn, bubble, false));

      // Automatico: balao novo que chegou depois do carregamento, nada tocando
      // e audio curto. Historico e audios longos ficam no botao manual.
      if (
        autoMode &&
        !isHistoryPhase &&
        !somethingPlaying() &&
        longestSeconds(bubble) <= AUTO_MAX_SECONDS
      ) {
        enqueue(() => onTranscribe(btn, box, playBtn, bubble, true));
      }
    });
  }

  // Mostra/esconde o texto conforme o estado (o botao some apos transcrever).
  // Roda depois do DOM pronto: em document_start, document.body ainda e null.
  function ready() {
    const obs = new MutationObserver(() => {
      document.querySelectorAll(".wa-tr-text").forEach((t) => {
        t.style.display = t.innerText ? "block" : "none";
      });
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    setInterval(scan, 1500);
  }
  if (document.body && document.head) {
    ready();
  } else {
    document.addEventListener("DOMContentLoaded", ready, { once: true });
  }
})();
