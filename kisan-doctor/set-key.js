// Asks for the Gemini key, checks it with Google, then saves it in .env.
import { createInterface } from "node:readline/promises";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { GoogleGenAI } from "@google/genai";

const file = new URL("./.env", import.meta.url);
const rl = createInterface({ input: process.stdin, output: process.stdout });
const key = (await rl.question("Paste your Gemini API key here and press Enter: "))
  .replace(/^\s*GEMINI_API_KEY\s*=/, "")
  .replace(/["'\s]/g, "");
rl.close();

if (!key) {
  console.log("Nothing was pasted, so nothing was saved. Run the command again.");
  process.exit(1);
}
try {
  await new GoogleGenAI({ apiKey: key }).models.get({ model: process.env.GEMINI_MODEL || "gemini-helium" });
} catch (e) {
  console.log(
    [400, 401, 403].includes(e.status)
      ? "Google did not accept this key, so it was not saved. Copy the whole key from https://aistudio.google.com and try again."
      : `Could not check the key with Google, so it was not saved: ${e.message}`,
  );
  process.exit(1);
}
const line = `GEMINI_API_KEY=${key}`;
const old = existsSync(file) ? readFileSync(file, "utf8") : "";
writeFileSync(file, /^GEMINI_API_KEY=.*$/m.test(old) ? old.replace(/^GEMINI_API_KEY=.*$/m, () => line) : `${line}\n${old}`);
console.log("Google accepted the key and it is saved. You can check a crop photo now.");
