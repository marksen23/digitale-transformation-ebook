# Resonanzvernunft — Die Digitale Transformation

Philosophische Trilogie von Markus Oehring und die Web-App drumherum.
Der Buchtext bleibt das Werk. Die Seite lässt ihn lesen, im Begriffsnetz
erkunden und durch kuratierte Erkenntnisse fortschreiben.

- **Band I: Die Überführung** — Gilgamesch im digitalen Zeitalter
- **Band II: Der Ausgang** — Kant im Zeitalter der Maschinenvernunft
- **Band III: Die Rückbindung** — Resonanz im Zeitalter der Entfremdung

Produktion: <https://digitale-transformation-ebook.onrender.com>.
Kanonische Domain, sobald `CANONICAL_REDIRECT=1` nach dem DNS-Flip steht:
<https://digitale-transformation-ebook.de>.

## Wege

| Route | Was |
|---|---|
| `/` | Start, Cover, Erkenntnis des Tages, Newsletter |
| `/werk` | Werk, kapitelweise. `/werk/:chapter` springt in ein Kapitel |
| `/begriffsnetz` | Begriffsnetz |
| `/landkarte` | Wissens-Landkarte. Leser können hier einen Begriff oder eine Verbindung vorschlagen |
| `/erkenntnisse` | Bestätigte Erkenntnisse. `/erkenntnisse/:id` ist die feste, zitierfähige Adresse |
| `/fragen` | Offene Fragen, beantwortete und Anschlussfragen |
| `/werkstatt` | Gruppenrunde zu einem Begriff. Der Code in der Adresse ist der Zugang |
| `/duelle` | Drei Begriffspaare. Stimme und kurze Begründung |
| `/lesepfade` | Geführte Wege durch die Landkarte |
| `/dialoge` | Öffentliche Leser-Dialoge je Begriff |
| `/hoeren` | Kernsätze und Kapitelimpulse über die Sprachausgabe des Browsers |
| `/fortschreibung` | Druckbare Erkenntnisse nach Quartal und Begriff |
| `/zeitraffer` | Dichte der Karte über echte Korpus-Tage |
| `/admin` | Kuratierung, Kostenwache, Newsletter, Werkstatt, Duelle, Vorschläge. Dazu `/admin/health`, `/admin/metrics`, `/admin/monat`, `/admin/settings` |

Englisch, wo es übersetzt ist: Präfix `/en` (Start, Erkenntnisse, Landkarte, Begriffsnetz). Standard ist Deutsch.

## Aufbau

```
client/          React 19, TypeScript, Vite, Tailwind 4. Die Seiten liegen unter client/src/pages.
server/          Express. server/index.ts hört nur zu. Die Router hängt server/app.ts.
server/lib/      KI, Korpus, SEO. server/lib/storage.ts ist die eine Schnittstelle
                 für die privaten Dateien (Datei-Adapter, keine Datenbank).
content/         Rohtexte des Korpus.
client/public/   Committete JSONs. Zwischen Deploys liest der Server die wachsenden
                 Dateien live von GitHub-Raw.
```

Die Leser-KI spricht Gemini. Claude ist der Notnagel für die lebensnotwendigen
Flächen, wenn das Gemini-Kontingent leer ist (`VITAL_CLAUDE_FALLBACK`, Default an).
Embeddings sind `gemini-embedding-001`.

Private Daten (Newsletter, Werkstatt, Duelle, Vorschläge, Aufrufe) liegen nicht
im Repo. `DATA_DIR` setzt ihre Wurzel. Ein gesetzter Einzelpfad gewinnt.

## Lokal

```bash
pnpm install
pnpm dev          # Vite auf :3000, /api geht an den Server auf :3001
pnpm check        # tsc --noEmit
pnpm test         # Vitest
pnpm test:e2e     # Playwright-Smoke, startet den Dev-Server selbst
```

`pnpm build` rechnet den Korpus neu (Embeddings, Index, PDF) und ist der
CI-Weg, nicht der lokale Alltag und nicht der Render-Build.
`pnpm build:frontend` und `pnpm build:server` bauen nur App und Server.
`pnpm start` fährt `node dist/index.js`.

Weitere Skripte: `build:resonanzen-index`, `build:kernsatz-en`, `check:graph`,
`verify:concept-voice`, `snapshot:history`.

## Tests

`pnpm test` ist Vitest über Client, `scripts/` und `server/`.
`pnpm check` ist der Typecheck.

