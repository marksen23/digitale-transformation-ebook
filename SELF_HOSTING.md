# Self-Hosting mit Docker (Coolify, VPS, Raspberry Pi 400)

Das Image läuft **parallel** zum bestehenden Render-Dienst. `render.yaml` bleibt
die Quelle für den Render-Build (Befehl, Node `22.13.0`, Start `node dist/index.js`).
Dieses Setup wiederholt dieselben Schritte in einem schlanken Mehrstufen-Image
und ändert das Render-Verhalten nicht.

Gebaut wird **nicht** `pnpm build`. Der volle Build würde Korpus-Index,
Embeddings und PDF mit Gemini-Calls neu rechnen. Das bleibt die GitHub-Action.
Das Image macht, wie Render:

```bash
corepack enable && corepack prepare pnpm@10.4.1 --activate
pnpm install --frozen-lockfile
pnpm build:frontend && pnpm build:server
node dist/index.js
```

Die Basis `node:22.13.0-bookworm-slim` ist ein Multi-Arch-Image (`linux/amd64`
und `linux/arm64`). Ein Build auf dem Raspberry Pi 400 mit **64-bit**-OS erzeugt
arm64 nativ. 32-bit-Raspberry-Pi-OS ist kein Ziel.

Ohne API-Keys startet die Seite. KI, semantische Suche und Live-Append in den
Korpus bleiben dann aus. `/api/health` antwortet trotzdem mit HTTP 200
(`status: "degraded"`, `server: "ok"`).

---

## Schnellstart

```bash
docker compose -f docker-compose.yml up --build -d
curl -fsS http://127.0.0.1:3000/api/health
curl -fsS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/
```

Der veröffentlichte Port hängt an `127.0.0.1`. Für einen Rechner im LAN:
`HOST_BIND=0.0.0.0 docker compose -f docker-compose.yml up --build -d`.

Secrets stehen in einer Datei `.env` neben `docker-compose.yml` (ist
gitignoriert) oder in der Coolify-Oberfläche. Die Compose-Datei lädt `.env`
in den Container, wenn die Datei existiert.

Nur das Image, ohne Compose:

```bash
docker build -t digitale-transformation-ebook:local .
docker run --rm -p 127.0.0.1:3000:3000 \
  -e SITE_URL=https://digitale-transformation-ebook.de \
  -e CANONICAL_REDIRECT=0 \
  digitale-transformation-ebook:local
```

`VITE_*` werden **beim Build** eingebrannt. Dafür `--build-arg` setzen
(siehe unten), nicht erst `-e` beim `docker run`.

---

## Coolify auf dem ASUS

Coolify läuft schon auf dem Rechner (Intel i7-7500U, 2 Kerne, 16 GB, WSL
bekommt davon etwa 6 GB), Oberfläche `http://localhost:8080`, unter WSL oder
unter Windows. **Der Rechner baut das Image nicht.** Ein Build hat dort den
Speicher aufgebraucht. GitHub Actions baut bei jedem Push auf `main`
`linux/amd64` und schiebt es nach GHCR:

- `ghcr.io/marksen23/digitale-transformation-ebook:latest`
- `ghcr.io/marksen23/digitale-transformation-ebook:sha-<kurz>` (sieben Zeichen)

Coolify zieht nur `:latest` und startet es. Compose-Datei dafür:
`/docker-compose.coolify.yml`. `docker-compose.yml` bleibt der lokale Build.
Der Container bekommt höchstens 1 GB RAM. `restart: unless-stopped` holt den
Prozess nach einem Neustart des Laptops wieder hoch.

Die privaten Dateien (Newsletter, Werkstatt, Duelle, Vorschläge, Aufrufe)
liegen auf dem benannten Volume `ebook-data`, eingehängt bei `/data`, mit
`DATA_DIR=/data`. Ein Redeploy löscht den Container, nicht dieses Volume.
Das Einstiegsskript gibt `/data` an UID 1001, weil Docker den Mount als root
anlegt und der Server nicht als root läuft.

`render.yaml` bleibt. Render ist der Fallback, bis die Domain vom Tunnel
antwortet. Nichts an Render löschen, um hier zu deployen.

### 1. Repo in Coolify

