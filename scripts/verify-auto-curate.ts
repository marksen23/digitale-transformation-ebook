/**
 * Kalibrierung des Auto-Kuratierungs-Gates (`pnpm verify:auto-curate`).
 *
 * Misst, was `classifyForAutoCurate` über den aktuellen `raw`-Pool
 * entscheiden würde — bei der geltenden Schwelle und bei Alternativen für
 * `AUTO_CURATE_AI_MIN`. Rein lesend, ändert nichts.
 *
 * Aufgerufen wird **der echte Klassifizierer** aus
 * `server/routes/admin/helpers.ts`, nicht eine Nachbildung davon: eine
 * Messung, die den Mechanismus nachbaut, misst irgendwann etwas anderes als
 * das, was läuft (Lehre aus Fallstrick #19).
 *
 * Zum Index: der Rebuild läuft auf `korpus-live` und findet dort den
 * aktuellen Stand. Ein lokaler Checkout ist seit Fallstrick #21 **keine**
 * Auskunft über den Korpus — deshalb nennt die Ausgabe immer `generatedAt`
 * und die Zahlen, damit ein veralteter Lauf als solcher sichtbar ist.
 * `--index <pfad>` liest eine andere Fassung, etwa eine von `korpus-live`
 * geholte.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  classifyForAutoCurate,
  needsHumanDecision,
  synthesizedVariants,
  type ScoredEntry,
} from "../server/routes/admin/helpers.js";
import { CONFIG_FIELDS, type AutoCurateThresholds } from "../server/lib/adminConfig.js";

const ROOT = path.resolve(import.meta.dirname, "..");

/**
 * Die geltenden Schwellen, aus derselben Tabelle wie beim Server
 * (`CONFIG_FIELDS`) plus Env — nicht aus Zahlen, die hier noch einmal
 * stünden. Der async `resolveAutoCurateConfig` wird bewusst **nicht**
 * aufgerufen: er holt die gespeicherten Overrides über das Netz und braucht
 * ein Token. Was dieser Lauf deshalb NICHT sieht, nennt die Ausgabe.
 */
export function geltendeSchwellen(): AutoCurateThresholds {
  const feld = (key: string): number => {
    const def = CONFIG_FIELDS.find((f) => f.key === key)?.default;
    const env = process.env[key];
    if (env !== undefined && Number.isFinite(parseFloat(env))) return parseFloat(env);
    if (typeof def === "number") return def;
    throw new Error(`kein numerischer Default für ${key}`);
  };
  return {
    aiMin: feld("AUTO_CURATE_AI_MIN"),
    corpusMin: feld("AUTO_CURATE_CORPUS_MIN"),
    aiReject: feld("AUTO_CURATE_AI_REJECT"),
    corpusReject: feld("AUTO_CURATE_CORPUS_REJECT"),
    werkMin: feld("AUTO_CURATE_WERK_MIN"),
    conceptMin: feld("AUTO_CURATE_CONCEPT_MIN"),
    conceptReject: feld("AUTO_CURATE_CONCEPT_REJECT"),
  };
}

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/**
 * Ein Index-Eintrag ist ein `ScoredEntry` plus die Felder, die nur die
 * Anzeige braucht. `id`, `status`, `prompt` und `contextMeta` stehen schon
 * dort und werden hier bewusst NICHT neu deklariert — eine zweite,
 * großzügigere Fassung von `status` hat genau das verdeckt, was der
 * Klassifizierer voraussetzt.
 */
interface IndexEntry extends ScoredEntry {
  endpoint?: string;
  anchor?: string;
  ai_score_reason?: string;
  is_master?: boolean;
  master_of?: string[];
}

/** Die Kandidaten für AUTO_CURATE_AI_MIN, grob bis fein. */
export const AI_MIN_KANDIDATEN = [4, 3.5, 3, 2.5];

