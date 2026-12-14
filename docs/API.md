# LernSax-API – Notizen & Anleitung

Zusammenfassung dessen, was BubbleSax über die LernSax-Schnittstelle nutzt. Grundlage:
die offizielle, aber nur eingeloggt erreichbare Doku unter
`https://www.lernsax.de/wws/api.php`, das Projekt
[`okok7711/lernsax`](https://github.com/okok7711/lernsax), das Web-Projekt
[`PalmarHealer/opensax`](https://github.com/PalmarHealer/opensax) sowie eigene Live-Tests.

> ⚠️ Inoffiziell. Kann sich jederzeit ändern. Reverse-engineered, keine Garantie.

---

## 1. Endpunkt & Transport

- **URL:** `POST https://www.lernsax.de/jsonrpc.php`
- **Body:** ein JSON-**Array** (Batch) von Aufrufen, jeder:
  ```json
  { "jsonrpc": "2.0", "id": <n>, "method": "<name>", "params": { ... } }
  ```
- **Header:** `Content-Type: application/json`. (`User-Agent` setzt der Browser selbst;
  benutzerdefinierte Werte sind im Browser nicht erlaubt, werden aber auch nicht gebraucht.)
- **Antwort:** Array in Eingabereihenfolge; jeder Eintrag hat `result` mit
  `{ return, errno, error, ... }` **oder** ein `error`-Objekt.

### CORS (wichtig für reinen Client-Betrieb)

| Host | `Access-Control-Allow-Origin` | Folge |
|---|---|---|
| `www.lernsax.de/jsonrpc.php` | `*` | ✅ direkt aus dem Browser aufrufbar, **kein Proxy nötig** |
| `www.lernsax.de/wws/*.php` | *(keiner)* + Cookie-Pflicht | ❌ cross-origin nicht lesbar |
| `d.lernsax.de/d.php/*` | `*` | ✅ Bild-/Dateibytes cross-origin ladbar (Anzeige **und** ZIP) |

---

## 2. Fehler- & Session-Logik

Ein Aufruf gilt als Fehler, wenn `result.return` gesetzt und **nicht** `"OK"` ist
(manche Methoden wie `get_information` liefern gar kein `return` → gilt als OK).
Relevante `errno`:

- `107` Access denied · `108` Bad login
- `100304` TOTP erforderlich · `100309/100310` TOTP falsch/benutzt · `100311` Passwort-Login deaktiviert

Als „Sitzung abgelaufen" werden u. a. gewertet: `session expired`, `not logged in`,
`invalid session`, blankes `FATAL`, `Session tampered`, sowie `errno 107/103` bei
Folgeaufrufen → dann automatisch neu anmelden.

---

## 3. Login

Ein Batch aus `login` **und** `get_information`:

```json
[
  { "jsonrpc":"2.0","id":1,"method":"login",
    "params":{ "login":"<email>", "password":"<pw>", "get_miniature":false, "application":"bubblesax", "totp_supported":true } },
  { "jsonrpc":"2.0","id":2,"method":"get_information","params":{} }
]
```

- **`session_id`** kommt aus der **`get_information`**-Antwort (nicht aus `login`).
- **`login.result.user`** = eigenes Profil (u. a. `fullname`, `name_hr`, `effective_rights`).
- **`login.result.member`** = **Liste der Klassen/Gruppen/Institutionen** (je mit
  `login`, `name_hr`, `type`, `*_rights`). ⇒ Nur hier erhält man die Mitgliedschaften;
  `get_information` enthält sie **nicht**. (Wichtig: bei fortgesetzter Sitzung muss man
  diese Liste zwischenspeichern, siehe unten.)

### 2-Faktor (TOTP) & Trust-Token

- Mit `totp_code` im `login` einloggen. Ein Login mit Code kann im selben Batch per
  `set_focus {object:"trusts"}` → `register_master {remote_application, remote_title, unregister_on_password_change:true}`
  ein **Trust-Token** registrieren.
- Spätere Anmeldung **ohne** Code: `get_nonce` → `nonce {id,key}`, dann
  `hash = sha256(nonce.key + salt + token)`, Login mit
  `{ algorithm:"sha256", nonce_id, salt, hash }` statt Passwort.

---

## 4. Sitzung fortsetzen

Jeder Folge-Batch beginnt mit `set_session`, optional gefolgt von `set_focus`:

```json
[
  { "method":"set_session","params":{ "session_id":"<sid>" } },
  { "method":"set_focus","params":{ "object":"mailbox" } },
  { "method":"get_folders","params":{} }
]
```

- Nach Leerlauf: `set_session` → `reload`. Schlägt das fehl → komplett neu `login`.
- ⚠️ `reload`/`set_session` liefern **keine** `member`-Liste → Gruppen aus dem letzten
  echten `login` zwischenspeichern (macht BubbleSax im Konto-Speicher).

---

## 5. `set_focus` – gültige Objekte

Vollständige Liste aus der offiziellen Doku:

```
administration, mailbox, messenger, members, addresses, calendar, tasks, notes,
board, board_teacher, board_pupil, forum, licenses, files, member,
resource_management, repository, external, session_files, profile, messages,
wiki, settings, proxy, trusts, courselets, abuse
```

`set_focus {object, login?}` – `login` = Gruppen-/Klassen-E-Mail (leer = persönlicher Bereich).
Ungültiges Objekt → Fehler „Value of parameter object out of range".

---

## 6. Genutzte Methoden

### Mail (`object:"mailbox"`)
| Methode | Zweck |
|---|---|
| `get_folders` | Ordner `{id,name,is_inbox,is_sent,unread,total,…}` |
| `get_messages {folder_id, limit?, offset?}` | Nachrichtenliste (Envelopes mit `from/to[].{addr,name}`, `date`, `is_unread`, `has_attachments`) |
| `read_message {folder_id, message_id}` | voller Inhalt `{body_plain, body_html, files[]}` |
| `export_session_file {folder_id, message_id, file_id}` | Anhang → temporäre `download_url` |
| `get_unread_messages`, `send_mail`, `save_draft`, `set_message`, `move_message`, `delete_message` | … |

### Dateien (`object:"files"`, optional `login`)
| Methode | Zweck |
|---|---|
| `get_entries` | **flache** Liste aller Einträge mit `parent_id`-Bezug |
| `get_file {id}` | Datei inkl. Inhalt (`data`, `data_encoding:"base64"`) |
| `get_file_download_url {id}` | temporäre `d.lernsax.de`-Download-URL |
| `get_preview_download_url {id}` | temporäre **Vorschaubild**-URL (für Thumbnails) |

**Eintrag-Form (live bestätigt):**
```json
{ "id":"/2/12", "parent_id":"/2", "name":"1. Elternabend.pdf", "type":"file",
  "size":1390460, "created":{"date":…,"user":{…}}, "modified":{…}, "preview":1 }
```
- IDs sind Pfade (`/`, `/2`, `/2/12`); Wurzel ist `/`. Ordner haben `type:"folder"`
  mit `aggregation`. Kein echtes Versionierungs-API: gleiche `(parent_id,name)` = Versionen.

### Messenger (`object:"messenger"`) – in BubbleSax aktuell ausgeblendet
`get_history {start_id?}`, `read_quick_messages`, `send_quick_message {login,text}`, `get_users`.

### Weitere Objekte (noch nicht genutzt)
`board`/`board_pupil` (get/add/set/delete_entry), `calendar`, `tasks`, `notes`,
`forum`, `wiki` (`get_page`), `addresses`, `resource_management`, `courselets`,
`repository` (Mediathek, `get_entries/get_entry`).

---

## 7. Fotoalben / „images" – der Knackpunkt

**Die Klassen-Fotoalben haben KEIN JSON-RPC-Objekt.** Lückenlos live geprüft:

- `set_focus` mit ~30 Namen (gallery, galleries, images, album(s), photo(s), media,
  mediathek, fotoalbum, slideshow, showcase, …) → **ausnahmslos „out of range"**, obwohl
  die Klasse die Rechte `images_admin/images_write` hat.
- `set_focus {object:"files"}` + `get_file_download_url {id:"/1/19"}` (eine bekannte
  Album-Datei) → **`errno 184 "File not found"`**. Der Galerie-Root `/1` liegt also **nicht**
  im `files`-Baum (die Dateiablage ist `/2`).
- `set_focus {object:"repository"}` (Mediathek) → „Access denied" für dieses Konto.
- **WebDAV** `storage/` **und** `website/` (Präsentieren) → keine Alben (siehe 7a).

Das Fotoalbum ist also ein reines **`wws`-Webwerkzeug** (Feature-Klasse `function_images`).
Die Viewer-Seite (`…/wws/<id>.php`) bettet die komplette Bilderliste als JS-Array ein:

```js
var arr_image_gallery = new Array(
  '<thumb-url>', '<full-url>', '<name>', '<caption>', '<breite>', '<höhe>',   // Bild 1
  '<thumb-url>', '<full-url>', '<name>', '<caption>', '<breite>', '<höhe>',   // Bild 2
  …);                                                                          // Schritt 6
```

- Bild-URLs auf `d.lernsax.de`: `…/d.php/2/1/…` = 48px-Thumbnail, `…/d.php/2/2/…` = Vollbild.
  Form: `/d.php/2/<size>/0.<raum-pawn-id>.<hash>.<b64pfad>./NAME.jpeg`. Der `<b64pfad>` ist
  base64url, z. B. `LzEvMTk.` → `/1/19` (Ordner `/1`, Datei `19`). Jede Größe hat eine
  eigene Signatur (`<hash>`) – die URLs lassen sich **nicht** selbst erzeugen, nur aus dem
  HTML lesen.
- Alben = Ordner (`folder_id=/1,Nicht zugeordnet`), umschaltbar über „Themen".

**Konsequenz für einen reinen Client (GitHub Pages):**
- Die **Bild-Bytes** von `d.lernsax.de` sind cross-origin ladbar (CORS `*`) → Anzeige & ZIP
  gehen client-seitig (direktes `<img src>`, kein Auth nötig).
- Die **Liste** der Bilder steckt nur im `wws`-HTML (Cookie-Session, kein CORS) → **nicht**
  direkt aus dem Browser abrufbar.

**Lösung in BubbleSax – `wws`-Proxy (implementiert, siehe `wwsimages.js`):**
Der mitgelieferte Server bietet `POST /api/images` mit `{ autologinUrl, roomName }`:
1. Client holt per `get_url_for_autologin` (Objekt `trusts`) eine Einmal-Login-URL (ohne
   Passwort) und schickt sie an den Proxy.
2. Proxy folgt ihr (Redirect → Fragment `…#100001.php?sid=<digits>…`, Start-sid + Cookies),
   lädt die signierte Startseite (setzt `wwsc`), betritt über `1259.php`/`1257.php` →
   `100013.php` den Klassenraum, öffnet dort „Fotoalbum" und parst `arr_image_gallery`.
3. Antwort: `{ albums:[{ name, photos:[{ full, thumb, name, width, height }] }] }`.
   Der Client zeigt die `d.lernsax.de`-Bilder direkt an und packt ZIPs daraus.

- Läuft **self-hosted/Docker/Tailscale**. Auf **bare GitHub Pages** gibt es `/api/images`
  nicht → der Client fällt automatisch auf die **Dateiablage-Galerie** zurück.
- ⚠️ HTML-Scraping ist fragil (sid-Signaturen, Latin-1, Menüaufbau) und kann bei
  LernSax-Änderungen brechen; Fehler kommen als `{ error }` zurück.

> Endstand der Prüfung: JSON-RPC ❌ (Fokus + `files`/`/1`), WebDAV ❌ → echte Alben nur
> über den `wws`-Proxy. (Ein `repository`/Mediathek-Zugang mit mehr Rechten wurde nicht
> gefunden.)

---

## 7a. WebDAV – der client-taugliche Weg für Dateien & Kalender

Neben JSON-RPC gibt es einen **WebDAV**-Endpunkt. Live geprüft:

- **URL:** `https://www.lernsax.de/webdav.php/` · **Auth:** `Basic` (E-Mail + Passwort) · **read-only** genutzt.
- **CORS voll offen** (für den Browser direkt nutzbar, **kein Proxy**, GitHub-Pages-tauglich):
  ```
  Access-Control-Allow-Origin: *
  Access-Control-Allow-Methods: OPTIONS,GET,HEAD,POST,DELETE,PROPFIND,PROPPATCH,COPY,MOVE,LOCK,UNLOCK,MKCOL,PUT
  Access-Control-Allow-Headers: Depth,Destination,Overwrite,User-Agent,Authorization,Content-Type
  DAV: 1
  ```
  (`PROPFIND`/`Depth`/`Authorization` sind erlaubt → `fetch` mit Methode `PROPFIND` geht cross-origin.)

**Struktur (live):** `PROPFIND /webdav.php/` (Depth 1) listet pro Mitgliedschaft einen Ordner:

```
/webdav.php/                                   (Wurzel)
/webdav.php/<eigene-adresse>/   → storage/ (Dateiablage), calendar.ics
/webdav.php/<klassen-login>/    → storage/ (Dateiablage), website/, calendar.ics
      storage/Allgemein/…, storage/Deutsch/…      (= die Dateiablage-Ordner)
```

- **Dateien:** vollständig unter `…/<login>/storage/…` – Download per `GET` (mit BasicAuth).
  ⚠️ `<img src>` kann **keinen** Authorization-Header senden → Bilder als `fetch`-Blob
  laden und per `URL.createObjectURL` anzeigen.
- **Kalender:** `…/<login>/calendar.ics` – wird in BubbleSax client-seitig geparst (nur
  `VEVENT`, ohne RRULE-Expansion) und je Bereich zusammengeführt. ✅ **in Betrieb.**
- **Fotoalben:** ❌ **nicht im WebDAV enthalten** (nur `storage`/`website`/`calendar.ics`).
  Damit ist auch über WebDAV kein Zugriff auf die „images"-Alben möglich.

> Hinweis: WebDAV braucht das **Passwort** (nicht nur die Session). BubbleSax nutzt es nur,
> wenn eins vorliegt; sonst zeigt die Kalender-/(spätere WebDAV-)Ansicht einen Hinweis.

---

## 8. Referenzen

- Offizielle Doku (eingeloggt): `https://www.lernsax.de/wws/api.php`
- `okok7711/lernsax` – JSON-RPC-Wrapper (Python)
- `PalmarHealer/opensax` – Web-Client inkl. `wws`-Navigation (`get_url_for_autologin`,
  signierte `sid`, Raumwechsel) – Vorlage für einen möglichen Proxy