1. `http://localhost:8080` öffnen.
2. Neues Projekt → **+ New** → **Resource** → **Public Repository**
   (oder Private, wenn die GitHub-App schon hängt).
3. Repository `https://github.com/marksen23/digitale-transformation-ebook`,
   Branch `main`.
4. Build Pack **Docker Compose**. Compose-Datei: **`/docker-compose.coolify.yml`**.
   Nicht `/docker-compose.yml` und nicht das Dockerfile: beides würde auf dem
   ASUS bauen. Die Datei setzt `image:` auf
   `ghcr.io/marksen23/digitale-transformation-ebook:latest` und hängt Volume,
   `DATA_DIR`, Healthcheck, Neustart und das 1-GB-Limit daran.
   Port des Dienstes: **3000**. Coolify spricht den Container im Docker-Netz
   an. `HOST_BIND` nicht auf `0.0.0.0` stellen.
5. Das GHCR-Paket einmal auf **public** stellen
   (GitHub → Packages → `digitale-transformation-ebook` → Package settings →
   Change visibility → Public). Sonst kann Coolify es nicht ziehen, es sei
   denn, unter Coolify ein Registry-Credential für `ghcr.io` liegt
   (Benutzer, Token mit `read:packages`).

### 2. Domain in Coolify

Beim Dienst die Domain `https://digitale-transformation-ebook.de` eintragen
(und `www`, wenn sie mitlaufen soll). Das ist der Name, den der Coolify-Proxy
erwartet. Die Oberfläche auf Port 8080 ist nicht die öffentliche Adresse.

Healthcheck, falls Coolify einen eigenen verlangt: Pfad `/api/health`, Port
`3000`. Das Image prüft denselben Pfad (Node-`fetch`, kein curl). HTTP 200
auch ohne Gemini-Key (`status: "degraded"`). Mit Key dauert der Check einen
Embedding-Probe. Timeout 10 Sekunden, `start_period` 25 Sekunden.

### 3. Umgebungsvariablen

Dieselbe Tabelle wie im README, Abschnitt „Umgebungsvariablen“. In Coolify
nur Laufzeitwerte. `VITE_ANALYTICS_*` brennt der Image-Workflow aus
Repository-Variablen ein, nicht Coolify. Ein leerer Wert überschreibt den
Default im Code.
Was man nicht setzt, lässt man weg, statt ein leeres Feld zu speichern.

Zur Laufzeit setzen:

| Variable | Wert |
|----------|------|
| `DATA_DIR` | `/data` (steht schon im Compose; in der UI denselben Wert, damit nichts ihn leert) |
| `SITE_URL` | `https://digitale-transformation-ebook.de` |
| `CANONICAL_REDIRECT` | `0`, bis die Domain vom Tunnel antwortet. Danach auf **Render** auf `1`, damit `*.onrender.com` auf die Domain geht. Auf dem ASUS bleibt es `0`. |
| `ADMIN_TOKEN` | dasselbe Geheimnis wie das GitHub-Actions-Secret |
| `GITHUB_TOKEN` | PAT, Scope `repo`, wenn der Korpus von hier geschrieben werden soll |
| `GEMINI_API_KEY` | AI Studio |
| `GEMINI_API_KEY_FALLBACK` | optional, zweiter Key, dasselbe Embedding-Modell |
| `ANTHROPIC_API_KEY` | Notnagel für ask, enkidu, analyse, dialog |
| `VITE_ANALYTICS_ENDPOINT` | nur mit Umami, **auch zur Laufzeit** (Content-Security-Policy) |

Ins Image gebrannt, nicht in Coolify. `VITE_SITE_URL` hat im Dockerfile
schon den Default `https://digitale-transformation-ebook.de`. Die beiden
Umami-Werte sind Repository-Variablen der Action; ungesetzt bleiben sie leer
und es entsteht kein Script:

| Variable | Wo |
|----------|----|
| `VITE_ANALYTICS_ENDPOINT` | GitHub → Actions → Variables. Nur zusammen mit der ID. |
| `VITE_ANALYTICS_WEBSITE_ID` | dieselbe Stelle. Keine ID steht im Repo. |

