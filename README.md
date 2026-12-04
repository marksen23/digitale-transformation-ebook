# Die Digitale Transformation - E-Book

Ein professionelles, interaktives E-Book mit einer poetisch-philosophischen Trilogie über die digitale Transformation.

## 📚 Projektübersicht

**Die Digitale Transformation** ist eine dreibändige philosophische Trilogie von Markus Oehring, die die großen Fragen unserer Zeit behandelt:

- **Band I: Die Überführung** — Gilgamesch im digitalen Zeitalter
- **Band II: Der Ausgang** — Kant im Zeitalter der Maschinenvernunft  
- **Band III: Die Rückbindung** — Resonanz im Zeitalter der Entfremdung

Das E-Book bietet ein elegantes, professionelles Leseerlebnis mit:

- ✨ Hochwertigen generierten Illustrationen
- 📖 Seitenweise strukturiertem Inhalt (101 Seiten)
- 🎨 Elegantem Deep Indigo & Gold Design
- 📱 Responsivem, mobilfreundlichem Layout
- ⚡ Schneller Performance durch Vite
- 🔍 Intuitive Navigation und Seitenumbruch

---

## 🚀 Quick Start

### Lokal ausführen

```bash
# Abhängigkeiten installieren
pnpm install

# Entwicklungsserver starten
pnpm dev

# Öffnen Sie http://localhost:3000 im Browser
```

### Für Production bauen

```bash
pnpm build
pnpm preview
```

---

## 📦 Deployment

Produktion läuft als Render-Web-Service. **`render.yaml` ist die einzige
Quelle** für Build, Start und Env. Die ausführliche Anleitung steht in
**RENDER_DEPLOY.md**.

Kurz (identisch zum Blueprint):

| | |
|--|--|
| **Build** | `corepack enable && corepack prepare pnpm@10.4.1 --activate && pnpm install --frozen-lockfile && pnpm build:frontend && pnpm build:server` |
| **Start** | `node dist/index.js` |
| **Node** | `22.13.0` (`NODE_VERSION`) |

`pnpm build` (voller Korpus-Index, Embeddings, PDF) läuft in CI, nicht auf
Render. `netlify.toml` ist nur noch ein 301-Forwarder auf den Render-Dienst.

---

## 🛠️ Tech Stack

- **Frontend**: React 19 + TypeScript
- **Styling**: Tailwind CSS 4 + Custom CSS
- **Build Tool**: Vite 7
- **UI Components**: shadcn/ui
- **Routing**: Wouter
- **Server**: Express (für Production)
- **Package Manager**: pnpm

---

## 📁 Projektstruktur

```
digitale-transformation-ebook/
├── client/                    # Frontend-Anwendung
│   ├── public/               # Statische Assets
│   │   ├── band1.txt        # Band I Textinhalte
│   │   ├── band2.txt        # Band II Textinhalte
│   │   ├── band3.txt        # Band III Textinhalte
│   │   └── bands_pages.json # Seitenweise Struktur
│   ├── src/
│   │   ├── pages/           # Seiten-Komponenten
│   │   ├── components/      # UI-Komponenten
│   │   ├── App.tsx          # Haupt-App
│   │   ├── main.tsx         # Entry Point
│   │   └── index.css        # Globale Styles
│   └── index.html           # HTML Template
├── server/                   # Backend (Express)
├── package.json             # Dependencies (packageManager: pnpm@10.4.1)
├── pnpm-lock.yaml           # Lockfile — Render installiert frozen
├── render.yaml              # Render-Blueprint (Quelle für Build/Start/Env)
├── netlify.toml             # Nur noch 301-Forwarder, kein App-Build
├── vite.config.ts           # Vite Config
├── tsconfig.json            # TypeScript Config
├── RENDER_DEPLOY.md         # Deployment-Anleitung (Render)
├── SELF_HOSTING.md          # Docker / Coolify / Raspberry Pi, parallel zu Render
└── README.md                # Diese Datei
```

---

## 🎨 Design

Das E-Book nutzt ein elegantes, professionelles Design-System:

