# Claude als Notnagel für die lebensnotwendigen KI-Funktionen

**Auftrag (Markus):** Claude bleibt Notnagel, damit die Seite bei Gemini-
Engpässen weiterläuft — aber **nicht** für alle KI-Funktionen, nur für die
lebensnotwendigen. Gewählter Umfang: **`ask`, `enkidu`, `analyse`, `dialog`**.
Ohne Notnagel bleiben bewusst `passage`, `translate` und der interne
`werkRetrieval`-Pfad.

## Ausgangslage (geprüft, nicht erinnert)

| Gruppe | Claude-Notnagel heute |
|---|---|
| Leser-KI (ask, enkidu, analyse, dialog, passage, translate) | **keiner** |
| Admin-Kuratierung (Pre-Scoring, Synthese) | ja, via `*_BACKEND=claude` |
| `rerankWithClaude` | optional, hinter `RAG_RERANK=1`, degradiert sauber |

Die Lage ist also invers zur Absicht: Claude kann nur dort einspringen, wo es
die Seite **nicht** rettet. `_claudeFailLogged` in `geminiText.ts` sieht wie ein
Failover aus, ist aber ein Namensrest — nur ein Log-Zähler.

## Zwei Engstellen

- `generateFlashContent` (`geminiText.ts`) — von allen vier genutzt, **aber auch**
  von `passage`, `translate`, `werkRetrieval`. Der Notnagel darf deshalb nicht
  pauschal hinein, sondern muss pro Aufrufstelle gewählt werden.
- `streamGeminiSSE` (`geminiStream.ts`) — nur `analyse` + `dialog`.

## Entwurfsentscheidungen

1. **Auslöser nur Erschöpfung, nicht jeder Fehler.** `classifyError` liefert
   bereits `billing | quota | auth | transient`. Der Notnagel greift nur bei
   `billing`/`quota` — sonst zahlt man Anthropic für jeden Netzwerkhänger.
2. **Beim Streaming nur VOR dem ersten Token.** `streamGeminiSSE` scheitert
   genau an einer Stelle vor dem Flush (`if (!upstream)`), dort liegt `lastCls`
   schon vor. Nach dem ersten Delta wird **nicht** gewechselt — sonst entstünde
   eine halb-Gemini/halb-Claude-Antwort.
3. **Wahrheit im Korpus.** Die Routen loggen `model: "gemini-2.5-flash"` fest
   verdrahtet. Antwortet Claude, muss das im Eintrag stehen — der Korpus fließt
   über RAG zurück und in die Voice-Scores; eine Falschzuschreibung würde das
   Werk verfälschen. Darum trägt das Ergebnis `servedBy`, und die Routen loggen
   dieses Feld.
4. **`temperature` geht verloren.** Die Leser-Routen setzen bewusst hohe Werte
   (Enkidu 0.9, Dialog 0.85). Die Anthropic-API nimmt `temperature` seit
   2026-10-21 nicht mehr an. Notnagel-Antworten klingen also etwas anders —
   besser als eine tote Seite, aber kein stiller Ersatz. Wird dokumentiert.
5. **Default an.** Ein Notnagel, der erst eingeschaltet werden muss, hilft im
   Ernstfall nicht. Abschaltbar via `VITAL_CLAUDE_FALLBACK=0`.

## Plan

- [ ] `server/lib/vitalFallback.ts` — Schalter, Erschöpfungs-Erkennung,
      contents→Claude-Prompt, `generateVitalContent`
- [ ] `geminiStream.ts` — `vital`-Opt-in, Rettung vor dem ersten Token,
      Rückgabe um `servedBy` erweitern
- [ ] `ask`, `enkidu`, `analyse`, `dialog` umstellen + `servedBy` loggen
- [ ] Tests (Auslöser, Nicht-Auslöser, Modell-Zuschreibung, Streaming)
- [ ] `pnpm check` + `pnpm test`
- [ ] CLAUDE.md: ENV + Politik dokumentieren

## Review

### Umgesetzt

| Datei | Änderung |
|---|---|
| `server/lib/vitalFallback.ts` (neu) | Schalter, Erschöpfungs-Erkennung, `contentsToPrompt`, `claudeRescue`, `generateVitalContent`, Statistik |
| `server/lib/geminiStream.ts` | `vital`-Opt-in; Rettung im Zweig `if (!upstream)`; Rückgabe jetzt `StreamResult {text, servedBy, rescued}` |
| `ask`, `enkidu`, `analyse`, `dialog` | nutzen `generateVitalContent` / `vital: true` und loggen `servedBy` |
| `server/__tests__/vitalFallback.test.ts` (neu) | 16 Tests |
| `CLAUDE.md` | ENV-Zeile, Abschnitt „Notnagel-Politik“, Fallstrick #9 korrigiert |

### Was die Tests zusichern

- Gemini antwortet → **kein** Claude-Call (`expect(callClaudeMock).not.toHaveBeenCalled()`)
- 500er/400er → **kein** Claude-Call (kein Geld ohne Engpass)
- 402 → Claude antwortet, `servedBy` ist das Claude-Modell, **nicht** `gemini-2.5-flash`
- `temperature` wird Claude **nicht** übergeben (die API lehnt sie ab)
- abgeschaltet oder ohne Anthropic-Key → ursprünglicher Gemini-Fehler bleibt stehen
- Streaming mit `vital` → Claude-Text als Delta; **ohne** `vital` weiterhin der
  Kontingent-Hinweis (Beleg, dass `passage`/`translate` außen vor bleiben)

### Verifikation

- `pnpm check` grün
- `pnpm vitest run` → 458 bestanden, **1 vorbestehender Fehlschlag**:
  `kernsatzI18n` meldet `ERK-14FGSC7: expected undefined to be true` — ein
  veröffentlichter Kernsatz ohne englische Übersetzung. Per `git stash` gegen
  unveränderten `main` gegengeprüft: identisch. Inhaltslücke, kein Codefehler;
  die Übersetzung ist Autorenarbeit und bleibt bei Markus.

### Bewusst nicht getan

- `/api/dialog/persist` loggt weiter fest `gemini-2.5-flash`. Dort liefert der
  **Client** die Antwort; der Server weiß nicht, wer sie erzeugt hat. Das
  sauber zu lösen hieße, das Modell im Client mitzuführen — eigener Umbau.
- Keine Admin-Health-Kachel. `getVitalFallbackStats()` ist vorbereitet, aber
  nicht angebunden — wäre eigener Scope.
