"use strict";
/* ================================================================
 *  wwsimages.js – server-seitiger Scraper für die LernSax-Fotoalben
 *
 *  Die Fotoalben („images") sind über KEINE Client-API erreichbar
 *  (nicht JSON-RPC, nicht WebDAV), sondern nur über die wws-Web-
 *  oberfläche. Dieses Modul meldet sich server-seitig per Autologin
 *  in der wws-Session an, navigiert in den Klassen-/Gruppenraum,
 *  öffnet das Fotoalbum und liest die eingebettete Bilderliste
 *  (`arr_image_gallery`) aus. Die Bild-Bytes liegen auf
 *  d.lernsax.de (CORS offen) und werden danach vom Client geladen.
 *
 *  Eigenständige Implementierung anhand des dokumentierten Protokoll-
 *  verhaltens; benötigt Node ≥ 18 (globales fetch).
 *
 *  ⚠️ Scraping einer HTML-Oberfläche ist fragil und kann bei
 *     LernSax-Änderungen brechen – Fehler werden daher sprechend
 *     zurückgegeben, damit man gezielt nachbessern kann.
 * ================================================================ */
const WWS = "https://www.lernsax.de/wws/";
const UA = "BubbleSax-Proxy/0.1";
const FETCH_TIMEOUT = 15000;
const MAX_PAGES = 40;

/* ---------- kleine Helfer ---------- */
function decodeEntities(s) {
  return String(s || "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/gi, "'")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d));
}
// wws liefert Latin-1
function decodeLatin1(buf) {
  const a = new Uint8Array(buf); let s = "";
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return s;
}
function mergeCookies(jarStr, res) {
  const jar = new Map();
  for (const p of (jarStr || "").split(/;\s*/)) { const i = p.indexOf("="); if (i > 0) jar.set(p.slice(0, i), p.slice(i + 1)); }
  const h = res.headers;
  const raw = typeof h.getSetCookie === "function" ? h.getSetCookie() : [h.get("set-cookie")].filter(Boolean);
  for (const c of raw) { const first = c.split(";", 1)[0] || ""; const i = first.indexOf("="); if (i > 0) jar.set(first.slice(0, i).trim(), first.slice(i + 1)); }
  return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
}
function norm(s) { return decodeEntities(s).replace(/\s+/g, " ").trim().toLowerCase(); }
async function timedFetch(url, opts) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), FETCH_TIMEOUT);
  try { return await fetch(url, { ...opts, signal: ac.signal }); }
  finally { clearTimeout(t); }
}