Optional, Defaults aus dem README reichen: `AI_DAILY_BUDGET_REQUESTS`,
`AI_DAILY_TOKEN_BUDGET`, `AI_KILL_SWITCH` (`0`), `VITAL_CLAUDE_FALLBACK`,
`GEMINI_EMBED_MODEL`, `GEMINI_USER_MODEL`, `GEMINI_TEXT_MODEL`. Newsletter
(`NEWSLETTER_PROVIDER` und der Rest) bleibt leer, bis Brevo steht. Ohne
diese Keys startet die Seite, KI und Live-Append bleiben aus.

### 4. Deploy

Coolify startet, es baut nicht. Der erste Start zieht
`ghcr.io/marksen23/digitale-transformation-ebook:latest`. Danach liegt ein
neues Image nach jedem Push auf `main` auf GHCR. Coolify merkt das nicht von
selbst. Zwei Wege:

- In Coolify am Dienst **Redeploy** (von Hand).
- Webhook: am Dienst die Deploy-Webhook-URL kopieren. Im Repo zwei Secrets
  setzen, beide oder keins: `COOLIFY_WEBHOOK_URL` und `COOLIFY_TOKEN`.
  Der Image-Workflow ruft die URL mit `Authorization: Bearer` auf, wenn
  beide da sind, und überspringt den Schritt sonst. Solange der Tunnel
  nicht steht, erreicht GitHub den ASUS nicht. Der Lauf bleibt trotzdem
  grün und schreibt eine Warnung. Dann in Coolify von Hand neu starten.

Der Korpus kommt weiter live von GitHub-Raw, die Kopie im Image ist der
Fallback. Prüfen: `https://digitale-transformation-ebook.de/api/health`,
sobald der Tunnel steht. Vorher nur über den Coolify-Proxy im LAN, nicht
über eine offene Router-Freigabe.

### 5. Rechner öffentlich, ohne Ports zu öffnen

Am Router nichts weiterleiten. Der kostenlose Cloudflare Tunnel reicht.

1. Domain bei Cloudflare anlegen (Nameserver auf Cloudflare). Das ist der
   Schritt, der `digitale-transformation-ebook.de` auf diesen Rechner zeigt.
   Vorher keine `CANONICAL_REDIRECT=1` auf Render.
2. In WSL: `cloudflared` installieren
   (`https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/`).
3. `cloudflared tunnel login`, dann `cloudflared tunnel create ebook`.
4. DNS-Route, kein A-Record auf die Wohnungs-IP:
   `cloudflared tunnel route dns ebook digitale-transformation-ebook.de`.
   `www` genauso, oder in Cloudflare ein CNAME auf dieselbe Tunnel-ID.
5. Konfiguration (`~/.cloudflared/config.yml`), Ziel ist der **Coolify-Proxy
   auf Port 80**, nicht die Oberfläche auf 8080:

   ```yaml
   tunnel: ebook
   ingress:
     - hostname: digitale-transformation-ebook.de
       service: http://127.0.0.1:80
     - hostname: www.digitale-transformation-ebook.de
       service: http://127.0.0.1:80
     - service: http_status:404
   ```

   Lauscht der Proxy auf einem anderen Port, diesen nehmen (Coolify →
   Proxy). `cloudflared tunnel run ebook`, und als Dienst einrichten, damit
   er nach dem Aufwachen des Laptops wieder läuft.
6. SSL: in Cloudflare **SSL/TLS → Full** (nicht Flexible). Der Tunnel ist
   die Verschlüsselung bis zum Rechner. Port 443 am Router bleibt zu.
   Full (strict) erst, wenn der Coolify-Proxy ein Zertifikat hat, dem
   Cloudflare vertraut (Origin Certificate). Für den Anfang reicht Full.
7. In Coolify die Domain aus Schritt 2 muss exakt
   `digitale-transformation-ebook.de` sein, sonst antwortet der Proxy mit
   der falschen Site.

### 6. Bestehende Daten von Render holen

Der Korpus liegt im Git. Den muss man nicht kopieren. Was nur auf der
Render-Platte liegt, sind die fünf privaten Dateien. Ohne Persistent Disk
auf Render sind sie nach dem letzten Redeploy schon weg. Dann gibt es hier
nichts zu übertragen.

Wenn eine Disk hängt: Render-Shell, Verzeichnis aus `DATA_DIR` oder sonst
`data/` neben dem Start:

```text
newsletter/subscribers.json
werkstatt/sessions.json
duelle/votes.json
vorschlaege/proposals.json
views/erkenntnisse.json
```

