import test from "node:test";
import assert from "node:assert/strict";
import { applySafety, isBlocked } from "../lib/safety.js";
import { createApp, errorCode } from "../server.js";
import { diagnose } from "../lib/diagnose.js";
import { combine } from "../lib/compare.js";
import { createLimiter } from "../lib/limits.js";
import { STRINGS } from "../public/strings.js";

const med = (name) => ({ name_english: name, name_local: name, type: "chemical", when_to_use: "", caution: "" });
const base = {
  status: "diagnosed", confidence: "high", crop_english: "cotton", crop: "Cotton", problem: "Aphids",
  problem_english: "Aphids", scientific_name: "Aphis gossypii", severity: "medium", explanation: "x", other_possibilities: [], do_now: ["Spray water"],
  medicines: [med("Flonicamid 50% WG")], question: "", schemes: [{ id: "pmfby", reason: "r" }],
};

async function withServer(reply, fn) {
  const calls = [];
  const client = { interactions: { create: async (p) => { calls.push(p); return reply; } } };
  const server = createApp(() => client).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const post = (body, type = "application/json") =>
    fetch(`${url}/api/diagnose`, { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) });
  try { await fn({ post, url, calls }); } finally { server.close(); }
}

test("banned and restricted pesticides are blocked in any spelling", () => {
  for (const n of ["Paraquat dichloride 24% SL", "MONOCROTOPHOS 36% SL", "Methyl Parathion 50% EC", "Nicotine sulphate",
    "2,4,5-T", "Profenofos 40% + Chlorpyriphos 20% EC", "Endosulfan-35 EC"]) assert.ok(isBlocked(n, "cotton"), n);
  for (const n of ["Emamectin benzoate 5% SG", "Neem oil (azadirachtin 1500 ppm)", "2,4-D amine salt", "Mancozeb 75% WP"])
    assert.ok(!isBlocked(n, "tomato"), n);
});

test("mancozeb is blocked on banned or unknown crops", () => {
  assert.ok(isBlocked("Mancozeb 75% WP", "Guava"));
  assert.ok(isBlocked("Mancozeb 75% WP", "Sorghum (jowar)"));
  assert.ok(isBlocked("Mancozeb 75% WP", "unknown"));
});

test("no medicines without a clear diagnosis", () => {
  assert.equal(applySafety({ ...base, status: "uncertain" }).medicines.length, 0);
  assert.equal(applySafety({ ...base, confidence: "low" }).medicines.length, 0);
  assert.equal(applySafety(base).medicines.length, 1);
});

test("answer reaches the farmer with banned medicine removed and scheme facts from our file", () =>
  withServer({ status: "completed", output_text: JSON.stringify({ ...base, medicines: [med("Phorate 10% CG"), ...base.medicines] }) },
    async ({ post, calls }) => {
      const d = await (await post({ images: ["/9j/AAAA"], language: "gu" })).json();
      assert.deepEqual(d.medicines.map((m) => m.name_english), ["Flonicamid 50% WG"]);
      assert.equal(d.medicines_removed, 1);
      assert.equal(d.schemes[0].phone, "14447");
      assert.match(d.schemes[0].name, /ફસલ/);
      assert.equal(calls[0].input[0].type, "image");
      assert.match(calls[0].input[1].text, /Gujarati/);
    }));

test("bad requests never reach the AI; unusable answers are reported", () =>
  withServer({ status: "completed", output_text: '{"status":"diagnosed"}' }, async ({ post, url, calls }) => {
    for (const b of [{}, null, { images: [] }, { description: "words only" }, { images: ["notjpeg"] }, { images: ["/9j/AAAA"], language: "constructor" }, { images: Array(4).fill("/9j/AAAA") }])
      assert.equal((await post(b)).status, 400);
    assert.equal((await post({ images: ["/9j/AAAA"] }, "text/plain")).status, 415);
    assert.equal(calls.length, 0);
    assert.equal((await fetch(`${url}/.env`)).status, 404);
    const res = await post({ images: ["/9j/AAAA"] });
    assert.equal(res.status, 502);
    assert.equal((await res.json()).error, "no_answer");
  }));

const smut = { ...base, crop_english: "Maize", problem: "Corn smut", problem_english: "Corn smut", scientific_name: "Ustilago maydis", medicines: [] };
const rot = { ...base, crop_english: "Corn", problem: "Ear rot", problem_english: "Ear rot", scientific_name: "", medicines: [med("Carbendazim 50% WP")] };