export function main(): void {
  const indexPath = argValue("--index") ?? path.join(ROOT, "client/public/resonanzen-index.json");
  const doc = JSON.parse(fs.readFileSync(indexPath, "utf8")) as {
    generatedAt?: string;
    entries: IndexEntry[];
  };
  const alle = doc.entries ?? [];
  const raw = alle.filter((e) => e.status === "raw");
  const synthesized = synthesizedVariants(alle);

  console.log(`[auto-curate] Index: ${path.relative(ROOT, indexPath) || indexPath}`);
  console.log(`[auto-curate] generatedAt=${doc.generatedAt ?? "—"} · ${alle.length} Einträge · ${raw.length} raw`);

  const basis = geltendeSchwellen();
  console.log(
    `[auto-curate] geltende Schwellen: aiMin=${basis.aiMin} aiReject=${basis.aiReject} ` +
      `corpusMin=${basis.corpusMin} conceptMin=${basis.conceptMin} werkMin=${basis.werkMin}`,
  );
  console.log(
    "[auto-curate] nicht sichtbar: in /admin gespeicherte Overrides und die Render-Env — "
      + "wenn dort etwas anderes steht, gilt das und nicht diese Zeile.",
  );

  // 1. Die ai_score-Verteilung im Pool. Ohne sie sagt jede Schwelle nichts.
  const nachScore = new Map<string, number>();
  for (const e of raw) {
    const k = e.ai_score === undefined ? "fehlt" : String(e.ai_score);
    nachScore.set(k, (nachScore.get(k) ?? 0) + 1);
  }
  const verteilung = [...nachScore.entries()].sort((a, b) => a[0].localeCompare(b[0], "en"));
  console.log(`\nai_score im raw-Pool: ${verteilung.map(([k, n]) => `${k}×${n}`).join("  ")}`);

  // 2. Was die geltende und jede alternative Schwelle entscheiden würde.
  console.log("\naiMin   freigeben   ablehnen   Mensch");
  const proSchwelle = new Map<number, Set<string>>();
  for (const aiMin of AI_MIN_KANDIDATEN) {
    const zaehler = { approve: 0, reject: 0, review: 0 };
    const frei = new Set<string>();
    for (const e of raw) {
      const { decision } = classifyForAutoCurate(e, { ...basis, aiMin }, synthesized);
      zaehler[decision] += 1;
      if (decision === "approve") frei.add(e.id);
    }
    proSchwelle.set(aiMin, frei);
    const marke = aiMin === basis.aiMin ? "  ← geltend" : "";
    console.log(
      `${String(aiMin).padEnd(6)}  ${String(zaehler.approve).padStart(8)}   ` +
        `${String(zaehler.reject).padStart(8)}   ${String(zaehler.review).padStart(6)}${marke}`,
    );
  }

  // 3. Der eigentliche Punkt: Senken gibt nicht alles frei, was die Schwelle
  //    berührt — die anderen Anker binden weiter. Welcher hält was?
  //    Alles über aiReject, nicht nur bis aiMin: seit aiMin=3 liegt dazwischen
  //    nichts mehr, und die Haltegründe verschwanden aus dem Bericht.
  const grenzfall = raw.filter((e) => e.ai_score !== undefined && e.ai_score > basis.aiReject);
  const niedrigste = AI_MIN_KANDIDATEN[AI_MIN_KANDIDATEN.length - 1];
  const freiBeiNiedrigster = proSchwelle.get(niedrigste) ?? new Set<string>();
  const gehalten = grenzfall.filter((e) => !freiBeiNiedrigster.has(e.id));

  console.log(
    `\nÜber aiReject liegen ${grenzfall.length} Einträge. ` +
      `Auch bei aiMin=${niedrigste} blieben ${gehalten.length} davon liegen — gehalten von:`,
  );
  const gruende = new Map<string, number>();
  for (const e of gehalten) {
    const { reason } = classifyForAutoCurate(e, { ...basis, aiMin: niedrigste }, synthesized);
    // Den Grund auf seine Art verkürzen, nicht auf seine Zahlen.
    const art = needsHumanDecision(e)
      ? "redaktionell/Leser"
      : /Echo/.test(reason)
        ? "Echo (Near-Duplikate)"
        : /Master-Synthese/.test(reason)
          ? "schon in einer Master-Synthese"
        : /novelty/.test(reason)
          ? "novelty"
          : /corpusVoice/.test(reason)
            ? "corpusVoice unter Schwelle"
            : /conceptVoice/.test(reason)
              ? "conceptVoice unter Schwelle"
              : /werkVoice/.test(reason)
                ? "werkVoice unter Schwelle"
                : reason;
    gruende.set(art, (gruende.get(art) ?? 0) + 1);
  }
  for (const [art, n] of [...gruende.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(n).padStart(4)} × ${art}`);
  }

  // 4. Für die Grenzfälle, die eine Senkung freigäbe: wie stehen ihre Anker?
  //    Eine Freigabe ist nur so gut wie der schwächste Anker, der sie trägt.
  const freigegeben = grenzfall.filter((e) => freiBeiNiedrigster.has(e.id));
  if (freigegeben.length > 0) {
    const werte = (f: (e: IndexEntry) => number | undefined) =>
      freigegeben.map(f).filter((v): v is number => v !== undefined).sort((a, b) => a - b);
    const q = (arr: number[], p: number) => (arr.length === 0 ? NaN : arr[Math.floor((arr.length - 1) * p)]);
    for (const [name, f] of [
      ["corpusVoice", (e: IndexEntry) => e.corpusVoiceScore],
      ["conceptVoice", (e: IndexEntry) => e.conceptVoiceScore],
      ["werkVoice", (e: IndexEntry) => e.werkVoiceScore],
    ] as const) {
      const v = werte(f);
      console.log(
        `  ${name.padEnd(13)} min ${q(v, 0).toFixed(3)} · median ${q(v, 0.5).toFixed(3)} · max ${q(v, 1).toFixed(3)}  (n=${v.length})`,
      );
    }
  }

  // 5. Der Vergleich, der die Schwellen-Frage überhaupt beantwortbar macht:
  //    was hat der Mensch selbst freigegeben? Eine Schwelle, die strenger ist
  //    als die eigene Kuratierungspraxis, gibt nie etwas frei — und das ist
  //    keine Einstellungsfrage, sondern eine Aussage über das Rubric.
  const kuratiert = alle.filter((e) => e.status === "approved" || e.status === "published");
  const bewertet = kuratiert.filter((e) => e.ai_score !== undefined);
  console.log(`\nMenschlich kuratiert: ${kuratiert.length} (davon ${bewertet.length} mit ai_score)`);
  for (const aiMin of AI_MIN_KANDIDATEN) {
    const drueber = bewertet.filter((e) => (e.ai_score ?? 0) >= aiMin).length;
    const anteil = bewertet.length > 0 ? ((drueber / bewertet.length) * 100).toFixed(0) : "—";
    console.log(
      `  ai_score ≥ ${String(aiMin).padEnd(4)} trifft ${String(drueber).padStart(4)} davon (${anteil} %)` +
        (aiMin === basis.aiMin ? "  ← geltende Schwelle" : ""),
    );
  }

  if (process.env.GITHUB_ACTIONS === "true") {
    const frei = proSchwelle.get(basis.aiMin)?.size ?? 0;
    console.log(
      `::notice title=Auto-Kuratierung::aiMin=${basis.aiMin} gäbe ${frei} von ${raw.length} raw-Einträgen frei; ` +
        `${grenzfall.length} liegen über aiReject.`,
    );
  }
}

// Nur beim direkten Aufruf laufen, damit die Tests die Teile importieren können.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
