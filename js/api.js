"use strict";
/* ================================================================
 *  api.js – JSON-RPC-Transport + Session + API-Methoden
 *
 *  Protokoll (verifiziert gegen die Live-API / offizielle Doku unter
 *  https://www.lernsax.de/wws/api.php):
 *   - Endpoint akzeptiert ein JSON-Array (Batch) von Aufrufen.
 *   - CORS ist offen (Access-Control-Allow-Origin: *) → direkter
 *     Browser-Zugriff ohne Proxy möglich.
 *   - Login:  [ login, get_information ]  → session_id aus get_information.
 *   - Jeder Folgeaufruf: [ set_session, (set_focus), methode… ].
 * ================================================================ */
const ENDPOINT = "https://www.lernsax.de/jsonrpc.php";
const APP_ID = "bubblesax";
const SESSION_EXPIRED = [/session.*expired/i, /not.*logged.*in/i, /invalid.*session/i, /^fatal$/i, /session tampered/i, /^107$/, /^103$/];

class AuthError extends Error {}
class ApiError extends Error { constructor(m, method, raw) { super(m); this.method = method; this.raw = raw; } }

const hex = bytes => Array.from(bytes).map(b => b.toString(16).padStart(2, "0")).join("");
async function sha256Hex(s) { return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))); }

async function rawBatch(calls) {
  const payload = calls.map((c, i) => ({ jsonrpc: "2.0", id: i + 1, method: c.method, params: c.params || {} }));
  let res;
  try {
    res = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  } catch (e) { throw new ApiError("Netzwerkfehler – LernSax nicht erreichbar. (" + e.message + ")", "transport"); }
  if (!res.ok) throw new ApiError("HTTP " + res.status + " " + res.statusText, "transport");
  const body = await res.json();
  return Array.isArray(body) ? body : [body];
}

/** Führt einen Batch aus und gibt die (bereinigten) result-Daten je Aufruf zurück. */
async function batchOk(calls) {
  const responses = await rawBatch(calls);
  const lookup = new Map(); let bare = null;
  for (const e of responses) { if (e.id == null) bare = e; else lookup.set(e.id, e); }
  return calls.map((call, idx) => {
    const entry = lookup.get(idx + 1) || bare;
    if (!entry) throw new ApiError("Keine Antwort für " + call.method, call.method);
    if (entry.error) {
      const msg = entry.error.message || "";
      if (SESSION_EXPIRED.some(re => re.test(msg))) throw new AuthError(msg);
      throw new ApiError(msg, call.method, entry);
    }
    const r = entry.result || {};
    if (typeof r.return === "string" && r.return !== "OK") {
      const errno = String(r.errno || "");
      if (SESSION_EXPIRED.some(re => re.test(r.return) || re.test(errno))) throw new AuthError(r.error || r.return);
      throw new ApiError(r.error || r.return, call.method, entry);
    }
    const { method, return: _r, debug, ...data } = r;
    return data;
  });
}

const LOGIN_FAIL = {
  "107": "Zugangsdaten falsch.", "108": "Login/Passwort falsch.",
  "100303": "Zwei-Faktor-Anmeldung ist für dieses Konto erforderlich, aber nicht eingerichtet.",
  "100304": "__TOTP__", "100307": "2FA nicht aktiviert.", "100308": "2FA-Prüfung läuft noch – gleich erneut versuchen.",
  "100309": "2FA-Code falsch.", "100310": "2FA-Code bereits benutzt.", "100311": "Passwort-Anmeldung ist deaktiviert."
};

class Session {
  constructor(creds) { // {email,password,totp?,trustToken?,sid?,lastActivity?}
    this.creds = { ...creds };
    this.sid = creds.sid || null;
    this.lastActivity = creds.lastActivity || 0;
    this.user = null; this.groups = [];
    this.reloadIdle = 220; this._loginP = null;
  }
  get loggedIn() { return !!this.sid; }

