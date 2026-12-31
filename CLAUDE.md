# Resonanzvernunft — Digitale Transformation

Ein deutsches Philosophie-eBook mit interaktivem Begriffsnetz, semantischer
Korpus-Suche und KI-gestütztem Dialog. Diese Datei ist das Bindeglied für
neue Claude-Sessions — egal ob Desktop, Web (claude.ai/code) oder Mobile.

---

## TL;DR Tech-Stack

- **Frontend**: React 19 + TypeScript + Vite (PWA via vite-plugin-pwa)
- **Backend**: Express (auf Render gehostet) — API + Frontend-Auslieferung
- **Hosting-Topologie (öffentliches Hosting: Render seit 2026-06-23, Netlify abgelöst)**:
  - **Nur lokale Tests, nie öffentlich**: Coolify-Route auf Markus' ASUS, `ebook.localhost`.
  - **Render** hostet ALLES — `digitale-transformation-ebook.onrender.com`
    (bezahlter Always-On-Plan, kein Cold-Start). Express serviert das Frontend
    (`express.static` + SPA-Fallback) UND die API (`/api/*` same-origin, kein Proxy).
  - **Korpus-Daten live**: die zwischen Deploys wachsenden JSONs (resonanzen-*,
    Embeddings, concept-edges/nodes, werk-chunks) liefert `server/lib/rawAssets.ts`
    aus GitHub-Raw (TTL-Cache) — frisch ohne Redeploy (Render ignoriert
    `client/public/**` in den buildFilters). Eingebackene Kopie = Fallback.
    **Gelesen wird der Branch aus `GITHUB_REPO_BRANCH` — auf Render
    `korpus-live`, nicht `main`.** Siehe Fallstrick #21.
  - **Netlify**: abgelöst. `netlify.toml`/`scripts/netlify-ignore.sh` bleiben als
    deprecated-Historie. Grund: Netlify rechnete Build-Minuten ab + jeder Daten-
    Commit triggerte einen Rebuild (Deploy-Churn); Render ist flat-cost.
- **KI-Backends**: Anthropic Claude (Endpoints), Google Gemini (Embeddings)
- **Korpus-Store**: Markdown-Files unter `content/resonanzen/raw/`, plus
  generierte Indices unter `client/public/resonanzen-*.json`
- **CI**: GitHub Actions (`.github/workflows/validate-corpus.yml`) baut Index +
  Embeddings nach jedem KI-Eintrag.

---

## Häufige Tasks

### Build / Run lokal

```bash
pnpm install
pnpm dev                  # Vite Dev-Server auf :3000
pnpm check                # TypeScript strict-check ohne Emit
pnpm build                # Full: Index + Frontend + Server
pnpm build:server         # Nur Server-Bundle (für Render)
pnpm build:resonanzen-index   # Nur Index-Rebuild
```

### Tests

Vitest ist in Betrieb: `pnpm test` (= `vitest run`) läuft über
`client/src/**/__tests__`, `scripts/__tests__` und `server/__tests__` —
maßgeblich ist die Include-Liste in `vitest.config.ts`. Reine Logik gehört
nach `scripts/lib/*-utils.ts`, damit sie ohne IO testbar bleibt.

