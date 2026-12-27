import { STRINGS } from "/strings.js";

const $ = (id) => document.getElementById(id);
const store = {
  get: () => { try { return localStorage.getItem("language"); } catch { return null; } },
  set: (v) => { try { localStorage.setItem("language", v); } catch { /* private mode */ } },
};
const wanted = store.get() || navigator.language.slice(0, 2);
let lang = STRINGS[wanted] ? wanted : "hi";
let photos = [];
let busy = false;
const t = (key) => STRINGS[lang][key];

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

function showError(key) {
  $("error").hidden = !key;
  $("error").textContent = key ? t(key) || t("no_answer") : "";
}

function drawLabels() {
  document.documentElement.lang = lang;
  document.title = t("title");
  $("language").value = lang;
  document.querySelectorAll("[data-t]").forEach((n) => (n.textContent = t(n.dataset.t)));
  $("submit").textContent = t("submit");
  $("progress").textContent = busy ? t("checking") : "";
  drawPhotos();
}

// ---- Photos: shrink on the phone so they upload on slow networks ----
async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1568 / Math.max(bitmap.width, bitmap.height));
  const canvas = el("canvas", { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function drawPhotos() {
  $("previews").replaceChildren(
    ...photos.map((src, i) => {
      const remove = el("button", { type: "button", textContent: "×", ariaLabel: t("remove") });
      remove.onclick = () => { photos.splice(i, 1); drawPhotos(); };
      return el("div", {}, el("img", { src, alt: "" }), remove);
    }),
  );
}

$("photo").onclick = () => $("file").click();
$("file").onchange = async () => {
  showError();
  const files = [...$("file").files];
  $("file").value = "";
  for (const file of files) {
    if (photos.length === 3) { showError("maxPhotos"); break; }
    try { photos.push(await shrink(file)); } catch { showError("badPhoto"); }
  }
  drawPhotos();
};

// ---- Read the answer aloud ----
let reading = false;
window.khedutVoiceDone = () => reading && stopReading();
function stopReading() {
  reading = false;
  window.speechSynthesis?.cancel();
  window.KhedutVoice?.stop();
  const b = $("listen");
  if (b) b.textContent = t("listen");
}
function read(parts) {
  if (reading) return stopReading();
  // The Android app reads aloud with the phone's own voice.
  if (window.KhedutVoice) {
    reading = window.KhedutVoice.speak(parts.filter(Boolean).join("\n"), lang);
    $("listen").textContent = t(reading ? "stopListen" : "noVoice");
    return;
  }
  const voice = window.speechSynthesis?.getVoices().find((v) => v.lang.replace("_", "-").startsWith(lang));
  if (!voice) { $("listen").textContent = t("noVoice"); return; }
  reading = true;
  $("listen").textContent = t("stopListen");
  parts.filter(Boolean).forEach((text, i, all) => {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    if (i === all.length - 1) u.onend = stopReading;
    speechSynthesis.speak(u);
  });
}

// ---- Result ----
function drawResult(d) {
  const out = [];
  const spoken = [];
  const section = (key, node) => out.push(el("h2", { textContent: t(key) }), node);

  const named = d.status === "diagnosed" || d.status === "uncertain";
  const checked = { agreed: named && d.status === "diagnosed" && t("agreed"), disagreed: t("disagreed"), single: named && t("single") }[d.check];
  if (d.problem || !named) out.push(el("p", { className: "english", textContent: t(d.status) }));
  out.push(el("h1", { textContent: named ? d.problem || t(d.status) : t(d.status) }));
  if (named && lang !== "en" && d.problem_english) out.push(el("p", { className: "english", lang: "en", textContent: [d.problem_english, d.scientific_name && `(${d.scientific_name})`].filter(Boolean).join(" ") }));
  if (named && d.problem) out.push(el("p", { className: "facts" },
    el("span", {}, el("b", { textContent: d.crop })),
    el("span", {}, `${t("sure")}: `, el("b", { textContent: t(d.confidence) })),
    el("span", {}, `${t("severity")}: `, el("b", { textContent: t(d.severity) }))));
  if (d.explanation) out.push(el("p", { textContent: d.explanation }));
  if (checked) out.push(el("p", { textContent: checked }));
  spoken.push(t(d.status), named && d.problem, d.explanation, checked);

  const listen = el("button", { id: "listen", type: "button", className: "plain", textContent: t("listen") });
  listen.onclick = () => read(spoken);
  out.push(listen);

  if (d.other_possibilities.length)
    section(d.problem ? "others" : "maybe", el("ul", {}, ...d.other_possibilities.map((x) => el("li", { textContent: x }))));
  if (d.question) { section("question", el("p", { textContent: d.question })); spoken.push(t("question"), d.question); }
  if (d.do_now.length) {
    section("now", el("ol", {}, ...d.do_now.map((x) => el("li", { textContent: x }))));
    spoken.push(t("now"), ...d.do_now);
  }

  if (named) {
    if (d.medicines.length) {
      section("medicines", el("ul", { className: "list" }, ...d.medicines.map((m) => el("li", {},
        el("h3", { textContent: m.name_local }),
        lang !== "en" && el("span", { className: "english", lang: "en", textContent: m.name_english }),
        el("small", { textContent: t(m.type) }),
        el("p", { textContent: m.when_to_use }),
        el("p", { textContent: m.caution })))));
      out.push(el("p", { className: "note", textContent: t("label") }));
      spoken.push(t("medicines"), ...d.medicines.flatMap((m) => [m.name_local, m.when_to_use, m.caution]), t("label"));
    } else {
      const key = d.medicines_withheld ? "withheld" : "noMedicine";
      section("medicines", el("p", { textContent: t(key) }));
      spoken.push(t(key));
    }
    if (d.medicines_removed) out.push(el("p", { textContent: t("removed") }));
  }

  if (d.schemes.length) {
    section("schemes", el("ul", { className: "list" }, ...d.schemes.map((s, i) => el("li", {},
      i === 0 && el("span", { className: "best", textContent: t("best") }),
      el("h3", { textContent: s.name }),
      s.reason && el("p", { textContent: s.reason }),
      el("p", { textContent: s.benefit }),
      el("p", { textContent: s.action }),
      el("div", { className: "links" },
        s.phone && el("a", { href: `tel:${s.phone}`, textContent: `${t("call")} ${s.phone}` }),
        s.link && el("a", { href: s.link, target: "_blank", rel: "noopener", textContent: t("site") }))))));
    spoken.push(t("schemes"), ...d.schemes.flatMap((s) => [s.name, s.reason, s.action]));
  }

  out.push(el("p", { className: "note", textContent: t("aiNote") }));
  spoken.push(t("aiNote"));
  const again = el("button", { type: "button", className: "primary", textContent: t("again") });
  again.onclick = () => { photos = []; showForm(); };
  out.push(again);

  $("result").replaceChildren(...out);
  $("ask").hidden = true;
  $("result").hidden = false;
  $("result").focus();
  scrollTo(0, 0);
}

function showForm() {
  stopReading();
  $("result").hidden = true;
  $("ask").hidden = false;
  showError();
  drawLabels();
  scrollTo(0, 0);
}

$("ask").onsubmit = async (e) => {
  e.preventDefault();
  if (busy) return;
  if (!photos.length) return showError("needInput");
  showError();
  busy = true;
  $("submit").disabled = $("language").disabled = true;
  $("progress").textContent = t("checking");
  try {
    const res = await fetch("/api/diagnose", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ images: photos.map((p) => p.split(",")[1]), language: lang }),
    });
    const data = await res.json();
    if (res.ok) drawResult(data); else showError(data.error);
  } catch {
    showError("offline");
  } finally {
    busy = false;
    $("submit").disabled = $("language").disabled = false;
    $("progress").textContent = "";
  }
};

$("language").onchange = () => {
  lang = $("language").value;
  store.set(lang);
  // An answer is written in one language, so go back to the form (photos are kept).
  showForm();
};

window.speechSynthesis?.getVoices(); // starts loading voices in Chrome
drawLabels();