  async ensure() {
    if (!this.sid) { await this.login(); return; }
    if ((Date.now() - this.lastActivity) / 1000 > this.reloadIdle) {
      try { await this._reload(); } catch (e) { this.sid = null; await this.login(); }
    }
  }
  async login() {
    if (this._loginP) return this._loginP;
    this._loginP = this._doLogin().finally(() => this._loginP = null);
    return this._loginP;
  }
  async _doLogin() {
    const { email, password, totp, trustToken } = this.creds;
    const params = { login: email, get_miniature: false, application: APP_ID };
    if (trustToken) {
      const [n] = await batchOk([{ method: "get_nonce", params: {} }]);
      const nonce = n.nonce || {};
      if (!nonce.id || !nonce.key) throw new ApiError("Kein Nonce erhalten", "get_nonce");
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      Object.assign(params, { algorithm: "sha256", nonce_id: nonce.id, salt, hash: await sha256Hex(nonce.key + salt + trustToken) });
    } else {
      Object.assign(params, { password, totp_supported: true });
      if (totp) params.totp_code = totp;
    }
    const registerTrust = !trustToken && !!totp;
    const calls = [{ method: "login", params }];
    if (registerTrust) {
      calls.push({ method: "set_focus", params: { object: "trusts" } },
        { method: "register_master", params: { remote_application: APP_ID, remote_title: "BubbleSax", unregister_on_password_change: true } });
    }
    calls.push({ method: "get_information", params: {} });

    let results;
    try { results = await batchOk(calls); }
    catch (e) {
      if (e instanceof ApiError && e.raw && e.raw.result) {
        const errno = String(e.raw.result.errno || "");
        const f = LOGIN_FAIL[errno];
        if (f === "__TOTP__") { const err = new ApiError("2FA erforderlich", "login"); err.totpRequired = true; throw err; }
        if (f) throw new ApiError(f, "login");
      }
      if (e instanceof AuthError) throw new ApiError("Zugangsdaten falsch.", "login");
      throw e;
    }
    const loginRet = results[0], infoRet = results[results.length - 1];
    if (registerTrust) {
      const t = results[2] || {};
      const token = (t.trust && (t.trust.token || t.trust.key)) || t.token || t.key;
      if (token) { this.creds.trustToken = token; this.creds.totp = undefined; }
    }
    const sid = infoRet.session_id;
    if (!sid) throw new ApiError("Keine session_id erhalten", "login");
    this.sid = sid;
    this.user = loginRet.user || null;
    this.groups = Array.isArray(loginRet.member) ? loginRet.member : [];
    this.lastActivity = Date.now();
  }
  async _reload() {
    await batchOk([{ method: "set_session", params: { session_id: this.sid } }, { method: "reload", params: {} }]);
    this.lastActivity = Date.now();
    try {
      const [info] = await batchOk([{ method: "set_session", params: { session_id: this.sid } }, { method: "get_information", params: {} }]);
      if (info && info.user) this.user = info.user;
    } catch (_) {}
  }
  async run(calls, focus) {
    await this.ensure();
    try { return await this._runOnce(calls, focus); }
    catch (e) { if (e instanceof AuthError) { this.sid = null; await this.login(); return this._runOnce(calls, focus); } throw e; }
  }
  async _runOnce(calls, focus) {
    const prefix = [{ method: "set_session", params: { session_id: this.sid } }];
    if (focus) {
      const p = { object: focus.object };
      if (focus.login) p.login = focus.login;
      if (focus.context) Object.assign(p, focus.context);
      prefix.push({ method: "set_focus", params: p });
    }
    const results = await batchOk([...prefix, ...calls]);
    this.lastActivity = Date.now();
    return results.slice(prefix.length);
  }
  async call(method, params = {}, focus) { const [r] = await this.run([{ method, params }], focus); return r || {}; }
  async logout() {
    if (!this.sid) return;
    try { await batchOk([{ method: "set_session", params: { session_id: this.sid } }, { method: "logout", params: {} }]); } catch (_) {}
    this.sid = null;
  }
  resolveGroup(id) {
    if (!id) return undefined;
    if (id.includes("@")) return id;
    const low = id.toLowerCase();
    const g = this.groups.find(x => (x.name_hr || "").toLowerCase() === low) || this.groups.find(x => (x.name_hr || "").toLowerCase().includes(low));
    return g ? g.login : undefined;
  }
}

/* ---------- High-level API namespaces ---------- */
const api = {
  mail: {
    focus: { object: "mailbox" },
    folders: async s => (await s.call("get_folders", {}, api.mail.focus)).folders || [],
    messages: async (s, folder_id, extra = {}) => (await s.call("get_messages", { folder_id, ...extra }, api.mail.focus)).messages || [],
    read: async (s, folder_id, message_id) => { const r = await s.call("read_message", { folder_id, message_id }, api.mail.focus); return r.message || r; },
    state: async s => await s.call("get_state", {}, api.mail.focus),
    send: async (s, p) => await s.call("send_mail", p, api.mail.focus),
    attachUrl: async (s, p) => { const r = await s.call("export_session_file", p, api.mail.focus); return r.file || r; },
  },
  // Temporäre Session-Dateien (u. a. für Mail-Anhänge → import_session_files)
  session: {
    addFile: async (s, name, dataB64) => {
      const r = await s.call("add_file", { name, data: dataB64 }, { object: "session_files" });
      const id = r.id || (r.file && r.file.id) || (r.return && r.return !== "OK" ? r.return : null);
      if (!id) throw new Error("Upload: keine Datei-ID erhalten");
      return id;
    },
  },
  msg: {
    focus: { object: "messenger" },
    history: async (s, start_id) => (await s.call("get_history", start_id === undefined ? {} : { start_id }, api.msg.focus)).messages || [],
    unread: async s => (await s.call("read_quick_messages", {}, api.msg.focus)).messages || [],
    send: async (s, login, text) => await s.call("send_quick_message", { login, text }, api.msg.focus),
    users: async s => (await s.call("get_users", { only_online: false }, api.msg.focus)).users || [],
  },
  files: {
    focus: (s, group) => { const login = group ? s.resolveGroup(group) : undefined; return login ? { object: "files", login } : { object: "files" }; },
    list: async (s, group) => (await s.call("get_entries", {}, api.files.focus(s, group))).entries || [],
    get: async (s, group, id) => { const r = await s.call("get_file", { id }, api.files.focus(s, group)); return r.file || r; },
    downloadUrl: async (s, group, id) => { const r = await s.call("get_file_download_url", { id }, api.files.focus(s, group)); const f = r.file || {}; return f.download_url || f.url || r.download_url || r.url || ""; },
    previewUrl: async (s, group, id) => { const r = await s.call("get_preview_download_url", { id }, api.files.focus(s, group)); const f = r.file || {}; return f.download_url || f.url || r.download_url || r.url || ""; },
  },
  tasks: {
    focus: { object: "tasks" },
    list: async s => { const r = await s.call("get_entries", {}, api.tasks.focus); return r.entries || r.tasks || []; },
  },
  notes: {
    focus: { object: "notes" },
    list: async s => { const r = await s.call("get_entries", {}, api.notes.focus); return r.entries || r.notes || []; },
  },
  wws: {
    // Einmal-Login-URL für die wws-Weboberfläche (ohne Passwort). Nur für den
    // optionalen Fotoalben-Proxy nötig; aus dem Browser nicht direkt nutzbar.
    autologinUrl: async s => { const r = await s.call("get_url_for_autologin", {}, { object: "trusts" }); return r.url || ""; },
  }
};