- **Farbpalette**: Deep Indigo (#192347) + Gold (#DAA520)
- **Typografie**: Georgia (Überschriften) + System Sans (Body)
- **Layout**: Konsistente Seitenhöhe mit festen Fußzeilen
- **Illustrationen**: Hochwertige generierte Bilder für visuellen Impact

---

## 📖 Inhalte

Das E-Book enthält:

- **Frontcover** mit professionellem Design
- **Inhaltsverzeichnis** mit Navigation
- **Vorwort** des Autors
- **Präambel** zur Trilogie
- **Band I**: 41 Seiten (Gilgamesch-Transformation)
- **Band II**: 31 Seiten (Kant & Aufklärung)
- **Band III**: 29 Seiten (Resonanzphilosophie)

**Gesamt**: 101 Seiten mit vollständigen Inhalten

---

## 🔧 Konfiguration

### Umgebungsvariablen

Lokal reichen die Defaults. Produktion setzt die Variablen aus `render.yaml`:
`NODE_ENV=production`, `NODE_VERSION=22.13.0`, `SITE_URL` und
`VITE_SITE_URL` (kanonische de-Domain), `CANONICAL_REDIRECT` (Launch-Schalter,
Default `"0"`). Secrets (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`,
`GEMINI_API_KEY_FALLBACK`, `GITHUB_TOKEN`) kommen aus dem Render-Dashboard
(`sync: false`) — nicht ins Repo.

Optional, nur wenn beide gesetzt sind (sonst kein Script-Tag):
`VITE_ANALYTICS_ENDPOINT` und `VITE_ANALYTICS_WEBSITE_ID` (Umami).

Self-Hosting auf einem eigenen VPS (Coolify) oder einem Raspberry Pi 400 läuft
über das Docker-Image und lässt Render unberührt. Variablen, Build und
Coolify-Schritte stehen in `SELF_HOSTING.md`.

---

## 📝 Inhalte aktualisieren

### Textinhalte ändern

1. Bearbeiten Sie die Dateien in `client/public/`:
   - `band1.txt`, `band2.txt`, `band3.txt`
   - `bands_pages.json` (für seitenweise Struktur)

2. Committen und pushen:
   ```bash
   git add .
   git commit -m "Update: Inhalte aktualisiert"
   git push origin main
   ```

3. Ein Push auf `main`, der unter die `buildFilter` in `render.yaml` fällt,
   stößt den Render-Deploy an. Reine Korpus-Daten (`client/public/**`,
   `content/**`, Markdown) tun das nicht — der Server liest sie live.

### Design anpassen

- **Farben**: `client/src/index.css` (CSS-Variablen)
- **Layout**: `client/src/pages/Home.tsx`
- **Illustrationen**: URLs in `Home.tsx` ersetzen

---

## 🚀 Performance

- **Bundle Size**: ~150KB (gzipped)
- **Lighthouse Score**: 95+
- **Load Time**: < 2 Sekunden
- **Caching**: gehashte Dateien unter `/assets` ein Jahr (`immutable`); `index.html` mit `no-cache`

---

## 🔐 Sicherheit

- Keine sensiblen Daten im Code
- Alle Inhalte sind öffentlich
- HTTPS am Render-Dienst; HSTS nur bei `NODE_ENV=production`
- Express setzt `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`
  und eine Content-Security-Policy (Inline-Styles und JSON-LD bleiben erlaubt)

---

## Newsletter „Erkenntnis des Tages"

Formular auf der Startseite und unter `/erkenntnisse`. Anmeldung ist
Double-Opt-in: erst der Link in der Bestätigungsmail setzt die Adresse auf
bestätigt. Jede Mail enthält einen Abmeldelink, der die Adresse löscht.
Adressen liegen **nur auf dem Server** (`NEWSLETTER_STORE_PATH`, sonst
`data/newsletter/subscribers.json`). Diese Datei ist gitignoriert und gehört
nicht in `client/public` und nicht in den Korpus.

Ohne fertigen Anbieter versendet der Server **nichts**. Er speichert die
Anmeldung als `pending` und schreibt eine Log-Zeile (ohne Bestätigungslink,
Empfänger gekürzt). Das Formular sagt das deutlich.

**Empfehlung zum Livegang: [Brevo](https://www.brevo.com)** (früher Sendinblue).
Der Free-Tarif erlaubt 300 Mails am Tag, das reicht für eine tägliche Ausgabe
an eine kleine Leserschaft. Brevo sitzt in der EU, das passt zur DSGVO besser
als ein reiner US-Versand. Resend geht ebenfalls (`NEWSLETTER_PROVIDER=resend`),
der Free-Tarif ist enger (etwa 100 Mails am Tag). Die Liste bleibt bei uns;
Brevo ist nur der Versandweg und sieht eine Adresse erst, wenn eine Mail
hinausgeht.

Auf Render setzen (Dashboard → Environment, oder die `sync: false`-Keys in
`render.yaml`). Keine dieser Werte ins Repo:

| Variable | Wann | Bedeutung |
| --- | --- | --- |
| `NEWSLETTER_PROVIDER` | zum Versand | `brevo`, `resend` oder `smtp`. Leer oder `log`: nur speichern. |
| `NEWSLETTER_API_KEY` | bei brevo/resend | API-Key des Anbieters. |
| `NEWSLETTER_FROM` | zum Versand | Verifizierte Absenderadresse, z. B. `Resonanzvernunft <newsletter@digitale-transformation-ebook.de>`. |
| `NEWSLETTER_SMTP_HOST` | bei smtp | Server. Port 465 ist TLS, 587 ist STARTTLS. |
| `NEWSLETTER_SMTP_PORT` | optional | Standard `465`. |
| `NEWSLETTER_SMTP_USER` / `NEWSLETTER_SMTP_PASS` | bei smtp | Zugangsdaten, falls der Server Auth verlangt. |
| `NEWSLETTER_STORE_PATH` | auf Render | Datei auf einer **Persistent Disk**, z. B. `/var/newsletter/subscribers.json`. Ohne Disk löscht jedes Redeploy die Liste. |
| `NEWSLETTER_SCHEDULE` | optional | `1` prüft im Prozess ab 06:00 UTC, ob die tägliche Ausgabe fällig ist, sonntags zusätzlich die Woche. `0` (Blueprint-Default): nur der Knopf im Admin. |
| `SITE_URL` | schon gesetzt | Links in den Mails. |
| `ADMIN_TOKEN` | schon gesetzt | Unter `/admin`: Anzahl, Liste, Löschen, Digest anstoßen, offene Bestätigungen nachschicken. |

Livegang, kurz: Absenderdomain bei Brevo verifizieren, die Variablen setzen,
Disk einhängen, `NEWSLETTER_SCHEDULE=1`, neu deployen, mit der eigenen Adresse
prüfen. Wer sich angemeldet hat, solange noch kein Anbieter konfiguriert war,
bleibt `pending` — im Admin „Bestätigungen nachschicken", sobald der Versand steht.

Der Atom-Feed `/feed/erkenntnisse.xml` bleibt die Inhaltsquelle des Digests.
Es wird nichts an X oder an einen externen Newsletter-Dienst gepusht, außer
die einzelne Mail über den gewählten Anbieter.

## Begriffs-Duelle

`/duelle` stellt drei Paare aus dem Netz gegeneinander. Eine Stimme braucht
eine Begründung. Die Begründung wird mit dem Zeitpunkt als Leser-Eintrag
(`endpoint: dialog`, Status raw) in den Korpus geschrieben, sobald
`GITHUB_TOKEN` gesetzt ist. Die Zählung selbst liegt in
`data/duelle/votes.json` (gitignoriert). Löschen geht unter `/admin`.

## Monatsbericht

`/admin/monat` zeigt, welche Begriffe im laufenden Monat durch gesicherte
Einträge gewachsen sind, welche Folgefragen offen sind, und welche
Erkenntnisse am häufigsten geöffnet wurden. Der Zähler speichert nur
`id → Zahl` in `data/views/erkenntnisse.json` (gitignoriert). Keine Adressen,
keine Namen. Ohne Token antwortet die Schnittstelle mit 401.

## Umami

Im ausgelieferten HTML steht kein Umami-Script, solange beim Frontend-Build
nicht beide Variablen gesetzt sind. Vite lässt das Script sonst weg, damit
kein kaputter Platzhalter im HTML bleibt. Die Werte gehören in die
Render-Umgebung, bevor `pnpm build:frontend` läuft. Es gibt keine
voreingestellte Website-ID.

| Variable | Bedeutung |
|---|---|
| `VITE_ANALYTICS_ENDPOINT` | Basis-URL der Umami-Instanz, mit `https://`, ohne abschließenden Schrägstrich. Das Script wird `{endpoint}/umami`. |
| `VITE_ANALYTICS_WEBSITE_ID` | Die Website-ID aus Umami. |

Ohne Script tun die Ereignisse nichts: `newsletter-signup`, `erkenntnis-share`,
`lesepfad-start`, `duell-vote`.

## Private Speicher

Newsletter, Werkstatt, Duelle, Leser-Vorschläge und die Aufrufzähler laufen
über eine Schnittstelle (`server/lib/storage.ts`). Der Default ist ein
Datei-Adapter. `DATA_DIR` setzt das Wurzelverzeichnis, zum Beispiel auf eine
Persistent Disk von Render. Die bisherigen Pfade (`NEWSLETTER_STORE_PATH`,
`WERKSTATT_STORE_PATH`, `DUELL_STORE_PATH`, `VORSCHLAG_STORE_PATH`,
`VIEW_COUNT_PATH`) gewinnen, wenn sie gesetzt sind. Eine Datenbank ist nicht
angebunden. Der Adapter ist nur die Form, in die sie später passen würde.

## KI-Kostenwache

`AI_DAILY_BUDGET_REQUESTS` und `AI_DAILY_TOKEN_BUDGET` begrenzen die Leser-KI
(ask, analyse, passage-resonanz, graph-chat, weiterdenken, enkidu, translate)
pro UTC-Tag. Leer oder `0` heißt ohne Limit. `AI_KILL_SWITCH=1` schaltet
dieselben Endpunkte sofort ab (503). Ist das Kontingent voll, antwortet der
Server mit 429 und einem deutschen Hinweis. Die Zähler stehen unter `/admin`
und leben nur im Prozess: ein Neustart setzt sie zurück.

## Leser-Vorschläge

Auf der Landkarte kann ein Leser eine Verbindung oder einen neuen Begriff
vorschlagen, mit einer kurzen Begründung. Der Vorschlag liegt in
`data/vorschlaege/proposals.json` (gitignoriert, `VORSCHLAG_STORE_PATH`).
Erst „Heben“ unter `/admin` schreibt eine Verbindung oder einen Begriff in
den Kanon, und nur wenn der bestehende Schutzwall mitgeht. „Zurückziehen“
nimmt den Vorschlag zurück, ohne ihn zu veröffentlichen.

## Gruppen-Werkstatt

`/werkstatt` öffnet eine Runde zu einem Begriff. Der Code in der Adresse
ist der Zugang. Beiträge liegen nur auf dem Server (`WERKSTATT_STORE_PATH`,
sonst `data/werkstatt/sessions.json`, gitignoriert). Auf Render gehört der
Pfad auf eine Persistent Disk, sonst ist die Runde nach einem Redeploy weg.
Abschluss lädt die Sammlung als Markdown. Löschen geht unter `/admin`.

## Hörfassung

`/hoeren` spricht Kernsätze und die ersten beiden Sätze eines Kapitels mit der
Sprachausgabe des Browsers (Web Speech API), mit Abspielen und Pause. Eine
Podcast-RSS mit festen Audiodateien ist der nächste Schritt: im Build ist kein
kostenloser TTS vorhanden, und `client/public/audio` ist leer. Sobald Dateien
offline erzeugt sind, kann ein Feed darauf zeigen.

## 📞 Support

Für Fragen oder Probleme:

1. Lesen Sie **RENDER_DEPLOY.md** und `render.yaml`
2. Überprüfen Sie die [Render Docs](https://render.com/docs)
3. Konsultieren Sie die [Vite Docs](https://vitejs.dev)

---

## 📄 Lizenz

Dieses Projekt enthält die Werke von Markus Oehring. Alle Rechte vorbehalten.

---

## 🎯 Nächste Schritte

Nach dem Deployment können Sie:

1. ✅ Custom Domain verbinden
2. ✅ Analytics aktivieren
3. ✅ Suchfunktion hinzufügen
4. ✅ Lesefortschritt speichern
5. ✅ PDF-Download implementieren
6. ✅ Social Media Integration

---

**Version**: 1.0  
**Erstellt**: April 2026  
**Status**: Production Ready ✨