**Bewusst ohne Zahlenangabe.** Hier stand zweimal eine konkrete Anzahl von
Test-Files und Tests, und sie war beide Male nach wenigen Wochen falsch
(zuletzt „46 Files / 372 Tests", während es 71 / 443 waren). Die Zahl sagt
niemandem etwas, was `pnpm test` nicht in zwei Sekunden genauer sagt — sie
erzeugt nur den Eindruck von Aktualität, den dieses Dokument dann nicht hält.

Zusammen mit `pnpm check` (= `tsc --noEmit`) bilden die Tests das Quality-Gate:
`.github/workflows/ci.yml` führt bei **jedem** Pull Request beide aus, und ein
roter `pnpm check` blockiert damit jeden PR im Repo.

Seit 12.12.2026 deckt `pnpm check` auch **`scripts/**`** ab. Davor stand in
`tsconfig.json` nur `scripts/metawerk/**/*`: die Build- und CLI-Skripte — also
`build-resonanzen-index.ts`, `build-werk-chunks.ts`, `build-search-index.ts`,
alle `scripts/lib/*` — wurden **nie** typgeprüft, und ein grünes `pnpm check`
sagte über sie nichts. Beim Umstellen fielen genau drei Fehler an: `API_BASE`
und `APPLY` kollidierten zwischen `auto-curate.ts` und `dedup-corpus.ts` (beide
Dateien hatten kein einziges `import`/`export`, TypeScript behandelte sie als
globale Skripte — ein `export {}` am Ende macht sie zu Modulen, ohne
Laufzeit-Effekt), und `MAX_CHUNK_CHARS` in `build-werk-chunks.ts` war toter
Code: die im Kommentar beschriebene Solo-Chunk-Regel für Sätze über 600 Zeichen
war nie implementiert. Der Kommentar sagt das jetzt; die Regel nachzubauen
würde jede Chunk-ID ändern und ein Re-Embedding des Werks erzwingen.

---

## Architektur in einer Folie

```
Browser (Netlify)                  Render-Server (Express)
─────────────────                  ───────────────────────
 React SPA                          POST /api/path-analyse
  │  Klick KI-Tool                  POST /api/analyse
  ▼                                 POST /api/graph-chat
 fetch /api/...                     POST /api/enkidu/*
  │                                 ─────────────────────
  └─proxy─────────────►            ▼
                                    Claude API
                                    Gemini API (Embeddings)
                                    │
                                    ▼
                                    GitHub Contents API:
                                    – content/resonanzen/raw/{endpoint}/.../{id}.md
                                    – client/public/resonanzen-index.json
                                    (Live-Append, schreibt incrementell)

                                    GitHub Action validate-corpus.yml:
                                    – Volle Index- + Embedding-Rebuild
                                    – Cross-Links, near-duplicates, holdout
                                    – snapshot-commit von corpus-guardian-bot
```

---

## Kritische Env-Variablen

| Variable | Wo gesetzt | Pflicht? | Sym­ptome wenn falsch |
|----------|-----------|----------|------------------|
| `GEMINI_API_KEY` | Render Env, GitHub Repo-Secrets | ja | Keine Embeddings; bei CI: rote Action mit „FATAL 0 erfolgreiche Embedding-Calls". Bei `402 Payment Required` („prepayment credits are depleted“): Prepaid-Guthaben in AI Studio aufgebraucht → aufladen. Bei `403 dunning / PERMISSION_DENIED`: GCP-Projekt-Billing gesperrt. In beiden Fällen hilft `GEMINI_API_KEY_FALLBACK` (siehe Fallstrick #9). |
| `GEMINI_API_KEY_FALLBACK` | Render Env, GitHub Repo-Secrets | nein | Zweiter Key auf anderem GCP-Projekt (eigenes Billing). Der shared `embeddingClient` rotiert automatisch darauf, wenn der Primärkey billing/auth-blockiert ist. SELBES Modell → vektorkompatibel. Auch Komma-Liste via `GEMINI_API_KEYS` möglich. |
| `GITHUB_TOKEN` (PAT mit `repo` scope) | Render Env | ja für Live-Append | Server-Logs: `[resonanzLog] skipped (no token)`. KI-Outputs landen nicht im Korpus. Heartbeat auf `/admin/health` zeigt `githubTokenPresent: false`. |
| `ANTHROPIC_API_KEY` | Render Env | ja | 500-Fehler bei jeder KI-Anfrage |
| `ADMIN_TOKEN` | Render Env + GitHub Repo-Secrets | ja für `/admin` und den Auto-Curate-Workflow | Ohne Render-Env kein Admin-Login. Ohne GitHub-Secret schlägt `.github/workflows/auto-curate.yml` rot fehl (früher stiller Skip mit Exit 0, Lauf erschien grün, `raw`-Pool wuchs weiter). Gleicher Wert in beiden Stellen. Siehe Fallstrick #14. |
| `EMBEDDINGS_REQUIRED` | nur im CI gesetzt (Workflow-YAML) | nein | Wenn 1 + 0 Embeddings: Workflow rot. Wenn 0/leer: Soft-warn auf Netlify-Build. |
| `GEMINI_EMBED_MODEL` | optional ENV-Overwrite | nein | Default `gemini-embedding-001`. Falls Google das Modell deprecaten: hier umschalten ohne Code-Change. |
| `AUTO_CURATE_*` | optional Render Env | nein | Schwellen für `/api/admin/auto-curate`: `AI_MIN` (**3** — seit 26.12.2026 von 4 gesenkt), `CORPUS_MIN` (0.55), `AI_REJECT` (2), `CORPUS_REJECT` (0.30), `WERK_MIN` (0.55), `CONCEPT_MIN` (0.65 — seit 2026-06-22 von 0.68 gesenkt: bei 0.68 saßen 29 sonst freigabefähige Einträge in der Totzone [0.62,0.68), cn-Median im Pool ist 0.703), `CONCEPT_REJECT` (0.62). Niedriger = aggressivere Auto-Freigabe. Default konservativ. **Gemessen am 26.12.2026 (`pnpm verify:auto-curate`, ruft den echten
`classifyForAutoCurate` auf), danach von Markus auf 3 gesetzt:** Bei `AI_MIN` 4
gab das Gate **nichts** frei — im `raw`-Pool steht keine 4 und keine 5
(1×27 · 2×12 · 3×225), alles ab 4 ist längst abgeflossen. Bei 3 fließen **156
der 264 `raw`-Einträge** ab, 108 bleiben beim Menschen, **null** werden
abgelehnt. Die 156 halten alle drei Anker: `corpusVoice` ab 0.682 (Schwelle
0.55, Median 0.758), `werkVoice` ab 0.756, `conceptVoice` ab 0.650. Begründung
der Höhe: **83 % des menschlich kuratierten Korpus liegen bei ≥ 3** gegen 30 %
bei ≥ 4 — 4 war strenger als die eigene Kuratierungspraxis, 3 trifft sie. Die
null Ablehnungen sind Absicht: die Einträge mit `ai_score ≤ 2` sind die
redaktionellen aus Fallstrick #14, die `needsHumanDecision` abfängt. Hier
stand „Senken flutet nicht". Das stimmte für die Anker und nicht für Serien:
**74 der 156** waren Varianten bereits veröffentlichter Master-Synthesen, 26
davon aus einem einzigen Gesprächsfaden (`lm-spiegel+zeit+sein+werden`), und
`werden ↔ zeit` wäre von 4 auf 30 kuratierte Belege gesprungen. Der Echo-Wächter
sieht solche Serien nicht. Seit 26.12.2026 gehen Varianten eines kuratierten
Masters deshalb auf `review` (`synthesizedVariants`, Pflicht-Argument von
`classifyForAutoCurate`); von Hand freigeben bleibt möglich. Es bleiben **82**
Freigaben. Grenze der Regel: sie kennt nur, was in `master_of` steht — eine neue
Serie an einem Anker fällt bis zur nächsten Master-Synthese nicht darunter.

**Der Default steht an EINER Stelle**: `CONFIG_FIELDS` in
`server/lib/adminConfig.ts`. Bis zum 26.12.2026 stand jeder Default zweimal da —
einmal im Feld (fürs Admin-Formular) und einmal als Literal im
`numOverride`-Aufruf (fürs Gate). Wer nur eine Stelle änderte, bekam ein
Formular, das 3 anzeigt, und einen Schutzwall, der mit 4 rechnet; der Bruch aus
#25. Wächter: `server/__tests__/adminConfigDefaults.test.ts` vergleicht beide
Seiten, ohne eine Zahl festzuschreiben (die Höhe einer Schwelle ist eine
Autoren-Entscheidung, ihre Einheitlichkeit nicht). **Vorrang bleibt:**
gespeicherter Override aus `/admin` → Render-Env → Code-Default. Steht live ein
Override oder eine Env-Variable, gilt die und nicht dieser Default. `CONCEPT_*` = dritter (Begriffs-)Anker des triangulierten Schutzwalls. |
| `CONCEPT_NEW_*` | optional Render Env | nein | Schutzwall für **neue Begriffe** (`/api/admin/propose-concept`, Phase 5c): `DISTINCT_MIN` (0.10 — min. Distinktheit `1−maxCosine` zu bestehenden Begriffen, kein Beinah-Duplikat), `EVIDENCE_SIM` (0.70 — Cosine-Schwelle, ab der eine kuratierte Resonanz den Begriff „trägt"), `EVIDENCE_MIN` (1 — min. Anzahl tragender kuratierter Erkenntnisse). Höher = strenger. |
| `CONCEPT_CAND_*` | optional (Build/CI Env) | nein | Schwellen der **Auto-Begriffs-Kandidaten** (`scripts/lib/concept-candidates-utils.ts:computeConceptCandidates`, geschrieben von `build-resonanzen-index.ts:writeConceptCandidates` → `resonanzen-concept-candidates.json`): `DISTINCT_Q` (**0.25** — Quantil der gemessenen Distinktheits-Verteilung, das schneidet; seit 12.12.2026 **statt** einer absoluten Schwelle, siehe Fallstrick #19), `DISTINCT_MIN` (ungesetzt; gesetzt = absoluter Notausgang, übergeht `DISTINCT_Q`), `EVIDENCE_MIN` (3 — min. Clustergröße), `CLUSTER_SIM` (0.78 — Greedy-Cosine-Schwelle), `MAX_FRACTION` (0.20 — Cluster, die einen größeren Bruchteil des kuratierten Korpus spannen, werden als Prompt-Template-Moden verworfen), `NOUN_SHARE` (0.40 — Mindest-Nomen-Anteil des Labels in diesem Korpus; gemessene Lücke 32 % → 49 %). Advisory-Artefakt, nur Vorbefüllung fürs Propose-Formular. |
| `GRAVITATION_MIN_CO` | optional (Build/CI Env) | nein | Mindest-Kookkurrenz (Default 2), ab der ein Begriffspaar im **Gravitations-Verlauf** (`client/public/concept-gravitation.json`, Phase A) als werdende Verbindung zählt — gleiche Schwelle wie `MIN_CO` in `LandkartePage.tsx`. Eine Änderung macht ältere Punkte unvergleichbar; der Build warnt dann sichtbar und schreibt den Verlauf trotzdem weiter. |
| `RIPENESS_*` | optional (Build/CI Env) | nein | Schwellen der **Reifegrade werdender Verbindungen** (`scripts/lib/concept-ripeness-utils.ts:computeEdgeRipeness` → `client/public/concept-ripeness.json`, Phase B): `DEGREE_MIN` (3 — Zahl verschiedener weiterer Begriffe, die die tragenden Einträge berühren), `SPREAD_MIN` (0.5), `ENDPOINT_SPREAD_MIN` (**0.5** — Gleichmäßigkeit über die `endpoint`-Felder; die Bedingung, die den Zweck heute tatsächlich erfüllt), `PERSISTENCE_MIN` (3 — aufeinanderfolgende Tagespunkte am Ende des Gravitations-Verlaufs), `EVIDENCE_MIN` (3 — **Gelegenheiten**, nicht Einträge), `LIFT_MIN` (1.5 — beobachtet/erwartet). **`SPREAD_MIN` schneidet heute nichts**, was `DEGREE_MIN` nicht schon schneidet (gemessen: 12 verworfene Paare, alle mit degree 1; die 25 darüber liegen bei 0.890–1.000) — siehe `docs/begriffs-reifung.md` → 10. Advisory: `::notice::` im Rebuild, kein Gate. |
| `AUTO_PROMOTE_EDGE_MAX` | `/admin/settings` (Override) oder Render Env | nein | Wie viele **reife** Verbindungen der Automat je Lauf erhebt (Phase D, `.github/workflows/auto-promote-edges.yml` → `/api/admin/auto-promote-edges`). **Default 0 = aus**: der tägliche Lauf meldet dann nur, was wartet. Höchstens 5. Der Automat hat keine eigene Reife-Schwelle, er liest `ripe` aus `concept-ripeness.json` (`RIPENESS_*`). Eingeschaltet wird der Lauf **rot**, wenn die Datei älter als 7 Tage ist oder nicht nach Gelegenheiten zählt. |
| `QUESTIONS_ANSWER_SIM` | optional (Build/CI Env) | nein | Cosine-Schwelle (Default 0.72), ab der ein *späterer* Eintrag als „Antwort" auf die Schlussfrage eines früheren gilt (`build-resonanzen-index.ts:writeQuestions` → `resonanzen-questions.json`, Fragenansicht `/fragen`, Erkenntnisse-Phase 1). Höher = strenger (weniger „beantwortet"). |
| `ERKENNTNIS_CAND_DISTINCT_MIN` | optional (Build/CI Env) | nein | Distinktheits-Schwelle (Default 0.20; `1−maxCosine` der Antwort zum kuratierten Kanon) für **Erkenntnis-Kandidaten** (`build-resonanzen-index.ts:writeErkenntnisCandidates` → `resonanzen-erkenntnis-candidates.json`, Erkenntnisse-Phase 2). Antwort-zentrisch: eine Antwort, die offene Fragen löst + distinkt ist. Admin destilliert Kernsatz + bestätigt (`/api/admin/{distill,confirm}-erkenntnis` → `resonanzen-erkenntnisse.json`). Höher = selektiver. |
| `PRESCORE_*` / `SYNTHESIS_*` | optional Render Env | nein | **LLM-Anbieter** für Pre-Scoring bzw. Master-Synthese. `_BACKEND` = `gemini` (Default) \| `claude`. `PRESCORE_MODEL` (Default `gemini-2.5-pro`) / `SYNTHESIS_MODEL` (Default `gemini-2.5-pro`) wählt das Gemini-Modell. **Bewusst `pro` (nicht `flash`):** die Resonanzen erzeugt `gemini-2.5-flash` — ein stärkeres, anderes Modell als Richter vermeidet Selbst-Bewertungs-Bias. `GEMINI_TEXT_MODEL` setzt den globalen `callGemini`-Default. Provider-Wechsel deploy-frei via ENV (`server/lib/geminiText.ts`, `claudeClient.ts`). |
| `VITAL_CLAUDE_FALLBACK` | optional Render Env | nein | **Claude als Notnagel für die lebensnotwendigen Leser-Flächen** (`ask`, `enkidu`, `analyse`, `dialog`). Default **an**; `0` schaltet ab. Greift NUR bei erschöpftem Gemini-Kontingent (`classifyError` → `billing`/`quota`, nachdem alle Gemini-Keys rotiert wurden), nicht bei transienten Fehlern. `passage`, `translate` und `werkRetrieval` bleiben bewusst ohne — siehe „Notnagel-Politik“. |
| `VITE_RESONANZVERNUNFT_URL` | Render Env (Build + Laufzeit), Default `https://resonanzvernunft.com` | nein | Ziel der Brücke zur Denkrichtung. Ungültige Werte fallen auf die Default-Domain zurück. |
| `VITE_RESONANZVERNUNFT_LIVE` | Render Env, Blueprint-Default `0` | nein | `1`/`true`/`yes`/`on` zeigt die Bereichsleiste und die Links „Auf resonanzvernunft.com“ an Resonanzvernunft, Resonanzimperativ, Weltfaltung und der Prinzip-Gruppe Schattenlicht. Vite brennt das ins Frontend — nach dem Umschalten neu bauen. Der Server liest dasselbe Flag zur Laufzeit (`llms-full.txt`). |
| `METAWERK_REPO_BRANCH` | optional Render Env, Default `main` | nein | Branch, aus dem `server/lib/rawAssets.ts` die **Metawerk**-Artefakte live liest (heute nur `metawerk-apparat.json`). Bewusst getrennt von `GITHUB_REPO_BRANCH`: der Korpus wächst auf `korpus-live`, das Metawerk auf `main` (Fallstrick #21). Falsch gesetzt = der Begründungsgang zeigt live einen anderen Stand als `main`; am 26.12.2026 trug die Datei auf main 15 Einträge und auf korpus-live **null**. Wächter: `server/__tests__/rawAssets.test.ts`. |
| `RENDER_DEPLOY_HOOK_RESONANZVERNUNFT` | GitHub Actions Secret, nicht Render | nein | Deploy-Hook der Static Site resonanzvernunft.com. Workflow `.github/workflows/resonanzvernunft-deploy.yml` postet ihn bei Push auf `main`, der `content/metawerk/**`, `prompts/metawerk/spannungen.json` oder `client/src/data/conceptGraph.ts` trifft, sowie bei `workflow_dispatch`. Fehlt das Secret, überspringt ein Push weich (Exit 0, Hinweis in der Step-Summary); ein manueller Start schlägt fehl. `dry_run` prüft nur, ob das Secret gesetzt ist. Die URL nie loggen. |
| `SYNC_PR_TOKEN` | GitHub Actions Secret, nicht Render | nein | Fine-grained PAT auf dieses Repo (Contents: write + Pull requests: write) für die beiden Sync-Workflows zwischen `main` und `korpus-live`. Fehlt es, laufen PR und Push über `GITHUB_TOKEN`: der Daten-Sync-PR bleibt bei **null Checks**, und der Code-Sync-Push startet **keinen** `validate-corpus`-Lauf. Beide Workflows warnen dann sichtbar. **Seit 26.12.2026 kostet das Fehlen nur noch Sichtbarkeit, nicht Sicherheit:** `sync-korpus-live.yml` fährt `pnpm check` + `pnpm test` selbst, am zusammengesetzten Baum, und meldet das Urteil als PR-Kommentar; ein rotes Gate macht den Lauf rot. Siehe Fallstrick #18. Siehe Fallstrick #18. |
| `LESER_BACKEND` | GitHub Actions **Variable**, nicht Render | nein | Wer im Leser-Lauf (`.github/workflows/leser-lauf.yml`, `scripts/leser-lauf.ts`) die Lesertexte schreibt: `gemini` (Default, `gemini-2.5-pro`) oder `claude`. Der Lauf stellt der Live-Seite jeden zweiten Tag rund 16 Fragen; seine Einträge tragen `context_meta.leser_lauf` (gesetzt über die Kopfzeile `X-Leser-Lauf`, `server/lib/leserLauf.ts`). Abgeschickt wird nur auf `main`; ein PR am Lauf zeigt nur eine Probe. Siehe `tools/persona-run/README.md`. |
| `EINGANG_REPO` / `EINGANG_BRANCH` | optional Render Env, **noch nicht setzen** | nein | Privates Repository (`owner/name`), in das `logResonanz` neue Leser-Eingaben schreibt statt ins öffentliche; dann auch kein Eintrag im öffentlichen Index (`server/lib/eingang.ts`). Der Server schreibt die Gate-Werte als `ingest_scores` ins Markdown (Rechnung in `shared/voiceScores.ts`, dieselbe wie im Rebuild), und `/api/admin/auto-curate` entscheidet die Einträge im Eingang mit: Freigabe verschiebt samt Prüfpfad ins öffentliche Repository, Ablehnung bleibt privat (`server/routes/admin/eingang.ts`). Schritte 1 bis 3 von 5 aus `docs/eingang.md`; **bisher nur gegen eine Attrappe geprüft**, die Liste „Vor dem Einschalten" dort nennt, was an einem echten Repository zu belegen ist. Der `GITHUB_TOKEN` braucht Schreibrecht auf beide Repositories. Ein unlesbarer Wert schreibt nirgends hin, auch nicht ersatzweise öffentlich (`lastFailure` nennt den Grund). `/admin/health` zeigt `eingang: public \| eingang \| invalid`. |
| `METAWERK_PAT` | GitHub Actions Secret, nicht Render | nein | Fine-grained PAT auf dieses Repo (Contents: write + Pull requests: write) für `.github/workflows/metawerk.yml`. Fehlt es, laufen Push und Draft-PR über `GITHUB_TOKEN`; GitHub startet an so erzeugten PRs keine Workflows → `ci.yml` bleibt bei null Checks. Der Workflow warnt dann sichtbar. Siehe Fallstrick #18. |

---

## Bekannte Fallstricke + Diagnose-Pfade

### 1. „Embeddings fehlen auf /admin/health" oder „Diagnose-Banner zeigt Gemini-Key fehlt"

**Diagnose-Reihenfolge:**

1. `curl -s https://digitale-transformation-ebook.netlify.app/resonanzen-index.json | head -c 200`
   - Wenn `count` < aktueller Korpus-Größe ODER `generatedAt` älter als ein Tag: **Netlify hat veraltetes File**. Siehe Punkt 4.
2. `curl -s -o /dev/null -w "%{size_download}\n" https://digitale-transformation-ebook.netlify.app/resonanzen-embeddings.json`
   - Wenn < 1000 Bytes: leerer Stub. CI hat noch nie erfolgreich Embeddings committed. Action-Log prüfen.
3. Falls Live + komittiert OK: Browser-Cache + Service-Worker-Cache reset (PWA-Cache hält die alte Datei).

### 2. „KI-Outputs werden nicht in den Korpus übernommen" (Live-Append broken)

Symptom: KI-Endpoint antwortet User korrekt, aber kein neuer `log(resonanz):` Commit auf GitHub.

**Diagnose:**

1. `/admin/health` (live, Token) → Block „Resonanz-Health":
   - `githubTokenPresent`: false → PAT in Render-Env fehlt/expired
   - `successCount` stagniert: KI-Calls erreichen Server gar nicht
   - `failureCount` steigt + `lastFailure.reason: "401 Bad credentials"`: PAT ungültig/expired
   - `failureCount` steigt + `lastFailure.reason: "403 ..."`: PAT-Scope fehlt (`repo` braucht's)
2. Render Dashboard → Service → **Environment** → `GITHUB_TOKEN` setzen mit frisch erzeugtem PAT (https://github.com/settings/tokens, Scope `repo`)
3. Service muss redeployt werden, damit neue ENV greift

### 3. „CI-Workflow grün, aber kein Snapshot-Commit auf main"

Häufigste Ursache: `git pull --rebase` scheitert mit unstaged files. Siehe
`.github/workflows/validate-corpus.yml` — der Commit-Step muss ALLE
Build-Artefakte adden vor dem rebase, oder `--autostash` benutzen.

### 4. „Netlify deployt nicht / serviert alte Daten"

Häufige Ursache: **Production branch** in Netlify auf falschen Branch gesetzt
(z. B. `claude/<irgendwas>` statt `main`). Check unter Netlify → Site
configuration → Build & deploy → Continuous deployment → **Branches and
deploy contexts**. Plus: prüfen ob Split Testing aktiv ist.

### 5. „Render-Build timed out"

Render's `buildCommand` darf **nicht** `pnpm build` / `npm run build` sein
(das ruft auch den Index-Build mit Gemini-Calls auf). Render baut Frontend
+ Server mit dem gefrorenen Lockfile — die Zeile steht in `render.yaml`
(`corepack` + `pnpm@10.4.1` + `pnpm install --frozen-lockfile` +
`pnpm build:frontend && pnpm build:server`). Node-Version dort: `24` (wie CI und `.nvmrc`). Der Render-Service ist nicht mit der Blueprint verknüpft: Build Command und Node-Version gelten, wie sie im Dashboard stehen (siehe `RENDER_DEPLOY.md`).

### 6. „Netlify-Deploy-Kosten explodieren / Gemini-Quota wird bei jedem Deploy verbraucht"

**Exakt derselbe Fehler wie #5, nur für Netlify.** Die `netlify.toml`-
`command` darf **nicht** `pnpm build` sein — das rechnet bei JEDEM Deploy
den ganzen Korpus + alle Embeddings (Gemini-Calls!) + das PDF neu, obwohl
die GitHub-Action das längst getan und die JSONs nach `client/public/`
committet hat. Netlify braucht nur den Frontend-Build:

```toml
[build]
  command = "pnpm install && pnpm build:frontend"   # = nur vite build
```

`vite` kopiert die committeten Korpus-JSONs aus `client/public/` nach
`dist/public` — kein Neurechnen nötig. Zusätzlich überspringt
`scripts/netlify-ignore.sh` (als `ignore =` in netlify.toml) Deploys ganz,
wenn ein Commit nichts Frontend-Relevantes ändert (nur `server/`,
`scripts/`, `content/`, `*.md`). Korpus-Daten-Updates unter
`client/public/*.json` deployen weiterhin. (Behoben 2026-06-08.)

### 7. „corpus-guardian-bot kann nicht auf main pushen (GH006 protected branch)"

Wenn `main` eine **Branch-Protection mit PR-Pflicht** hat (`required_pull_request_reviews`
+ `required_status_checks`), scheitert der CI-Commit-Step mit
`GH006: Protected branch update failed ... Changes must be made through a
pull request`. Der Bot nutzt den Actions-`GITHUB_TOKEN` (kein Admin) und ist
der PR-Pflicht unterworfen. **Admin/Owner-Pushes gehen durch** (`enforce_admins:
false`) — deshalb funktionieren manuelle Pushes, aber der Bot nicht.

Die ganze Auto-Pipeline (Live-Append, Tages-Snapshot, CI-Rebuild) ist auf
**direkte Bot-Pushes** ausgelegt — PR-Pflicht ist damit unvereinbar (niemand
reviewt jeden Snapshot). Fix (eine Variante wählen):

- **Empfohlen** — die zwei blockierenden Anforderungen entfernen, force-push-
  Schutz behalten:
  ```bash
  gh api -X DELETE repos/<owner>/<repo>/branches/main/protection/required_pull_request_reviews
  gh api -X DELETE repos/<owner>/<repo>/branches/main/protection/required_status_checks
  ```
  Oder per UI: Settings → Branches → `main`-Regel → Häkchen weg bei „Require a
  pull request" + „Require status checks", „Allow force pushes" aus lassen.
- **Strenger** — Workflow auf Admin-PAT-Push umbauen (PAT-Secret + `git push`
  mit dem PAT; Admin bypasst `enforce_admins: false`). Behält PR-Pflicht für
  Menschen.

Notfall-Workaround wenn Embeddings im Runner gebaut, aber nicht gepusht
wurden: Artifact `corpus-state` des Runs herunterladen
(`gh run download <id> -n corpus-state`), die JSONs nach `client/public/`
kopieren und per Owner-Push committen. (Aufgetreten 2026-06-08 nach
Billing-Reaktivierung.)

### 8. „Pre-Scoring / Master-Synthese schlägt fehl (`Claude-Call fehlgeschlagen`)"

Die **Claude**-abhängigen Admin-Features — Pre-Scoring (`/api/admin/pre-score`,
und damit `auto-curate --apply`) + Master-Synthese — laufen über Anthropic
(`server/lib/claudeClient.ts`), **nicht** über Gemini. Die user-seitigen KI-
Flächen (analyse, dialog, graph-chat, translate) nutzen dagegen Gemini
(`generateContent`). Folge: Bei einem Anthropic-Problem **funktioniert die Seite
weiter, aber Pre-Scoring/Synthese sterben still**.

**Diagnose (ein Call, zeigt den echten Grund):**
```powershell
Invoke-RestMethod -Uri ".../api/admin/pre-score" -Method Post `
  -Headers @{ Authorization = "Bearer $env:ADMIN_TOKEN" } `
  -ContentType "application/json" -Body '{"id":"<eine raw-id>"}'
# bei Fehler den 502-Body aus dem Stream lesen (PS 5.1 verschluckt ihn sonst)
```
`preScoreSingle` hängt seit 2026-06-22 den echten LLM-Fehler an
(`getLast{Gemini,Claude}Error`): `HTTP 401` = Key ungültig, `429` = Rate-Limit,
`404 model` = Modell-ID veraltet, **`credit balance too low`** = Guthaben leer.

**Seit 2026-06-22 ist der Default-Anbieter für Pre-Scoring + Synthese `gemini`**
(`gemini-2.5-pro` als Richter, siehe `PRESCORE_*`/`SYNTHESIS_*` in der Env-Tabelle)
— damit hängt die Kuratierung **nicht mehr am Anthropic-Guthaben**, alles läuft
über die Gemini-API (eine Rechnung). Claude bleibt per `*_BACKEND=claude` als
Fallback. Diagnose-Call zeigt jetzt Gemini-Fehler (`[callGemini] failed …`).
(Historie: 2026-06-22 war das Anthropic-Guthaben leer → Auslöser der Umstellung.)

### 9. „Validate-Korpus rot: 0 erfolgreiche Embedding-Calls" / `/api/health` → `billing_block`

**Ursache unterscheiden** (HTTP-Status in den `[fetchEmbedding]`-Zeilen im Step-Log):
- **`402 Payment Required`**, `RESOURCE_EXHAUSTED`, „Your prepayment credits are
  depleted“ → **Gemini-Prepaid-Guthaben leer.** In AI Studio
  (https://ai.studio/projects) aufladen. Trifft CI **und** Live-App (Render nutzt
  denselben Key): die Leser-KI ist betroffen. **Seit 2026-12-02 fällt sie nicht
  mehr komplett aus** — `ask`, `enkidu`, `analyse` und `dialog` holen die Antwort
  dann von Claude (siehe `VITAL_CLAUDE_FALLBACK` + „Notnagel-Politik“). `passage`
  und `translate` zeigen weiterhin den Kontingent-Hinweis.
  (Aufgetreten 2026-11-06.)
- **`403` dunning/PERMISSION_DENIED** → GCP-Billing gesperrt, Billing begleichen.
- **`429`** ohne Prepaid-Hinweis → normales Rate-Limit (wird am selben Key wiederholt).

`classifyError` (`server/lib/embeddingClient.ts`) stuft 402 und 429-mit-Prepaid-
Hinweis als `billing` ein: **kein Retry am selben Key, sofort Wechsel auf
`GEMINI_API_KEY_FALLBACK`** — gilt für Embeddings, `geminiText` (`geminiOnce`)
und `geminiStream` (alle nutzen denselben Klassifizierer). Bis 2026-11-06 lief 402
als „transient“ durch: sinnlose Backoff-Retries und **kein** Failover.
`/api/health` (`server/routes/health.ts`) meldet dann `billing_block` mit
`BILLING_HINT`; die Admin-Health-Kachel nennt 402 und 403. Leser-Antworten
(`flashErrorDetail` in `server/lib/proseAssist.ts`) sagen „KI-Kontingent
aufgebraucht (402)“.

**Embedding-Reuse (spart Guthaben):**
- `build-search-index.ts` (Begriffe + Philosophen) übernimmt Vektoren, wenn
  Modell + `hashes[id]` (sha256 über Modell + Embed-Text) passen
  (`scripts/lib/embeddingReuse.ts`). Ohne Textänderung: **0 Gemini-Calls**, Datei
  wird nicht neu geschrieben. Altdateien ohne `hashes` werden einmalig per ID +
  Modell übernommen. `SEARCH_INDEX_FORCE=1` erzwingt komplettes Neu-Einbetten.
- `build-werk-chunks.ts` übernimmt per Chunk-ID (= sha1 des Chunk-Texts), `build-resonanzen-index.ts`
  per Eintrags-ID (Resonanz-Texte sind unveränderlich). Beide prüfen das Modell
  nicht → nach Modellwechsel Embedding-Dateien bewusst neu bauen.
- Ein roter Search-Index-Step blockiert den Resonanz-Index (Steps laufen
  nacheinander) — Reuse verhindert das, solange sich keine Begriffe ändern.

### 10. „Offene Fragen in `/fragen`, die keine sind“ (Scheinfragen)

`writeQuestions` (`build-resonanzen-index.ts`) zieht die Schlussfrage jedes
Eintrags. Die reine Logik liegt in `scripts/lib/questionAnswers.ts`
(`collectQuestions`, `foldMasterQuestions`, `isSelfAnswer`), Tests in
`scripts/__tests__/questionAnswers.test.ts`. Seit 2026-11-20 gilt:
- **`rejected`-Quellen liefern keine Frage.** Vorher standen Fragen verworfener
  Einträge als „offen“ in der Ansicht.
- **Master-Synthesen, die die Frage einer `master_of`-Variante übernehmen**
  (Wort-Dice ≥ 0.6 oder Frage-Cosine ≥ 0.92), werden auf die Variante gefaltet:
  eine Frage, der Master steht in ihren `dupIds` (`dupCount`). Vorher erschien
  dieselbe Frage doppelt (Variante beantwortet, Master offen).
- **Ein Eintrag beantwortet nie die eigene Frage:** weder die Quelle noch eine
  Dublette noch ein Master, der die Quelle/Dublette als Variante synthetisiert.
  Gilt für Cosine-Treffer und Pins (Pin wird mit Warnung verworfen). Vorher buchte
  der Cosine-Abgleich z. B. `MASTER-53BE22D7` als Antwort auf seine Variante
  `MV9NMWL2-5669B857`.
- Override-Regeln (`question-answer-overrides.json`) auf eine gefaltete
  Master-ID sind danach wirkungslos (die Frage läuft unter der Variante). Sie
  schaden nicht, Kuratierung gehört aber an die Variante.
- Rauschen (Test-Prompts, kontextlose Rückfragen) gehört auf `rejected`
  (`/admin` → Kuratierung bzw. `curateEntryStatus` mit `audit_trail`-Eintrag),
  nicht in einen Override.
- **Anschlussfragen sind eine eigene Kategorie, nicht „offen“** (Entscheidung
  2026-11-20). Redaktionelle Antwort-Resonanzen enden bewusst mit einer
  „Offenen Anschlussfrage“, jede beantwortete Frage erzeugte also eine neue
  offene. Regel (`isFollowUpQuestion`, aus den Daten, keine ID-Listen): Quelle
  trägt `context_meta.origin: editorial` **und** keine nicht-redaktionelle
  Nicht-Master-Dublette stellt dieselbe Frage (dann bleibt sie echt). Ein Pin
  als Kriterium taugt nicht, auch Live-Einträge sind Pin-Ziele.
  - Pro Frage `followUp: boolean`. `stats`: `total` (alle), `answered` (alle
    beantworteten, **inkl.** beantworteter Anschlussfragen), `open` (nur echte
    offene), `followUp` (alle Anschlussfragen), `followUpOpen` (unbeantwortete).
    Invariante: `total = answered + open + followUpOpen`.
  - Client: `questionStatus` / `questionCounts` / `matchesQuestionFilter` in
    `client/src/lib/questions.ts`; `/fragen` (Desktop + Mobile) zeigt den Chip
    „Anschlussfragen“, der Index-Overlay zählt nur echte offene.
  - Neue redaktionelle Einträge brauchen `model: editorial` **und**
    `context_meta.origin: editorial`; der Validator warnt (`origin-missing`,
    `origin-value`), ein Korpus-Test prüft es.

### 11. „Validate-Korpus: `path=CONFLICT-RECOVERY` in Serie“ (CI überholt CI)

`actions/checkout` holt bei push-Events den **auslösenden** SHA, nicht den
main-Tip. Die concurrency-Gruppe `corpus-rebuild-main` serialisiert die Läufe,
aber ein wartender Lauf startete trotzdem auf seinem alten Trigger-SHA, obwohl
der vorherige Lauf main schon mit seinem Guardian-Commit weitergeschoben hatte.
Der Rebase kollidierte dann in rein CI-geschriebenen Artefakten (PDF,
Embeddings, anchor-clusters). Am 20.11.2026 passierte das 6× in ~20 min, Beleg
Run `44776899760`: gebaut auf `6668300f`, der Guardian-Commit `86e242bd` des
Vorläufers landete danach. Live-Append war daran **nicht** beteiligt.
- Seitdem setzt der Step „Build-Basis auf aktuellen main-Tip setzen“ vor dem
  Build per `git fetch` + `reset --hard` auf `origin/main` und loggt
  `[base] triggered=<sha> built-on=<sha>`. Bei `triggered ≠ built-on` hat der
  Lauf aufgeholt. Eine Warnung erscheint, wenn der Trigger-SHA nicht im Tip
  enthalten ist (Force-Push).
- `workflow_dispatch` auf einem anderen Ref wird nicht zurückgesetzt und ist
  ein reiner Prüf-Lauf. Der Commit-Step läuft nur bei
  `github.ref == refs/heads/main` (vorher hätte er Branch-Commits nach main
  geschoben).
- Der Snapshot (`versions/snapshot-*.json`) speichert in `commit` die
  Build-Basis, in `triggeredBy` den Trigger.
- **Seit #195 (18.12.2026) ist der Daten-Branch `korpus-live`.** Der Vorgang
  oben blieb derselbe, die Namen wanderten mit: concurrency-Gruppe
  `corpus-rebuild-korpus-live`, Step „Build-Basis auf aktuellen
  korpus-live-Tip setzen", Commit-Step nur bei
  `github.ref == refs/heads/korpus-live`. Siehe Fallstrick #21.
- Die Konflikt-Recovery bleibt als Netz für Live-Append-Commits, die
  **während** des Builds landen. Treten trotz dieses Fixes noch Serien auf,
  ist das das Signal für Stufe 2 der Entkopplung
  (`docs/live-append-index-entkopplung.md`).
- Andere Workflows: `regenerate-erkenntnisse` und `daily-history-snapshot`
  checken `ref: <branch>` aus und holen damit den Tip. Der Snapshot-Workflow
  rebased jetzt vor dem Push mit Retry. `auto-curate` (nur API) und
  `fix-orphan-leitmotive` (Contents-API) pushen nichts aus einem Checkout.

### 12. „Enkidu kündigt drei Fragen an“ (Abschlussformel im Korpus)

Bis 2026-11-20 verlangte `ENKIDU_SYSTEM_PROMPT` (`server/routes/enkidu.ts`)
den Gesprächsabschluss „Nach diesem Gespräch warten drei kurze Fragen auf dich
— nicht über mich, sondern über dich.“ Gemini hängte den Satz an **jede**
Antwort, er stand als letzter Absatz in 55 Korpus-Texten (auch veröffentlichten).
Dazu gehörte der „Nachklang“-Fragebogen in `EnkiduPage` (drei Fragen nach „Ende“).
Entscheidung Markus: beides weg.
- Prompt-Block entfernt; `server/__tests__/enkiduPrompt.test.ts` verbietet
  „GESPRÄCHSABSCHLUSS“/„drei Fragen“ im Prompt.
- Fragebogen, Verlaufs-Kacheln („Momente des Innehaltens“, „Etwas mitgenommen“),
  Analyse-Teile („Mit Nachklang“, „Hohe Resonanz“, Resonanzpfad + `ResonanzChart`)
  und `buildResonanzpfad` entfernt. `feedback` bleibt im Typ optional (alte
  localStorage-Gespräche), wird nicht mehr geschrieben oder gelesen.
- Texte bereinigt mit `scripts/strip-enkidu-closing.ts --write` (idempotent): nur
  der Formel-Absatz fällt weg, `content_hash` neu, Audit `event: content-edited`
  mit `from_hash`/`to_hash`. Status und Embeddings bleiben.
- Wächter: Validator-Regel `enkidu-closing-announcement`, Korpus-Test
  `scripts/__tests__/enkiduClosing.test.ts`, Muster in `scripts/lib/enkiduClosing.ts`.
- Der #78-Regressionstest (recharts-Abbau) läuft jetzt an einem schlichten
  recharts-Diagramm: `client/src/components/ui/__tests__/rechartsTeardown.test.tsx`.

---

### 13. „Enkidu ist auf dem Telefon nicht erreichbar“

Ursache: Enkidu war lange nur ein Overlay in der Desktop-Lese-UI (`Home.tsx`,
Burger und Taste `e`) und hatte **keine eigene Route**. Unter 768 px ersetzt
`MobileCover` diese UI komplett; das Inhaltsverzeichnis (`MobileIndexOverlay`)
und `AppFrame` führten getrennte Nav-Listen, beide ohne Enkidu.

Fix: Route `/enkidu` (`App.tsx`, eigene Vollbild-Seite, Schließen führt nach
`/`). Die Cluster kommen aus `client/src/lib/siteNav.ts` — AppFrame und der
mobile Inhalt (plus die globale Bereichssuche) lesen dieselbe Quelle, Status
bleibt nur im Mobile-Index. Wächter: `client/src/lib/__tests__/siteNav.test.ts`
(AppFrame-Einträge dürfen im Mobile-Index nicht fehlen).

**Höchstens fünf Einträge pro Cluster** (`MAX_CLUSTER_ITEMS`, vom selben Test
geprüft). Weitere Bereiche bekommen `under: "/erkunden"` oder
`under: "/wachstum"`: sie stehen dann auf der Sammelseite statt im Menü,
bleiben aber in der Bereichssuche. Im Mobile-Index kommt Status dazu.

**Seit 27.12.2026 gibt es nur noch einen Reader: `/werk`** (`WerkPage.tsx`), auf
allen Bildschirmgrößen. `Home.tsx` ist die Titelseite; die frühere
Desktop-Leseansicht darin ist entfernt, `/?chapter=<id>` leitet nach
`/werk/<id>` um. Die localStorage-Schlüssel `ebook-*` stammen von dort und
bleiben, sonst verlieren Leser Notizen, Lesezeichen und Gelesen-Marken.

### 14. „Auto-Curate-Workflow ist grün, der raw-Pool wächst aber weiter"

Der tägliche Workflow `.github/workflows/auto-curate.yml` ruft die
Live-Admin-API auf und braucht dafür das Repo-Secret `ADMIN_TOKEN` (gleicher
Wert wie die Render-Env `ADMIN_TOKEN`). Fehlte das Secret, hat ein Gate-Step
den Lauf mit `::warning::` übersprungen und mit Exit 0 beendet — die Action
erschien grün, obwohl nichts kuratiert wurde (beobachtet mindestens seit
19.10.2026, u. a. Lauf `46005486806` am 27.11.2026).

Fix: Der Gate-Step prüft den Token vor Checkout/Install und bricht mit
`::error::` und Exit 1 ab. Die Meldung sagt, dass `ADMIN_TOKEN` unter
Settings → Secrets and variables → Actions gesetzt werden muss, identisch zum
Render-Wert. `scripts/auto-curate.ts` bricht ohne Token ebenfalls mit Exit 1
ab.

**„HTTP 500: {}" (19.12.2026, Lauf `50472120668`).** Ein geworfener Fehler im
async-Handler brach den ganzen Lauf ab, Express antwortete mit HTML, und das
Skript zeigte davon nur `{}`. Nachgestellt mit einem abgerissenen
GitHub-Abruf; welcher Fehler an diesem Tag wirklich flog, steht nur im
Render-Log. Seitdem: ein Netzwerkfehler betrifft nur seinen Eintrag (`applied[].error`
bzw. `scoreFailed[]`), `server/middleware/apiErrors.ts` macht aus jedem
geworfenen `/api`-Fehler JSON plus Logzeile `[api] …` (Fehlertext nur mit
Admin-Token), und der Lauf wird auch bei fehlgeschlagenen Pre-Scores rot.

**Doppelte Freigaben und 409 (29./30.12.2026).** Der Lauf liest seine
Kandidaten aus dem Index. Am 29.12. führte der Index 13 eben freigegebene
Einträge wieder als `raw` (`generatedAt` zwei Minuten nach den Freigaben, das
Markdown sagte `approved`), und der Lauf vom 30.12. gab sie ein zweites Mal frei:
`approved → approved` im Prüfpfad. Seitdem schreibt `curateEntryStatus` nichts,
wenn der Status schon im Markdown steht, und zieht nur den Index nach
(`applied[].unchanged`, der Lauf nennt die Zahl). Rot waren beide Läufe wegen
fünf Pre-Score-Schreibvorgängen, die GitHub mit 409 abwies; Freigabe und
Pre-Score wiederholen jetzt mit frischem Stand, und der Pre-Score wartet seinen
Index-Commit ab, statt ihn in den nächsten Schreibvorgang laufen zu lassen.
**Warum der Index alte Status trug (31.12.2026):** der Rebuild las jede
Markdown-Datei über `raw.githubusercontent.com/…/korpus-live/…`, und diese
Adresse liefert GitHubs CDN minutenlang aus dem Zwischenspeicher. Beleg aus Lauf
`52514444713`: die Validierung liest den Checkout und zählte 139 `approved`, der
Index-Build im selben Lauf rechnete mit 477 kuratierten Einträgen — der Zahl des
Laufs zwei Minuten davor. Seitdem löst der Build den Branch erst auf einen Commit
auf und liest Baum und Dateien an dessen SHA (`scripts/lib/corpus-remote.ts`,
Wächter `scripts/__tests__/corpusRemote.test.ts`); die Logzeile `Source:` nennt
den Commit. Dasselbe gilt für den Ausweichpfad von `validate-resonanzen.ts` und für
`sync-corpus.ts`. Die Validierung zählt dabei stets etwas mehr Kuratierte als der
Index-Build (am 31.12.2026 vier): das sind die kuratierten `translate`-Einträge,
die der Index bewusst ausschließt, kein veralteter Stand. Der Push-Schritt des
Rebuilds versucht es seit 31.12.2026 achtmal statt fünfmal: während der
Auto-Kuratierung landet alle paar Sekunden ein Commit, und Lauf `52958417215`
verlor fünf Versuche in Folge (der nächste Lauf holte es nach).

**Auto-Curate entscheidet nicht über redaktionelle und Leser-Texte.** Redaktionelle Antworten
(`context_meta.origin: editorial`) und Leser-Beiträge aus Duellen landen immer
in `review` und bekommen keine KI-Note (`needsHumanDecision`). Anlass: vom 20. bis
22.12.2026 wurden 37 redaktionelle Antworten abgelehnt, weil das Rubric Listen
verbietet, die ihr Format vorsieht; 12 beantwortete Fragen standen danach
wieder offen.

### 15. „Metawerk-CI rot: Text einer bestehenden Fassung überschrieben“

`content/metawerk/` (Resonanzstelle + Werkfortschreibung, siehe
`docs/metawerk.md`) ist append-only. Humane Impulse (`impulse/`) ändern sich
nie, bei Resonanzen und Bestimmungen dürfen sich nach der Erzeugung nur
`status` und `audit_trail` ändern, und das nur über
`pnpm metawerk review <ID> --status … --actor …`. Eine neue Fassung ist eine
neue Datei `bestimmungen/<slug>/v(N+1).md`. `ci.yml` prüft das bei jedem PR
mit `pnpm metawerk validate --base HEAD^1`.

Der **Begründungsgang** (`content/metawerk/apparat/`, `docs/metawerk-apparat.md`,
`prompts/metawerk/apparatprinzipien.md`) ist eine zweite Schicht und ändert
`formprinzipien.md` nicht. Dieselben Unveränderlichkeitsregeln gelten dort
für alle acht Objekttypen. `pnpm metawerk validate` prüft ihn mit; allein
steht er unter `pnpm metawerk apparat validate`.

**Die Veröffentlichungsschwelle des Apparats ist strenger als die der Prosa:
öffentlich wird nur `aufgenommen`.** `geprueft` bleibt im Repo (Entscheidung E7
in `docs/metawerk-apparat.md`) — anders als bei Bestimmungen und Ausgaben, wo
`PUBLISH_STATUSES` in `marksen23/resonanzvernunft` **beides** listet. Wer die
Prosa-Schwelle ändert, muss zwei Repos anfassen; die Apparat-Schwelle liegt
allein in `scripts/metawerk/apparat/export.ts` und speist nur
`client/public/metawerk-apparat.json` und die Route `/begruendungsgang` in
diesem Repo. **Seit 26.12.2026 ist der Begründungsgang öffentlich**: die 14
Thesen und **vier Argumente** stehen auf `aufgenommen`, das Artefakt trägt 18
Einträge. Die Seite zeigt jeden Gang mit wörtlichen Prämissen, Schlussform und
Folgerung; darunter nennt der Abschnitt „Thesen" die Sätze, die noch kein
Argument verbindet — nach dem Lauf `apparat-argumente` (26.12.) ist das **eine**
von ursprünglich acht (die über Echo und Quantifizierung). Die Argumente nennen
ihre Einschränkung selbst mit: `lesart_bestaetigt_von` bleibt überall null, es
gibt keinen Befund, und **kein einziger Satz im Apparat ist ein Grundsatz** —
daher die 9 Warnungen `unbegruendete-praemisse`, die kein Mangel der Daten sind,
sondern die offene Begründungslage. Zwei der drei neuen Argumente tragen nur
eine Prämisse; das ist zulässig und bleibt eine Autoren-, keine Prüffrage.
Dabei wurden
**6 Quellen-Referenzen bereinigt** — die `QLL-werk-*` der sechs Pilot-Thesen
fallen an E8 heraus (`stelle.bestaetigt_von: null`), die Thesen stehen also
**ohne ihren Beleg** draußen. Das ist gewollt (ein unbestätigter Beleg wäre eine
behauptete Bestätigung). **Hier stand, `pnpm metawerk apparat review QLL-…
--stelle --actor …` schließe die Lücke. Das war falsch, zweifach.** Erstens wies
`planeStelle` bis zum 26.12.2026 jede Werkquelle ab (`typ !== "literatur"`),
obwohl E8 `stelle.bestaetigt_von` für **jede** Quelle verlangt
(`docs/metawerk-apparat.md` Z. 732) und `quelleDarfRaus` `typ: werk` eigens
behandelt — der vorgesehene Weg konnte die Bedingung nicht erfüllen (zwölftes
Vorkommen des Musters, zweites der Sorte aus #26). Seitdem geht es, aber nur mit
Beleg: bei `typ: werk` verlangt die Aktion einen Prüfer, der das Zitat wörtlich
im Chunk und den Fingerabdruck am heutigen Werktext nachweist; fehlt er, wird
verweigert statt durchgelassen (`scripts/__tests__/metawerkApparatStelle.test.ts`,
5 von 6 Tests fallen am alten Stand). Zweitens genügt das allein **nicht**: die
Bestätigung ist append-only eine **neue** Quelle `QLL-…-bestaetigt`, die Thesen
verweisen aber auf die Original-ID. Ohne Auflösung machte also **jede**
Bestätigung den Beleg unsichtbar statt sichtbar — sie zerriss genau die
Referenzen auf die Quelle, die sie bestätigt. Seit 26.12.2026 führt der Export
eine Quellen-Referenz an ihre **öffentliche** Bestätigung nach
(`loeseNachfolge`, gemessen: 6 bereinigte Referenzen → 0, fünf Thesen-Belege
zurück). Die Schwelle weitet das nicht: aufgelöst wird nur auf eine Quelle, die
selbst `aufgenommen` ist und eine bestätigte Stelle trägt (E8). Die ID-Konvention
steht an **einer** Stelle (`bestaetigungsId`/`bestaetigteQuelle` in
`apparat/schema.ts`), weil Erzeuger (`planeStelle`) und Auflöser sie teilen —
zwei Schreibweisen an zwei Orten sind der Bruch aus #25. Und weil veröffentlicht
nicht sichtbar heißt (#26, vierter Befund): die Seite nennt die Stelle jetzt
**am Satz** (`BelegZeile`), nicht nur in einer eigenen Liste. **Seit 26.12.2026
stehen die fünf Bestätigungen auf `aufgenommen`**: das Artefakt trägt 23
Einträge, fünf bestätigte Werkstellen und sechs belegte Thesen, null bereinigte
Referenzen. Dabei fiel ein dritter Riegel: der Leck-Fund schlug bei allen fünf zu
(„Text eines nicht aufgenommenen Objekts steht im öffentlichen Export"), weil
`planeStelle` den Nachweis des Originals **fortschreibt** und dieselbe
`stelle.angabe` übernimmt — gemessen 263 und 44 Zeichen, beide wörtlich im
Export. Das Original leckt dabei nicht: sein Text gehört dem aufgenommenen
Nachfolger. `findeLeaks` nimmt deshalb ein Objekt aus, dessen **Bestätigung
öffentlich ist** — und nur das; trägt ein fremdes Objekt denselben Text nach
draußen, schlägt der Fund weiter an (beide Richtungen geprüft in
`metawerkApparatNachfolge.test.ts`). Hier stand bis dahin, der Status sei nur
noch ein menschlicher Handgriff. Das war wahr und unvollständig: der Handgriff
war dreimal verriegelt (Aktion, Referenz, Leck). Wächter:
`scripts/__tests__/apparatSchwelle.test.ts` leitet die Schwelle aus der echten
Export-Rechnung ab und hält diesen Absatz daran — ein Satz über eine Regel, den
nichts prüft, ist nur ein Kommentar (Fallstrick #23). Den Status setzt
ausschließlich ein Mensch: `pnpm metawerk apparat review <ID> --status … --actor …`.
Offene Schritte und die gemessene Lage: `tasks/begruendungsgang-freigabe.md`.

**Ausgaben** (`ausgaben/A<N>.md`, seit 12.12.2026) sind der erklärte Werkstand:
ein Manifest auf geprüfte Fassungen (`BST-<slug>@v<N>`) plus menschliches
Vorwort, erzeugt mit `pnpm metawerk ausgabe --anlass … --vorwort … --actor …`.
Sie ändern sich **gar nicht** mehr — auch nicht `status` (sie haben keinen) —
und eine Rücknahme ist A(N+1), die auf die ältere Fassung zeigt. Es gilt
dieselbe Status-Regel wie auf der Seite: nur `geprueft`/`aufgenommen` darf
gelistet werden (`PUBLISH_STATUSES` in `marksen23/resonanzvernunft`) — wer sie
ändert, muss **beide** Repos anfassen. Plan: `docs/metawerk-ausgaben.md`,
Regeln: `docs/metawerk.md` → „Ausgaben".

Weitere Regeln: kein Status `final` (das Metawerk ist nie vollendet);
Fortgeschrieben wird nur aus geprüftem Material (Korpus `approved`/`published`,
bestätigte Erkenntnisse, Metawerk-Resonanzen `geprueft`/`aufgenommen`). Die
Formprinzipien und Spannungen stehen versioniert in `prompts/metawerk/`;
wer sie ändert, zählt `version` hoch. Ältere Texte werden dann nur noch mit
Warnungen statt Fehlern gemessen.


### 16. „Metawerk-Lauf rot: Nach 3 Versuchen keine formprinzipientreue Bestimmung“

Der Erzeugungsschritt (`pnpm metawerk resonanz|fortschreibung`,
`.github/workflows/metawerk.yml`) ist nicht an der Infrastruktur gescheitert,
sondern an den Formprinzipien — das ist der Normalfall eines funktionierenden
Schutzwalls. Rot wird es erst, wenn alle Versuche reißen. Am 05.12.2026
(Run `47542914198`) lag das an zwei Dingen, beide behoben, beide
dokumentiert in `docs/metawerk.md` → „Wenn die Schutzwälle dreimal ablehnen":

- Die Korrektur nannte nur die Befunde des **letzten** Entwurfs, also behob
  jeder Versuch seinen Vorhalt und riss auf, was der vorige hielt
  (`vorlaeufigkeit` → `schliessung`+`genealogie` → `vorlaeufigkeit`). Jetzt
  sammelt `sammleBefunde` über alle Versuche, und der Prompt trägt eine
  Halte-Liste.
- `minVorlaeufigkeit` wurde geprüft, aber **keinem Prompt gesagt**. Jetzt
  steht `{{MIN_VORLAEUFIGKEIT}}` aus `LIMITS[art]` in beiden Dienst-Prompts,
  samt der Wendungen, die der Prüfer zählt; ein Test hält Prompt und Prüfer
  zusammen.

Hier stand, die Anker-Obergrenze habe „längst drin" gestanden. Das war halb
wahr: `höchstens {{MAX_ANKER}}` stand im ANKER-Abschnitt, aber **nicht** in
der Zeile des Ausgabeformats unter `=== ANKER ===`, die das Modell beim
Schreiben des Blocks liest — und `genealogie: 9 Anker > 8` kam in drei Läufen
in Folge. Seit 12.12.2026 trägt die Format-Zeile die Grenze ebenfalls
(Prompt-`version` 6 bzw. 7). `promptLimitVars` (`scripts/metawerk/lib/pipeline.ts`,
vorher privates `baseVars`) ist die einzige Stelle, die `LIMITS` an Prompt-
Platzhalter bindet; drei Tests in `metawerkGuardrails.test.ts` halten
Prüfergrenze, gerenderte Zahl und die Zurückweisung bei genau eins darüber
zusammen. Belegt per `pnpm metawerk {resonanz,fortschreibung} --dry-run`: die
Format-Zeile liest „höchstens 6" bzw. „höchstens 8 Zeilen".

**Die Lehre ist feiner als „die Regel muss im Prompt stehen":** sie muss an
der Stelle stehen, die sie erfüllt. Ein Prompt ist kein Fließtext, den ein
Modell als Ganzes gleich gewichtet.

**Beim Ändern:** die Dienst-Prompts (`prompts/metawerk/{resonanzstelle,
werkfortschreibung}.md`) tragen eine eigene `version` — die hochzuzählen ist
harmlos. Die `version` in `formprinzipien.md` hochzuzählen ist es **nicht**:
`validate.ts` misst Texte mit älterer `formprinzipien_version` danach nur
noch mit Warnungen. Zählbare Quoten gehören also in die Dienst-Prompts, nicht
in die Formprinzipien (die ohnehin wörtlich festgelegt sind).

Dritter Fall desselben Musters im Repo: eine Regel existiert, wird geprüft,
aber die Stelle, die sie erfüllen soll, erfährt sie nicht. Vgl.
`verify-concept-voice.mjs`, das in keinem Workflow lief (Selbst-Erweiterungs-
Abschnitt), und den `auto-curate`-Gate-Step (Fallstrick #14).

**Der Dienst war nicht anzielbar (26.12.2026).** `metawerk.yml` beschreibt seine
Eingabe `hinweis` mit „Steuert den Fokus" — das stimmte für `resonanzstelle` und
`werkfortschreibung` und für **keinen** Apparat-Dienst: `HINWEIS_ARGS` ging nur
an die beiden Prosa-Dienste, und kein Apparat-Prompt hatte einen Platzhalter
dafür. Folge: Auf einen Satz, den noch kein Argument trägt, konnte niemand
zeigen; `apparat-argumente` baute, was es wollte, und ein zweiter Lauf auf
denselben Abschnitt war ein Würfeln. Seitdem reicht der Workflow den Hinweis an
`apparat-{thesen,begriffe,argumente}` durch, `montierePrompt` füllt `{{HINWEIS}}`
(ohne Hinweis steht dort „(keiner)", nie ein offener Platzhalter), und die drei
Prompts haben den Platz dafür. **Zweitstimme und Kohärenz-Richter bekommen ihn
bewusst nicht** — ein Einwand, den man bestellt hat, ist keiner, und ein
gelenkter Prüfer prüft nur noch den Hinweis. Wächter:
`scripts/__tests__/metawerkApparatHinweis.test.ts` hält beide Hälften zusammen
(Prompt-Platz **und** Verrohrung, samt der Begründung, wer ungelenkt bleibt);
am alten Stand schlägt er mit genau diesen zwei Befunden an. Dreizehntes
Vorkommen des Musters.

**Prüf-Lauf statt Merge-zuerst:** `metawerk.yml` checkte fest `ref: main` aus,
ein Fix am Metawerk war also erst nach seinem Merge belegbar. Jetzt baut der
Workflow den Dispatch-Ref: auf `main` wie bisher mit Draft-PR, auf jedem
anderen Ref ein reiner Prüf-Lauf mit Artefakt `metawerk-pruef-<run_id>` und
ohne PR — dieselbe Trennung wie in `validate-corpus.yml` (#11).

**Und „ohne PR" galt nur halb (26.12.2026).** Der Artefakt-Schritt trug
`if: github.ref != 'refs/heads/main'`, der PR-Schritt trug **gar keine**
Bedingung — jeder Prüf-Lauf öffnete also zusätzlich einen Draft-PR gegen `main`.
Beobachtet an #241 (Lauf `51939256870`): dessen Argument baute der eigentliche
Lauf auf `main` danach ein zweites Mal, inhaltlich gleich, im Wortlaut anders.
Zwei Fassungen desselben Gangs hätten nebeneinander im Apparat gestanden, und
weil der Apparat append-only ist, wäre die eine danach nur noch auf `verworfen`
zu setzen, nicht zu entfernen. Seitdem hängt der PR-Schritt an
`github.ref == 'refs/heads/main'`. Wächter:
`scripts/__tests__/metawerkPruefLauf.test.ts` prüft **die Regel, nicht den
Schritt** — jeder Schritt, der nach außen schreibt (`git push`, `gh pr create`,
schreibende `gh api`-Aufrufe), muss am main-Ref hängen, und Artefakt und PR
schließen sich gegenseitig aus. Am alten Stand schlägt er mit
„`Draft-PR zur Prüfung` schreibt nach außen und hat keine Ref-Bedingung" an.
Vierzehntes Vorkommen des Musters — hier war die Regel sogar schon **zur Hälfte
implementiert**, was sie am besten versteckte: der Schritt daneben tat ja das
Richtige.
---

### 17. „Im Werk-Reader fehlen Reflexionen / Kapitel, oder eine Reflexion steht beim falschen Band“

**Symptom:** `/werk` zeigt nach Band II und Band III eine zweite bzw. dritte „Reflexion zu Band I“;
Band III Kapitel 1 („Das Man der Plattformen“) fehlt; `/werk/band2-reflexion` und
`/werk/band3-reflexion` landen auf einem anderen Kapitel.

**Ursache (Dez 2026 behoben):** `client/public/ebook_structured.json` (Quelle für `/werk`,
Hören, Landing-Seiten, RAG-Chunks) war einmal am 2026-05-16 mit dem ursprünglichen
`parse-ebook.mjs` erzeugt worden — mit unverankertem „Reflexion zu Band I“-Muster, Inhaltsverzeichnis-
Phantomkapiteln und einem ASCII-Anführungszeichen im Muster für Band III Kapitel 1. Die Parser-Fixes
vom 2026-09-02 (#390dd36c) landeten nur im Skript, die JSON wurde nie neu erzeugt.

**Regel:** `ebook_structured.json` nie von Hand ändern. Quelle ist `client/public/ebook_content.md`
(das Duplikat im Repo-Root ist veraltet und wird nicht mehr gelesen). Neu erzeugen mit
`pnpm build:ebook` (Logik: `scripts/lib/ebook-structure.ts`, läuft auch am Anfang von `pnpm build`).
`scripts/__tests__/ebookStructure.test.ts` prüft: jede Reflexion steht im eigenen Band, danach folgt der
nächste Band, persönliche Passagen sind da, die committete JSON ist aktuell und deckt sich mit dem
Reader-Parser `client/src/lib/parseEbook.ts`. Neue Abschnitte im Werktext müssen in **beiden** Parsern
(`parseEbook.ts`, `ebook-structure.ts`) und in `server/routes/pdf.ts` ergänzt werden.
Nach einer Änderung der JSON zieht `validate-corpus` `werk-chunks.json` mit Embeddings selbst nach
(lokal ohne Gemini-Key nicht möglich). **Hier stand bis 12.12.2026, man müsse den Workflow von Hand
per `workflow_dispatch` nachstarten.** Das war richtig beschrieben und falsch verursacht: die
`paths`-Liste des Workflows kannte `client/public/ebook_structured.json` nicht, und auch
`scripts/lib/ebook-structure.ts` nicht — PR #151 änderte genau die und löste **null** Läufe aus.
Beide Pfade sind jetzt im Trigger; die Handarbeit entfällt. Siehe Fallstrick #20.

### 18. „Metawerk-Draft-PR zeigt null Checks und `unstable` — sieht aus wie „wartet auf Review""

Ein PR, den der Actions-`GITHUB_TOKEN` anlegt, löst **keine** weiteren
Workflows aus (GitHubs Schutz gegen rekursive Läufe). Folge am Metawerk-PR:
`mergeable_state: unstable`, kombinierter Status `pending` mit **0** Checks,
und im Actions-Tab ein `ci.yml`-Lauf mit `conclusion: action_required` und
**null Jobs** — er wartet auf „Approve and run". Belegt an PR #144
(Lauf `47813338565`, `actor: github-actions[bot]`). Der PR sieht dadurch aus
wie ein unfertiger Review, obwohl nie etwas lief.

Seit 12.12.2026 nimmt `metawerk.yml` für Checkout, Push und `gh pr create`
`secrets.METAWERK_PAT || secrets.GITHUB_TOKEN`. Mit dem PAT (fine-grained,
dieses Repo, Contents + Pull requests: write) startet CI wie bei einem
Menschen; der Commit bleibt von `metawerk-bot` signiert, also bleibt die
Herkunft sichtbar. Ohne das Secret läuft alles wie bisher, aber der Schritt
sagt mit `::warning::`, dass CI nicht startet und was fehlt — kein stiller
Zustand (dieselbe Lehre wie Fallstrick #14).

Der Klick-Weg bleibt gültig: wer keinen PAT im Repo will, klickt pro Lauf
„Approve and run". Dann sind null Checks erwartbar und kein Befund.

**Der bessere Ort ist der Lauf, nicht der PR (26.12.2026).** Am Daten-Sync hing
mehr als Komfort: ohne `SYNC_PR_TOKEN` erreichte der Stand aus `korpus-live`
`main` **ungeprüft** — gemessen an #239 (0 Checks, kombinierter Status
`pending`), und so rutschte am 23.12.2026 eine fehlende Kernsatz-Übersetzung
durch (#206 war die Reparatur). Ein Secret zu fordern, behebt das nur, solange
jemand es gesetzt hat. Seitdem fährt `sync-korpus-live.yml` dasselbe Gate wie
`ci.yml` — `pnpm check` + `pnpm test`, ohne Playwright — **selbst**, am
zusammengesetzten Baum, hängt das Urteil als Kommentar an den PR und macht den
Lauf rot, wenn es rot war. Dort liegt auch der Test, der #206 gefangen hätte
(`client/src/lib/__tests__/kernsatzI18n.test.ts` deckt jeden veröffentlichten
Kernsatz gegen seine Übersetzung ab). Das Secret macht die Checks jetzt nur noch
**sichtbar**. Und es kostet beim Setzen nichts: mit dem PAT kommt
derselbe PR als **Mensch** an, `agent-policy` prüft seinen Steckbrief dann
wirklich (`TEMPLATE_EXEMPT_LOGINS` deckt nur die Bots) — genau die Kollision, die
beim `METAWERK_PAT` zugeschlagen hat. Der erzeugte Body besteht den echten
Prüfer, gemessen: `{"ok":true,"errors":[]}`. Wächter:
`scripts/__tests__/syncPrBody.test.ts`, nach demselben Muster wie
`metawerkPrBody.test.ts` — er führt den `run:`-Block aus und legt das Ergebnis
`validatePrBody` vor. Wächter: `scripts/__tests__/syncGate.test.ts`; am Stand davor
fallen 4 von 6 Tests. Eine Feinheit daran, die ich mir selbst eingebrockt habe:
der erste Entwurf suchte den Gate-Schritt über `pnpm test` im rohen
YAML-Block — und fand den Compose-Schritt, weil dessen Block die Kommentare bis
zum nächsten `- name:` schluckt und die `pnpm test` erwähnen. Ein Wächter, der
Text für Ausführung hält, misst seine eigene Dokumentation.

### 19. „Begriffs-Kandidaten sind unbenutzbar: `bedeutet`, `scheint`, `deine`, bestehende Begriffe, Duplikate"

Die Liste in `/admin` → „Begriffs-Kandidaten" stand am 12.12.2026 bei **21
Vorschlägen**, von denen 6 bestehende Begriffe nannten (`freiheit`,
`erkenntnis`, `vernunft`, `denken`, `selbst`, `echo`), 6 keine Nomen waren
(`soll`, `bedeutet`, `scheint`, `deine`, `synthese`, `analyse`) und einer
doppelt stand (`triade`). Drei Ursachen, alle gemessen
(`pnpm verify:concept-candidates`), keine geraten:

1. **Die Schwelle war ein No-Op.** `CONCEPT_CAND_DISTINCT_MIN=0.10` lag
   **unter dem Minimum** der gemessenen Verteilung (0.119 · median 0.245 ·
   max 0.386) und ließ 353 von 353 kuratierten Einträgen durch. Grund ist ein
   Domänen-Bruch: Begriffs-Embeddings fassen Label + zwei Sätze, die Einträge
   lange Q&A-Prosa — die Kosinus-Nähe ist strukturell niedrig, eine absolute
   Zahl trifft hier nichts. Seitdem schneidet ein **Quantil** (`DISTINCT_Q`,
   Default 0.25): das kann konstruktionsbedingt nicht wieder stillschweigend
   zum No-Op werden. Empfindlichkeit: q0 → 15 Vorschläge, q0.25 → 8, q0.5 → 4,
   q0.75 → 3. Wie tief geschnitten wird, ist eine Autoren-Entscheidung.
2. **Das Top-Token ist oft kein Nomen.** `candidateKeywords` nimmt
   `toLowerCase()` und wirft damit das Signal weg, das Deutsch gratis liefert.
   Eine Dokumentfrequenz-Schwelle fängt die Fälle **nicht** (`bedeutet` df
   13,5 %, `scheint` 3,8 %, `soll` 2,4 %) — diese naheliegende Annahme ist
   gemessen und widerlegt. Es trennt der **Nomen-Anteil** (Anteil der
   Vorkommen, die in Satzmitte großgeschrieben sind), mit einer Lücke in den
   Daten: `selbst` 32 % → `prinzip` 49 %. Schwelle `NOUN_SHARE` = 0.40, in
   dieser Lücke und nicht auf einer runden Zahl.
3. **Ein Kanon-Label ist kein neuer Begriff, aber kein Müll.** Solche Cluster
   stehen jetzt als `gravitation` im JSON und als eigener Block im Admin-Panel
   (ohne Übernehmen-Knopf): Material, das sich um einen bestehenden Begriff
   sammelt. Der Kanon-Abgleich (`canonWordMap`) nimmt IDs, Labels, deren
   **Wortteile** (`echo-kammer` trägt `echo` und `kammer` bei) und die
   erhobenen dynamischen Knoten — sonst schlägt ein gerade erhobener Begriff
   im nächsten Build wieder als „neu" vor.

Stand danach: **8 Vorschläge, 3 Gravitation, 0 Kollisionen, 0 Duplikate, 0
Nicht-Nomen.** Die Rechnung liegt in
`scripts/lib/concept-candidates-utils.ts` (`computeConceptCandidates`) und
wird von zwei Stellen aufgerufen: dem Build und
`scripts/verify-concept-candidates.ts`. Das ist Absicht — eine Messung, die
den Mechanismus nachbaut, misst irgendwann etwas anderes als das, was läuft.
Der Verify-Lauf hängt advisory im `validate-corpus`-Rebuild und meldet per
`::notice::`, wenn die Schwelle wieder alles durchlässt, Labels kollidieren,
doppelt stehen oder keine Nomen sind.

---

### 20. „Ich habe Build-Logik geändert, aber kein Rebuild lief"

Der Trigger von `validate-corpus.yml` war eine **Namensliste** einzelner
Dateien und hinkte dem Workflow zweieinhalb Monate nach. Gemessen am
12.12.2026: von den **12 Skripten, die der Rebuild ausführt**, standen 7 drin —
es fehlten `build-werk-chunks`, `build-corpus-timeline`, `build-werk-pdf`,
`verify-concept-candidates`, `verify-concept-gravitation`. Von den **9
geteilten Modulen**, die die Build-Kette importiert, stand genau eines drin
(`scripts/lib/concept-graph-utils.ts`).

**Was das kostete**, per API geprüft, nicht vermutet: vier Commits änderten
geteilte Build-Logik und lösten **null** `validate-corpus`-Läufe aus —
`39d56bde` (PR #151, `ebook-structure.ts`), `bd6388c0`, `73e7c401`, `40a0fd72`.
Der erste ist der Grund, warum in Fallstrick #17 bis heute ein manueller
`workflow_dispatch` stand: die Handarbeit ersetzte einen fehlenden Pfad.

Seitdem triggert **was der Rebuild ausführt**, als Muster statt als Liste:
`scripts/build-*.ts`, `scripts/check-*.ts`, `scripts/verify-*`,
`scripts/lib/**`, `shared/**`, dazu `client/public/ebook_structured.json` (vom
Rebuild gelesen, nie geschrieben — kein Selbst-Trigger).

**Der Wächter ist der Punkt, nicht die Liste.**
`scripts/__tests__/rebuildTrigger.test.ts` liest die `run:`-Zeilen des
Workflows, löst `pnpm`-Aliase über `package.json` auf, sammelt die importierten
Module und prüft, dass jedes davon von einem `paths`-Muster gedeckt ist. Am
alten Zustand schlägt er mit genau diesen 5 + 8 Namen fehl (nachgestellt und
belegt). Er prüft außerdem, dass **nicht** alles triggert: ein Commit in
`client/src/pages/**`, `server/**` oder `tasks/**` baut den Korpus nicht neu.

Der Preis ist klein: in den letzten 100 `main`-Commits berührten 12
`scripts/lib` und 7 `shared/`, während `content/resonanzen/**` in 100 von 100
ohnehin triggerte. Ein Lauf ohne Textänderung kostet dank Embedding-Reuse
(#9) keine Gemini-Calls, nur CI-Minuten.

Siebtes Vorkommen desselben Musters (#14, #16, #18, #19 und der
Gravitations-Verlauf, der durch den `git add`-Glob fiel): eine Regel existiert,
aber die Stelle, die sie auslösen soll, erfährt es nicht. Hier war die Lehre
noch einmal spezifischer — **eine Aufzählung von Namen altert, ein Muster
nicht.** Wo eine Liste beschreibt, was ein Mechanismus tut, gehört ein Test
daneben, der beides zusammenhält.

---

### 21. „Der Gravitations-Verlauf steht still" / „Die Korpus-Artefakte sind Tage alt"

Seit #195 (18.12.2026) leben die **Daten** auf dem Branch `korpus-live`, die
**Workflow-Definitionen** weiter auf `main`. `validate-corpus`, der
Tages-Snapshot, die Erkenntnis-Erzeugung und die Leitmotiv-Reparatur checken
`korpus-live` aus und pushen dorthin (`DATA_BRANCH`), der Live-Append schreibt
über `GITHUB_REPO_BRANCH` ebenfalls dahin. `sync-korpus-live.yml` öffnet
täglich einen PR `korpus-live → main` und **mergt ihn nicht**. Der Grund ist
derselbe wie bei Netlify (Fallstrick #6): jeder Daten-Commit auf `main` zog
CI- und Deploy-Last nach sich.

**Die Falle ist das Lesen.** Wer `client/public/*.json` im Checkout oder auf
`main` ansieht, sieht den Stand des zuletzt gemergten Sync-PRs — nicht den
Korpus. Gemessen am 23.12.2026, als genau das passierte (PR #198 stand offen):

| | `main` | `korpus-live` | live ausgeliefert |
|---|---|---|---|
| `resonanzen-index.json` | 18.12. · 383 kuratiert / 691 | 23.12. · **401 / 714** | 23.12. · 401 / 714 |
| `concept-gravitation.json` | 6 Punkte (12.–18.12.) | **11 Punkte** (12.–23.12.) | — |

Aus der `main`-Kopie allein hätte man geschlossen, der Verlauf sei seit fünf
Tagen stehengeblieben und Phase A tot. Er lief die ganze Zeit. Die Leser-Fläche
hing nie an `main`: der Server liest denselben Branch
(`CORPUS_REPO_BRANCH` → `GITHUB_REPO_BRANCH`, Default `main`, auf Render auf
`korpus-live` gesetzt — er steht **nicht** in `render.yaml`).

**Also: Korpus-Fragen gegen `korpus-live` prüfen, nicht gegen den Checkout.**

```bash
gh api "repos/<owner>/<repo>/contents/client/public/<datei>.json?ref=korpus-live" \
  -H "Accept: application/vnd.github.raw" | jq .
```

Achtes Vorkommen des Musters aus #14/#16/#18/#19/#20, mit einer eigenen
Wendung: der Mechanismus ist hier nicht unerreichbar, sondern **umgezogen** —
und die Stelle, die ihn beschreibt (dieses Dokument), erfuhr es nicht. Ein
lokaler Checkout ist seitdem keine Auskunft mehr über den Korpus. Wächter:
`scripts/__tests__/korpusLiveBranch.test.ts` hält CLAUDE.md an den
`DATA_BRANCH`, den der Workflow wirklich benutzt.

---

### 22. „validate-resonanzen meldet 12 × content-hash-mismatch — ist der Korpus manipuliert?"

**Nein.** Die Meldung lautet „Tampering oder nachträgliche Edit?", und die
Antwort ist beides nicht: die 12 Hashes wurden unter einem **Parser-Fehler**
berechnet, den #196 behoben hat. Gemessen am 24.12.2026, nicht vermutet.

**Der Fehler.** `extractFrageAntwort` suchte die Frage mit
`/^##\s+Frage…([\s\S]*?)(?=\n##\s+Antwort…|$)/m`. Durch `/m` trifft `$`
schon das **Ende der ersten Zeile**, der faule Quantor hält dort an — eine
mehrzeilige Frage wurde also nach ihrer ersten Zeile abgeschnitten. #196
nahm `/m` heraus; die Frage läuft seitdem bis `## Antwort`. Bei einzeiligen
Fragen ändert das nichts, deshalb betrifft es nur 12 von 723 Dateien.

**Der Beleg.** Alle **12 von 12** reproduzieren exakt unter dem Parser von
**vor** `f8594a4`, **keine** unter dem heutigen. Zwei Gruppen:

- **8 × `enkidu`** (2026-05-26, 2026-08-28): ihr `content_hash` wurde am
  20.11.2026 von `strip-enkidu-closing.ts` neu geschrieben
  (`event: content-edited`, `to_hash` = der heutige Wert) — mit demselben
  `contentHashFor`, aber unter dem abschneidenden Parser. Der Hash
  **kodiert also nachweislich die abgeschnittene Frage.**
- **4 × `dialog`** (2026-11-11): kein `content-edited`-Ereignis, der Hash
  stammt aus der Erzeugung. Er deckt die Frage **ohne** den Block
  `[Leser-Antwort]`, den die Datei enthält. `weiterdenkenPrompt.ts:100` baut
  diesen Block heute in `logPrompt`, und `resonanzLog` hasht und schreibt
  dieselbe Zeichenkette — mit dem heutigen Code kann diese Kombination nicht
  entstehen. Am selben 11.11. änderte `1b6cdc6a` (#58), was geloggt wird
  (`lastUserTurn.text` → der vorbereitete Prompt). **Welcher Pfad diese vier
  erzeugt hat, ist nicht geklärt** — nur, dass es der heutige nicht ist.

**Welcher Schnitt stimmt.** Der neue. Die Datei ist der Beleg, und die
Extraktion soll lesen, was dort steht; der alte Regex schnitt ab. Das
Verhalten ist seit #196 festgehalten
(`scripts/__tests__/frontmatter.test.ts` → „liest mehrzeilige Fragen
inklusive `[Leser-Antwort]`").

**Was NICHT zu tun ist.** Die 12 Hashes auf den aktuellen Inhalt
nachzuziehen. Das löscht genau die Spur, derentwegen die Prüfung existiert,
und wäre hier eine Daten-Änderung für ein Code-Problem. Die Warnungen sind
ehrlich: „dieser Hash wurde nicht über diesen Text gerechnet." Offen und
Autoren-Entscheidung: ob die 8 `enkidu` mit einem Audit-Eintrag neu gehasht
werden (Inhalt unverändert, Kette bliebe lückenlos), ob `[Leser-Antwort]`
in den gehashten Prompt gehört (der heutige Code sagt ja), und ob der
Validator diese Klasse eigens benennen soll, damit sie nicht nach
Manipulation aussieht.

**Nicht zu verwechseln** mit den zwei von YAML verfälschten Hashes
(`1371952213581e14` → `1.371952213581e+26`, `67488783e3172707` → `.inf`).
Die waren echter Schaden, sind nachgerechnet und seit `c5f1ec8` auf
`korpus-live` repariert — parser-unabhängig, beide Parser liefern denselben
Wert.

### 23. „Der Image-Build nach GHCR scheitert an `Could not resolve`"

Vom **20. bis 25.12.2026 fiel jeder Lauf von `image.yml`** — 15 in Folge,
davor seit Monaten grün. Niemandem fiel es auf, weil `pnpm check` und
`pnpm test` grün blieben: beide sehen das ganze Repo, der Docker-Build-Kontext
nicht.

**Die Ursache.** `.dockerignore` schließt `scripts` aus, mit dem Kommentar
„Nicht Teil von build:frontend / build:server (kein Korpus-Rebuild)". Der Satz
war wahr, als er geschrieben wurde. Am 19.12. (`9ec6a41`) begann
`server/routes/admin/synthesis.ts`, aus `scripts/lib/masterRemaster.js` zu
importieren — und die Zeile erfuhr es nicht. Im Image fehlt die Datei also,
esbuild bricht ab, die Kette `pnpm build:frontend && pnpm build:server && …`
endet mit Exit 1.

**Der Fix ist der Ort, nicht die Ausnahme.** `masterRemaster.ts` und der
`frontmatter.ts`, den es seinerseits zieht, liegen jetzt in **`shared/`** —
dort, wo Code hingehört, den Server und Skripte teilen, und was `.dockerignore`
nie ausgeschlossen hat. Eine Ausnahme (`!scripts/lib/…`) hätte denselben Lauf
grün gemacht und die Schichtung krumm gelassen: der Server hätte weiter in ein
Verzeichnis gegriffen, das das Image bewusst nicht kopiert.

**Wächter:** `scripts/__tests__/dockerContext.test.ts` läuft den Importgraphen
ab `server/index.ts` ab und prüft jede erreichte Datei gegen die Verzeichnisse,
die `.dockerignore` ausschließt. Am alten Stand schlägt er mit genau
`scripts/lib/masterRemaster.ts` an (nachgestellt). Belegt wurde der Fix im
nachgebauten Kontext: dieselbe Dockerfile-Zeile, alter Import rot mit
`Could not resolve`, neuer grün samt `assert-server-imports`.

**Nebenbefund.** `scripts/lib/frontmatter.test.ts` lag neben der Quelle und
stand in **keiner** Include-Liste von `vitest.config.ts` — 10 Tests, die die
CRLF-Robustheit „festsperren" sollten und seit ihrer Entstehung nie liefen. Sie
liegen jetzt als `scripts/__tests__/frontmatterCrlf.test.ts` und sind grün
(982 → 992 Tests).

Neuntes Vorkommen des Musters aus #14, #16, #18, #19, #20 und #21: eine Regel
existiert, aber die Stelle, die sie erfüllen soll, erfährt es nicht. Hier war
die Regel ein **Kommentar** — die billigste Form einer Behauptung, und die
einzige, die nichts prüft. Ein Satz über den Code gehört neben einen Test, der
ihn hält.

### 24. „Der Metawerk-Lauf erzeugt den Text, liefert aber keinen PR"

Vom **12. bis 25.12.2026** konnte `metawerk.yml` keinen Entwurf mehr abliefern.
Der Lauf sah fast richtig aus: „Erzeugen (Status raw)" grün, „Schutzwälle
(gesamter Bereich, gegen main)" grün — und dann starb „Draft-PR zur Prüfung"
**vor seinem ersten Befehl**:

```
/home/runner/work/_temp/….sh: line 5: syntax error near unexpected token `)'
```

**Die Ursache ist ein Anführungszeichen.** In der Warn-Meldung für den Fall
eines fehlenden `METAWERK_PAT` stand deutsche Typografie mit **öffnend `„`,
schließend aber einem geraden `"`**:

```
… sieht aus wie „wartet auf Review"), bis jemand im Actions-Tab …
```

Das gerade `"` beendet die Bash-Zeichenkette mitten im Satz, die folgende `)`
steht dann unzitiert da. Bash parst das `if` als Ganzes, bevor es irgendetwas
ausführt — der Zweig musste also gar nicht genommen werden, und `HAS_PAT` war
sogar `true`.

**Bitter daran:** eingeführt hat die Zeile `7758eb7c` (12.12.) — ausgerechnet
der Commit, der Fallstrick #18 beheben sollte, damit CI am Entwurfs-PR läuft
wie bei einem Menschen. Gemerkt hat es 13 Tage niemand, weil der Workflow
`workflow_dispatch` ist und in der Zeit niemand ihn startete: der letzte Lauf
davor war am 11.12.

**Was nicht gefangen hätte.** Eine Zählung gerader Anführungszeichen: ihre Zahl
war **gerade** (vier). `pnpm check` und `pnpm test` sehen YAML-Strings nicht,
und `actionlint` prüft Workflow-Schema, nicht Shell-Syntax im `run:`-Block.

**Wächter:** `scripts/__tests__/workflowShell.test.ts` zieht jeden `run:`-Block
aus jedem Workflow, ersetzt `${{ … }}` durch ein Platzhalterwort (wie GitHub es
vor dem Lauf tut) und gibt ihn `bash -n`. Am alten Stand schlägt er mit
`metawerk.yml · run · Draft-PR zur Prüfung` und demselben Bash-Fehler an
(nachgestellt). Ein dritter Test führt den auslösenden Fall selbst vor, damit
der Wächter nicht wertlos grün wird.

Zehntes Vorkommen des Musters aus #14, #16, #18, #19, #20, #21 und #23 — mit
der schärfsten Wendung bisher: hier hat **die Behebung eines Fallstricks den
nächsten gelegt**, und zwar an genau der Stelle, um die es ging. Die Lehre ist
nicht „Vorsicht bei Anführungszeichen", sondern: **was zur Laufzeit eine andere
Sprache ist, gehört von dieser Sprache geprüft.** Ein `run:`-Block ist kein
YAML-Text, sondern ein Shell-Skript, das nur zufällig in YAML wohnt.

**Derselbe PAT, zweite Wirkung: der Entwurf kam rot an.** Nach der Reparatur
legte der Lauf seinen Draft-PR an — und `agent-policy` schlug fehl, fünfmal
„Abschnitt … fehlt". Grund: `.github/scripts/agent-policy.mjs` kennt eine
Autoren-Ausnahme (`TEMPLATE_EXEMPT_LOGINS`), ausdrücklich für die
Metawerk-Entwürfe — sie hängt aber an `github-actions[bot]`. Mit `METAWERK_PAT`
kommt der PR als **Mensch** an, und damit greift sie nicht mehr. Zwei Fixes
desselben Fallstricks kollidierten also.

Behoben, ohne die Ausnahmeliste aufzuweichen: der erzeugte Body trägt die fünf
Abschnitte jetzt selbst (`Intent`, `Akzeptanzkriterien`, `Ziel` mit genau einem
Haken, `Risiken`, `Evidence`), die dienstspezifische Prosa steht unverändert
dazwischen. Bei `apparat-einwaende` steht der Haken auf „nur PR" — der Body
sagt selbst, dass dieser PR nicht gemergt wird. Wächter:
`scripts/__tests__/metawerkPrBody.test.ts` führt den `run:`-Block wirklich aus
und legt das Ergebnis dem **echten** `validatePrBody` vor; der alte Body
scheitert dort mit genau den fünf Befunden aus CI.

---

### 25. „Der Apparat-Lauf ist grün und liefert keine einzige These"

Am 25.12.2026 lief `apparat-thesen` auf `teil-vi-resonanzimperativ` durch —
grün, mit Draft-PR — und der PR enthielt **nur das Laufprotokoll**, kein
einziges Objekt. Im Protokoll (`apparat/befunde/PRF-thesen-…json`, Feld
`protokoll`) stand: `angenommen: []`, `verworfen: 8`, achtmal derselbe Grund
`chunk-unbekannt: "Chunk werk:… gehört nicht zum Abschnitt"`.

**Die Meldung war falsch.** Nachgerechnet, nicht gedeutet: alle acht IDs
existieren in `werk-chunks.json`, alle acht liegen in `part: teil6`, und alle
acht liegen **im Fenster** des Abschnitts (Index 5–39 von 3–39). Es war kein
Modellfehler.

**Die Ursache ist ein Präfix.** Der Prompt zeigt jeden Chunk als
`[werk:<id>]` (`extraktion.ts`, Chunk-Block), die Nachschlage-Map ist nach der
**blanken** ID geschlüsselt, und `werk:` setzen die Anker-Bauer selbst wieder
davor (`werk_anker`, `anker_fingerprints`). Ein Modell, das die ID so
zurückgibt, wie es sie gelesen hat, war damit chancenlos. Der Pilot vom
18.12. gelang, weil das Modell das Präfix damals weggelassen hatte — Glück,
keine Konstruktion.

Seitdem räumt `blankeChunkId` das Präfix an beiden Lesestellen der
Modellantwort ab. Eine ID, die es wirklich nicht gibt, bleibt verworfen;
`scripts/__tests__/metawerkApparatExtraktion.test.ts` prüft beide Richtungen
und schlägt am alten Stand mit genau `chunk-unbekannt` an.

**Diagnose-Pfad für den nächsten Fall:** Ein Apparat-PR ohne Objekte ist kein
leeres Ergebnis, sondern eine Frage. Das Protokoll nennt sie — `verworfen[]`
mit Grund und Hinweis. Steht dort **einmal** derselbe Grund, hat ein
Schutzwall gearbeitet. Steht er **achtmal**, ist der Schutzwall die
wahrscheinlichere Ursache als das Modell.

Elftes Vorkommen des Musters aus #14, #16, #18, #19, #20, #21, #23 und #24 —
hier zwischen zwei Teilen **desselben** Mechanismus: der Prompt zeigt eine
Schreibweise, der Prüfer erwartet eine andere, und niemand hielt beide
zusammen.

---

### 26. „`aufgenommen` lässt sich nicht setzen: Artefakt weicht vom Export ab"

Am 26.12.2026 sollten die 14 Thesen des Begründungsgangs öffentlich werden.
`raw → geprueft` lief 14-mal durch. `geprueft → aufgenommen` scheiterte
**14-mal**, jedes Mal mit

```
✗ client/public/metawerk-apparat.json veroeffentlichung:
  öffentliches Artefakt weicht vom deterministischen Export ab
```

und schrieb **nichts**: Der Status stand danach unverändert auf `geprueft`.
Die Veröffentlichungsschwelle war über den vorgesehenen Weg nicht erreichbar.

**Die Ursache ist eine Reihenfolge.** `fuehreReview` schreibt, prüft und stellt
bei einem Fehler wieder her (`scripts/metawerk/apparat/review.ts`). Der Wächter
`pruefeVeroeffentlichung` verlangt ein Artefakt, das die neuen
`aufgenommen`-Einträge enthält — geschrieben wird das aber erst von
`apparat export`, also **nach** der Prüfung, die den Statuswechsel längst
zurückgerollt hat. Kein Aufruf konnte die Bedingung erfüllen, die er selbst
auslöste.

**Der Fix ist die Transaktion, nicht die Ausnahme.** `fuehreReview` nimmt jetzt
`nachziehen: { dateien, ausfuehren }` und führt es zwischen Schreiben und Prüfen
aus; der CLI-Review reicht `zieheArtefaktNach` durch. Die nachgezogene Datei
gehört **mit in den Schnappschuss** — sonst bliebe bei einem Rollback ein
Artefakt stehen, das einen Status behauptet, den keine Datei trägt. Genau das
prüft `scripts/__tests__/metawerkApparatVeroeffentlichung.test.ts`; ohne den
externen Schnappschuss schlägt es mit
`expected '{"stand":"nachgezogen"}' to be '{"stand":"vorher"}'` an (nachgestellt).

**Dritter Befund: veröffentlicht heißt nicht sichtbar.** Nach dem Setzen trug
das Artefakt 14 Einträge — und `/begruendungsgang` zeigte **nichts**. Die Seite
kennt Abschnitte für Argumente, Einwände, Literaturstellen und offene Punkte;
Sätze erscheinen nur **innerhalb** eines Arguments. Das einzige Argument steht
auf `raw`, also war jede der 14 Thesen unsichtbar, und weil `anzahl > 0` ist,
sagte die Seite nicht einmal mehr „kein Satz aufgenommen": sie schwieg.
`freistehendeThesen` (`client/src/lib/begruendungsgang.ts`) nennt jetzt die
Thesen, die kein aufgenommenes Argument trägt, und die Seite zeigt sie unter
„Thesen". Gefunden hat das **nicht** der Testsatz, sondern die
Playwright-Prüfung in CI (`element(s) not found`) — die 1023 Vitest-Tests waren
grün, weil der Seiten-Test mit einem leeren Fixture arbeitet. Lokal lief die
Suite nicht: dieser Container hat `chromium_headless_shell-1243`, das Projekt
erwartet `-1255`. Mit einer Konfiguration auf `/opt/pw-browsers/chromium`
läuft sie (15 von 16, eine übersprungen) — **wer eine Seite ändert, sollte sie
vor dem Push einmal sehen.**

**Vierter Befund: sichtbar heißt nicht live.** `client/public/**` steht in
Renders `ignoredPaths` — eine reine Statusänderung löst also keinen Redeploy
aus, und das eingebackene Artefakt bliebe stehen. Dass der Gang am 26.12. live
ging, lag allein daran, dass derselbe PR auch `client/src/**` anfasste. Die
naheliegende Reparatur — die Datei in `STABLE_LIVE` von `rawAssets` eintragen —
wäre **falsch** gewesen: Render liest `GITHUB_REPO_BRANCH` = `korpus-live`, und
dort trug die Datei **null** Einträge gegen 15 auf `main`. Sie hätte die Seite
geleert statt aufgefrischt. `rawAssets` hat deshalb seit 26.12.2026 einen
**zweiten Ursprung**: `rawBasisFuer(name)` liefert Metawerk-Artefakte aus
`METAWERK_REPO_BRANCH` (Default `main`), alles andere weiter aus
`GITHUB_REPO_BRANCH`. Mit einem Ursprung schlagen drei Tests in
`server/__tests__/rawAssets.test.ts` fehl (nachgestellt).

**Nebenbefund: drei Tests froren den Pilot-Stand ein.** „Pilot bleibt privat"
(`anzahl === 0`, „jede Datei ist `raw`") und „liest den committeten Export als
leeren Gang" wurden rot, obwohl der Vorgang der vorgesehene war — dieselbe Sorte
wie der Pilot-Test aus #228. Sie prüfen jetzt die Regel: im Export steht nur
Aufgenommenes, bereinigt wird nur Nicht-Öffentliches, und der Parser lässt
nichts anderes zur Anzeige durch. Der Schwellen-Test von #222 blieb grün — er
leitet seine Zahl aus der echten Rechnung ab statt sie hinzuschreiben.

Elftes Vorkommen des Musters aus #14, #16, #18, #19, #20, #21, #23, #24 und
#25, und das erste, bei dem die Regel sich **selbst** im Weg stand: nicht die
auslösende Stelle erfuhr nichts von ihr, sondern die erfüllende konnte nicht
laufen. **Wo eine Prüfung einen abgeleiteten Stand misst, muss das Ableiten in
denselben Schreibvorgang** — sonst ist die Bedingung nur scheinbar erfüllbar.

### 27. „Skript-Änderung gemergt, Rebuild grün, Ergebnis unverändert"

Bis zum 26.12.2026 wirkte **keine** Änderung an Build-Skripten mit dem Rebuild,
den sie auslöste. Gemessen an #253 (Zählung nach Gelegenheiten): der Lauf nach
dem Merge war grün und meldete weiter „7 reif" — `[base] … built-on=7703b87`,
der Tip von `korpus-live` mit dem alten Skript.

Zwei Hälften, die einander verfehlten:

1. Ein Code-Push auf `main` startete den Rebuild **direkt**. Der checkt aber
   `korpus-live` aus, und dorthin kam Code nur einmal täglich.
2. Der Push des Code-Syncs startete zwar einen Lauf, aber ein Job `gate` ließ
   Code nur von `main` durch und übersprang ihn (Lauf `51956977578`:
   `code=true run=false`) — während die Token-Meldung im Sync „startet sofort
   einen validate-corpus-Lauf" versprach.

Der neue Code wirkte also erst mit dem nächsten **Daten**-Commit nach dem
nächsten Sync. Seitdem ein Weg: Push auf `main` → `sync-code-to-korpus-live`
(ohne Pfadliste) → dessen Push auf `korpus-live` → Rebuild. `validate-corpus`
hört **nur** auf `korpus-live`, der `gate`-Job ist weg. Das hängt an
`SYNC_PR_TOKEN` (#18): ohne ihn startet der Sync-Push keinen Lauf, und der Sync
warnt.

Prüfen, womit ein Rebuild gerechnet hat: Zeile `[base] … built-on=<sha>`, dann
`git show <sha>:scripts/…`. **Ein grüner Lauf sagt, dass er lief, nicht womit.**
Wächter: `scripts/__tests__/korpusLiveBranch.test.ts` (Auslöser und gebauter Baum
sind derselbe Branch, kein Job überspringt, jeder Code-Pfad kommt mit dem Sync an).

### 28. „CI rot: `Test timed out in 5000ms` an einem Test, der lokal 4 ms braucht"

Am 31.12.2026 fiel `ci.yml` an PR #296 mit zwei `TestTimeoutError` in
`metawerkApparatReview` („springt nicht von raw nach aufgenommen", 5843 ms)
und `metawerkApparatM6` („weist einen Befund ab", 6597 ms). Der PR änderte
`index.html` und einen neuen Test; beide Dateien lagen daneben. Gemessen:

| | lokal | `main` grün (30.12.) | PR rot (31.12.) |
|---|---|---|---|
| „springt nicht von raw nach aufgenommen" | 4 ms | Datei gesamt 2,2 s | **5843 ms** |
| „weist einen Befund ab" | — | 531 ms | **6597 ms** |
| Suite gesamt | 18 s | 20 s | 33 s |

Ein synchroner 4-ms-Test, der 5,8 s dauert, ist kein langsamer Test, sondern
ein Worker, der nicht drankam. **Der Mechanismus:** elf Testdateien starten
echte CLI-Prozesse über `tsx`, und esbuild nimmt sich dabei alle Kerne;
daneben kopieren zwei Tests den Apparat (131 Dateien, 169 Änderungen in zehn
Tagen) nach `/tmp`. Auf dem 4-Kern-Runner laufen vier Worker plus diese
Kinder; wer gerade `mkdtempSync` ruft, wartet. Der zweite Versuch desselben
Laufs war grün. Das ist kein Modell- und kein Datenfehler, und es trifft
**irgendeinen** Test, nicht die schweren — die schweren tragen ihre Grenze
schon selbst (`}, 180000)` an den CLI-Tests, `20000` an Z3 und auto-curate).

Seitdem steht `testTimeout: 20_000` in `vitest.config.ts`, mit der Messung
als Kommentar daneben. Der Wert ist das Dreifache des gemessenen Stillstands
und ein Bruchteil der Suite: ein wirklich hängender Test fällt weiterhin vor
dem Job. **Nicht** getan: Worker begrenzen (verlangsamt jede Suite für einen
Fall pro Woche) oder die zwei Tests einzeln markieren (der nächste Stillstand
trifft einen anderen). Ein Neustart ist einmal erlaubt und keine Reparatur;
wer die Meldung wieder sieht, vergleicht zuerst die lokale Dauer mit der im
Log — ist sie um Größenordnungen kleiner, ist es dieser Fallstrick.

## Korpus-Datenfluss

```
KI-Endpoint (POST /api/analyse)
  → Render-Server generiert KI-Antwort
  → server/lib/resonanzLog.ts schreibt Markdown nach GitHub
     (content/resonanzen/raw/{endpoint}/{anchor}/{date}-{id}.md)
  → server/lib/indexUpdater.ts hängt minimalen Eintrag an
     client/public/resonanzen-index.json an (ohne Embeddings)
  → Push auf korpus-live triggert .github/workflows/validate-corpus.yml
     (Daten auf `korpus-live`, Workflow-Definition auf `main` — Fallstrick #21)
     → scripts/build-werk-chunks.ts (RAG-Chunks + Embeddings)
     → scripts/build-search-index.ts (concepts + philosophers Embeddings
        → client/public/{concepts,philosophers}-embeddings.json)
     → scripts/build-resonanzen-index.ts (FULL rebuild)
        - Holt alle MD-Files via GitHub-Tree-API
        - Berechnet Embeddings via Gemini (gemini-embedding-001, 3072-dim)
        - computeCrossLinks(): related[], nearDuplicates[], werkVoiceScore, corpusVoiceScore
        - Hold-out-Check (Anti-Drift-Mechanismus)
     → Commit von corpus-guardian-bot zurück auf korpus-live
        (braucht direkten Push-Zugriff — siehe Fallstrick #7)
  → sync-korpus-live.yml öffnet täglich PR korpus-live → main und mergt ihn
     NICHT: der Stand auf `main` ist nur so frisch wie der letzte Sync-Merge
  → Netlify rebuildet NUR das Frontend (vite, kein Korpus-Rebuild — siehe
     Fallstrick #6) und serviert die committeten JSONs → Live
  → Render redeployt NICHT (render.yaml buildFilters ignorieren client/**,
     content/**, scripts/**, *.md). Der Server liest werk-chunks +
     resonanzen-{index,embeddings}.json LIVE von GitHub-Raw mit TTL-Cache
     (werkRetrieval.ts: werk 60 min, resonanzen 10 min; lokale Platte =
     Fallback). Neue kuratierte Einträge erreichen den RAG also ohne
     Redeploy — Selbstlern-Loop schließt sich deploy-frei.
```

Alle Embeddings sind `gemini-embedding-001`, **3072-dim**. Ein Modellwechsel
erzeugt einen inkompatiblen Vektorraum → Re-Embed des ganzen Korpus nötig.
Vektorkompatibler Failover = zweiter Key auf anderem GCP-Projekt
(`GEMINI_API_KEY_FALLBACK`), SELBES Modell. Der shared `embeddingClient`
rotiert automatisch; Live-Status auf `/admin/health` → „Embedding-Pipeline"
(klassifiziert Billing-Block / Quota / Auth).

`werkVoiceScore` braucht ≥10 Einträge mit `status: approved`/`published`.
Stand 2026-12-11 (`resonanzen-index.json`): **353 kuratiert** (304 published +
49 approved) von 657 Einträgen, dazu 276 `raw` und 28 `rejected` — die Schwelle
ist weit überschritten, `werkVoiceScore` wird berechnet und die Auto-Kuratierung
kann ihn als zusätzlichen Anker nutzen. (Hier stand bis 12.12.2026 „135
kuratiert, Stand 2026-06-22"; wie bei der Test-Anzahl weiter oben veraltet so
eine Zahl schneller, als das Dokument gepflegt wird. Sie steht hier, weil die
Reifegrad-Aussage ohne sie nichts bedeutet — die aktuelle sagt
`jq '[.entries[].status] | group_by(.) | map({(.[0]): length})' client/public/resonanzen-index.json`.)

**Chapter-Resonanzen-Policy (bewusst):** Einträge mit `endpoint: "chapter"`
(Kapitel-Q&A aus `/api/ask` im WerkPage) werden **ohne `nodeIds`** geloggt —
sie hängen an einem Kapitel (`anchor: chapter:<id>`), nicht an einem Begriff.
Das ist korrekt, **kein Bug**: sie tragen daher nichts zur Begriffsnetz-/
Landkarte-Gravitation bei (richtig — sie gehören an keinen Begriff). Erreichbar
bleiben sie im Korpus-Browser über den `endpoint`-Filter + Permalink. **Kein
künstliches nodeIds-Backfill** — das würde falsche Begriffs-Gravitation
erzeugen. `related[]`/`nearDuplicates[]` werden im Build (`computeCrossLinks`)
gegen `rejected` gefiltert und von `validate-resonanzen` (`danglingLinks`)
gegen den Index geprüft.

**Translate-Policy (bewusst, seit 2026-06-22):** `endpoint: "translate"` ist ein
**Leser-Übersetzungs-Service** (`/api/translate`), **kein** denkerischer Korpus-
Beitrag. Solche Einträge werden vom Korpus **ausgeschlossen**: `CORPUS_EXCLUDED_ENDPOINTS`
(Default `translate`) filtert sie in `indexUpdater.ts:appendToIndex` (Live) +
`build-resonanzen-index.ts` (Full-Rebuild) **aus dem Index** — damit fallen sie via
Embeddings-Prune auch aus Embeddings/RAG/Voice-Scores/Begriffs-Kandidaten. Die
**MD-Dateien bleiben** auf GitHub (`content/resonanzen/raw/translate/`) als roher
Übersetzungs-Fundus für ein späteres Übersetzungs-Feature (Gesamttext-Übersetzung).
`translate` bleibt ein gültiger `validate-resonanzen`-Endpoint (die Archiv-MDs sind
valide). ENV muss in CI + Server gleich gesetzt sein (Default reicht).

### Notnagel-Politik: wann Claude einspringt (Entscheidung Markus, 2026-11-30)

Claude ist **kein zweiter Pfad für alles**, sondern ein Notnagel für die Flächen,
ohne die die Seite nicht benutzbar ist. Jeder zusätzliche Pfad kostet
Anthropic-Guthaben, und der ganze Sinn der Gemini-Umstellung war eine Rechnung.

| Fläche | Notnagel | Begründung |
|---|---|---|
| `ask`, `enkidu` | **ja** | Daran merkt ein Besucher sofort, ob die Seite lebt |
| `analyse`, `dialog` | **ja** | Erkunden bleibt bei einem Ausfall benutzbar |
| `passage`, `translate` | nein | Komfort; Ausfall macht die Seite nicht unbrauchbar |
| `werkRetrieval` (RAG-Rerank) | nein | Optional hinter `RAG_RERANK=1`, degradiert ohnehin sauber |
| Admin-Kuratierung | unverändert via `*_BACKEND=claude` | Keine Leser-Fläche |

Umsetzung in `server/lib/vitalFallback.ts`. Der Notnagel liegt **nicht** in
`generateFlashContent` — daran hängen auch die nicht-lebensnotwendigen Routen —
sondern in `generateVitalContent` bzw. dem `vital: true`-Flag von
`streamGeminiSSE`. Wer den Notnagel hat, ist damit greppbar.

Drei Eigenschaften, die beim Ändern erhalten bleiben müssen:

1. **Auslöser ist nur Erschöpfung.** `billing`/`quota` nach Rotation aller
   Gemini-Keys. Bei einem 500er oder Netzwerkhänger wird *nicht* gewechselt,
   sonst entstehen Anthropic-Kosten ohne Engpass.
2. **Beim Streaming nur vor dem ersten Token.** `streamGeminiSSE` wechselt im
   Zweig `if (!upstream)` — danach nie, sonst entstünde eine halb-Gemini/
   halb-Claude-Antwort.
3. **Wahrheit im Korpus.** Antwortet Claude, trägt das Ergebnis `servedBy`, und
   die Routen loggen dieses Feld statt der früher fest verdrahteten Zeichenkette
   `"gemini-2.5-flash"`. Eine Falschzuschreibung würde über RAG und die
   Voice-Scores ins Werk zurückwirken. **Ausnahme:** `/api/dialog/persist` loggt
   weiterhin fest — dort liefert der Client die Antwort, der Server weiß nicht,
   wer sie erzeugt hat.

**Bekannte Einschränkung:** `temperature` geht im Notnagel verloren. Die
Leser-Routen setzen bewusst hohe Werte für den Ton (Enkidu 0.9, Dialog 0.85,
Analyse 0.75); die Anthropic-Messages-API lehnt den Parameter seit API-Version
2026-10-21 ab. Notnagel-Antworten klingen also nüchterner. Mehr-Runden-Verläufe
werden zu einem Transkript verflacht (`contentsToPrompt`). Beides ist für den
Notbetrieb akzeptiert, aber kein stiller Ersatz.

`getVitalFallbackStats()` liefert Zähler + Zeitpunkt der letzten Rettung
(für eine Admin-Health-Kachel, noch nicht angebunden).

### Selbst-Erweiterung (RAG-Rückkopplung + Auto-Kuratierung)

Der Server-RAG (`server/lib/werkRetrieval.ts:125`) zieht **nur kuratierte**
Einträge (`approved`/`published`) als Kontext — `raw`/`rejected` werden
bewusst NICHT zurückgefüttert (Schutz vor Model-Collapse / Echo-
Verstärkung). Jede KI-Ausgabe wird zwar eingebettet + drift-geprüft +
cross-verlinkt, fließt aber erst nach Kuratierung in die KI-eigene RAG.

`POST /api/admin/auto-curate` (mode `preview`/`apply`) skaliert den
`raw → approved`-Schritt sicher: Gate = `ai_score` (Claude) +
`corpusVoiceScore` (Cosine zum **Buchtext** — Drift-Anker, der unabhängig
von der Korpus-Größe funktioniert und nicht mit der KI mitwandert) + kein
Echo + keine `novelty`. `werkVoiceScore` wird zusätzlich genutzt, sobald
≥10 kuratierte da sind. `preview` = read-only Vorschau, `apply` = bewertet
fehlende ai_scores nach + setzt Status (audit_trail `actor: "auto-curate"`).
Schwellen via `AUTO_CURATE_*`-ENV. UI: `/admin` → „Auto-Kuratierung".
Voll-automatischer Cron-Modus bewusst offen, bis `werkVoiceScore` verfügbar.

**Triangulierter Schutzwall (Phase 5):** Neben dem Werk-Prosa-Anker
(`corpusVoiceScore`) gibt es einen dritten, menschlich-autorisierten Anker:
`conceptVoiceScore` = max Cosine zur **Begriffsstruktur** des Begriffsnetzes
(`concepts-embeddings.json`). Frage: greift der Eintrag die *Begriffe + ihre
Relationen* (nicht nur den Wortlaut)? Berechnet im CI-Rebuild
(`build-resonanzen-index.ts:computeCrossLinks`, analog corpusVoiceScore),
`conceptAnchor` = nächstliegender Begriff. Im Gate ist er **korroborierend**
(härtet den Wall — Eintrag muss Prosa- UND Begriffs-Nähe zeigen), graceful bei
Abwesenheit. **Ehrlicher Befund** (`scripts/verify-concept-voice.mjs`): er
korreliert weiterhin stark mit `corpusVoiceScore` (Median-Differenz −0.064 über
598 Einträge), aber **nicht mehr deckungsgleich**: Stand 2026-12-04 gibt es
**3 divergente Fälle** (begriffs-nah, prosa-fern, `cn − cv > 0.1`) — die der
reine Prosa-Anker als Drift abtun würde:
`[schatten] Woran wird eine Gestalt erkennbar?` (cn 0.76 / cv 0.63),
`[raumfaltung] Raumfaltung und Weltfaltung – das klingt nach Feuilleton…`
(0.84 / 0.74), `[gelassenheit] Was lässt das Unverfügbare sein: der Griff oder
das Lassen?` (0.78 / 0.67). Bis 2026-12-04 stand hier „**null** divergente
Fälle" — das war die Lage bei der Messung von damals, und **niemand bemerkte die
Änderung, weil das Verify-Script in keinem Workflow lief**. Seit 2026-12-04 läuft
es im `validate-corpus`-Rebuild (Step „Begriffs-Anker kalibrieren", advisory per
`continue-on-error`) und meldet divergente Fälle als `::notice::` + Step-Summary;
die wahre Anzahl steht im Log (die Detail-Anzeige bleibt auf 5 Zeilen gekappt).
Die Umstellung des Gates von korroborierend (AND) auf liberalisierend (OR) ist
damit **messbar begründbar, aber noch nicht begründet**: drei Fälle sind dünn,
und es ist eine Autoren-Entscheidung, keine automatische Folge der Zahl.

**Wachsendes Netz (Phase 5b/5c):** Das Begriffsnetz selbst wächst durch
**Anlagerung**, nie durch Überschreiben — `conceptGraph.ts` (`NODES`/`EDGES`)
bleibt der handgesetzte kanonische Kern. Zwei additive, server-persistierte
JSON-Schichten lagern sich an:
- **Kanten** (5b): `client/public/concept-edges.json` — werdende Verbindungen aus
  der Landkarte, admin-erhoben (`server/lib/conceptEdges.ts`, `promoteEdge`).
  Seit 26.12.2026 auch zurücknehmbar (`demoteEdge`, `/api/admin/demote-edge`,
  `/admin/health` → „Erhobene Kanten"): die Kante wandert mit Pflicht-Grund nach
  `removed` in derselben Datei. Das Paar fehlt danach unter den Kandidaten und
  auf der Landkarte (`decidedPairs`), und **jeder** Weg zum Erheben — auch
  Leser-Vorschläge — scheitert mit dem Grund von damals, bis jemand mit
  `restore: true` ausdrücklich zurückholt. Gemessen wird weiter; wird das Paar
  reif, steht das dabei. **Wer die Datei schreibt, muss `removed` mitführen.**
  Seit 28.12.2026 gibt es einen fünften Weg zum Erheben: den Automaten
  (Phase D, `server/lib/autoPromoteEdges.ts`). Er erhebt nur, was der Rebuild
  reif nennt, höchstens `AUTO_PROMOTE_EDGE_MAX` je Lauf (Default 0 = aus), mit
  `actor: "auto"` und den Maßen als Notiz. Er schreibt über dasselbe
  `promoteEdge`, also bleibt bewusst Entferntes entfernt; `restore` kennt er
  nicht. `/admin/health` → „Erhobene Kanten" nennt solche Kanten „automatisch
  erhoben", zurückgenommen werden sie wie jede andere. Knoten erhebt er nie.
- **Knoten** (5c): `client/public/concept-nodes.json` — neue Begriffe/
  Wortschöpfungen, admin-vorgeschlagen (`server/lib/conceptNodes.ts`,
  `/api/admin/propose-concept`). Schutzwall: **Distinktheit** (`1−maxCosine` zu
  bestehenden Begriffen) + **Korpus-Evidenz** (Zahl kuratierter Resonanzen, die
  den Begriff semantisch tragen) + menschliche Autorisierung. Position
  deterministisch am Anker-Begriff — und seit 12.12.2026 (Phase C) entsteht die
  **Anker-Kante im selben Vorgang**: die Verwandtschaft war vorher nur eine
  Koordinate, im Netz hing der Begriff ohne Verbindung. Scheitert nur die
  Kante, bleibt der Knoten und die Antwort (`anchorEdge`) sagt es — das
  Admin-Panel warnt sichtbar, und `check-concept-graph` schlägt mit
  `isolated-promoted-node` an. `build-search-index.ts` embeddet neue
  Begriffe mit → `conceptVoiceScore` bezieht sie ein; `validate-resonanzen.ts`
  erkennt sie als gültige `nodeId`. Konsumenten (`ConceptGraphPage`,
  `LandkartePage`) mergen statisch + dynamisch (`client/src/lib/dynamicNodes.ts`).

---

## Wichtige Datei-Pfade

- `client/src/components/` — Design-System-Komponenten (SectionLabel,
  CategoryLegendButton, FocusOverlay, ResonanzCard, ResonanzenBlock,
  LegendSection, ToolOutputPanel, InstallButton, AppFrame, etc.)
- `client/src/pages/ConceptGraphPage.tsx` — das Begriffsnetz (~3400 Zeilen,
  ein bewusst dichter Monolith mit eigenem SVG-Renderer)
- `client/src/pages/ResonanzenPage.tsx` — Korpus-Browser („Wissen")
- `client/src/pages/admin/AdminHealthPage.tsx` — Health-Dashboard
- `server/index.ts` — Start (`listen`); Zusammensetzung in `server/app.ts`
- `server/routes/` — Express-Router je Bereich (health, enkidu, ask, translate, analyse, dialog, passage, admin, embed, pdf, seo)
- `server/middleware/rateLimit.ts` — In-memory Rate-Limiter
- `server/lib/resonanzLog.ts` — GitHub-Write für rohe MD-Einträge
- `server/lib/indexUpdater.ts` — Inkrementeller Index-Append
- `server/lib/echoDetector.ts` — At-Ingest-Cosine-Vergleich gegen bestehende
- `server/lib/embeddingClient.ts` — Shared Gemini-Embedding-Client mit
  **Multi-Key-Failover** (`getKeys`, `classifyError`, Retry/Backoff,
  Key-Rotation) + `probeEmbedding()` für `/api/health`. EINZIGE Quelle für
  Embeddings — alle Scripts + `/api/embed` importieren von hier.
- `scripts/build-resonanzen-index.ts` — Full-Rebuild-Skript (CI + lokal)
- `scripts/build-werk-chunks.ts` — RAG-Chunk-Index (mit Preserve-on-failure)
- `scripts/build-search-index.ts` — concepts + philosophers Embeddings (Phase B)
- `scripts/validate-resonanzen.ts` — Schema-/Anchor-/Hash-Wächter
- `scripts/check-corpus-drift.ts` — Aggregat-Drift-Detector
- `scripts/check-concept-graph.ts` — Topologie-Wächter fürs Begriffsnetz
  (Zusammenhangskomponenten, isolierte Knoten, Kanten ins Leere, Dubletten).
  Rechnung in `scripts/lib/concept-graph-utils.ts`, Report nach
  `client/public/concept-graph-report.json`. Exit 1 nur bei Datenfehler;
  Isolation eines **handgesetzten** Begriffs ist `warning` — ob er angebunden
  gehört, ist Begriffsarbeit. Isolation eines **erhobenen** Begriffs
  (`concept-nodes.json`) ist seit 12.12.2026 ein **Alarm**
  (`isolated-promoted-node`, Exit 1): so ein Knoten entsteht nicht durch
  Nachdenken, sondern durch `/api/admin/propose-concept`, und das kennt seinen
  Anker — es setzt die Position daraus. Ohne Kante hat der Mechanismus seine
  Anker-Kante nicht geschrieben; da ist nichts abzuwägen. Die Kante entsteht
  seitdem im selben Vorgang (Phase C), die Regel ist das Netz darunter.
  **Zuletzt gemessen `status: ok`** — eine einzige Zusammenhangskomponente,
  keine Warnung. (Die genauen Knoten- und Kantenzahlen stehen hier bewusst
  nicht mehr: `pnpm tsx scripts/check-concept-graph.ts` sagt sie in einer
  Sekunde genauer, und zweimal war die Zahl hier nach Wochen falsch.) Die 6 Prinzip-Knoten (`schatten`,
  `licht`, `weltfaltung`, `raumfaltung`, `wirklichkeit`, `moeglichkeit`) hingen
  bis dahin als eigene Inseln neben dem Netz; sie sind mit 18 Kanten angebunden,
  jede durch einen Satz aus den Begriffsbeschreibungen belegt (der Beleg steht
  als Kommentar an der Kante). Eine Kante — `weltfaltung ↔ welt` — trägt bewusst
  einen schwächeren, nur morphologischen Beleg und ist im Code so markiert.
  `promoteEdge` dedupliziert seitdem auch gegen den statischen Kanon
  (`graphContext.canonicalEdgeKeys`), damit keine Kante doppelt erhoben wird.
- `scripts/lib/concept-candidates-utils.ts` — die Rechnung hinter den
  Begriffs-Kandidaten (`computeConceptCandidates`, `wordStats`, `canonWordMap`,
  `pickLabel`, `dedupeByLabel`, `thresholdsFromEnv`). Rein, ohne IO. Build und
  Verify-Script rufen dieselbe Funktion auf. Tests:
  `scripts/__tests__/conceptCandidates.test.ts`.
- `scripts/lib/concept-gravitation-utils.ts` — der **Gravitations-Verlauf**
  (Phase A): `computeGravitationSnapshot`, `appendSnapshot`, `parseHistory`,
  `serializeHistory` (rein), `advanceGravitation` (entscheidet, **ob**
  geschrieben wird) + `loadGravitationContext` (die einzige IO-Stelle).
  `writeConceptGravitation` im Build ist nur noch IO — die Schutzregeln für
  eine nicht rekonstruierbare Datei gehören geprüft, nicht gehofft.
  Schreibt `client/public/concept-gravitation.json` fort: einen Tagespunkt mit
  Gravitation pro Begriff und werdenden Verbindungen, **Basis kuratierter
  Korpus**. Die Datei ist die einzige im Korpus, die **kein Rebuild
  zurückholt** — bei Unlesbarkeit oder null kuratierten Einträgen schreibt der
  Build nichts und warnt. Ältere Punkte sind eingefroren, der heutige darf sich
  präzisieren. Tests: `scripts/__tests__/conceptGravitation.test.ts` (auch
  darauf, dass der Commit-Step des Workflows ihn addet — der Glob auf
  `resonanzen-*.json` fängt ihn nicht).
- `scripts/lib/concept-ripeness-utils.ts` — die **Reifegrade** (Phase B):
  `computeEdgeRipeness`, `evenness`, `trailingPersistence`, `ripeNotices`,
  `ripenessThresholdsFromEnv`. Rein, ohne IO. Sechs Maße je werdender
  Verbindung (`evidence`, `degree`, `spread`, `endpointSpread`, `persistence`,
  `lift`) → `client/public/concept-ripeness.json`, geschrieben von
  `build-resonanzen-index.ts:writeEdgeRipeness`. Reif = alle sechs Bedingungen.
  Das Ergebnis ist ein **Signal**, keine Tat: erhoben wird von Hand über
  `/api/admin/promote-edge`.
  **Seit 26.12.2026 erreicht das Signal die Hand.** Bis dahin war
  `concept-ripeness.json` im Frontend **nirgends** gelesen (gemessen: kein
  Treffer für `ripeness` in `client/src`) — die sechs Maße liefen im Rebuild und
  meldeten `::notice::`, und am Erheben-Knopf in `AdminHealthPage.tsx` stand nur
  `resonanzen-link-predictions.json`: die rohe Kookkurrenz, deren
  Unzulänglichkeit der Anlass für Phase B war. Der Abschnitt „Edge-Kandidaten"
  sortiert jetzt **reif zuerst** und nennt je Zeile die Maße bzw. was fehlt
  (`client/src/lib/conceptRipeness.ts`). Keine zweite Liste, weil alle 54
  Reifegrad-Paare eine Teilmenge der 148 Kandidaten sind. Was das sichtbar
  macht: `werden ↔ zeit` steht mit **33×** an der Spitze der
  Kookkurrenz und ist **nicht** reif (29 der 33 Einträge sind `raw`), während `dasein ↔ resonanz` mit 3×
  trägt. Dasselbe Muster wie #14/#16/#18/#20 — die Regel lief, die Stelle, die
  danach handeln soll, erfuhr nichts davon. Wächter:
  `client/src/lib/__tests__/conceptRipeness.test.ts` prüft **Aufrufe, nicht
  Erwähnungen** (ein erster Entwurf suchte die Namen im ganzen Dateitext und
  blieb grün, als der Gegenbeweis jeden Aufruf entfernte: die Import-Zeile nennt
  sie ja weiter — derselbe Fehler wie im Sync-Gate, #18).
  In #250 stand hinter „es fehlt:" allerdings **nichts**: `missing` trägt
  Aussagen wie `"evidence 2 < 3"`, der Client-Typ behauptete nackte Schlüssel,
  und die Fixtures trugen dieselbe Erfindung. Ein `as`-Cast auf JSON ist eine
  Behauptung; Tests dafür gehören an das echte Artefakt. Zugleich steht die
  Datei jetzt in `STABLE_LIVE` (`rawAssets.ts`) — vorher kam sie aus dem Deploy,
  die Kandidatenliste daneben live.
  **Seit 26.12.2026 zählt `evidence` Gelegenheiten, nicht Einträge**
  (`toOccasions`, Entscheidung Markus): aus einer Pfad-Analyse nur Start und
  Ziel, mehrere Einträge zum selben Anker am selben Tag einmal, Master-Synthesen
  nicht. Anlass: die Zwischenstationen eines Pfads findet `bfsPath` entlang der
  vorhandenen Kanten, und `nodeIds` speichert sie mit — **das Netz belegte sich
  selbst.** Alle sieben „reifen" Verbindungen trugen solche Belege, drei
  überwiegend, und fünf fielen ohne sie unter drei; seitdem ist **keine** der 54 reif (am 28.12.2026 erstmals wieder eine von 72: `gelassenheit ↔ schweigen`, 3 Gelegenheiten). `entries` trägt die alte Zahl weiter,
  die Admin-Seite zeigt beide („2 Belege aus 4 Einträgen") und warnt bei einer
  Datei ohne `counting: "occasions"`. Der Gravitations-Verlauf (und damit
  `persistence`), `resonanzen-link-predictions.json`, `node-density` und die
  Landkarte zählen **weiter Einträge samt Zwischenstationen**.
  Dieselbe Rechnung über die sieben **erhobenen** Kanten steht jetzt am Ende von
  `pnpm verify:concept-gravitation`: `stimme`, `moment` und `klang ↔ zwischen`
  hat nie jemand zusammengebracht (0 Gelegenheiten). Entschieden am 26.12.2026
  am Werktext, nicht an der Zahl: `moment` und `klang` sind dort belegt und
  tragen das Zitat als Notiz, `stimme ↔ zwischen` ist entfernt. Offen: bei 18 von 57 kuratierten Mastern
  ist keine Einzelfassung kuratiert; deren Gelegenheit fällt ganz weg. Der Plan nennt als fünftes Maß
  `distinctness` (`1−maxCosine`) — das ist für ein Begriffs-PAAR nicht
  definiert und durch `lift` ersetzt; der Dateikopf sagt, warum. Tests:
  `scripts/__tests__/conceptRipeness.test.ts`.
- `scripts/__tests__/corpusArtifacts.test.ts` — Wächter: jeder
  `client/public/`-Pfad, den ein Build-Skript nennt, muss in der `git add`-Liste
  von `validate-corpus.yml` stehen, sonst in `READ_ONLY` **mit Grund**. Anlass:
  `concept-gravitation.json` und `concept-ripeness.json` fallen beide nicht
  unter den Glob `client/public/resonanzen-*.json`. Die Voreinstellung ist
  bewusst „muss committet werden" — ein erster Entwurf sammelte nur wörtliche
  `writeFileSync(KONSTANTE)`-Stellen und übersah damit beide Skripte, die
  anders schreiben.
- `scripts/verify-concept-gravitation.ts` — misst den Verlauf
  (`pnpm verify:concept-gravitation`): was der nächste Rebuild als Punkt
  schreiben würde, wie lang die Reihe ist, welche werdenden Verbindungen in
  **jedem** Punkt stehen. Rein lesend, läuft advisory im
  `validate-corpus`-Rebuild, `::notice::` solange die Reihe unter drei Punkten
  liegt (Phase B braucht eine Reihe, nicht einen Stand).
- `scripts/verify-concept-candidates.ts` — Kalibrierung der Begriffs-Kandidaten
  (`pnpm verify:concept-candidates`): Verteilung der Distinktheit, Vorschläge
  vs. Gravitation vs. ohne Label, Nomen-Anteil der Labels, und was sich
  gegenüber der committeten Datei ändern würde. Rein messend; läuft advisory im
  `validate-corpus`-Rebuild. Siehe Fallstrick #19.
- `scripts/verify-concept-voice.mjs` — Kalibrierung des Begriffs-Ankers
  (`pnpm verify:concept-voice`): Verteilung von `conceptVoiceScore` + die
  divergenten Fälle (begriffs-nah/prosa-fern). Rein messend. Läuft im
  `validate-corpus`-Rebuild; in Actions `::notice::` + Step-Summary, sobald
  divergente Einträge existieren — das ist das Signal, auf das der
  Schutzwall-Abschnitt wartet, kein Fehler.
- `scripts/netlify-ignore.sh` — Build-Ignore-Hook (überspringt Netlify-Deploys
  ohne Frontend-Relevanz — siehe Fallstrick #6)

### „Das wachsende Werk" — Roadmap-Feature-Flächen (Phasen 1–6, abgeschlossen)

Selbstlern-/Wachstums-Features. Alle **additiv**: kanonische Kerne (Buchtext,
`conceptGraph.ts` NODES/EDGES) bleiben unberührt, neue Erkenntnisse/Begriffe
lagern sich an.

- **Streaming (SSE, Phase 3):** alle vier KI-Flächen streamen token-weise.
  Server: additive Endpunkte `/api/{graph-chat,weiterdenken,analyse-cluster,
  analyse-path}/stream` + geteilter `server/lib/geminiStream.ts`
  (`streamGeminiSSE`). Client: `client/src/lib/sseClient.ts` (`consumeSSE`) +
  inline-Reader in ConceptGraphPage/WeiterdenkenThread. **KRITISCH:** SSE-Header
  `Cache-Control: no-store` (nicht `no-cache` — sonst cacht Netlify-Edge leere
  POST-Antworten). Citation- + Schlussfrage-Split laufen NACH Stream-Ende;
  automatischer Fallback auf die nicht-gestreamten JSON-Endpunkte.
- **Weiterdenken-Fäden (Phase 1):** `client/src/lib/threadStore.ts`
  (localStorage), `WeiterdenkenThread.tsx`, `closingQuestion.ts` (`splitClosing`).
  Speicher-/Wiederfind-UI in „Mein Werk" (`MeinWerkPage.tsx`).
- **Quellen-Footer (Phase 1):** `client/src/components/CitedSourcesFooter.tsx`
  (geteilt: Analyse/Pfad/Dialog/Weiterdenken).
- **Werk-Anschlussstellen (Phase 2):** Reader-Naht-Indikator in `WerkPage.tsx`
  via `contextMeta.werk_passages`; Kanon-Akkretion (kuratierte = „Weiterführungen").
- **Wissens-Landkarte (Phase 4):** `client/src/pages/LandkartePage.tsx` (Route
  `/landkarte`) — Begriffsnetz × Korpus, Korpus-Gravitation, werdende Verbindungen.
- **Wachsendes Netz (Phase 5b/5c):** Kanten — `server/lib/conceptEdges.ts` +
  `client/src/lib/promotedEdges.ts` (`concept-edges.json`); Knoten —
  `server/lib/conceptNodes.ts` + `client/src/lib/dynamicNodes.ts`
  (`concept-nodes.json`) + `components/admin/ProposeConceptPanel.tsx`
  (`/api/admin/propose-concept`). Schutzwall siehe Selbst-Erweiterungs-Abschnitt.
  **Auto-Begriffs-Kandidaten** (5c-Erweiterung, Knoten-Analog zu den 5b-Kanten-
  Vorschlägen): `scripts/build-resonanzen-index.ts:writeConceptCandidates`
  (→ `resonanzen-concept-candidates.json`) + `client/src/lib/conceptCandidates.ts`
  + `components/admin/ConceptCandidatesPanel.tsx` (befüllt `ProposeConceptPanel`
  vor; Definition + Autorisierung bleiben menschlich). Schwellen `CONCEPT_CAND_*`.
- **Gravitations-Verlauf (Phase A, 12.12.2026):** `client/public/concept-gravitation.json`
  — ein Tagespunkt pro Rebuild mit Gravitation pro Begriff und werdenden
  Verbindungen über dem **kuratierten** Korpus, fortgeschrieben statt
  überschrieben. `writeNodeDensity`/`writeLinkPredictions` rechnen dieselben
  Größen schon, überschreiben sie aber jeden Lauf; ohne Reihe lässt sich
  „trägt seit Wochen" nicht von „blitzte gestern auf" unterscheiden, und genau
  das will Phase B (Reifegrade) messen. Siehe `docs/begriffs-reifung.md` → 8.
- **Reifegrade (Phase B, 12.12.2026):** `client/public/concept-ripeness.json`
  — sechs Maße je werdender Verbindung über dem Gravitations-Verlauf aus
  Phase A. Beantwortet die Frage, die eine einzelne Kookkurrenz-Zahl nicht
  beantworten kann: trägt diese Verbindung, oder treffen sich nur zwei häufige
  Begriffe? `persistence` ist der Grund, warum Phase A überhaupt gebaut wurde.
  Reife meldet der Rebuild als `::notice::` — erhoben wird von Hand.
- **Lese-Komfort (Phase 6):** `client/src/lib/readingSettings.ts` + „Aa Lesen"-
  Regler in `WerkPage.tsx`.
- **Onboarding/A11y (Phase 6):** `OnboardingHint.tsx`; `theme.ts:accentText`
  (theme-bewusster WCAG-AA-Akzenttext: hell #b45309, dunkel #f59e0b); Skip-Link +
  globaler `:focus-visible` + `<main>` in AppFrame/index.css; Begriffsnetz-Knoten
  tastatur-fokussierbar (tabIndex/role/aria-label/Enter).

### Vereinheitlichte Suche (UnifiedSearch)

Eine gemeinsame Such-Architektur über alle Seiten (Reader, Begriffsnetz,
Philosophie, Wissen) + globales Cmd-K. Hybrid: lexikalisch sofort,
semantisch (Embedding) nach 300 ms — kein Toggle.

- `client/src/components/search/UnifiedSearch.tsx` — Hauptkomponente
  (ChipBuilder-Filter + Live-Dropdown + Tier-Sortierung primary/extended)
- `client/src/components/search/GlobalSearch.tsx` — Cmd-K-Overlay (im AppFrame)
- `client/src/hooks/useHybridSearch.ts` — Lex+Sem-Orchestrierung
- `client/src/lib/search/sources/*.ts` — pro Quelle ein Adapter (chapters,
  resonanzen, concepts, philosophers); `index.ts` = Barrel-Export
- `client/src/lib/search/queryEmbedding.ts` — Query-Embedding-Cache +
  Degradations-Tracking (zeigt Hinweis wenn Semantik ausfällt)

---

## Arbeitsweise (Zusammenarbeit)

- **Immer die langfristig tragfähigere, generelle Lösung vorschlagen.** Wenn
  eine Aufgabe sowohl einen schnellen Punkt-Fix als auch eine grundsätzlichere,
  wiederverwendbare Lösung zulässt, nenne **beide** und empfiehl aktiv die
  generelle — auch wenn der User nur nach dem schnellen Weg gefragt hat. Lieber
  die Wurzelursache beheben (z. B. Cache-Bust direkt im Script) als denselben
  manuellen Workaround wiederholt erklären. Der User will einen idealen
  Assistenten, der vorausdenkt, nicht nur ausführt. (Festgehalten 2026-06-21.)

## Konventionen

- **TypeScript strict**, kein `any` außer in Detection-Code (Browser-Sniffing
  o. ä.). `pnpm check` muss vor jedem Commit grün sein.
- **Deutsche Comments + UI-Strings.** Code-Identifier englisch.
- **Inline Styles** in den Begriffsnetz-Komponenten (kein CSS-Module) —
  Konsequenz aus dem typografischen Maßwerk-Stil.
- **Tailwind v4** für utilities, aber die meisten kritischen Komponenten
  haben eigene inline-Token-Lookups (`client/src/lib/theme.ts`).
- **Commit-Stil**: `feat(...)`, `fix(...)`, `refactor(...)`, `chore(...)`,
  `diag(...)`, `docs(...)`. Co-Authored-By: Claude wenn Claude beteiligt.
- **Worktree-Push-Pattern**: Claude arbeitet meist in
  `.claude/worktrees/<random>/` und pusht direkt mit
  `git push origin <worktree-branch>:main`. Der `claude/...`-Branch auf
  origin existiert evtl. nicht oder ist veraltet — **Netlify Production
  Branch MUSS auf `main` stehen.**
- **Prompt-Safety**: Nutzergesteuerter Text (Frage, Übersetzungstext,
  Chat-Message, Passagen-Impuls) wird via `server/lib/promptSafety.ts`
  (`wrapUntrusted` + `UNTRUSTED_RULE`) in `<USER_INPUT>`-Delimiter gerahmt;
  Begriffs-`description`/`fullLabel` in Cluster-Prompts werden
  **server-autoritativ** aus `nodeSrv` aufgelöst (nie Client-Text vertrauen).
- **Frontmatter-Parser**: EINE Quelle — `shared/frontmatter.ts`
  (CRLF-robust, von build + validate geteilt). Korpus-MDs sind via
  `.gitattributes` auf LF gepinnt.

---

## Live-URLs

- Produktion (Frontend + API, Render-only): <https://digitale-transformation-ebook.onrender.com>
- Repo: <https://github.com/marksen23/digitale-transformation-ebook>
- Health: <https://digitale-transformation-ebook.onrender.com/admin/health>
  (Admin-Token erforderlich — Aufruf via `?token=...` einmal initial)
- (abgelöst) Netlify-Subdomain `…netlify.app` — seit 2026-07-03 nur noch
  301-Forwarder auf onrender (netlify.toml = Sekunden-Stub; Stand 2026-07-03
  liefert die Site 503 = pausiert/suspendiert — wacht sie auf, greift der
  Forwarder). Kette verlängert sich nach dem DNS-Flip automatisch auf die
  de-Domain (via CANONICAL_REDIRECT auf Render).
- **Kanonische Produktiv-Domain (Launch-Ziel): `https://digitale-transformation-ebook.de`.**

---

## SEO/GEO + Produktiv-Launch (Domain-Umzug)

Damit der angehäufte Korpus von Such- UND KI-Crawlern (Chat-Clients/Agenten)
gefunden + verarbeitet wird, liefert der Server die SPA **server-seitig
SEO-aufbereitet** aus — die App ist sonst ein JS-SPA ohne Inhalt für JS-lose
Crawler.

- **`server/lib/seo.ts`** ist die EINZIGE Server-Quelle für `SITE_URL`
  (ENV-überschreibbar, Default = de-Domain; Client-Pendant
  `client/src/lib/siteUrl.ts` via `VITE_SITE_URL`). Der SPA-Fallback
  (`server/routes/seo.ts`, Catch-all) injiziert **pro Route** in `index.html`:
  Titel/Description, canonical, hreflang, Open-Graph/Twitter, JSON-LD
  (`WebSite`+`Book` auf Home, `ScholarlyArticle`+`BreadcrumbList` pro Resonanz)
  und einen **Text-Snapshot in `#root`** (von React beim Mount ersetzt; JS-lose
  Agenten lesen so den realen Inhalt). Markerbasiert: `<!--SEO-HEAD-->` +
  `<!--SEO-BODY-->` in `client/index.html`. **Kritisch:** `express.static` läuft
  mit `{ index: false }`, sonst umgeht das Auto-Index die Injektion für `/`.
- **`GET /sitemap.xml`** (dynamisch aus dem Live-Index — neue Resonanzen ohne
  Build), **`client/public/robots.txt`** (KI-Crawler ausdrücklich erlaubt),
  **`client/public/llms.txt`** (llmstxt.org — verweist auf die maschinenlesbaren
  JSON-Artefakte), **`og-default.png`** (aus `og-default.svg` via sharp).
- **Launch-Schalter `CANONICAL_REDIRECT=1`** (Render-Env, `canonicalHostRedirect`):
  301 von `*.onrender.com`/`*.netlify.app` → de-Domain. **Erst NACH dem DNS-Flip
  auf 1 setzen** (vorher würde onrender auf eine nicht-live Domain umleiten).

**Launch-Schrittfolge (Domain scharfschalten = Produktiv-Übergang):**
1. Render → Custom Domain `digitale-transformation-ebook.de` (+ `www`) anlegen.
2. DNS beim Registrar auf Render zeigen (ALIAS/ANAME apex + CNAME www), SSL
   abwarten (grün).
3. Render-Env `CANONICAL_REDIRECT=1` setzen → Redeploy. (`SITE_URL`/`VITE_SITE_URL`
   stehen schon in `render.yaml`.)
4. Netlify abschalten (Auto-Publish stop / Site pausieren).
5. Google Search Console: Property `…de` per DNS-TXT verifizieren, `sitemap.xml`
   einreichen. Optional Bing Webmaster.
6. Validieren: Rich-Results-Test (JSON-LD), OG-Debugger (FB/LinkedIn/X),
   `curl -A GPTBot https://…de/resonanz/<id>` (Meta+Snapshot), Lighthouse.

---

## Wenn diese Session in eine neue (mobile / web / desktop) übergibt

Sage einfach „lies CLAUDE.md und mach weiter" — der Stand des Projekts ist
das, was auf `origin/main` liegt. Was offen ist, steht in **TODO** oder in
GitHub-Issues. Was kürzlich gefixt wurde, steht im `git log` der letzten 20
Commits.

Aktuell (Stand 2026-06-09): Die Roadmap **„Das wachsende Werk" (Phasen 1–6) ist
abgeschlossen und live** — siehe den gleichnamigen Datei-Pfade-Abschnitt für die
Feature-Flächen (Streaming, Weiterdenken-Fäden, Wissens-Landkarte, triangulierter
Schutzwall, wachsendes Netz/Kanten+Knoten, Kanon-Akkretion, Lese-Komfort/A11y/
Onboarding). Dazu: Render liest den Korpus live von GitHub-Raw (deploy-frei,
Fallstrick-Abschnitt #5/#6) und der Netlify-Frontend-Deploy hing zwischenzeitlich
am Billing (Fallstrick #4).

**Korpus-abhängige Reife:** Wachstums-Features skalieren mit dem **kuratierten**
Korpus (Landkarte-Gravitation, conceptVoiceScore-Evidenz, 5c-Begriffs-Evidenz).
Stand 2026-12-11: **353 kuratiert** (304 published + 49 approved) von 657 — die
≥10-Schwelle für `werkVoiceScore` ist erreicht. Weiterer organischer Hebel bleibt
**Kuratierung** (`/admin` → Auto-Kuratierung/Bulk).

Die zuvor offenen Code-Optionen sind **erledigt** (Stand 2026-06-22):
`accentText` auf Admin-Seiten + AppFrame-Nav (WCAG-AA Light-Mode),
Reset-Aktion im Wissen-Empty-State, und **Auto-Begriffs-Kandidaten** (5c-
Erweiterung): der Build scannt den kuratierten Korpus nach emergenten Themen
und schlägt sie im Admin als Begriffs-Kandidaten vor (Knoten-Analog zu den
5b-Kanten-Vorschlägen) — `scripts/build-resonanzen-index.ts:writeConceptCandidates`
→ `resonanzen-concept-candidates.json`, `components/admin/ConceptCandidatesPanel.tsx`
befüllt das `ProposeConceptPanel` vor (Definition + Autorisierung bleiben
menschlich). Schwellen via `CONCEPT_CAND_*`-ENV.

Was kürzlich passierte: siehe `git log -30` (Roadmap-Commits + die
Embedding/CI/Netlify/Render-Fixes).
