"use strict";
/* ================================================================
 *  webdav.js – WebDAV-Zugriff auf LernSax (read-only genutzt)
 *
 *  Endpoint https://www.lernsax.de/webdav.php/<bereich>/… ist voll
 *  CORS-offen (ACAO *, erlaubt PROPFIND + Authorization). Der Browser
 *  kann also direkt per BasicAuth (E-Mail/Passwort) zugreifen – ganz
 *  ohne Proxy, auch auf GitHub Pages.
 *
 *  Struktur: /webdav.php/<login>/  →  storage (Dateiablage), ggf.
 *  website, calendar.ics …   (<login> = eigene Adresse oder Gruppe)
 * ================================================================ */
const WEBDAV_ORIGIN = "https://www.lernsax.de";
const WEBDAV_BASE = WEBDAV_ORIGIN + "/webdav.php";

function webdavCreds() {
  const email = (activeAcc && activeAcc.email) || (S && S.creds && S.creds.email) || "";
  const pw = (activeAcc && activeAcc.password) || (S && S.creds && S.creds.password) || "";
  return { email, pw };
}
function webdavAuthHeader() {
  const { email, pw } = webdavCreds();
  if (!email || !pw) return null;
  return "Basic " + btoa(unescape(encodeURIComponent(email + ":" + pw)));
}

const webdav = {
  /** WebDAV ist nur nutzbar, wenn ein Passwort vorliegt (nicht bei reiner Trust-Token-Sitzung). */
  available() { return !!webdavAuthHeader(); },

  /** Basis-URL eines Bereichs: group = Gruppen-Login, sonst persönlicher Bereich. */
  areaUrl(group) {
    const login = group ? (S.resolveGroup(group) || group) : (activeAcc && activeAcc.email);
    return WEBDAV_BASE + "/" + encodeURIComponent(login) + "/";
  },

  /** PROPFIND → Liste der Einträge (ohne den angefragten Ordner selbst). */
  async propfind(url, depth = 1) {
    const auth = webdavAuthHeader();
    if (!auth) throw new Error("Kein Passwort für WebDAV gespeichert");
    const res = await fetch(url, {
      method: "PROPFIND",
      headers: { Authorization: auth, Depth: String(depth), "Content-Type": "application/xml" },
      body: '<?xml version="1.0"?><propfind xmlns="DAV:"><prop><resourcetype/><getcontentlength/><getlastmodified/><getcontenttype/></prop></propfind>'
    });
    if (res.status === 401) throw new Error("WebDAV: Zugangsdaten abgelehnt");
    if (!res.ok) throw new Error("WebDAV " + res.status);
    const xml = new DOMParser().parseFromString(await res.text(), "application/xml");
    const reqPath = decodeURIComponent(new URL(url).pathname).replace(/\/$/, "");
    const ns = (r, n) => r.getElementsByTagNameNS("DAV:", n)[0]?.textContent || "";
    return [...xml.getElementsByTagNameNS("DAV:", "response")].map(r => {
      const href = r.getElementsByTagNameNS("DAV:", "href")[0]?.textContent || "";
      const path = decodeURIComponent(href);
      return {
        href, url: href.startsWith("http") ? href : (WEBDAV_ORIGIN + href),
        path,
        name: path.replace(/\/$/, "").split("/").pop() || "",
        dir: r.getElementsByTagNameNS("DAV:", "collection").length > 0,
        size: +(ns(r, "getcontentlength") || 0),
        mtime: ns(r, "getlastmodified"),
        ctype: ns(r, "getcontenttype")
      };
    }).filter(e => e.path.replace(/\/$/, "") !== reqPath);
  },

  async getText(url) {
    const auth = webdavAuthHeader(); if (!auth) throw new Error("Kein Passwort für WebDAV gespeichert");
    const res = await fetch(url, { headers: { Authorization: auth } });
    if (!res.ok) throw new Error("WebDAV " + res.status);
    return await res.text();
  },
  async getBlob(url) {
    const auth = webdavAuthHeader(); if (!auth) throw new Error("Kein Passwort für WebDAV gespeichert");
    const res = await fetch(url, { headers: { Authorization: auth } });
    if (!res.ok) throw new Error("WebDAV " + res.status);
    return await res.blob();
  }
};