Die CI (`.github/workflows/ci.yml`) führt bei jedem Pull Request beides aus
und danach die Playwright-Smokes (`e2e/smoke.spec.ts`): `/`, `/werk`,
`/erkenntnisse`, eine feste Erkenntnis, `/werkstatt`, `/landkarte`.
Aufrufe an `/api` fängt der Smoke ab. Kein Gemini, kein Schreibrecht.

## Deploy

Render, Blueprint `render.yaml`. Nicht `pnpm build` auf Render: das würde
den Korpus neu einbetten. Der Dienst baut `pnpm build:frontend && pnpm build:server`
und startet `node dist/index.js`. Node im Blueprint: `24`.

`netlify.toml` leitet nur noch weiter. Details zum Dienst: `RENDER_DEPLOY.md`.
Eigenes Hosting daneben: `SELF_HOSTING.md`.

## Umgebung

Nichts davon ins Repo. Leer oder nicht gesetzt heißt der Default in der letzten Spalte.

### Schlüssel und Dienst

| Variable | Wo | Wozu | Wenn sie fehlt |
|---|---|---|---|
| `GEMINI_API_KEY` | Render, GitHub Actions Secret | Embeddings und Leser-KI | Keine KI, kein Index-Rebuild |
| `GEMINI_API_KEY_FALLBACK` | dasselbe, optional | Zweiter Key, anderes Billing, dasselbe Modell | Kein Wechsel bei gesperrtem Primärkey |
| `GEMINI_API_KEYS` | optional | Komma-Liste weiterer Gemini-Keys | Nur die beiden oben |
| `ANTHROPIC_API_KEY` | Render, Actions Secret | Claude-Notnagel und `*_BACKEND=claude` | Notnagel und Claude-Kuratierung aus |
| `GITHUB_TOKEN` | Render (PAT, Scope `repo`) | Korpus-Schreiben, Live-Append | Antworten bleiben flüchtig. In Actions ist das der eingebaute Token |
| `ADMIN_TOKEN` | Render **und** GitHub Actions Secret, derselbe Wert | `/admin`. Auto-Curate (`.github/workflows/auto-curate.yml`) und der Lauf „Reife Kanten erheben" (`auto-promote-edges.yml`) brechen ohne das Secret rot ab | Kein Admin, keine tägliche Kuratierung |

### Kosten, Speicher, Messung

| Variable | Wo | Wozu | Wenn sie fehlt |
|---|---|---|---|
| `AI_DAILY_BUDGET_REQUESTS` | Render, optional | Tageslimit der Leser-Anfragen (UTC). Leer oder `0`: kein Limit | Unbegrenzt |
| `AI_DAILY_TOKEN_BUDGET` | Render, optional | Tageslimit der Tokens, sonst Schätzung aus der Länge | Unbegrenzt |
| `AI_KILL_SWITCH` | Render | `1` schaltet ask, analyse, passage-resonanz, graph-chat, weiterdenken, enkidu und translate ab (503). Blueprint-Default `0` | KI läuft |
| `DATA_DIR` | Render, optional | Wurzel der privaten Dateien, zum Beispiel eine Persistent Disk | `data/` im Arbeitsverzeichnis. Ohne Disk ist das nach einem Redeploy weg |
| `NEWSLETTER_STORE_PATH` | optional | Gewinnt vor `DATA_DIR` für die Abonnenten | `DATA_DIR/newsletter/subscribers.json` |
| `WERKSTATT_STORE_PATH` | optional | Werkstatt-Runden | `DATA_DIR/werkstatt/sessions.json` |
| `DUELL_STORE_PATH` | optional | Duell-Stimmen | `DATA_DIR/duelle/votes.json` |
| `VORSCHLAG_STORE_PATH` | optional | Leser-Vorschläge | `DATA_DIR/vorschlaege/proposals.json` |
| `VIEW_COUNT_PATH` | optional | Aufrufe der Erkenntnisse, nur `id → Zahl` | `DATA_DIR/views/erkenntnisse.json` |
| `VITE_ANALYTICS_ENDPOINT` | Render, **zur Build-Zeit** | Basis-URL von Umami, mit `https://`. Script: `{endpoint}/umami` | Kein Script im HTML |
| `VITE_ANALYTICS_WEBSITE_ID` | Render, **zur Build-Zeit** | Website-ID aus Umami. Keine ID im Repo | Kein Script, solange nicht beide gesetzt sind |
| `UMAMI_API_URL` | Render oder Coolify, optional | Basis der Umami-API, mit `https://`, ohne `/api` am Ende | `/admin/monat` zeigt keine Besuche |
| `UMAMI_API_TOKEN` | dasselbe, optional | Bearer-Token der Umami-API. Nicht die Website-ID | Keine Besuche |
| `UMAMI_WEBSITE_ID` | dasselbe, optional | Website-ID, dieselbe wie `VITE_ANALYTICS_WEBSITE_ID` | Keine Besuche |

