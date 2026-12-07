// Roda no content script ISOLADO: a pagina CSP nao se aplica aqui,
// entao este e o lugar que faz rede (blob do audio + POST para o servidor).
const DEFAULTS = { server: "http://127.0.0.1:8000", language: "pt", auto: true };
let settings = { ...DEFAULTS };

// Fila de retry: se o servidor estiver fora do ar, guarda os bytes e tenta
// de novo a cada 10 s (ate ~5 min). O resultado chega na mesma resposta.
const retryQueue = []; // {blob, reqId, url, tries}
const MAX_TRIES = 30;

function pushSettings() {
  window.postMessage({ __waTr: "settings", auto: settings.auto !== false }, "*");
}

async function loadSettings() {
  try {
    const s = await chrome.storage.local.get(DEFAULTS);
    settings = {
      server: (s.server || DEFAULTS.server).replace(/\/+$/, ""),
      language: s.language || DEFAULTS.language,
      auto: s.auto !== false,
    };
  } catch (e) {}
  pushSettings();
}
loadSettings();
chrome.storage.onChanged.addListener(() => loadSettings());

async function postTranscribe(blob, language) {
  const form = new FormData();
  form.append("file", blob, "audio.ogg");
  const url = settings.server + "/transcribe?language=" + encodeURIComponent(language);
  const resp = await fetch(url, { method: "POST", body: form });
  if (!resp.ok) throw new Error("http " + resp.status);
  return resp.json();
}

async function attempt(item) {
  const health = await fetch(settings.server + "/health").catch(() => null);
  if (!health || !health.ok) return { offline: true };
  try {
    return await postTranscribe(item.blob, settings.language);
  } catch (e) {
    return { error: String((e && e.message) || e) };
  }
}

setInterval(async () => {
  if (!retryQueue.length) return;
  const remaining = [];
  for (const item of retryQueue) {
    item.tries++;
    const out = await attempt(item);
    if (out && !out.offline && !out.error) {
      window.postMessage({ __waTr: "res", reqId: item.reqId, text: out.text }, "*");
    } else if (item.tries >= MAX_TRIES) {
      window.postMessage({ __waTr: "res", reqId: item.reqId, error: "offline" }, "*");
    } else {
      remaining.push(item);
    }
  }
  retryQueue.length = 0;
  retryQueue.push(...remaining);
}, 10000);

window.addEventListener("message", async (ev) => {
  if (ev.source !== window) return;
  const msg = ev.data;
  if (!msg || !msg.__waTr) return;
  if (msg.__waTr === "getSettings") {
    pushSettings();
    return;
  }
  if (msg.__waTr !== "req") return;

  const reply = (extra) => window.postMessage({ __waTr: "res", reqId: msg.reqId, ...extra }, "*");

  try {
    const blob = await (await fetch(msg.src)).blob();
    const out = await attempt({ blob });
    if (out && out.offline) {
      retryQueue.push({ blob, reqId: msg.reqId, url: msg.src, tries: 0 });
      reply({ queued: true });
      return;
    }
    if (out && out.error) throw new Error(out.error);
    reply({ text: out.text });
  } catch (e) {
    reply({ error: String((e && e.message) || e) });
  }
});
