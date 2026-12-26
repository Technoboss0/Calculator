import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { diagnose, isBusy, LANGUAGES } from "./lib/diagnose.js";
import { createLimiter } from "./lib/limits.js";

const MAX_BODY = 12 * 1024 * 1024;
const FILES = {
  "/": ["index.html", "text/html"],
  "/privacy": ["privacy.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"],
  "/strings.js": ["strings.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
};

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error("Too large"), { code: "too_large" });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function validate(body) {
  const { images, language = "en" } = body ?? {};
  if (!Array.isArray(images) || images.length < 1 || images.length > 3) return null;
  // The page always sends JPEG, whose base64 form starts with /9j/.
  if (!images.every((i) => typeof i === "string" && /^\/9j\/[A-Za-z0-9+/]+=*$/.test(i))) return null;
  if (!Object.hasOwn(LANGUAGES, language)) return null;
  return { images, language };
}

class NoKeyError extends Error {}

export function errorCode(e) {
  if (e instanceof NoKeyError || e.status === 401 || e.status === 403) return "not_configured";
  // Google reports a wrong key as a 400.
  if (e.status === 400 && /API_KEY_INVALID|API key/i.test(`${e.message} ${e.body}`)) return "not_configured";
  if (isBusy(e)) return "busy"; // free limit reached, or Google is overloaded
  if (/Connection/.test(e.name)) return "offline";
  return "no_answer";
}

const sameText = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// With `code` set, only people who opened the secret link once can use the app.
export function createApp(getClient, { code, limits = {} } = {}) {
  const overLimit = createLimiter(limits);
  return createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    };
    const { pathname, searchParams } = new URL(req.url, "http://localhost");

    if (code) {
      if (sameText(searchParams.get("code") ?? "", code)) {
        res.writeHead(302, {
          location: "/",
          "set-cookie": `code=${code}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`,
          "cache-control": "no-store",
          "referrer-policy": "no-referrer",
        });
        return res.end();
      }
      const cookie = req.headers.cookie?.match(/(?:^|;\s*)code=([a-f0-9]+)/)?.[1] ?? "";
      if (!sameText(cookie, code)) return send(401, { error: "Open the full link you were given." });
    }

    if (req.method === "GET" && Object.hasOwn(FILES, pathname)) {
      const [name, type] = FILES[pathname];
      const file = await readFile(new URL(`./public/${name}`, import.meta.url));
      res.writeHead(200, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-cache" });
      return res.end(file);
    }
    if (req.method !== "POST" || pathname !== "/api/diagnose") return send(404, { error: "not_found" });
    // Requiring JSON stops other websites from posting here and using up your free limit.
    if (!req.headers["content-type"]?.startsWith("application/json")) return send(415, { error: "bad_request" });

    let input;
    try {
      input = validate(await readJson(req));
    } catch (e) {
      return send(e.code === "too_large" ? 413 : 400, { error: "bad_request" });
    }
    if (!input) return send(400, { error: "bad_request" });

    // Hosting services pass on the visitor's address in these headers.
    const person = req.headers["cf-connecting-ip"] ?? req.headers["x-forwarded-for"]?.split(",")[0].trim() ?? req.socket.remoteAddress;
    const blocked = overLimit(person);
    if (blocked) return send(429, { error: blocked });

    try {
      send(200, await diagnose(getClient(), input));
    } catch (e) {
      const code = errorCode(e);
      console.error(`${code}: ${e.name} ${e.status ?? ""} ${e.message}`);
      send(code === "not_configured" || code === "busy" ? 503 : 502, { error: code });
    }
  });
}

let client;
export function getClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new NoKeyError("GEMINI_API_KEY is missing from .env");
  return (client ??= new GoogleGenAI({ apiKey }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || "127.0.0.1";
  const limits = {
    perPersonHourly: Number(process.env.HOURLY_LIMIT_PER_PERSON) || undefined,
    daily: Number(process.env.DAILY_LIMIT) || undefined,
  };
  createApp(getClient, { limits }).listen(port, host, () =>
    console.log(`Khedut: http://${host}:${port}`),
  );
}