Ohne Script tun `newsletter-signup`, `erkenntnis-share`, `lesepfad-start`
und `duell-vote` nichts.

### Newsletter (Brevo)

Ohne Anbieter wird keine Mail geschickt. Anmeldungen bleiben `pending`,
das Formular sagt das. Empfehlung: [Brevo](https://www.brevo.com) (EU,
Free-Tarif etwa 300 Mails am Tag). `NEWSLETTER_PROVIDER=brevo`, dazu
`NEWSLETTER_API_KEY` und `NEWSLETTER_FROM`. Resend und SMTP gehen ebenfalls.
`NEWSLETTER_SCHEDULE=1` prüft ab 06:00 UTC die tägliche Ausgabe, sonntags
die Woche. Blueprint-Default ist `0` (nur der Knopf im Admin).

### Weiter, meist schon im Blueprint

| Variable | Default | Wozu |
|---|---|---|
| `SITE_URL`, `VITE_SITE_URL` | `https://digitale-transformation-ebook.de` | Kanonische Links, Mails, Zitate. `VITE_` gilt zur Build-Zeit |
| `VITE_RESONANZVERNUNFT_URL` | `https://resonanzvernunft.com` | Ziel der Brücke zur Denkrichtung. `VITE_` gilt zur Build-Zeit, der Server liest denselben Namen zur Laufzeit |
| `VITE_RESONANZVERNUNFT_LIVE` | `0` | `1` zeigt die Bereichsleiste und die Begriffs-Links. Erst setzen, wenn die Domain live ist, dann neu bauen |
| `CANONICAL_REDIRECT` | `0` | `1` erst nach dem DNS-Flip: 301 von onrender/netlify auf die de-Domain |
| `NODE_ENV` | `production` auf Render | HSTS und statische Pfade |
| `PORT` | `3000` | Listen-Port |
| `GEMINI_EMBED_MODEL` | `gemini-embedding-001` | Modellwechsel braucht einen neuen Vektorraum |
| `GEMINI_USER_MODEL` | `gemini-2.5-flash` | Leser-KI |
| `GEMINI_TEXT_MODEL` | `gemini-2.5-pro` | Richter (Pre-Score, Synthese) |
| `VITAL_CLAUDE_FALLBACK` | an | `0` schaltet den Notnagel aus |
| `GITHUB_REPO_OWNER`, `GITHUB_REPO_NAME`, `GITHUB_REPO_BRANCH` | `marksen23`, `digitale-transformation-ebook`, `main` | Ziel der GitHub-Schreibzugriffe |

Schwellen der Kuratierung (`AUTO_CURATE_*`, `PRESCORE_*`, `SYNTHESIS_*`,
`CONCEPT_NEW_*`) haben Defaults im Code und lassen sich über die Umgebung
oder `/admin/settings` verschieben. Sie stehen nicht im Blueprint.

### Brücke nach resonanzvernunft.com

Die Denkrichtung und das Metawerk haben eine eigene Seite. Hier bleibt das
Werk. Die Leiste und die Links „Auf resonanzvernunft.com“ unter Resonanzvernunft,
Resonanzimperativ, Weltfaltung und der Prinzip-Gruppe Schattenlicht sind aus,
bis `VITE_RESONANZVERNUNFT_LIVE=1` beim Frontend-Build gesetzt ist.

Bestimmungen aus `content/metawerk/` erscheinen auf dieser Seite nicht als
HTML. Ihr Canonical liegt deshalb nicht hier. Steht die Brücke an, nennt
`llms-full.txt` die andere Adresse.

Ein Push auf `main`, der `content/metawerk/**`, `prompts/metawerk/spannungen.json`
oder `client/src/data/conceptGraph.ts` trifft, ruft den Deploy-Hook der
anderen Seite. Secret `RENDER_DEPLOY_HOOK_RESONANZVERNUNFT` (GitHub Actions).
Fehlt es, überspringt der Push den Aufruf und vermerkt das in der Step-Summary.
Ein manueller Start ohne Secret schlägt fehl; `dry_run` prüft nur, ob das
Secret gesetzt ist. Die Hook-URL erscheint in keinem Log.

## Lizenz

Die Werke von Markus Oehring. Alle Rechte vorbehalten.
Details unter `/lizenz`.