Als tar herunterladen und auf dem ASUS, nachdem der Container läuft:

```bash
docker compose exec -T -u 1001 app sh -c 'tar -x -C /data' < render-data.tar
```

Die Dateien müssen UID 1001 gehören. Ein tar, das man als dieser User
auspackt, tut das. Nicht beide Seiten mit demselben `GITHUB_TOKEN`
gleichzeitig schreiben lassen, solange Render noch der öffentliche Dienst
ist. Erst den Tunnel prüfen, dann Render als Fallback behalten und die
Schreibzugriffe dort abschalten (`GITHUB_TOKEN` auf Render leeren), wenn
nur noch der ASUS schreiben soll.

Ob das Volume einen Redeploy überlebt, prüft lokal und in GitHub Actions:

```bash
bash scripts/check-volume-persistence.sh
```

Der Lauf baut das Image, schreibt `/data/probe/keep.txt`, startet neu,
erzeugt den Container neu und liest die Datei. Das Volume heißt dabei nicht
`ebook-data`, der Test räumt es ab.

### Raspberry Pi 400

64-bit-OS (Raspberry Pi OS 64-bit oder ein arm64-Ubuntu). Docker installieren,
dieses Repo klonen, `docker compose -f docker-compose.yml up --build -d`.
Der Pi hat 4 GB RAM und keinen Swap ab Werk. Vor dem ersten Build eine
Swap-Datei anlegen (2 GB reichen als Puffer), sonst bricht `vite build` mit
einem Kill ab. Bauen auf einem stärkeren Rechner und das Image laden geht
auch: `docker buildx build --platform linux/arm64 -t <name> --load .`

---

## Parallel zu Render

Beide Instanzen können gleichzeitig laufen. Sie teilen sich den Korpus, sobald
sie denselben `GITHUB_TOKEN` und dasselbe Repo (`GITHUB_REPO_*`, Default
`marksen23/digitale-transformation-ebook`, Branch `main`) benutzen: Live-Append
schreibt Markdown und den Index über die GitHub-API nach `main`. Zwei Schreiber
können sich dabei in die Quere kommen; die Schreibpfade wiederholen bei HTTP 409.
Wer den selbst gehosteten Dienst nur lesen will, lässt `GITHUB_TOKEN` weg.

`CANONICAL_REDIRECT=1` leitet nur Hosts auf `*.onrender.com` und `*.netlify.app`
auf `SITE_URL` um. Auf einer eigenen Coolify-Domain ist der Schalter wirkungslos.
Auf dem Render-Dienst erst nach dem DNS-Flip auf `1` setzen (siehe `render.yaml`).

---

## Umgebungsvariablen

Pflicht zum **Starten** der Seite: keine. `NODE_ENV=production` und `PORT=3000`
setzt das Image. Ohne die Keys in „KI“ und „Korpus schreiben“ fehlt genau
dieser Teil, der Rest der Site bleibt bedienbar.

### Build-Zeit (Vite, `ARG` im Dockerfile)

| Variable | Pflicht | Bedeutung |
|----------|---------|-----------|
| `VITE_SITE_URL` | nein | Kanonische URL im Client (`client/src/lib/siteUrl.ts`). Default `https://digitale-transformation-ebook.de`. Eigene Domain: hier **und** als `SITE_URL` setzen, dann neu bauen. |
| `VITE_ANALYTICS_ENDPOINT` | nein | Umami-Origin ohne Slash am Ende. Nur zusammen mit der Website-ID entsteht ein Script-Tag. Dieselbe Variable zur **Laufzeit** setzen, sonst blockt die Content-Security-Policy das Script (`server/lib/securityHeaders.ts`). |
| `VITE_ANALYTICS_WEBSITE_ID` | nein | Umami-Website-ID. Nur Build. |
| `VITE_OAUTH_PORTAL_URL` | nein | Nur gelesen von `getLoginUrl` in `client/src/const.ts`. Die Funktion hängt an keiner Oberfläche. Leer lassen. |
| `VITE_APP_ID` | nein | Wie `VITE_OAUTH_PORTAL_URL`. |

### Laufzeit, Betrieb

