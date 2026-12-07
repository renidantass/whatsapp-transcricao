// Service worker: registra o page-script para rodar em document_start no
// mundo MAIN (antes do WhatsApp criar os blobs de audio), de forma persistente.
// Se o registro falhar (Chrome antigo etc.), o fallback abaixo injeta no load.
const SCRIPT = {
  id: "wa-tr-inject",
  matches: ["https://web.whatsapp.com/*"],
  js: ["inject.js"],
  runAt: "document_start",
  world: "MAIN",
  persistAcrossSessions: true,
};

async function register() {
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT.id] });
  } catch (e) {}
  try {
    await chrome.scripting.registerContentScripts([SCRIPT]);
  } catch (e) {
    console.warn("[wa-tr] registerContentScripts falhou:", e);
  }
}

chrome.runtime.onInstalled.addListener(register);
chrome.runtime.onStartup.addListener(register);
register();

// Fallback: injeta ao completar o carregamento da aba (mais tarde, mas funciona).
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === "complete" && tab.url && tab.url.startsWith("https://web.whatsapp.com/")) {
    chrome.scripting
      .executeScript({ target: { tabId }, world: "MAIN", files: ["inject.js"] })
      .catch(() => {});
  }
});
