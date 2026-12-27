// Puts the app on a temporary internet address so a phone can open it.
// Runs in the background; http://127.0.0.1:3001 on this computer shows the QR code and a Stop button.
// The phone link contains a secret code; without it the app does not answer.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { createApp, getClient } from "./server.js";

const PORT = 3001;
const PAGE = `http://127.0.0.1:${PORT}`;
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const tool = here("./tools/cloudflared.exe");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isRunning = () => fetch(`${PAGE}/status`).then((r) => r.ok, () => false);

if (process.argv.includes("--run")) run();
else await launch();

async function launch() {
  if (!existsSync(tool)) {
    console.log("tools\\cloudflared.exe is missing. Download cloudflared-windows-amd64.exe from");
    console.log("https://github.com/cloudflare/cloudflared/releases and save it there with that name.");
    process.exit(1);
  }
  if (!(await isRunning())) {
    // Detached, so closing the starter window does not take the app offline.
    spawn(process.execPath, ["--env-file-if-exists=.env", here("./phone.js"), "--run"], {
      cwd: here("."), detached: true, windowsHide: true, stdio: "ignore",
    }).unref();
    for (let i = 0; i < 40 && !(await isRunning()); i++) await wait(250);
    if (!(await isRunning())) {
      console.log("Khedut could not start. Port 3001 may be in use by another program.");
      process.exit(1);
    }
  }
  spawn("explorer", [PAGE], { detached: true, stdio: "ignore" }).unref();
  console.log(`The QR code is at ${PAGE}`);
}

function run() {
  const code = randomBytes(16).toString("hex");
  let status = { online: false };
  let tunnel;

  const app = createApp(getClient, { code }).listen(0, "127.0.0.1", connect);

  function connect() {
    let address;
    tunnel = spawn(tool, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${app.address().port}`], {
      windowsHide: true, stdio: ["ignore", "ignore", "pipe"],
    });
    createInterface({ input: tunnel.stderr }).on("line", async (line) => {
      address ??= line.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0];
      // Show the link only once the tunnel is really connected.
      if (address && !status.online && /Registered tunnel connection/.test(line)) {
        const link = `${address}/?code=${code}`;
        status = { online: true, link, qr: await QRCode.toDataURL(link, { width: 640, margin: 4 }) };
      }
    });
    tunnel.on("error", () => {});
    tunnel.on("close", async () => {
      status = { online: false };
      await wait(5000);
      connect(); // a new connection gets a new address, which the page then shows
    });
  }

  function stop() {
    tunnel?.removeAllListeners("close");
    tunnel?.kill();
    process.exit();
  }

  createServer(async (req, res) => {
    const send = (type, body) => { res.writeHead(200, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
    // Only this computer's own page may read the link or stop the app.
    if (req.headers.host !== `127.0.0.1:${PORT}`) return res.writeHead(403).end();
    if (req.method === "GET" && req.url === "/") return send("text/html; charset=utf-8", await readFile(here("./phone.html")));
    if (req.method === "GET" && req.url === "/status") return send("application/json", JSON.stringify(status));
    if (req.method === "POST" && req.url === "/stop" && req.headers["x-khedut"]) {
      res.end("ok", () => setTimeout(stop, 200));
      return;
    }
    res.writeHead(404).end();
  }).on("error", stop).listen(PORT, "127.0.0.1");

  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stop);
}
