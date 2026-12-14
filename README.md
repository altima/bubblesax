# BubbleSax

**Live:** <https://altima.github.io/bubblesax/>

Ein **inoffizieller** Web-Client für [LernSax](https://www.lernsax.de), der E-Mails,
Dateien und Fotoalben direkt über die LernSax-API anzeigt.

Die Anwendung läuft **komplett im Browser** – es gibt kein Backend. Die Sitzung wird
im Client gespeichert, danach werden ausschließlich die API-Endpunkte von LernSax
aufgerufen. Dadurch lässt sie sich als reine statische Seite betreiben (z. B. auf
**GitHub Pages**) und funktioniert auf Desktop **und** Smartphone (responsive Oberfläche).

> ⚠️ **Hinweis: Dies ist eine private Eigenentwicklung.**
> Das Projekt steht in **keiner** Verbindung zu LernSax, WebWeaver oder DigiOnline.
> Es nutzt eine inoffiziell dokumentierte API und kann **Fehler enthalten**, unvollständig
> sein oder nicht mehr funktionieren, wenn LernSax etwas ändert. Benutzung auf eigene
> Gefahr – es werden keinerlei Garantien gegeben. Fehler bitte als
> [Issue](../../issues) melden.

## Funktionen

- 🔐 **Multi-Account** – mehrere LernSax-Konten speichern und per Klick wechseln
- 📧 **E-Mails** – Ordner, Nachrichtenliste, Lesen (Text & HTML), Anhänge herunterladen
- 📁 **Dateien** – persönliche Dateiablage und die jeder Klasse/Gruppe durchblättern,
  herunterladen, PDFs & Bilder direkt ansehen
- 📅 **Kalender** – kommende Termine aus allen Bereichen (persönlich + Klassen),
  zusammengeführt und nach Tag gruppiert (via WebDAV-`calendar.ics`, rein im Browser)
- ✅ **Aufgaben** – die Aufgabenliste des Kontos (object `tasks`)
- 📝 **Notizen** – die Notizen des Kontos (object `notes`)
- 💬 **Nachrichten** – Messenger-Verläufe lesen und schreiben
- 🖼️ **Fotoalben** – Bildergalerie je Klasse mit Lightbox, **Auswahl einzelner Bilder**
  und **Download ganzer Alben oder einer Auswahl als ZIP** (komplett im Browser erzeugt).
  Siehe [docs/API.md](docs/API.md) zur Einschränkung der LernSax-API hierbei.
- 🌗 Hell/Dunkel-Design, mobile Navigation, keine externen Abhängigkeiten

> **Nur verfügbare Funktionen werden angezeigt.** Nach dem Anmelden prüft BubbleSax,
> wofür sich tatsächlich Daten laden lassen. Menüpunkte wie *Nachrichten*, *Aufgaben*,
> *Notizen* oder *Fotoalben* erscheinen nur, wenn die jeweilige Funktion für das Konto
> bzw. die Instanz nutzbar ist. Die echten **Fotoalben** brauchen den mitgelieferten
> Server (wws-Proxy); ist er nicht erreichbar (z. B. auf GitHub Pages), bleibt der
> Menüpunkt aus und nach dem Login erscheint ein kurzer Hinweis.

## Schnellstart (lokal)

Du brauchst nur einen statischen Webserver. Am einfachsten der mitgelieferte Dev-Server
(benötigt [Node.js](https://nodejs.org) ≥ 16):

```bash
npm start            # bzw.  node server.js
```

Der Server lauscht auf `0.0.0.0:8000`, ist also auch über **Tailscale** oder im LAN von
anderen Geräten (z. B. dem Handy) erreichbar. Beim Start werden die nutzbaren Adressen
ausgegeben.

Alternativen ohne Node:

```bash
python -m http.server 8000 --bind 0.0.0.0
```

Danach `http://localhost:8000` (oder die Tailscale-Adresse) im Browser öffnen.

> Öffnen per Doppelklick (`file://`) funktioniert grundsätzlich auch, ein lokaler Server
> wird aber empfohlen.

## Veröffentlichen auf GitHub Pages

Da es nur statische Dateien sind und die LernSax-API CORS erlaubt
(`Access-Control-Allow-Origin: *`), läuft die Seite direkt auf GitHub Pages:

1. Repository auf GitHub anlegen und diesen Ordner hineinschieben:
   ```bash
   git init
   git add .
   git commit -m "BubbleSax"
   git branch -M main
   git remote add origin https://github.com/<DEIN-NAME>/<REPO>.git
   git push -u origin main
   ```
2. Auf GitHub: **Settings → Pages → Build and deployment**
   - *Source*: **Deploy from a branch**
   - *Branch*: **main**, Ordner **/ (root)** → **Save**
3. Nach kurzer Zeit ist die Seite unter
   `https://<DEIN-NAME>.github.io/<REPO>/` erreichbar.

Die Datei `.nojekyll` sorgt dafür, dass GitHub Pages den `js/`-Ordner unverändert
ausliefert.

## Mit Docker betreiben (unprivilegiert)

Das mitgelieferte Image läuft als **Nicht-Root-Benutzer** auf dem unprivilegierten
Port 8000 – es sind keine besonderen Rechte oder Capabilities nötig.

```bash
docker compose up --build
# oder ohne Compose:
docker build -t bubblesax .
docker run --rm -p 8000:8000 \
  --user node --read-only --cap-drop ALL \
  --security-opt no-new-privileges bubblesax
```

Danach `http://localhost:8000` (bzw. die Tailscale-/LAN-Adresse des Hosts) öffnen.

## Projektstruktur

```
index.html          Grundgerüst, bindet CSS & JS ein
css/styles.css      komplettes Styling (hell/dunkel, responsive)
js/
  dom.js            DOM-Helfer, Formatierung, Icons, Navigation
  api.js            JSON-RPC-Transport, Session, API-Methoden
  store.js          Multi-Account-Speicher (local/sessionStorage)
  state.js          gemeinsamer App-Zustand
  webdav.js         WebDAV-Client (Dateien & Kalender, BasicAuth)
  ics.js            iCalendar-Parser (calendar.ics)
  zip.js            ZIP-Writer (Store) + CRC32, rein im Browser
  auth.js           Login, Konto-Aktivierung, Theme
  views.js          Ansichten: Mail, Nachrichten, Dateien, Kalender,
                    Aufgaben, Notizen, Fotoalben, Lightbox
  app.js            Router, App-Rahmen, Start (zuletzt geladen)
server.js           Entwicklungs-Webserver (0.0.0.0:8000) + /api/images
wwsimages.js        Server-seitiger wws-Proxy für die echten Fotoalben
docs/API.md         Notizen zur LernSax-API (JSON-RPC, WebDAV, Fotoalben)
```

## Wie es technisch funktioniert

- **Endpoint:** `https://www.lernsax.de/jsonrpc.php` nimmt einen JSON-Array-Batch entgegen.
- **Login:** `login` + `get_information` in einem Batch – die `session_id` kommt aus
  `get_information`, Benutzer und Gruppen aus `login`.
- **Folgeaufrufe:** jeweils `set_session` → optional `set_focus` (z. B. `mailbox`,
  `messenger`, `files`) → eigentliche Methode. Läuft die Sitzung ab, wird automatisch
  neu angemeldet (mit gespeichertem Passwort bzw. Trust-Token).
- **Dateien & Kalender:** laufen über **WebDAV** (`webdav.php`, BasicAuth, read-only) –
  voll CORS-offen, daher rein im Browser nutzbar (auch GitHub Pages). Der Kalender führt
  die `calendar.ics` aller Bereiche zusammen.
- **Fotoalben:** haben in **keiner** Client-API einen Zugang (nicht JSON-RPC, nicht
  WebDAV) – nur in der `wws`-Weboberfläche. Mit dem mitgelieferten Server holt der
  **`wws`-Proxy** (`wwsimages.js`, Endpoint `POST /api/images`) die echten Alben
  (Autologin → Klassenraum → `arr_image_gallery`). Ist der Proxy nicht erreichbar
  (z. B. bare GitHub Pages), wird der Fotoalben-Menüpunkt **ausgeblendet** und nach dem
  Login ein kurzer Hinweis gezeigt. Details: [docs/API.md](docs/API.md).
- **Verfügbarkeits-Prüfung:** Nach dem Login testet der Client je Funktion einmal, ob
  sich Daten laden lassen (`messenger`, `tasks`, `notes` sowie der Bild-Proxy via
  `GET /api/version`). Nur erfolgreiche Funktionen erscheinen im Menü.

## Datenschutz & Sicherheit

- **Alles passiert auf deinem Gerät.** BubbleSax hat **kein eigenes Backend und keine
  Datenbank** – es speichert, sammelt und überträgt **keinerlei Nutzerdaten** an eigene
  oder fremde Server. E-Mails, Dateien, Termine usw. werden ausschließlich im Browser
  verarbeitet und beim Schließen wieder verworfen.
- **Netzwerkverkehr nur zu LernSax.** Deine Anmeldedaten und alle API-Aufrufe gehen
  ausschließlich an `www.lernsax.de`. Es werden **keine Dritt-Dienste, kein Tracking,
  keine Analytics** und keine externen Abhängigkeiten eingebunden.
- **Session & Login bleiben lokal.** Sitzung, Konten und – mit „Angemeldet bleiben" –
  das Passwort liegen nur im Speicher deines Browsers (`localStorage`/`sessionStorage`).
  Das Passwort wird dabei **unverschlüsselt im `localStorage`** abgelegt, damit die
  Sitzung nach Ablauf automatisch erneuert werden kann – nutze das nur auf eigenen,
  vertrauenswürdigen Geräten. Ohne den Haken bleibt die Anmeldung nur bis zum Schließen
  des Tabs bestehen (`sessionStorage`).
- **Der optionale Fotoalben-Proxy** (`/api/images`, nur beim Selbst-Hosten mit dem
  mitgelieferten Server) reicht den wws-Login einmalig an `www.lernsax.de` weiter, um die
  Alben zu holen. Er **speichert nichts** und leitet nichts an Dritte.
- **Abmelden** entfernt das Konto wieder aus dem Browserspeicher.

## Grundlagen & Danksagung

**Alle Funktionen außer den Fotoalben** sind nach der **öffentlich verfügbaren
Dokumentation** der LernSax-/WebWeaver-API umgesetzt (u. a. der unter
`https://www.lernsax.de/wws/api.php` einsehbaren Methodenübersicht) – also saubere,
dokumentierte API-Aufrufe (JSON-RPC bzw. WebDAV).

**Einzige Ausnahme sind die Fotoalben:** Für sie gibt es keine API. Sie werden daher per
**Web-Scraper** nutzbar gemacht – der mitgelieferte `wws`-Proxy (`wwsimages.js`) meldet
sich über einen Einmal-Login an der `wws`-Weboberfläche an und liest die Bildlisten aus
den HTML-Seiten aus. Das ist naturgemäß fragiler und kann brechen, wenn LernSax das
Seitenlayout ändert.

Die Umsetzung baut auf öffentlich verfügbarer, inoffizieller Dokumentation auf sowie auf
der Vorarbeit mehrerer Community-Projekte, die den Zugriff auf LernSax dokumentieren oder
implementieren. Namentlich – mit Dank:

- **[okok7711/lernsax](https://github.com/okok7711/lernsax)** – Python-Wrapper für die
  LernSax-JSON-RPC-API; gute Referenz für Objekte/Methoden.
- **[TKFRvisionOfficial](https://github.com/TKFRvisionOfficial)** – Recherche/Notizen zur
  LernSax- bzw. WebWeaver-API.
- **opensax** – Referenz für die `wws`-Websession und den Fotoalben-Zugriff.

Diese Projekte dienten ausschließlich als Referenz; für ihren Code gelten ihre jeweils
eigenen Lizenzen. Marken und Namen gehören ihren jeweiligen Inhabern. Eine ausführliche
API-Mitschrift liegt in [docs/API.md](docs/API.md); die Danksagung steht zusätzlich in
der [NOTICE](NOTICE)-Datei.

## Mitwirken

Issues und Pull Requests sind willkommen – bitte die Vorlagen nutzen. Da dies ein
Hobbyprojekt ist, kann die Bearbeitung dauern.

## Lizenz

Lizenziert unter der **[Apache-Lizenz 2.0](LICENSE)** – ohne jede Gewährleistung
(„AS IS"). Bei Weitergabe/Abwandlung sind die Urheber- und Lizenzhinweise sowie die
[NOTICE](NOTICE)-Datei beizubehalten (Namensnennung).
