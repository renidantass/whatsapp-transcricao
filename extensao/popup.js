const DEFAULTS = { server: "http://127.0.0.1:8000", language: "pt", auto: true };
const $ = (id) => document.getElementById(id);

document.getElementById("ver").textContent =
  "v" + (chrome.runtime.getManifest().version || "");

async function check(server) {
  const dot = $("dot");
  const msg = $("msg");
  dot.classList.remove("ok");
  try {
    const r = await fetch(server.replace(/\/+$/, "") + "/health");
    if (r.ok) {
      dot.classList.add("ok");
      msg.textContent = "Servidor conectado";
      return;
    }
  } catch (e) {}
  msg.textContent = "Servidor offline";
}

async function load() {
  const s = await chrome.storage.local.get(DEFAULTS);
  $("server").value = s.server || DEFAULTS.server;
  $("language").value = s.language || DEFAULTS.language;
  $("auto").checked = s.auto !== false;
  check($("server").value);
}

$("save").addEventListener("click", async () => {
  const server = $("server").value.trim().replace(/\/+$/, "") || DEFAULTS.server;
  const language = $("language").value;
  const auto = $("auto").checked;
  await chrome.storage.local.set({ server, language, auto });
  check(server);
});

$("test").addEventListener("click", async () => {
  const box = $("sample");
  const server = ($("server").value.trim().replace(/\/+$/, "") || DEFAULTS.server);
  box.style.display = "block";
  box.textContent = "Transcrevendo exemplo…";
  try {
    const blob = await (await fetch(chrome.runtime.getURL("sample.ogg"))).blob();
    const form = new FormData();
    form.append("file", blob, "sample.ogg");
    const resp = await fetch(
      server + "/transcribe?language=" + encodeURIComponent($("language").value),
      { method: "POST", body: form }
    );
    if (!resp.ok) throw new Error("http " + resp.status);
    const data = await resp.json();
    box.textContent = "“" + data.text + "”";
  } catch (e) {
    box.textContent = "Falhou: confira se o servidor está rodando.";
  }
});

load();