test("medicine is shown only when both models agree", () => {
  const agreed = combine(base, { ...base, confidence: "medium", problem_english: "Cotton aphid" });
  assert.equal(agreed.check, "agreed");
  assert.equal(agreed.confidence, "medium");
  assert.equal(agreed.medicines.length, 1);

  const differ = combine(rot, smut);
  assert.deepEqual([differ.check, differ.status, differ.problem, differ.medicines.length], ["disagreed", "uncertain", "", 0]);
  assert.deepEqual(differ.other_possibilities, ["Ear rot", "Corn smut"]);
  assert.equal(differ.schemes[0].id, "npss");

  assert.deepEqual([combine(base).check, combine(base).status, combine(base).medicines.length], ["single", "uncertain", 0]);
  assert.equal(combine(base, { ...base, status: "healthy" }).status, "uncertain");
  assert.equal(combine(base, { ...base, confidence: "low" }).medicines.length, 0);
  assert.equal(combine(base, { ...base, crop_english: "Okra" }).medicines.length, 0);
  assert.equal(combine(base, { ...base, medicines: [] }).medicines.length, 0);
});

test("names are matched carefully", () => {
  const same = (a, b) => combine({ ...base, ...a }, { ...base, ...b }).check === "agreed";
  const n = (problem_english, scientific_name = "", crop_english = "potato") => ({ problem_english, scientific_name, crop_english });
  assert.ok(same(n("Corn smut", "Ustilago maydis", "corn"), n("Common smut", "Ustilago maydis", "Maize (corn)")));
  assert.ok(same(n("Late blight"), n("Potato late blight disease", "Phytophthora infestans")));
  assert.ok(same(n("Fusarium wilt", "Fusarium spp."), n("Wilt", "Fusarium oxysporum")));
  assert.ok(!same(n("Late blight"), n("Early blight")));
  assert.ok(!same(n("Blight", "Alternaria solani"), n("Blight", "Phytophthora infestans")));
  assert.ok(!same(n(""), n("")));
});

test("two different models are asked, with a backup when Google is busy", async () => {
  const run = async (fail) => {
    const tried = [];
    const create = async ({ model }) => {
      tried.push(model);
      if (fail[model]) throw Object.assign(new Error("x"), fail[model]);
      return { status: "completed", output_text: JSON.stringify(base) };
    };
    const d = await diagnose({ interactions: { create } }, { images: ["/9j/AAAA"], language: "en" }).catch((e) => e);
    return { tried: tried.sort(), check: d.check, status: d.status };
  };
  const [lite, backup, main] = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-helium"];
  assert.deepEqual(await run({}), { tried: [lite, main], check: "agreed", status: "diagnosed" });
  for (const e of [{ status: 503 }, { status: 429 }, { name: "APIConnectionTimeoutError" }])
    assert.deepEqual(await run({ [main]: e }), { tried: [lite, backup, main], check: "agreed", status: "diagnosed" });
  assert.equal((await run({ [lite]: { status: 503 } })).check, "single");
  assert.deepEqual(await run({ [main]: { status: 403 }, [lite]: { status: 403 } }), { tried: [lite, main], check: undefined, status: 403 });
});

test("the online version answers only with the secret code", async () => {
  const code = "ab12".repeat(8);
  const server = createApp(() => null, { code }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const get = (path, cookie, init) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { redirect: "manual", headers: cookie ? { cookie } : {}, ...init });
  try {
    for (const [path, cookie] of [["/"], ["/app.js"], ["/?code="], ["/?code=wrong"], ["/", "code="], ["/", `code=${"0".repeat(32)}`]])
      assert.equal((await get(path, cookie)).status, 401, path);
    assert.equal((await get("/api/diagnose", null, { method: "POST" })).status, 401);
    const first = await get(`/?code=${code}`);
    assert.equal(first.status, 302);
    assert.equal(first.headers.get("location"), "/");
    assert.equal((await get("/", first.headers.get("set-cookie").split(";")[0])).status, 200);
  } finally { server.close(); }
});

test("photo checks are limited per person and per day", () => {
  let time = 0;
  const check = createLimiter({ perPersonHourly: 2, daily: 4 }, () => time);
  assert.deepEqual([check("a"), check("a"), check("a"), check("b")], [null, null, "limit", null]);
  time += 3_600_000;
  assert.deepEqual([check("a"), check("a")], [null, "busy"]);
  time += 24 * 3_600_000;
  assert.equal(check("a"), null);
  const open = createLimiter({});
  for (let i = 0; i < 500; i++) assert.equal(open("a"), null);
});

test("Google errors become clear messages", () => {
  const err = (status, body = "", name = "Error") => Object.assign(new Error("x"), { status, body, name });
  assert.equal(errorCode(err(400, '{"reason":"API_KEY_INVALID"}')), "not_configured");
  assert.equal(errorCode(err(403)), "not_configured");
  assert.equal(errorCode(err(429)), "busy");
  assert.equal(errorCode(err(undefined, "", "APIConnectionTimeoutError")), "busy");
  assert.equal(errorCode(err(undefined, "", "APIConnectionError")), "offline");
  assert.equal(errorCode(err(400)), "no_answer");
});

test("every language has every label", () => {
  const keys = Object.keys(STRINGS.en).sort();
  for (const s of Object.values(STRINGS)) assert.deepEqual(Object.keys(s).sort(), keys);
});