/* ---------- wws-Session ---------- */
class Wws {
  constructor(sid, cookies) { this.sid = sid; this.cookies = cookies; this.pages = 0; }
  url(path) { return path.startsWith("http") ? path : WWS + path.replace(/^\/?(wws\/)?/, ""); }
  async get(path) {
    if (++this.pages > MAX_PAGES) throw new Error("wws: zu viele Seitenaufrufe (Abbruch)");
    const res = await timedFetch(this.url(path), { headers: { "user-agent": UA, cookie: this.cookies } });
    this.cookies = mergeCookies(this.cookies, res);
    const html = decodeLatin1(await res.arrayBuffer());
    if (/Session tampered/i.test(html)) throw new Error("wws: Session abgelehnt (Session tampered)");
    return html;
  }
  static async open(autologinUrl) {
    const res = await timedFetch(autologinUrl, { redirect: "manual", headers: { "user-agent": UA } });
    const loc = res.headers.get("location") || "";
    const start = (/#(.+\?sid=[0-9A-Za-z]+.*)$/.exec(loc) || [])[1];
    const sid = start && (/[?&]sid=([0-9]+)/.exec(start) || [])[1];
    if (!start || !sid) throw new Error("wws: Autologin fehlgeschlagen (keine Start-sid im Redirect)");
    const w = new Wws(sid, mergeCookies("", res));
    await w.get(start); // signierte Startseite setzt das Session-Cookie
    return w;
  }
  /** Klassen-/Gruppenraum betreten; liefert die Raum-Seite (HTML). */
  async enterRoom(roomName) {
    const want = norm(roomName);
    for (const page of ["1259.php", "1257.php"]) {
      let html; try { html = await this.get(`${page}?sid=${this.sid}`); } catch (_) { continue; }
      const rowRe = /data-document="([^"]*100013\.php[^"]*)"([\s\S]*?)(?=data-document=|$)/g;
      for (const m of html.matchAll(rowRe)) {
        const nm = (/class="c_fullname[^"]*"[^>]*>([^<]*)</.exec(m[2]) || [])[1];
        if (nm == null || norm(nm) !== want) continue;
        const link = decodeEntities(m[1]);
        const roomHtml = await this.get(link);
        const rsid = (/[?&]sid=([0-9]+)/.exec(link) || [])[1];
        if (rsid) this.sid = rsid;
        return roomHtml;
      }
    }
    throw new Error(`wws: Raum „${roomName}" nicht gefunden (Klassen/Gruppen-Übersicht)`);
  }
}

/* ---------- Fotoalbum parsen ---------- */
// var arr_image_gallery = new Array('thumb','full','name','caption','w','h', …) – Schritt 6
function parseGallery(html) {
  const m = /arr_image_gallery\s*=\s*new Array\(([\s\S]*?)\);/.exec(html);
  if (!m) return [];
  const parts = []; const re = /'((?:[^'\\]|\\.)*)'/g; let x;
  while ((x = re.exec(m[1]))) parts.push(x[1].replace(/\\'/g, "'").replace(/\\\\/g, "\\"));
  const photos = [];
  for (let i = 0; i + 5 < parts.length; i += 6) {
    photos.push({ thumb: parts[i], full: parts[i + 1], name: parts[i + 2] || "Bild", caption: parts[i + 3] || "", width: +parts[i + 4] || 0, height: +parts[i + 5] || 0 });
  }
  return photos;
}
function folderLabel(folderId) {
  const dec = decodeURIComponent(folderId.replace(/\+/g, " "));
  const i = dec.indexOf(","); return (i >= 0 ? dec.slice(i + 1) : dec).trim() || "Fotoalbum";
}
// Alle wws-Seiten-Links (….php?…sid=…) im HTML – auch aus onclick/JS, nicht nur <a href>.
function viewerLinks(html) {
  const out = []; const seen = new Set();
  const re = /([0-9]+\.php\?[^"'<>\\ )]*sid=[0-9A-Za-z][^"'<>\\ )]*)/g;
  let m;
  while ((m = re.exec(html))) {
    const href = decodeEntities(m[1]);
    const fid = (/[?&]folder_id=([^&]+)/.exec(href) || [])[1];
    const key = href.split(/[?&]sid=/)[0] + (fid ? "|f:" + fid : ""); // ohne sid dedupen
    if (seen.has(key)) continue; seen.add(key);
    out.push({ href, albumName: fid ? folderLabel(fid) : "", hasFolder: !!fid });
  }
  return out;
}

// Menüpunkt mit bestimmtem Text finden (durchsucht <a>…</a> auf Linktext).
function findMenuLink(html, labelRe) {
  const re = /<a[^>]+href="([0-9]+\.php\?[^"]*sid=[0-9A-Za-z][^"]*)"[^>]*>([\s\S]*?)<\/a>/gi; let m;
  while ((m = re.exec(html))) {
    const text = norm(m[2].replace(/<[^>]+>/g, " "));
    if (labelRe.test(text)) return decodeEntities(m[1]);
  }
  return null;
}

/* ---------- öffentliche Funktion ---------- */
async function fetchAlbums({ autologinUrl, roomName, debug }) {
  if (!/^https:\/\/www\.lernsax\.de\//.test(autologinUrl || "")) throw new Error("Ungültige Autologin-URL");
  if (!roomName) throw new Error("Kein Raumname (Klassenname) übergeben");

  const pageId = h => (/^\/?(?:wws\/)?([0-9]+)\.php/.exec(h) || [])[1] || h;
  const trace = [];
  const w = await Wws.open(autologinUrl);
  const roomHtml = await w.enterRoom(roomName);
  if (debug) trace.push({ step: "room", title: (/<title>([\s\S]*?)<\/title>/i.exec(roomHtml) || [])[1] || "" });

  // Fotoalbum-Menüpunkt im Raum finden (nach Linktext)
  const fotoHref = findMenuLink(roomHtml, /fotoalbum|bildergalerie|fotogalerie/);
  if (debug) trace.push({ step: "foto-link", href: fotoHref });
  if (!fotoHref) {
    if (debug) return { albums: [], debug: { roomName, note: "Fotoalbum-Menüpunkt nicht gefunden", trace } };
    throw new Error('wws: „Fotoalbum" im Raum-Menü nicht gefunden');
  }

  const albums = []; const seenPages = new Set(); const seenAlbums = new Set();
  function addAlbum(name, photos) {
    if (!photos.length) return;
    const key = (name || "") + "#" + photos.length + "#" + (photos[0] && photos[0].full);
    if (seenAlbums.has(key)) return; seenAlbums.add(key);
    albums.push({ name: name || ("Fotoalbum " + (albums.length + 1)), photos });
  }
  // Dedup-Schlüssel: Seiten-ID + folder_id bzw. path (sid und &s=N ignorieren,
  // damit die vielen „zu Bild N springen"-Varianten eines Albums kollabieren).
  const linkKey = h => {
    const fid = (/[?&]folder_id=([^&]+)/.exec(h) || [])[1];
    const path = (/[?&]path=([^&]+)/.exec(h) || [])[1];
    return pageId(h) + "|" + (fid ? "f:" + fid : path ? "p:" + path : "x");
  };
  async function crawl(href, nameHint, depth) {
    const k = linkKey(href);
    if (seenPages.has(k) || seenPages.size > MAX_PAGES) return; seenPages.add(k);
    let html; try { html = await w.get(href); } catch (e) { if (debug) trace.push({ step: "get", href, error: e.message }); return; }
    const photos = parseGallery(html);
    addAlbum(nameHint, photos);
    // Nur Album-Viewer (folder_id) und Themen/Ordner-Navigation (path) verfolgen.
    const follow = viewerLinks(html).filter(l => /[?&](folder_id|path)=/.test(l.href));
    if (debug) trace.push({ step: "get", href, gallery: photos.length, hasArray: /arr_image_gallery/.test(html), follow: follow.map(l => l.href).slice(0, 20) });
    if (depth <= 0) return;
    for (const l of follow) await crawl(l.href, l.albumName || nameHint, depth - 1);
  }
  await crawl(fotoHref, "", 3);

  albums.sort((a, b) => b.photos.length - a.photos.length);
  if (debug) return { albums, debug: { roomName, fotoHref, pages: seenPages.size, trace } };
  if (!albums.length) throw new Error("wws: keine Bilder im Fotoalbum gefunden (Seitenaufbau evtl. geändert)");
  return { albums };
}

module.exports = { fetchAlbums };
