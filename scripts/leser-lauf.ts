/**
 * Leser-Lauf: stellt der öffentlichen Seite Leserfragen und prüft, ob die
 * Einträge im Korpus ankommen. Auswahl und Prüfung: lib/leser-lauf-utils.ts.
 *
 *   pnpm leser-lauf            zeigt Plan und Lesertexte, schickt nichts
 *   pnpm leser-lauf --senden   schickt die Anfragen ab
 *
 * Env: GEMINI_API_KEY (oder LESER_BACKEND=claude mit ANTHROPIC_API_KEY),
 * API_BASE, LAUF_NR (GitHub-Laufnummer), GITHUB_TOKEN (nur lesend, für die
 * Ankunftsprüfung).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EDGES, NODES } from "../client/src/data/conceptGraph.js";
import { callClaude, getLastClaudeError } from "../server/lib/claudeClient.js";
import { callGemini, getLastGeminiError, PRO_THINKING_BUDGET } from "../server/lib/geminiText.js";
import { LESER_LAUF_HEADER } from "../server/lib/leserLauf.js";
import {
  anfrage, leseTexte, planeLauf, SCHREIB_SYSTEM, schreibAuftrag,
  type KorpusEintrag, type OffeneFrage, type Schritt, type Textstelle,
} from "./lib/leser-lauf-utils.js";

const API_BASE = process.env.API_BASE ?? "https://digitale-transformation-ebook.onrender.com";
const REPO = process.env.GITHUB_REPOSITORY ?? "marksen23/digitale-transformation-ebook";
const DATA_BRANCH = "korpus-live";
const SENDEN = process.argv.includes("--senden");
const BACKEND = process.env.LESER_BACKEND?.trim() === "claude" ? "claude" : "gemini";
const VERSUCHE = 3;
const PAUSE_MS = 12_000;
const ANKUNFT_MS = 3 * 60_000;

const warte = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

async function lade<T>(datei: string): Promise<T> {
  const res = await fetch(`${API_BASE}/${datei}`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${datei}: HTTP ${res.status}`);
  return await res.json() as T;
}

function zusammenfassung(zeilen: string[]): void {
  const text = zeilen.join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

async function schreibeTexte(schritte: Schritt[], zuletzt: string[]): Promise<Map<string, string>> {
  const texte = new Map<string, string>();
  let maengel = new Map<string, string>();
  for (let versuch = 1; versuch <= VERSUCHE; versuch++) {
    const offen = schritte.filter(s => !texte.has(s.id));
    if (offen.length === 0) break;
    const auftrag = { system: SCHREIB_SYSTEM, user: schreibAuftrag(offen, zuletzt, maengel), maxTokens: 6000, temperature: 1 };
    const antwort = BACKEND === "claude"
      ? await callClaude(auftrag)
      : await callGemini({ ...auftrag, thinkingBudget: PRO_THINKING_BUDGET });
    if (!antwort) throw new Error(`Schreibmodell (${BACKEND}): ${(BACKEND === "claude" ? getLastClaudeError() : getLastGeminiError()) ?? "keine Antwort"}`);
    const gelesen = leseTexte(antwort, offen);
    gelesen.texte.forEach((t, id) => texte.set(id, t));
    maengel = gelesen.maengel;
    maengel.forEach((grund, id) => console.log(`[leser-lauf] Versuch ${versuch}, ${id}: ${grund}`));
  }
  return texte;
}

/** null = angenommen, sonst der Grund. Genau eine Wiederholung. */
async function schicke(s: Schritt, text: string | undefined, lauf: string): Promise<string | null> {
  let grund = "";
  for (let versuch = 0; versuch < 2; versuch++) {
    if (versuch > 0) await warte(30_000);
    try {
      const res = await fetch(`${API_BASE}${s.route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept-Language": "de", [LESER_LAUF_HEADER]: lauf },
        body: JSON.stringify(anfrage(s, text)),
        signal: AbortSignal.timeout(120_000),
      });
      if (res.ok) return null;
      grund = `HTTP ${res.status} ${(await res.text()).slice(0, 200)}`;
      // Eine abgelehnte Anfrage wird durch Wiederholen nicht richtig.
      if (res.status < 500 && res.status !== 429) return grund;
    } catch (err) {
      // Zeitüberschreitung: der Server kann den Eintrag trotzdem schreiben.
      return err instanceof Error ? err.message : String(err);
    }
  }
  return grund;
}

/** Zählt log(resonanz)-Commits auf dem Daten-Branch seit dem Start des Laufs. */
async function zaehleAngekommen(seit: string): Promise<number> {
  const token = process.env.GITHUB_TOKEN;
  const res = await fetch(`https://api.github.com/repos/${REPO}/commits?sha=${DATA_BRANCH}&since=${seit}&per_page=100`, {
    headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Commits auf ${DATA_BRANCH}: HTTP ${res.status}`);
  const commits = await res.json() as Array<{ commit: { message: string } }>;
  return commits.filter(c => c.commit.message.startsWith("log(resonanz):")).length;
}

async function main(): Promise<void> {
  const start = new Date();
  const tag = start.toISOString().slice(0, 10);
  const lauf = process.env.LAUF_NR ? `${tag}-${process.env.LAUF_NR}` : tag;

  const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const [index, fragen] = await Promise.all([
    lade<{ entries: KorpusEintrag[] }>("resonanzen-index.json"),
    lade<{ questions: OffeneFrage[] }>("resonanzen-questions.json"),
  ]);
  const werk = JSON.parse(fs.readFileSync(path.join(wurzel, "client/public/werk-chunks.json"), "utf8")) as { chunks: Textstelle[] };

  const schritte = planeLauf({ begriffe: NODES, kanten: EDGES, eintraege: index.entries, fragen: fragen.questions, stellen: werk.chunks }, lauf);
  const mitText = schritte.filter(s => s.stoff);
  const zuletzt = index.entries
    .filter(e => e.endpoint === "enkidu" || e.endpoint === "graph-chat")
    .sort((a, b) => (b.ts ?? "").localeCompare(a.ts ?? ""))
    .slice(0, 20).map(e => e.prompt ?? "").filter(Boolean);
  const texte = await schreibeTexte(mitText, zuletzt);

  const bereit = schritte.filter(s => !s.stoff || texte.has(s.id));
  zusammenfassung([
    `## Leser-Lauf ${lauf}${SENDEN ? "" : " (Probe, nichts abgeschickt)"}`, "",
    ...schritte.map(s => {
      const text = texte.get(s.id);
      return `- **${s.anker}**${s.rolle ? ` · ${s.rolle}` : ""}${text ? `  \n  ${text.replace(/\s+/g, " ")}` : s.stoff ? "  \n  ohne brauchbaren Text, ausgelassen" : ""}`;
    }), "",
  ]);
  if (texte.size < mitText.length / 2) throw new Error(`Nur ${texte.size} von ${mitText.length} Lesertexten sind brauchbar.`);
  if (!SENDEN) return;

  const fehler: string[] = [];
  for (const [i, s] of Array.from(bereit.entries())) {
    if (i > 0) await warte(PAUSE_MS);
    const grund = await schicke(s, texte.get(s.id), lauf);
    console.log(`[leser-lauf] ${s.anker}: ${grund ?? "beantwortet"}`);
    if (grund) fehler.push(`${s.anker}: ${grund}`);
  }

  // Der Server schreibt nach der Antwort. Ohne diese Prüfung wäre ein Lauf
  // grün, dessen Einträge nie im Korpus landen.
  const beantwortet = bereit.length - fehler.length;
  let angekommen = 0;
  for (const ende = Date.now() + ANKUNFT_MS; ;) {
    angekommen = await zaehleAngekommen(start.toISOString());
    if (angekommen >= beantwortet || Date.now() > ende) break;
    await warte(15_000);
  }
  zusammenfassung([
    `**${beantwortet} von ${bereit.length} beantwortet, ${angekommen} im Korpus angekommen.**`,
    ...fehler.map(f => `- Fehler: ${f}`),
  ]);
  if (fehler.length > 0 || angekommen < beantwortet) {
    throw new Error(`${fehler.length} Anfragen gescheitert, ${Math.max(0, beantwortet - angekommen)} Einträge fehlen im Korpus.`);
  }
}

main().catch(err => {
  console.error(`::error::Leser-Lauf: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
