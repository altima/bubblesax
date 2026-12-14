#!/usr/bin/env node
"use strict";
/* ================================================================
 *  Einfacher Entwicklungs-Webserver (ohne Abhängigkeiten).
 *
 *  Bindet standardmäßig an 0.0.0.0:8000, damit die Seite auch über
 *  das Tailscale-Netz (oder LAN) von anderen Geräten – z. B. dem
 *  Smartphone – erreichbar ist.
 *
 *  Start:   node server.js            → http://0.0.0.0:8000
 *           PORT=3000 node server.js  → anderer Port
 *           node server.js 8080       → Port als Argument
 *
 *  Nur für die Entwicklung gedacht. Für Produktion die statischen
 *  Dateien bei einem Hoster / GitHub Pages ablegen.
 * ================================================================ */
const http = require("http");
const fs = require("fs");
const path = require("path");
const wwsimages = require("./wwsimages");

const ROOT = __dirname;
const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.argv[2] || process.env.PORT || 8000);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".map": "application/json",
};

/* ---------- JSON-Body lesen (klein begrenzt) ---------- */
function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = ""; let size = 0;
    req.on("data", chunk => {
      size += chunk.length;
      if (size > 64 * 1024) { reject(new Error("Body zu groß")); req.destroy(); return; }
      body += chunk;
    });
    req.on("end", () => { try { resolve(body ? JSON.parse(body) : {}); } catch (e) { reject(new Error("Ungültiges JSON")); } });
    req.on("error", reject);
  });
}

/* ---------- API: Fotoalben-Proxy ---------- */
async function handleApi(req, res, urlPath) {
  const sendJson = (code, obj) => {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(obj));
  };
  if (urlPath === "/api/version") {
    return sendJson(200, { app: "BubbleSax", build: "images-debug-1", images: true, images_debug: true });
  }
  if (urlPath === "/api/images" && req.method === "POST") {
    try {
      const { autologinUrl, roomName, debug } = await readJson(req);
      const data = await wwsimages.fetchAlbums({ autologinUrl, roomName, debug });
      return sendJson(200, data);
    } catch (e) {
      return sendJson(502, { error: e.message || String(e) });
    }
  }
  sendJson(404, { error: "Unbekannter API-Endpunkt" });
}

const server = http.createServer((req, res) => {
  try {
    let urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    if (urlPath.startsWith("/api/")) return void handleApi(req, res, urlPath);
    if (urlPath === "/") urlPath = "/index.html";

    // Pfad sicher innerhalb des Projektordners auflösen (kein ../-Ausbruch)
    const resolved = path.normalize(path.join(ROOT, urlPath));
    if (!resolved.startsWith(ROOT)) { res.writeHead(403); return res.end("Forbidden"); }

    fs.stat(resolved, (err, stat) => {
      let file = resolved;
      if (!err && stat.isDirectory()) file = path.join(resolved, "index.html");
      fs.readFile(file, (e, data) => {
        if (e) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          return res.end("404 – nicht gefunden: " + urlPath);
        }
        const ext = path.extname(file).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME[ext] || "application/octet-stream",
          // Beim Entwickeln nichts cachen, damit Änderungen sofort sichtbar sind.
          "Cache-Control": "no-cache, no-store, must-revalidate",
        });
        res.end(data);
      });
    });
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("500 – Serverfehler: " + err.message);
  }
});

server.listen(PORT, HOST, () => {
  const nets = require("os").networkInterfaces();
  const addrs = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) addrs.push(net.address);
    }
  }
  console.log(`\n  BubbleSax – Entwicklungsserver`);
  console.log(`  ────────────────────────────────`);
  console.log(`  lokal:    http://localhost:${PORT}`);
  for (const a of addrs) console.log(`  Netzwerk: http://${a}:${PORT}   (z. B. für Tailscale / Smartphone)`);
  console.log(`\n  Beenden mit Strg+C\n`);
});