| Variable | Pflicht | Default | Bedeutung |
|----------|---------|---------|-----------|
| `NODE_ENV` | ja, setzt das Image | `production` | Statische Dateien aus `dist/public`, HSTS an. |
| `PORT` | nein | `3000` | Lausch-Port. In Coolify denselben Port eintragen. |
| `SITE_URL` | nein | `https://digitale-transformation-ebook.de` | Canonical, Open Graph, Sitemap, JSON-LD (`server/lib/seo.ts`). Ohne abschließenden Slash. |
| `CANONICAL_REDIRECT` | nein | aus (`0`) | Nur `1` schaltet die 301 von `*.onrender.com` / `*.netlify.app` scharf. |
| `ADMIN_TOKEN` | für `/admin` | — | Fehlt er, ist der Admin-Zugang aus (HTTP 503 auf `/api/admin/check`). Beliebiges langes Geheimnis. |
| `GITHUB_TOKEN` | fürs Schreiben | — | PAT mit Scope `repo`. Ohne Token: kein Live-Append, keine persistierten Kanten, Knoten, Erkenntnisse, Admin-Config. |
| `GITHUB_REPO_OWNER` | nein | `marksen23` | Ziel-Repo für GitHub-API und Raw-URLs. |
| `GITHUB_REPO_NAME` | nein | `digitale-transformation-ebook` | |
| `GITHUB_REPO_BRANCH` | nein | `main` | |
| `CORPUS_REPO_OWNER` | nein | `marksen23` | Nur der RAG-Abruf (`server/lib/werkRetrieval.ts`). Unabhängig von `GITHUB_REPO_*`: wer das Repo umbiegt, setzt beide Gruppen. |
| `CORPUS_REPO_NAME` | nein | `digitale-transformation-ebook` | |
| `CORPUS_REPO_BRANCH` | nein | `main` | |

### Laufzeit, KI

| Variable | Pflicht | Default | Bedeutung |
|----------|---------|---------|-----------|
| `GEMINI_API_KEY` | für KI und semantische Suche | — | Google-AI-Studio-Key. Embeddings und die Leser-Endpunkte. |
| `GEMINI_API_KEY_FALLBACK` | nein | — | Zweiter Key, anderes GCP-Projekt, **selbes** Embedding-Modell. Greift bei Billing- oder Auth-Sperre des Primärkeys. |
| `GEMINI_API_KEYS` | nein | — | Komma-Liste weiterer Keys, wird vor den beiden einzelnen Keys versucht. |
| `GEMINI_EMBED_MODEL` | nein | `gemini-embedding-001` | Muss zum Korpus passen (3072 Dimensionen). Ein Wechsel braucht einen Neu-Embed des ganzen Korpus. |
| `GEMINI_TEXT_MODEL` | nein | `gemini-2.5-pro` | Default für `callGemini` (Richter: Pre-Score, Synthese). |
| `GEMINI_USER_MODEL` | nein | `gemini-2.5-flash` | Modell der leserseitigen Antworten. |
| `ANTHROPIC_API_KEY` | nur bei Claude | — | Pre-Score und Master-Synthese, wenn das Backend `claude` ist. Die Leser-KI läuft über Gemini. |
| `CLAUDE_MODEL` | nein | `claude-sonnet-4-6` | |
| `FLASH_THINKING_BUDGET` | nein | `0` | Thinking-Budget für `gemini-2.5-flash` auf den Prosa-Endpunkten. Leerer Wert = Modell-Default. |
| `PRESCORE_BACKEND` | nein | `gemini` | `gemini` oder `claude`. |
| `PRESCORE_MODEL` | nein | `gemini-2.5-pro` | Gemini-Modell des Pre-Scores. |
| `PRESCORE_THINKING_BUDGET` | nein | `512` | |
| `SYNTHESIS_BACKEND` | nein | `gemini` | `gemini` oder `claude`. |
| `SYNTHESIS_MODEL` | nein | `gemini-2.5-pro` | |
| `RAG_QUERY_ENRICHMENT` | nein | an | `0` schaltet die Begriffs-Anreicherung der RAG-Query aus. |
| `RAG_QUERY_EXPANSION` | nein | an, sobald ein Key da ist | `0` lässt die Query-Erweiterung weg. |
| `RAG_RERANK` | nein | aus | `1` schaltet das Reranking ein. |
| `CORPUS_EXCLUDED_ENDPOINTS` | nein | `translate` | Komma-Liste. Diese Endpunkte landen nicht im Index. Die Markdown-Dateien bleiben im Repo. |

Schwellen der Auto-Kuratierung und neuer Begriffe. Alle optional, der
Admin kann sie zusätzlich in `content/admin-config.json` überlagern
(dafür braucht es `GITHUB_TOKEN`).

| Variable | Default |
|----------|---------|
| `AUTO_CURATE_AI_MIN` | `4` |
| `AUTO_CURATE_CORPUS_MIN` | `0.55` |
| `AUTO_CURATE_AI_REJECT` | `2` |
| `AUTO_CURATE_CORPUS_REJECT` | `0.30` |
| `AUTO_CURATE_WERK_MIN` | `0.55` |
| `AUTO_CURATE_CONCEPT_MIN` | `0.65` |
| `AUTO_CURATE_CONCEPT_REJECT` | `0.62` |
| `CONCEPT_NEW_DISTINCT_MIN` | `0.10` |
| `CONCEPT_NEW_EVIDENCE_SIM` | `0.70` |
| `CONCEPT_NEW_EVIDENCE_MIN` | `1` |

### Laufzeit, nur die Admin-Diagnose alter Hoster

| Variable | Bedeutung |
|----------|-----------|
| `NETLIFY_TOKEN`, `NETLIFY_SITE_ID` | Deploy-Status von Netlify im Admin. Netlify ist abgelöst. |
| `RENDER_API_KEY`, `RENDER_SERVICE_ID` | Deploy-Status des Render-Dienstes im Admin. Für den Coolify-Betrieb unnötig. |

### Nur Skripte und CI, nicht der Container

Diese Variablen liest der Express-Server nicht. Sie wirken in
`scripts/build-resonanzen-index.ts` und den Helfer-Skripten, wenn jemand den
Korpus lokal oder in GitHub Actions neu baut.

| Variable | Default | Wo |
|----------|---------|----|
| `EMBEDDINGS_REQUIRED` | aus | CI: Workflow rot, wenn kein Embedding entstand. |
| `CONCEPT_CAND_DISTINCT_MIN` | `0.10` | Begriffs-Kandidaten. |
| `CONCEPT_CAND_EVIDENCE_MIN` | `3` | |
| `CONCEPT_CAND_CLUSTER_SIM` | `0.78` | |
| `CONCEPT_CAND_MAX_FRACTION` | `0.20` | |
| `QUESTIONS_ANSWER_SIM` | `0.72` | Fragenansicht. |
| `ERKENNTNIS_CAND_DISTINCT_MIN` | `0.20` | Erkenntnis-Kandidaten. |
| `NOVELTY_THRESHOLD` | `0.70` | Novelty-Flag im Index. |
| `LINK_PRED_MIN_COOC` | `2` | Kanten-Vorhersage. |
| `API_BASE` | Render-URL | `scripts/auto-curate.ts`, `scripts/dedup-corpus.ts`. |
| `OPENAI_API_KEY` | — | `scripts/generate-timestamps.mjs`. |

`NODE_VERSION` steht in `render.yaml` und steuert dort die Node-Version.
Das Docker-Image pinnt davon unabhängig Node 22.13.0 im `FROM`
(Render/CI/`.nvmrc`: 24). Die Variable selbst liest der Server nicht.

---

## Was im Image liegt

- `dist/index.js` — Server-Bundle (esbuild, Packages extern).
- `dist/public/` — Vite-Build inklusive der committeten Korpus-JSONs und
  `ebook_content.md` als Fallback.
- `client/public` → Symlink auf `dist/public`, weil der RAG-Fallback den
  Pfad `client/public/…` relativ zum Working Directory erwartet.
- Produktions-`node_modules` aus dem Lockfile, reduziert auf die Pakete, die
  das Server-Bundle importiert (`express`, `pdf-lib`, `@anthropic-ai/sdk`)
  und deren Abhängigkeiten. Vite, esbuild, TypeScript, sharp und die
  React-Packages bleiben in der Build-Stage.

Der Prozess läuft als User `appuser` (UID 1001), nicht als root.
`/data` liegt nicht im Image. Compose hängt das Volume `ebook-data` dort ein.
