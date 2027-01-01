/**
 * Metawerk-CLI — Resonanzstelle und Werkfortschreibung.
 *
 *   pnpm metawerk impuls --art frage --text "…" --von "Name"
 *   pnpm metawerk impuls --aus-korpus <ID>            (Leserfrage unverändert übernehmen)
 *   pnpm metawerk impuls --aus-werk <chunk> --zitat "…" (Passage aus dem Grundwerk)
 *   pnpm metawerk resonanz --impuls <IMP-…> [--dry-run] [--embed] [--backend auto|gemini|claude] [--hinweis "…"]
 *   pnpm metawerk fortschreibung [--spannung <id>] [--thema "…"] [--slug <slug>] [--dry-run] [--hinweis "…"]
 *   pnpm metawerk apparat {thesen|begriffe|argumente} --abschnitt <id> [--hinweis "…"] [--dry-run]
 *   pnpm metawerk review <RST-…|BST-slug@vN|IMP-…> --status geprueft|aufgenommen|verworfen|raw --actor <Name> [--notiz "…"]
 *   pnpm metawerk ausgabe [--dry-run]                 (zeigt den geprüften Werkstand)
 *   pnpm metawerk ausgabe --anlass "…" --vorwort <datei> --actor <Name> [--titel "…"] [--bestimmungen BST-a@v1,BST-b@v2]
 *        erklärt den Werkstand als Ausgabe A(N). --bestimmungen setzt die Liste
 *        selbst (eine Rücknahme zeigt auf eine ältere Fassung, siehe docs/metawerk-ausgaben.md)
 *   pnpm metawerk validate [--base origin/main] [--fix-anchors]
 *   pnpm metawerk apparat validate [--base origin/main]
 *   pnpm metawerk apparat thesen [--abschnitt teil-v-1.3] [--chunks id,id] [--spannung id] [--dry-run] [--backend auto|gemini|claude] [--max-calls n] [--max-tokens n]
 *   pnpm metawerk apparat begriffe  (dieselben Optionen; Definitionen und Ausgangssatz-Vorschläge)
 *   pnpm metawerk apparat argumente (dieselben Optionen; Argumentkarten, Lesart unbestätigt)
 *   pnpm metawerk apparat review <THS-…@vN|ARG-…@vN|QLL-…|…> --status raw|geprueft|aufgenommen|verworfen --actor <Name> [--notiz "…"] [--dry-run]
 *   pnpm metawerk apparat review <ARG-…@vN|THS-…@vN> --lesart --actor <Name> [--dry-run]
 *   pnpm metawerk apparat review <QLL-…> --stelle --actor <Name> [--angabe "…"] [--dry-run]
 *   pnpm metawerk apparat review <THS-…@vN> --grundsatz --actor <Name> [--dry-run]
 *   pnpm metawerk apparat einwaende --ziel <ARG-…@vN|THS-…@vN> [--backend auto|gemini|claude] [--dry-run] [--max-calls n] [--max-tokens n]
 *   pnpm metawerk apparat graph [--aus datei]
 *   pnpm metawerk apparat pruefen [--dry-run] [--schreiben]
 *   pnpm metawerk apparat export [--dry-run]
 *        schreibt client/public/metawerk-apparat.json, nur status aufgenommen.
 *        --dry-run prüft und fasst zusammen, schreibt keine Datei.
 *   pnpm metawerk apparat abdeckung [--spannung id] [--json]
 *   pnpm metawerk apparat kohaerenz [--dry-run] [--schreiben] [--spannung id] [--json]
 *        Widerspruchskandidaten gegen Werk und kuratierten Korpus. Ohne Schlüssel: Heuristik.
 *        --schreiben legt raw-Befunde an, ergebnis bleibt offen.
 *   pnpm metawerk apparat literatur-startliste [--json]
 *   pnpm metawerk apparat literatur-check [--json]   (dasselbe)
 *        --fix-anchors (an validate): stellt veraltete werk:-Anker per Text-Fingerabdruck um und ergänzt fehlende
 *        Fingerabdrücke (hängt je Datensatz ein korrektur-Event an; Text/Status/Hash bleiben)
 *   pnpm metawerk status
 *   pnpm metawerk kandidaten [--spannung <id>] [--limit n|0=alle] [--md <datei>]
 *   pnpm metawerk pruefe-text <datei> [--art resonanz|bestimmung] [--spannungen a,b]
 *
 * Schreibt nie über bestehende Fassungen, veröffentlicht nichts. Alles
 * Erzeugte beginnt als `raw` und wartet auf menschliche Prüfung.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { loadSpec, keywordsFor, bewegungenFor, parsePromptTemplate, splitFrontmatter } from "./lib/spec.js";
import { checkProse, befundeAlsKorrektur, sammleBefunde, type Befund, type TextArt } from "./lib/guardrails.js";
import { parseModelOutput } from "./lib/output.js";
import {
  ausgabeId, ausgabeKatalog, hashAusgabe, hashImpuls, impulsId, renderAusgabe, renderBestimmung, renderImpuls, renderResonanz, slugify,
  tensionCoverage, nextTension, validateAusgabe, validateImpuls, werkstand, type AusgabeRecord, type ImpulsRecord, type Problem, type Status, STATUS,
} from "./lib/schema.js";
import { werkFingerprint } from "./lib/schema.js";
import { DIRS, MW, ROOT, ankerKontext, ankerMappingPerFingerprint, changeStatus, corpusHumanQuestion, korrigiereAnker, loadKontext, loadRecords, writeNew } from "./lib/store.js";
import { validateAll } from "./lib/validate.js";
import { abschnittFuerSpannung, abschnittNachId, bekannteAbschnitte, chunksFuerAbschnitt, ladeWerkChunks, type AbschnittChunk } from "./apparat/abschnitt.js";
import { graphAusDateien, graphJson } from "./apparat/graph.js";
import { ladeBegriffe, waehleBegriffe } from "./apparat/begriffe.js";
import { leseBudget } from "./apparat/budget.js";
import { fuehreEinwaende } from "./apparat/einwaende.js";
import { fuehreExtraktion, schreibeBericht, type ExtraktionsDienst } from "./apparat/lauf.js";
import { fuehreReview, type ReviewAktion } from "./apparat/review.js";
import { validateApparat } from "./apparat/validate.js";
import {
  artefaktPfad,
  zieheArtefaktNach,
  exportJson,
  fasseZusammen,
  findeLeaks,
  leseArtefakt,
  oeffentlicherExport,
  schreibeExport,
} from "./apparat/export.js";
import { apparatVerzeichnis, loadApparat, loadApparatPrinzipien, zaehle } from "./apparat/store.js";
import { abdeckungJson, abdeckungText, abdeckungsBericht } from "./apparat/abdeckung.js";
import {
  kohaerenzJson,
  kohaerenzText,
  pruefeKohaerenz,
  werkFuerKohaerenz,
} from "./apparat/kohaerenz.js";
import { literaturBerichtJson, literaturBerichtText, literaturStartliste } from "./apparat/literatur.js";
import { waehleKandidaten, type KandidatQuelle } from "./lib/kandidaten.js";
import { assembleFortschreibung, assembleResonanz, assertHinweis, guardBestimmung, guardResonanz, planFortschreibung, type Assembly } from "./lib/pipeline.js";

// ─── Argumente ──────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
const cmd = argv[0];
const pos: string[] = [];
const flags: Record<string, string | true> = {};
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith("--")) {
    const k = a.slice(2);
    const v = argv[i + 1];
    if (v !== undefined && !v.startsWith("--")) { flags[k] = v; i++; } else flags[k] = true;
  } else pos.push(a);
}
const flag = (k: string): string | undefined => (typeof flags[k] === "string" ? (flags[k] as string) : undefined);
const has = (k: string): boolean => k in flags;
const now = () => new Date().toISOString();
const rel = (p: string) => path.relative(ROOT, p);

function die(msg: string, code = 1): never { console.error(`✗ ${msg}`); process.exit(code); }

/** Optionaler Prüfhinweis. Leer, wenn keiner gesetzt ist. Zu lang: Abbruch vor dem Modell. */
function readHinweis(): string {
  if (!has("hinweis")) return "";
  try { return assertHinweis(flag("hinweis")); }
  catch (e) { return die(e instanceof Error ? e.message : String(e)); }
}

function printBefunde(b: Befund[]): void {
  for (const x of b) console.log(`  ${x.schwere === "fehler" ? "✗" : "!"} [${x.prinzip}] ${x.regel}: ${x.detail}`);
}
function printProbleme(p: Problem[]): void {
  for (const x of p) console.log(`  ${x.schwere === "fehler" ? "✗" : "!"} ${x.id} ${x.regel}: ${x.detail}`);
}

function writeDryRun(asm: Assembly, label: string): string {
  const dir = path.join(ROOT, "tmp/metawerk");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${now().replace(/[:.]/g, "-")}-${asm.dienst}-${label}.md`);
  const md = [
    `# Dry-Run ${asm.dienst} (${label})`, "",
    `Fokus-Spannungen: ${asm.fokusSpannungen.join(", ")}`,
    `Erlaubte Anker (${asm.erlaubteAnker.length}): ${asm.erlaubteAnker.join(", ")}`,
    asm.grundlage.length ? `Grundlage (geprüft): ${asm.grundlage.join(", ")}` : "",
    "", "## SYSTEM", "", "```text", asm.system, "```", "", "## USER", "", "```text", asm.user, "```", "",
  ].join("\n");
  fs.writeFileSync(file, md, "utf8");
  return file;
}

// ─── impuls ─────────────────────────────────────────────────────────────────

function cmdImpuls(): void {
  const ts = now();
  let text = flag("text") ?? "";
  let art = (flag("art") ?? "frage") as ImpulsRecord["impuls_art"];
  let quelle = flag("quelle");
  let von = flag("von") ?? "";
  if (flag("datei")) text = fs.readFileSync(flag("datei")!, "utf8");
  if (flag("aus-korpus")) {
    const id = flag("aus-korpus")!;
    const q = corpusHumanQuestion(id);
    text = q.text; quelle = `korpus:${id}`;
    if (!has("art")) art = "frage";
    if (!von) von = `Leser:in (anonym, über /${q.endpoint})`;
  }
  if (flag("aus-werk")) {
    const chunk = flag("aus-werk")!;
    const zitat = flag("zitat") ?? die("--aus-werk braucht --zitat \"wörtlicher Ausschnitt\"");
    const k = loadKontext();
    const c = k.werk.find(x => x.id === chunk) ?? die(`Werkstelle ${chunk} unbekannt`);
    const norm = (s: string) => s.replace(/\s+/g, " ").trim();
    if (!norm(c.text).includes(norm(zitat))) die("Zitat steht nicht wörtlich in dieser Werkstelle");
    text = norm(zitat); quelle = `werk:${chunk}`; art = "passage";
    if (!von) von = "Markus Oehring (Grundwerk, Passage)";
  }
  if (!text.trim()) die("Impuls-Text fehlt (--text, --datei, --aus-korpus oder --aus-werk)");
  if (!von) die("--von fehlt: wer ist der Mensch hinter dem Impuls?");
  const rec: ImpulsRecord = {
    art: "impuls", id: impulsId(ts, text), ts, impuls_art: art, herkunft: "human-impuls", eingereicht_von: von,
    ...(flag("ausgewaehlt-von") ? { ausgewaehlt_von: flag("ausgewaehlt-von") } : {}),
    ...(quelle ? { quelle } : {}), content_hash: hashImpuls(text), text,
  } as ImpulsRecord;
  const probs = validateImpuls(rec);
  if (probs.some(p => p.schwere === "fehler")) { printProbleme(probs); die("Impuls ungültig"); }
  const existing = loadRecords().impulse.find(r => r.rec.content_hash === rec.content_hash);
  if (existing) { console.log(`= Impuls existiert bereits: ${existing.rec.id} (${rel(existing.file)})`); return; }
  const file = path.join(DIRS.impulse, `${rec.id}.md`);
  writeNew(file, renderImpuls(rec));
  console.log(`✓ Impuls ${rec.id} → ${rel(file)}`);
}

// ─── resonanz ───────────────────────────────────────────────────────────────

async function cmdResonanz(): Promise<void> {
  const spec = loadSpec(ROOT);
  const id = flag("impuls") ?? die("--impuls <IMP-…> fehlt");
  const hinweis = readHinweis();
  const useEmbed = has("embed");
  const k = loadKontext({ embeddings: useEmbed });
  const recs = loadRecords();
  const impuls = recs.impulse.find(r => r.rec.id === id)?.rec ?? die(`Impuls ${id} nicht gefunden`);
  let qEmb: number[] | null = null;
  if (useEmbed) {
    const { embedQuery } = await import("./lib/llm.js");
    qEmb = await embedQuery(impuls.text);
    console.log(qEmb ? "· Embedding für den Impuls berechnet (hybride Rückbindung)" : "· kein Embedding verfügbar — rein lexikalische Rückbindung");
  }
  let asm = assembleResonanz(spec, k, impuls, { queryEmbedding: qEmb, hinweis });
  console.log(`· Fokus-Spannungen: ${asm.fokusSpannungen.join(", ")}`);
  if (hinweis) console.log(`· Prüfhinweis (Meta-Verarbeitung): ${hinweis}`);
  console.log(`· Werkstellen: ${asm.werkHits.map(h => h.id).join(", ")} · Begriffe: ${asm.begriffHits.map(h => h.id).join(", ")} · Korpus: ${asm.korpusHits.map(h => h.id).join(", ")}`);
  if (has("dry-run")) { console.log(`✓ Dry-Run (kein Modell-Aufruf): ${rel(writeDryRun(asm, id))}`); return; }

  const ctx = ankerKontext(k, recs);
  const { callModel } = await import("./lib/llm.js");
  const max = Number(flag("versuche") ?? 3);
  // Befunde aller Versuche: eine einmal verletzte Regel bleibt in der Korrektur.
  let gesammelt: Befund[] = [];
  for (let v = 1; v <= max; v++) {
    const res = await callModel(asm.system, asm.user, (flag("backend") ?? "auto") as "auto");
    if ("error" in res) die(res.error, 3);
    const parsed = parseModelOutput(res.text);
    const ts = now();
    const g = guardResonanz(spec, parsed, asm, ctx, impuls, res.model, ts, v, hinweis);
    console.log(`· Versuch ${v}: ${g.ok ? "Schutzwälle bestanden" : "Schutzwälle verletzt"}`);
    printBefunde(g.befunde); printProbleme(g.probleme);
    if (g.ok) {
      const file = path.join(DIRS.resonanzen, `${g.record.id}.md`);
      writeNew(file, renderResonanz(g.record));
      console.log(`✓ Resonanz ${g.record.id} (status raw) → ${rel(file)}`);
      return;
    }
    const failDir = path.join(ROOT, "tmp/metawerk"); fs.mkdirSync(failDir, { recursive: true });
    fs.writeFileSync(path.join(failDir, `${ts.replace(/[:.]/g, "-")}-verworfen-${id}-v${v}.md`), res.text, "utf8");
    const aktuell = [...g.befunde, ...g.probleme.filter(p => p.schwere === "fehler").map(p => ({ regel: p.regel, prinzip: "Schema", schwere: "fehler" as const, detail: p.detail }))];
    const korr = befundeAlsKorrektur(aktuell, gesammelt);
    gesammelt = sammleBefunde(gesammelt, aktuell);
    asm = assembleResonanz(spec, k, impuls, { queryEmbedding: qEmb, korrektur: korr, hinweis });
  }
  die(`Nach ${max} Versuchen keine formprinzipientreue Resonanz. Entwürfe liegen in tmp/metawerk/ (nicht im Repo).`, 2);
}

// ─── fortschreibung ─────────────────────────────────────────────────────────

async function cmdFortschreibung(): Promise<void> {
  const spec = loadSpec(ROOT);
  const k = loadKontext();
  const recs = loadRecords();
  const cov = tensionCoverage(spec.spannungen, recs.bestimmungen.map(b => b.rec));
  const spannung = flag("spannung") ?? nextTension(spec.spannungen, cov);
  const sp = spec.spannungen.spannungen.find(s => s.id === spannung) ?? die(`Spannung ${spannung} unbekannt`);
  const thema = flag("thema") ?? sp.titel;
  const slug = flag("slug") ?? slugify(thema);
  const plan = (() => { try { return planFortschreibung(recs, slug, spannung, flag("thema") ?? (recs.bestimmungen.some(b => b.rec.slug === slug) ? "" : thema)); } catch (e) { return die((e as Error).message); } })();
  const hinweis = readHinweis();
  if (hinweis) plan.hinweis = hinweis;
  let asm = assembleFortschreibung(spec, k, recs, plan);
  console.log(`· Bestimmung ${slug} v${plan.version} · Spannung ${spannung} · Thema „${plan.thema}“`);
  if (hinweis) console.log(`· Prüfhinweis (Meta-Verarbeitung): ${hinweis}`);
  console.log(`· Grundlage (geprüft): ${asm.grundlage.join(", ")}`);
  if (has("dry-run")) { console.log(`✓ Dry-Run (kein Modell-Aufruf): ${rel(writeDryRun(asm, `${slug}-v${plan.version}`))}`); return; }

  const ctx = ankerKontext(k, recs);
  const { callModel } = await import("./lib/llm.js");
  const max = Number(flag("versuche") ?? 3);
  // Befunde aller Versuche: eine einmal verletzte Regel bleibt in der Korrektur.
  let gesammelt: Befund[] = [];
  for (let v = 1; v <= max; v++) {
    const res = await callModel(asm.system, asm.user, (flag("backend") ?? "auto") as "auto");
    if ("error" in res) die(res.error, 3);
    const parsed = parseModelOutput(res.text, ["TITEL", "VORBEMERKUNG", "TEXT", "SPANNUNGEN", "ANKER"]);
    const ts = now();
    const g = guardBestimmung(spec, parsed, asm, ctx, plan, res.model, ts, v);
    console.log(`· Versuch ${v}: ${g.ok ? "Schutzwälle bestanden" : "Schutzwälle verletzt"}`);
    printBefunde(g.befunde); printProbleme(g.probleme);
    if (g.ok) {
      const file = path.join(DIRS.bestimmungen, slug, `v${plan.version}.md`);
      writeNew(file, renderBestimmung(g.record));
      console.log(`✓ Bestimmung ${g.record.id}@v${plan.version} (status raw, vorläufig) → ${rel(file)}`);
      return;
    }
    const failDir = path.join(ROOT, "tmp/metawerk"); fs.mkdirSync(failDir, { recursive: true });
    fs.writeFileSync(path.join(failDir, `${ts.replace(/[:.]/g, "-")}-verworfen-${slug}-v${plan.version}-${v}.md`), res.text, "utf8");
    const aktuell = [...g.befunde, ...g.probleme.filter(p => p.schwere === "fehler").map(p => ({ regel: p.regel, prinzip: "Schema", schwere: "fehler" as const, detail: p.detail }))];
    const korr = befundeAlsKorrektur(aktuell, gesammelt);
    gesammelt = sammleBefunde(gesammelt, aktuell);
    asm = assembleFortschreibung(spec, k, recs, plan, { korrektur: korr });
  }
  die(`Nach ${max} Versuchen keine formprinzipientreue Bestimmung. Entwürfe liegen in tmp/metawerk/.`, 2);
}

// ─── review ─────────────────────────────────────────────────────────────────

function cmdReview(): void {
  const target = pos[0] ?? die("ID fehlt (RST-… oder BST-slug@vN)");
  const to = (flag("status") ?? die("--status fehlt")) as Status;
  if (!STATUS.includes(to)) die(`Status ${to} unbekannt (${STATUS.join("/")}). Einen Endstatus gibt es nicht.`);
  const actor = flag("actor") ?? die("--actor fehlt (wer prüft?)");
  const recs = loadRecords();
  let file: string | undefined;
  if (target.startsWith("RST-")) file = recs.resonanzen.find(r => r.rec.id === target)?.file;
  else if (target.startsWith("BST-")) {
    const [id, v] = target.split("@v");
    const cand = recs.bestimmungen.filter(b => b.rec.id === id).sort((a, b) => b.rec.version - a.rec.version);
    file = (v ? cand.find(b => b.rec.version === Number(v)) : cand[0])?.file;
  } else if (target.startsWith("IMP-")) die("Impulse haben keinen Status: humaner Input bleibt unverändert.");
  if (!file) die(`${target} nicht gefunden`);
  const md = fs.readFileSync(file, "utf8");
  let next: string;
  try { next = changeStatus(md, to, actor, flag("notiz"), now()); } catch (e) { die((e as Error).message); }
  fs.writeFileSync(file, next, "utf8");
  console.log(`✓ ${target} → ${to} (${actor}) · ${rel(file)}`);
}

// ─── ausgabe ────────────────────────────────────────────────────────────────

/**
 * Erklärt den geprüften Werkstand als Ausgabe A(N): ein Manifest, das auf
 * Fassungen zeigt, plus Vorwort. Der Stand wird gelesen, der Grund wird
 * geschrieben — ohne `--anlass` und `--vorwort` gibt es keine Ausgabe, denn
 * eine automatisch erzeugte Ausgabe wäre Buchhaltung (docs/metawerk-ausgaben.md).
 */
function cmdAusgabe(): void {
  const spec = loadSpec(ROOT);
  const recs = loadRecords();
  const stand = werkstand(recs.bestimmungen.map(b => b.rec), recs.resonanzen.map(r => r.rec));
  const nummer = (recs.ausgaben.at(-1)?.rec.nummer ?? 0) + 1;
  const refs = (flag("bestimmungen") ?? "").split(",").map(x => x.trim()).filter(Boolean);
  const bestimmungen = refs.length ? refs : stand.bestimmungen;
  const gelistet = recs.bestimmungen.filter(b => bestimmungen.includes(`${b.rec.id}@v${b.rec.version}`)).map(b => b.rec);
  const cov = tensionCoverage(spec.spannungen, gelistet);
  const offeneSpannungen = [...cov.entries()].filter(([, n]) => n === 0).map(([id]) => id);

  console.log(`Ausgabe A${nummer}${recs.ausgaben.length ? ` (Vorgänger ${ausgabeId(nummer - 1)})` : " (erste)"}`);
  console.log(`  Bestimmungen${refs.length ? " (selbst gesetzt)" : " (jüngste geprüfte je Thema)"}: ${bestimmungen.join(", ") || "—"}`);
  console.log(`  Resonanzen (geprüft): ${stand.resonanzen.join(", ") || "—"}`);
  console.log(`  Impulse dazu:         ${stand.impulse.join(", ") || "—"}`);
  if (stand.offeneThemen.length) console.log(`  Themen ohne geprüfte Fassung (nicht in der Ausgabe): ${stand.offeneThemen.join(", ")}`);
  console.log(`  Spannungen ohne Bestimmung in dieser Ausgabe: ${offeneSpannungen.join(", ") || "keine"}`);
  if (has("dry-run") || !has("anlass")) {
    console.log(`\n  Was die Ausgabe offen lässt, gehört ins Vorwort — nicht ins Schweigen.`);
    console.log(`  Erklären: pnpm metawerk ausgabe --anlass "…" --vorwort <datei> --actor <Name>`);
    return;
  }

  const anlass = flag("anlass") ?? die("--anlass fehlt");
  const vorwortDatei = flag("vorwort") ?? die("--vorwort <datei> fehlt: eine Ausgabe erklärt sich selbst (Prosa, von dir)");
  const vorwort = fs.readFileSync(vorwortDatei, "utf8").trim();
  const actor = flag("actor") ?? die("--actor fehlt (wer erklärt diese Ausgabe?)");
  const titel = flag("titel") ?? `Zur ${nummer}. Ausgabe`;
  const ts = now();
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  const kuratiert = loadKontext().korpus.filter(e => e.status === "approved" || e.status === "published").length;
  const content_hash = hashAusgabe(titel, anlass, vorwort);
  const rec: AusgabeRecord = {
    art: "ausgabe", id: ausgabeId(nummer), nummer, ts, herkunft: "human-redaktion", actor,
    vorgaenger: nummer > 1 ? ausgabeId(nummer - 1) : null, anlass,
    bestimmungen, resonanzen: stand.resonanzen, impulse: stand.impulse,
    grundlage_korpus: { commit, kuratiert }, content_hash,
    audit_trail: [{ event: "created", ts, actor, content_hash }],
    titel, vorwort,
  };
  const probs = validateAusgabe(rec, ausgabeKatalog({
    impulse: recs.impulse.map(r => r.rec), resonanzen: recs.resonanzen.map(r => r.rec), bestimmungen: recs.bestimmungen.map(r => r.rec),
  }));
  printProbleme(probs);
  if (probs.some(x => x.schwere === "fehler")) die("Ausgabe ungültig — nichts geschrieben");
  const file = path.join(DIRS.ausgaben, `A${nummer}.md`);
  writeNew(file, renderAusgabe(rec));
  console.log(`✓ Ausgabe ${rec.id} → ${rel(file)} (Korpus ${commit.slice(0, 7)}, ${kuratiert} kuratiert)`);
}

// ─── validate ───────────────────────────────────────────────────────────────

/** Stellt werk:-Anker per Fingerabdruck um und ergänzt fehlende Fingerabdrücke. Schreibt nur Frontmatter. */
function fixAnchors(): number {
  const k = loadKontext();
  const recs = loadRecords();
  const ctx = ankerKontext(k, recs);
  let n = 0;
  for (const r of [...recs.resonanzen, ...recs.bestimmungen]) {
    const { fm } = splitFrontmatter(r.md.replace(/\r\n?/g, "\n"));
    const mapping = ankerMappingPerFingerprint(fm, ctx);
    const notiz = mapping.size
      ? "Werkstellen-Anker per Text-Fingerabdruck auf aktuelle Chunk-IDs umgestellt; Inhalt unverändert"
      : "Text-Fingerabdrücke der Werkstellen-Anker ergänzt; Inhalt unverändert";
    const next = korrigiereAnker(r.md, mapping, ctx, "metawerk-pipeline", notiz, now());
    if (!next) continue;
    fs.writeFileSync(r.file, next, "utf8");
    n++;
    console.log(`  ✎ ${rel(r.file)}: ${mapping.size ? [...mapping].map(([a, b]) => `${a} → ${b}`).join(", ") : "Fingerabdrücke ergänzt"}`);
  }
  console.log(n ? `✓ ${n} Datensätze korrigiert (Referenzkorrektur, Inhalt unverändert)` : "✓ nichts zu korrigieren");
  return n;
}

function apparatZeile(): string {
  const z = zaehle(loadApparat().dateien);
  return `Apparat: ${z.these} Thesen, ${z.definition} Definitionen, ${z.argument} Argumente, ${z.quelle} Quellen, ${z.einwand} Einwände, ${z.erwiderung} Erwiderungen, ${z.befund} Befunde, ${z.offen} offene Punkte`;
}

function runValidate(base?: string): { fehler: number; warnungen: number } {
  const recs = loadRecords();
  const probs = validateAll(base);
  printProbleme(probs);
  const fehler = probs.filter(p => p.schwere === "fehler").length;
  const warnungen = probs.length - fehler;
  console.log(`${fehler ? "✗" : "✓"} Metawerk: ${recs.impulse.length} Impulse, ${recs.resonanzen.length} Resonanzen, ${recs.bestimmungen.length} Bestimmungs-Fassungen, ${recs.ausgaben.length} Ausgaben · ${apparatZeile()} · ${fehler} Fehler, ${warnungen} Warnungen${base ? ` · Basis ${base}` : ""}`);
  return { fehler, warnungen };
}

const APPARAT_BEFEHLE = "validate, thesen, begriffe, argumente, review, einwaende, graph, pruefen, export, abdeckung, kohaerenz, literatur-startliste, literatur-check";

async function cmdApparat(): Promise<void> {
  const sub = pos[0] ?? die(`Unterbefehl fehlt. Bekannt: ${APPARAT_BEFEHLE}`);
  if (sub === "validate") {
    const base = flag("base");
    const probs = validateApparat(base ? { base } : {});
    printProbleme(probs);
    const fehler = probs.filter(p => p.schwere === "fehler").length;
    const warnungen = probs.length - fehler;
    console.log(`${fehler ? "✗" : "✓"} ${apparatZeile()} · ${fehler} Fehler, ${warnungen} Warnungen${base ? ` · Basis ${base}` : ""}`);
    if (fehler) process.exit(1);
    return;
  }
  if (sub === "thesen" || sub === "begriffe" || sub === "argumente") {
    await cmdApparatExtraktion(sub);
    return;
  }
  if (sub === "graph") {
    cmdApparatGraph();
    return;
  }
  if (sub === "pruefen") {
    await cmdApparatPruefen();
    return;
  }
  if (sub === "export") {
    cmdApparatExport();
    return;
  }
  if (sub === "review") {
    cmdApparatReview();
    return;
  }
  if (sub === "einwaende") {
    await cmdApparatEinwaende();
    return;
  }
  if (sub === "abdeckung") {
    cmdApparatAbdeckung();
    return;
  }
  if (sub === "kohaerenz") {
    await cmdApparatKohaerenz();
    return;
  }
  if (sub === "literatur-startliste" || sub === "literatur-check") {
    cmdApparatLiteratur();
    return;
  }
  die(`apparat ${sub} unbekannt. Bekannt: ${APPARAT_BEFEHLE}`);
}

function cmdApparatAbdeckung(): void {
  const spec = loadSpec(ROOT);
  const nur = flag("spannung");
  if (nur && !spec.spannungen.spannungen.some(s => s.id === nur)) {
    die(`Spannung „${nur}“ unbekannt. Bekannt: ${spec.spannungen.spannungen.map(s => s.id).join(", ")}`);
  }
  const bestand = loadApparat();
  if (bestand.probleme.some(p => p.schwere === "fehler")) {
    printProbleme(bestand.probleme);
    die("Apparat-Bestand ist nicht lesbar");
  }
  const bericht = abdeckungsBericht({
    spannungen: spec.spannungen,
    bestimmungen: loadRecords().bestimmungen.map(b => b.rec),
    dateien: bestand.dateien,
  });
  if (nur) bericht.spannungen = bericht.spannungen.filter(s => s.id === nur);
  if (bericht.spannungen.length !== (nur ? 1 : spec.spannungen.spannungen.length)) {
    die("Abdeckungsbericht deckt nicht alle angefragten Spannungen");
  }
  process.stdout.write(has("json") ? abdeckungJson(bericht) : abdeckungText(bericht));
}

async function cmdApparatKohaerenz(): Promise<void> {
  if (has("dry-run") && has("schreiben")) die("--dry-run und --schreiben schließen einander aus");
  const spec = loadSpec(ROOT);
  const nur = flag("spannung");
  if (nur && !spec.spannungen.spannungen.some(s => s.id === nur)) {
    die(`Spannung „${nur}“ unbekannt. Bekannt: ${spec.spannungen.spannungen.map(s => s.id).join(", ")}`);
  }
  const bestand = loadApparat();
  if (bestand.probleme.some(p => p.schwere === "fehler")) {
    printProbleme(bestand.probleme);
    die("Apparat-Bestand ist nicht lesbar");
  }
  const k = loadKontext();
  const thesen = bestand.dateien.flatMap(d => (d.rec.kind === "these" ? [d.rec] : []));
  const werkAlle = ladeWerkChunks().map(c => ({ id: c.id, text: c.text }));
  const werk = werkFuerKohaerenz(werkAlle, thesen, spec.spannungen, nur);
  const korpus = k.korpus.map(e => ({
    id: e.id,
    status: e.status,
    prompt: e.prompt,
    response: e.response,
    endpoint: e.endpoint,
  }));
  const prinzipien = loadApparatPrinzipien();
  const dry = has("dry-run");
  const { availableBackends, callModel } = await import("./lib/llm.js");
  const av = availableBackends();
  const live = !dry && (av.gemini || av.claude);
  let prompt;
  if (live) {
    prompt = parsePromptTemplate(
      fs.readFileSync(path.join(ROOT, "prompts/metawerk/apparat/kohaerenz-richter.md"), "utf8")
    );
  }
  const ergebnis = await pruefeKohaerenz({
    thesen,
    werk,
    korpus,
    ...(nur ? { nurSpannung: nur } : {}),
    jetzt: now(),
    prinzipienVersion: prinzipien.version,
    live,
    prinzipienText: prinzipien.text,
    ...(prompt ? { prompt } : {}),
    ...(live && av.gemini
      ? { rufeGemini: (system: string, user: string) => callModel(system, user, "gemini", { temperature: 0.2, maxTokens: 2048 }) }
      : {}),
    ...(live && av.claude
      ? { rufeClaude: (system: string, systemUser: string) => callModel(system, systemUser, "claude", { temperature: 0.2, maxTokens: 2048 }) }
      : {}),
  });
  process.stdout.write(has("json") ? kohaerenzJson(ergebnis) : `${kohaerenzText(ergebnis)}\n`);
  if (dry || !has("schreiben")) {
    console.error(
      `· ${ergebnis.befunde.length} Befunde nicht geschrieben${dry ? " (--dry-run)" : ""}. --schreiben legt die PRF-Dateien an.`
    );
    return;
  }
  const { renderBefund } = await import("./apparat/schema.js");
  const { writeNew } = await import("./lib/store.js");
  const dir = apparatVerzeichnis();
  for (const befund of ergebnis.befunde) {
    if (befund.ergebnis !== "offen" || befund.status !== "raw" || befund.vorlaeufig !== true) {
      die("Kohärenz schreibt nur raw, vorläufig, ergebnis offen");
    }
    const datei = path.join(dir, "befunde", `${befund.id}.json`);
    writeNew(datei, renderBefund(befund));
    console.error(`· ${rel(datei)}`);
  }
  console.error("✓ apparat kohaerenz: Status raw, vorläufig, nichts entschieden");
}

function cmdApparatLiteratur(): void {
  const bestand = loadApparat();
  if (bestand.probleme.some(p => p.schwere === "fehler")) {
    printProbleme(bestand.probleme);
    die("Apparat-Bestand ist nicht lesbar");
  }
  const quellen = bestand.dateien.flatMap(d => (d.rec.kind === "quelle" ? [d.rec] : []));
  const bericht = literaturStartliste(quellen);
  process.stdout.write(has("json") ? literaturBerichtJson(bericht) : literaturBerichtText(bericht));
}

function cmdApparatExport(): void {
  const bestand = loadApparat();
  if (bestand.probleme.some(p => p.schwere === "fehler")) {
    printProbleme(bestand.probleme);
    die("Apparat-Bestand ist nicht lesbar");
  }
  const { dokument, bereinigt } = oeffentlicherExport(bestand.dateien);
  const json = exportJson(dokument);
  const leaks = findeLeaks(json, bestand.dateien);
  for (const zeile of fasseZusammen(dokument, bereinigt.length)) console.log(zeile);
  for (const leak of leaks) console.error(`✗ ${leak}`);
  const ziel = artefaktPfad(ROOT);
  if (has("dry-run")) {
    const ist = leseArtefakt(ziel);
    if (ist === null) console.error("✗ öffentliches Artefakt fehlt");
    else if (ist !== json) {
      console.error("✗ öffentliches Artefakt weicht vom Export ab");
      for (const leak of findeLeaks(ist, bestand.dateien)) console.error(`✗ ${leak}`);
    }
    console.log("✓ Dry-Run, nichts geschrieben");
    if (leaks.length || ist === null || ist !== json) process.exit(1);
    return;
  }
  if (leaks.length) process.exit(1);
  const wie = schreibeExport(ziel, json, false);
  console.log(wie === "geschrieben" ? `✓ ${rel(ziel)} geschrieben` : `✓ ${rel(ziel)} unverändert`);
}

/**
 * Belegt eine Werkstelle am heutigen Werktext: das Zitat muss wörtlich im Chunk
 * stehen, und der gespeicherte Fingerabdruck muss sich mit ihm decken. Beides
 * zusammen heißt: die Stelle existiert noch so, wie die Quelle sie nennt.
 * Gerechnet wird mit `werkFingerprint` selbst — eine nachgebaute Rechnung misst
 * irgendwann etwas anderes als die, die gilt.
 */
function werkBelegPruefer(fingerabdruecke: Record<string, { fp: string }> | undefined) {
  return (anker: string, zitat: string): string | null => {
    const id = anker.replace(/^werk:/, "");
    const chunk = loadKontext().werk.find(c => c.id === id);
    if (!chunk) return `Werkstelle ${anker} steht nicht in werk-chunks.json`;
    const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
    if (!norm(chunk.text).includes(norm(zitat))) {
      return `das Zitat steht nicht wörtlich in ${anker}`;
    }
    const soll = fingerabdruecke?.[anker]?.fp;
    if (soll) {
      const ist = werkFingerprint(chunk.text);
      if (soll !== ist) return `der Werktext an ${anker} hat sich geändert (${soll} → ${ist})`;
    }
    return null;
  };
}

function cmdApparatReview(): void {
  const ziel = pos[1] ?? die("Ziel fehlt (THS-…@vN, ARG-…@vN, DEF-…@vN, QLL-…, EIN-…, ERW-…, PRF-…, OPP-…)");
  const aktionen = [
    has("status") ? "status" : "",
    has("lesart") ? "lesart" : "",
    has("stelle") ? "stelle" : "",
    has("grundsatz") ? "grundsatz" : "",
  ].filter(Boolean);
  if (aktionen.length !== 1) {
    die("Genau eine Aktion: --status, --lesart, --stelle oder --grundsatz");
  }
  let aktion: ReviewAktion;
  if (has("status")) {
    const to = flag("status");
    if (!to || !STATUS.includes(to as Status)) {
      die(`--status ist ${STATUS.join("|")}`);
    }
    aktion = { typ: "status", to: to as Status, ...(flag("notiz") ? { notiz: flag("notiz") } : {}) };
  } else if (has("lesart")) {
    aktion = { typ: "lesart", ...(flag("notiz") ? { notiz: flag("notiz") } : {}) };
  } else if (has("stelle")) {
    const quelle = loadApparat().dateien.find(d => d.rec.id === ziel)?.rec;
    const fps =
      quelle && quelle.kind === "quelle"
        ? (quelle.anker_fingerprints as Record<string, { fp: string }> | undefined)
        : undefined;
    aktion = {
      typ: "stelle",
      werkBeleg: werkBelegPruefer(fps),
      ...(flag("angabe") ? { angabe: flag("angabe") } : {}),
      ...(flag("notiz") ? { notiz: flag("notiz") } : {}),
    };
  } else {
    aktion = { typ: "grundsatz", ...(flag("notiz") ? { notiz: flag("notiz") } : {}) };
  }
  const dir = apparatVerzeichnis();
  try {
    const ergebnis = fuehreReview({
      dir,
      ziel,
      aktion,
      actor: flag("actor"),
      ts: now(),
      dryRun: has("dry-run"),
      // Das Artefakt muss im selben Vorgang nachgezogen werden, sonst ist
      // `aufgenommen` unerreichbar (siehe `nachziehen` in review.ts).
      nachziehen: {
        dateien: [artefaktPfad(ROOT)],
        ausfuehren: () => {
          zieheArtefaktNach(ROOT, () => loadApparat().dateien);
        },
      },
      pruefen: () => validateApparat({}),
    });
    console.log(ergebnis.text);
    if (ergebnis.geschrieben) console.log(`✓ geschrieben`);
    else console.log("✓ Dry-Run, nichts geschrieben");
  } catch (e) {
    die(e instanceof Error ? e.message : String(e));
  }
}

async function cmdApparatEinwaende(): Promise<void> {
  const zielRoh = flag("ziel") ?? die("--ziel fehlt (ARG-…@vN oder THS-…@vN, mehrere durch Komma)");
  const ziele = zielRoh.split(",").map(s => s.trim()).filter(Boolean);
  if (!ziele.length) die("--ziel fehlt (ARG-…@vN oder THS-…@vN)");
  const maxCalls = flagZahl("max-calls");
  const maxTokens = flagZahl("max-tokens");
  const budget = leseBudget({
    ...(maxCalls !== undefined ? { maxAufrufe: maxCalls } : {}),
    ...(maxTokens !== undefined ? { maxTokens } : {}),
  });
  const prompt = parsePromptTemplate(
    fs.readFileSync(path.join(ROOT, "prompts/metawerk/apparat/einwaende-kritik.md"), "utf8")
  );
  const backend = flag("backend") ?? "auto";
  if (backend !== "auto" && backend !== "gemini" && backend !== "claude") {
    die("--backend ist auto, gemini oder claude");
  }
  let rufe: LaufRuf | undefined;
  if (!has("dry-run")) {
    const { availableBackends, callModel } = await import("./lib/llm.js");
    const av = availableBackends();
    const gewählt = backend === "auto" ? (av.claude ? "claude" : av.gemini ? "gemini" : "") : backend;
    if (!gewählt) {
      die("Kein Schlüssel gesetzt (ANTHROPIC_API_KEY oder GEMINI_API_KEY). Mit --dry-run läuft die Zweitstimme ohne Modell. auto nimmt Claude, sonst Gemini.");
    }
    if (gewählt === "gemini" && !av.gemini) die("GEMINI_API_KEY fehlt (--backend gemini).");
    if (gewählt === "claude" && !av.claude) die("ANTHROPIC_API_KEY fehlt (--backend claude).");
    rufe = (system, user) => callModel(system, user, gewählt, { temperature: 0.4, maxTokens: 2048 });
  }
  const ergebnis = await fuehreEinwaende({
    ziele,
    dir: apparatVerzeichnis(),
    prompt,
    budget,
    jetzt: now(),
    dryRun: has("dry-run"),
    ...(rufe ? { rufe } : {}),
  });
  if (ergebnis.dryRun) {
    const datei = schreibeBericht(ROOT, "einwaende", now(), ergebnis.bericht);
    console.log(`· Ziele ${ziele.join(", ")}`);
    console.log(`· Budget: höchstens ${budget.maxAufrufe} Aufrufe, ${budget.maxTokens} Tokens`);
    console.log(`✓ Dry-Run (kein Modell-Aufruf): ${rel(datei)}`);
    if (ergebnis.fehler) die(ergebnis.fehler);
    return;
  }
  for (const f of ergebnis.geschrieben) console.log(`· ${f}`);
  if (ergebnis.protokoll) {
    console.log(`· Modell ${ergebnis.protokoll.modell} · Aufrufe ${ergebnis.protokoll.aufrufe} · angenommen ${ergebnis.protokoll.angenommen.length}`);
  }
  if (ergebnis.fehler) die(ergebnis.fehler);
  console.log("✓ apparat einwaende: Status raw, vorläufig, nichts freigegeben");
}

function cmdApparatGraph(): void {
  const bestand = loadApparat();
  if (bestand.probleme.some(p => p.schwere === "fehler")) {
    printProbleme(bestand.probleme);
    die("Apparat-Bestand ist nicht lesbar");
  }
  const graph = graphAusDateien(bestand.dateien);
  const json = graphJson(graph);
  const ziel = flag("aus");
  if (ziel) {
    const abs = path.resolve(ziel);
    const apparat = path.resolve(apparatVerzeichnis());
    if (abs === apparat || abs.startsWith(`${apparat}${path.sep}`)) {
      die("--aus schreibt nicht nach content/metawerk/apparat");
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, json, "utf8");
    console.error(`· Graph nach ${rel(abs)}`);
  }
  process.stdout.write(json);
  console.error(
    `· ${graph.knoten.length} Knoten, ${graph.kanten.length} Kanten, ${graph.zyklen.length} Kreise, ${graph.unbegruendetePraemissen.length} unbegründete Prämissen`
  );
}

async function cmdApparatPruefen(): Promise<void> {
  if (has("dry-run") && has("schreiben")) die("--dry-run und --schreiben schließen einander aus");
  const bestand = loadApparat();
  if (bestand.probleme.some(p => p.schwere === "fehler")) {
    printProbleme(bestand.probleme);
    die("Apparat-Bestand ist nicht lesbar");
  }
  const { pruefeAuftrag, z3Beenden } = await import("./apparat/z3pruefung.js");
  const { ID_RE, renderBefund, trenneVorhandene } = await import("./apparat/schema.js");
  const { writeNew } = await import("./lib/store.js");
  try {
    const prinzipien = loadApparatPrinzipien();
    const ergebnis = await pruefeAuftrag({
      argumente: bestand.dateien.flatMap(d => (d.rec.kind === "argument" ? [d.rec] : [])),
      thesen: bestand.dateien.flatMap(d => (d.rec.kind === "these" ? [d.rec] : [])),
      jetzt: now(),
      prinzipienVersion: prinzipien.version,
    });
    console.log(`· Z3 ${ergebnis.werkzeugVersion}`);
    if (!ergebnis.befunde.length && !ergebnis.fehler.length) {
      console.log("· keine formalisierte Gültigkeitsprüfung, keine formalisierten Grundsätze");
    }
    for (const zeile of ergebnis.hinweise) console.log(`· ${zeile}`);
    for (const zeile of ergebnis.fehler) console.log(`✗ ${zeile}`);
    // Geschrieben wird nur, was der Bestand noch nicht trägt: die ID eines
    // Befunds trägt den Zeitstempel, ein zweiter Lauf legte sonst jeden Befund
    // ein zweites Mal an, und der Apparat kann nichts löschen.
    const { neu, vorhanden } = trenneVorhandene(
      ergebnis.befunde,
      bestand.dateien.flatMap(d => (d.rec.kind === "befund" ? [d.rec] : []))
    );
    for (const v of vorhanden) {
      console.log(`· ${v.befund.ziel}: Befund steht schon im Bestand (${v.bestehend.id}, ${v.bestehend.status})`);
    }
    if (has("schreiben") && !has("dry-run")) {
      const dir = apparatVerzeichnis();
      // Erst prüfen, dann schreiben: eine Datei, die die Validierung danach
      // abweist, ließe sich nach dem Merge nicht mehr entfernen.
      const schief = neu.filter(b => !ID_RE.befund.test(b.id));
      if (schief.length) die(`Befund-ID passt nicht zum ID-Format, nichts geschrieben: ${schief.map(b => b.id).join(", ")}`);
      for (const befund of neu) {
        const datei = path.join(dir, "befunde", `${befund.id}.json`);
        writeNew(datei, renderBefund(befund));
        console.log(`· ${rel(datei)}`);
      }
      if (!neu.length && vorhanden.length) console.log("· nichts zu schreiben");
    } else if (neu.length) {
      console.log(`· ${neu.length} Befunde nicht geschrieben${has("dry-run") ? " (--dry-run)" : ""}. --schreiben legt die PRF-Dateien an.`);
    }
    if (ergebnis.fehler.length) process.exitCode = 1;
  } finally {
    await z3Beenden();
  }
}

async function cmdApparatExtraktion(dienst: ExtraktionsDienst): Promise<void> {
  const spec = loadSpec(ROOT);
  const spannungFlag = flag("spannung");
  const abschnittId =
    flag("abschnitt") ??
    (spannungFlag ? abschnittFuerSpannung(spannungFlag)?.id : undefined) ??
    "teil-v-1.3";
  const abschnitt = abschnittNachId(abschnittId)
    ?? die(`Abschnitt „${abschnittId}“ unbekannt. Bekannt: ${bekannteAbschnitte().join(", ")}`);
  const spannungId = spannungFlag ?? abschnitt.spannung;
  const spannung = spec.spannungen.spannungen.find(s => s.id === spannungId)
    ?? die(`Spannung „${spannungId}“ unbekannt. Bekannt: ${spec.spannungen.spannungen.map(s => s.id).join(", ")}`);
  const werk = ladeWerkChunks();
  const chunks = flag("chunks")
    ? chunksAusListe(flag("chunks")!, werk)
    : chunksFuerAbschnitt(werk, abschnitt);
  if (!chunks.length) die("Keine Werk-Chunks im Abschnitt");
  const maxCalls = flagZahl("max-calls");
  const maxTokens = flagZahl("max-tokens");
  const budget = leseBudget({
    ...(maxCalls !== undefined ? { maxAufrufe: maxCalls } : {}),
    ...(maxTokens !== undefined ? { maxTokens } : {}),
  });
  const bestand = loadApparat();
  if (bestand.probleme.some(p => p.schwere === "fehler")) {
    printProbleme(bestand.probleme);
    die("Apparat-Bestand ist nicht lesbar");
  }
  const bestandThesen = bestand.dateien.flatMap(d => d.rec.kind === "these" ? [d.rec] : []);
  const bestandDefinitionen = bestand.dateien.flatMap(d => d.rec.kind === "definition" ? [d.rec] : []);
  const bestandArgumente = bestand.dateien.flatMap(d => d.rec.kind === "argument" ? [d.rec] : []);
  const quellen = new Set(bestand.dateien.flatMap(d => d.rec.kind === "quelle" ? [d.rec.id] : []));
  const begriffe = waehleBegriffe(
    ladeBegriffe(),
    spannung.begriffe,
    chunks.map(c => c.text).join("\n")
  );
  const promptName =
    dienst === "thesen" ? "thesen-extraktion" : dienst === "begriffe" ? "begriffe-extraktion" : "argumente-rekonstruktion";
  const prompt = parsePromptTemplate(fs.readFileSync(path.join(ROOT, "prompts/metawerk/apparat", `${promptName}.md`), "utf8"));
  const prinzipien = loadApparatPrinzipien();
  const backend = flag("backend") ?? "auto";
  if (backend !== "auto" && backend !== "gemini" && backend !== "claude") {
    die("--backend ist auto, gemini oder claude");
  }
  let rufe: LaufRuf | undefined;
  if (!has("dry-run")) {
    const { availableBackends, callModel } = await import("./lib/llm.js");
    const av = availableBackends();
    if (backend === "auto" && !av.gemini && !av.claude) {
      die("Kein Schlüssel gesetzt (GEMINI_API_KEY oder ANTHROPIC_API_KEY). Mit --dry-run läuft die Extraktion ohne Modell.");
    }
    if (backend === "gemini" && !av.gemini) die("GEMINI_API_KEY fehlt (--backend gemini).");
    if (backend === "claude" && !av.claude) die("ANTHROPIC_API_KEY fehlt (--backend claude).");
    rufe = (system, user) => callModel(system, user, backend, { temperature: 0.2, maxTokens: 4096 });
  }
  // Der Prüfhinweis lenkt den Fokus (etwa auf einen Satz, den noch kein Argument
  // trägt). Er ersetzt keinen Schutzwall: alles, was zurückkommt, läuft durch
  // dieselben Prüfungen. Der Kohärenz-Richter bekommt ihn bewusst NICHT — einen
  // Prüfer zu lenken hieße, die Prüfung zu lenken.
  const apparatHinweis = readHinweis();
  if (apparatHinweis) console.log(`· Prüfhinweis (Meta-Verarbeitung): ${apparatHinweis}`);
  const ergebnis = await fuehreExtraktion({
    dienst,
    abschnitt,
    chunks,
    spannung: spannung.id,
    spannungTitel: spannung.titel,
    begriffe,
    bestandThesen,
    bestandDefinitionen,
    bestandArgumente,
    quellen,
    prinzipienVersion: prinzipien.version,
    prinzipienText: prinzipien.text,
    prompt,
    ...(apparatHinweis ? { hinweis: apparatHinweis } : {}),
    budget,
    jetzt: now(),
    dir: apparatVerzeichnis(),
    dryRun: has("dry-run"),
    ...(rufe ? { rufe } : {}),
  });
  if (ergebnis.dryRun) {
    const datei = schreibeBericht(ROOT, dienst, now(), ergebnis.bericht);
    console.log(`· Abschnitt ${abschnitt.id} · ${chunks.length} Chunks · Spannung ${spannung.id}`);
    console.log(`· Budget: höchstens ${budget.maxAufrufe} Aufrufe, ${budget.maxTokens} Tokens · Eingabe etwa ${ergebnis.eingabeSchaetzung}`);
    if (ergebnis.eingabeSchaetzung > budget.maxTokens) {
      console.log(`! Geschätzte Eingabe liegt über dem Token-Deckel. Ein echter Lauf bricht vor dem Modell ab.`);
    }
    console.log(`✓ Dry-Run (kein Modell-Aufruf): ${rel(datei)}`);
    if (ergebnis.fehler) die(ergebnis.fehler);
    return;
  }
  for (const f of ergebnis.geschrieben) console.log(`· ${f}`);
  const v = ergebnis.protokoll?.verworfen ?? [];
  const nachGrund = new Map<string, number>();
  for (const e of v) nachGrund.set(e.grund, (nachGrund.get(e.grund) ?? 0) + 1);
  const gruende = [...nachGrund.entries()].map(([g, n]) => `${g} ${n}`).join(" · ");
  console.log(`· angenommen ${ergebnis.protokoll?.angenommen.length ?? 0} · verworfen ${v.length}${gruende ? ` (${gruende})` : ""}`);
  if (ergebnis.protokoll) {
    console.log(`· Modell ${ergebnis.protokoll.modell} · Tokens ${ergebnis.protokoll.tokens_eingabe}/${ergebnis.protokoll.tokens_ausgabe} (Schätzung) · Aufrufe ${ergebnis.protokoll.aufrufe}`);
  }
  if (ergebnis.fehler) die(ergebnis.fehler);
  console.log(`✓ apparat ${dienst}: ${ergebnis.geschrieben.length} Dateien, Status raw`);
}

type LaufRuf = (system: string, user: string) => Promise<{ text: string; model: string } | { error: string }>;

function flagZahl(name: string): number | undefined {
  const v = flag(name);
  if (v === undefined) return undefined;
  if (!/^\d+$/.test(v)) die(`--${name} muss eine ganze Zahl ≥ 0 sein`);
  return Number(v);
}

function chunksAusListe(
  roh: string,
  werk: ReturnType<typeof ladeWerkChunks>
): ReturnType<typeof ladeWerkChunks> {
  const ids = roh.split(",").map(s => s.trim()).filter(Boolean);
  if (!ids.length) die("--chunks ist leer");
  const nachId = new Map(werk.map(c => [c.id, c]));
  const out: AbschnittChunk[] = [];
  for (const id of ids) {
    const c = nachId.get(id);
    if (!c) die(`Werk-Chunk ${id} steht nicht in werk-chunks.json`);
    out.push(c);
  }
  return out;
}

// ─── status ─────────────────────────────────────────────────────────────────

function cmdStatus(): void {
  const spec = loadSpec(ROOT);
  const recs = loadRecords();
  const count = (xs: Array<{ rec: { status: Status } }>) => STATUS.map(s => `${s} ${xs.filter(x => x.rec.status === s).length}`).join(" · ");
  console.log(`Metawerk (${rel(MW)}) — nie vollendet`);
  console.log(`  Impulse (human):            ${recs.impulse.length}`);
  console.log(`  Resonanzen (human made):    ${recs.resonanzen.length}  [${count(recs.resonanzen)}]`);
  console.log(`  Bestimmungen (meta):        ${new Set(recs.bestimmungen.map(b => b.rec.slug)).size} Themen, ${recs.bestimmungen.length} Fassungen  [${count(recs.bestimmungen)}]`);
  const ausgaben = recs.ausgaben.map(a => `A${a.rec.nummer}`).join(", ");
  console.log(`  Ausgaben (Werkstände):      ${recs.ausgaben.length}${ausgaben ? `  [${ausgaben}]` : "  — noch keine erklärt"}`);
  const cov = tensionCoverage(spec.spannungen, recs.bestimmungen.map(b => b.rec));
  console.log("  Abdeckung der Spannungen (jüngste Fassung je Thema, ohne verworfene):");
  for (const s of spec.spannungen.spannungen) console.log(`    ${String(cov.get(s.id) ?? 0).padStart(2)} · ${s.nummer} ${s.titel}`);
  console.log(`  Nächste Werkfortschreibung: ${nextTension(spec.spannungen, cov)}`);
  const offen = recs.impulse.filter(i => !recs.resonanzen.some(r => r.rec.impuls_id === i.rec.id));
  if (offen.length) console.log(`  Impulse ohne Resonanz: ${offen.map(i => i.rec.id).join(", ")}`);
  const queue = [...recs.resonanzen.filter(r => r.rec.status === "raw").map(r => r.rec.id), ...recs.bestimmungen.filter(b => b.rec.status === "raw").map(b => `${b.rec.id}@v${b.rec.version}`)];
  if (queue.length) console.log(`  Warten auf Prüfung: ${queue.join(", ")}`);
}

/**
 * Leserfragen aus dem Korpus als Impuls-Kandidaten auflisten.
 *
 * Das Gegenstück zu `nextTension`: die Fortschreibung wählt selbst die am
 * wenigsten abgedeckte Spannung, am Impuls-Ende fehlte diese Hilfe. Die
 * Rückbindung sieht nur kuratierte Einträge (Schutz vor Echo-Verstärkung),
 * deshalb bleiben die Fragen in `raw`-Einträgen sonst unsichtbar — obwohl ein
 * Mensch sie gestellt hat und sie damit vollgültige Impulse wären.
 *
 * Reines Lesen: schreibt nichts in `content/`, erzeugt keine Impulse. Die
 * Auswahl bleibt menschlich, der nächste Schritt steht je Zeile dabei.
 */
function cmdKandidaten(): void {
  const spec = loadSpec(ROOT);
  const recs = loadRecords();
  const k = loadKontext();
  const abdeckung = tensionCoverage(spec.spannungen, recs.bestimmungen.map(b => b.rec));
  // `--limit 0` heißt ALLE. Ohne diese Unterscheidung fiele die 0 still auf den
  // Default zurück, und wer alles sehen will, bekäme schweigend 25.
  const limitArg = flag("limit");
  const limit = limitArg === undefined ? 25 : Math.max(0, Number(limitArg) || 0);
  const nurSpannung = flag("spannung");
  if (nurSpannung && !spec.spannungen.spannungen.some(s => s.id === nurSpannung)) {
    die(`Spannung „${nurSpannung}" unbekannt. Bekannt: ${spec.spannungen.spannungen.map(s => s.id).join(", ")}`);
  }
  const { kandidaten, stats } = waehleKandidaten(k.korpus as KandidatQuelle[], spec.spannungen, {
    abdeckung,
    vorhandeneImpulse: recs.impulse.map(i => i.rec.text),
    ...(nurSpannung ? { nurSpannung } : {}),
  });

  console.log(`Impuls-Kandidaten (Leserfragen aus dem Korpus) — nur Lesen, nichts wird erzeugt`);
  console.log(`  ${stats.quellen} Korpus-Einträge → ${stats.kandidaten} Kandidaten` + (nurSpannung ? ` (Spannung ${nurSpannung})` : ""));
  const herkunft = Object.entries(stats.nachStatus).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(" · ");
  console.log(`  Herkunft: ${herkunft || "—"}`);
  console.log(`  Ohne Spannungs-Treffer: ${stats.ohneSpannung}`);
  console.log(`  Je Spannung (0 = keine Bestimmung bewegt sich dort):`);
  for (const s of spec.spannungen.spannungen) {
    const offen = (abdeckung.get(s.id) ?? 0) === 0;
    console.log(`    ${String(stats.jeSpannung[s.id] ?? 0).padStart(3)} Fragen · Abdeckung ${abdeckung.get(s.id) ?? 0}${offen ? "  ← offen" : ""} · ${s.id}`);
  }
  if (recs.impulse.length) console.log(`  Bestehende Impulse übersprungen: ${stats.abgelehnt["schon-impuls"] ?? 0} von ${recs.impulse.length}`);

  const zeigen = limit === 0 ? kandidaten : kandidaten.slice(0, limit);
  console.log(`\n  Die ${zeigen.length} vordersten (von ${kandidaten.length}):\n`);
  for (const c of zeigen) {
    const sp = c.spannungen.length
      ? c.spannungen.map(id => (c.offeneSpannungen.includes(id) ? `${id}←offen` : id)).join(", ")
      : "keine";
    console.log(`  ${String(c.rang).padStart(3)}. [${c.status}/${c.endpoint}] ${c.frage.replace(/\s+/g, " ").slice(0, 150)}`);
    console.log(`       Spannung: ${sp}`);
    console.log(`       pnpm metawerk impuls --aus-korpus ${c.entryId} --ausgewaehlt-von <Name>`);
    console.log("");
  }
  console.log(`  Die Zuordnung ist eine Wortliste über Frage und Begriffs-Anker. Sie findet,`);
  console.log(`  worüber jemand mit den Wörtern des Werks gefragt hat — nicht, ob die Frage gut ist.`);

  const md = flag("md");
  if (md) {
    const lines = [
      `# Impuls-Kandidaten`,
      ``,
      `${kandidaten.length} Leserfragen aus dem Korpus · Stand ${new Date().toLocaleString("de-DE")}`,
      ``,
      `Nur Leserfragen (\`dialog\`, \`chapter\`, \`passage\`, keine Master-Synthesen, keine`,
      `redaktionellen Anschlussfragen) — ein Impuls trägt \`herkunft: human-impuls\`, also`,
      `kommt hier nichts Maschinengeschriebenes vor. \`raw\` heißt nur, dass der Eintrag`,
      `nie kuratiert wurde; die Frage ist so menschlich wie jede andere.`,
      ``,
      `Oben stehen Fragen zu Spannungen, die noch keine Bestimmung abdeckt.`,
      ``,
    ];
    for (const c of kandidaten) {
      lines.push(
        `## ${c.rang}. ${c.endpoint} · ${c.status}`,
        ``,
        `> ${c.frage.replace(/\s+/g, " ")}`,
        ``,
        `- Spannung: ${c.spannungen.length ? c.spannungen.map(id => (c.offeneSpannungen.includes(id) ? `**${id}** (offen)` : id)).join(", ") : "keine"}`,
        ...(c.spannungen.length ? [`- Belege: ${Object.entries(c.belege).map(([id, t]) => `${id}: ${t.join(", ")}`).join(" · ")}`] : []),
        ...(c.nodeIds.length ? [`- Begriffe: ${c.nodeIds.join(", ")}`] : []),
        `- \`pnpm metawerk impuls --aus-korpus ${c.entryId} --ausgewaehlt-von <Name>\``,
        ``,
      );
    }
    fs.writeFileSync(md, lines.join("\n"), "utf8");
    console.log(`\n  Liste geschrieben: ${md}`);
  }
}

function cmdPruefeText(): void {
  const spec = loadSpec(ROOT);
  const f = pos[0] ?? die("Datei fehlt");
  const raw = fs.readFileSync(f, "utf8");
  const { fm, body } = splitFrontmatter(raw);
  const art = (flag("art") ?? (fm.art === "bestimmung" || /bestimmungen\//.test(f) ? "bestimmung" : "resonanz")) as TextArt;
  const sp = (flag("spannungen") ?? (Array.isArray(fm.spannungen) ? (fm.spannungen as string[]).join(",") : "")).split(",").filter(Boolean);
  const text = (body.match(/## (?:Resonanz|Bestimmung)\s*\n([\s\S]*?)(?=\n## |$)/) ?? [, body])[1]?.trim() ?? body.trim();
  const k = loadKontext();
  const fugen = k.begriffe.flatMap(b => [b.id, b.label, ...b.label.split(/[^A-Za-zÄÖÜäöüß]+/).filter(Boolean)]);
  const b = checkProse(text, art, keywordsFor(spec.spannungen, sp), { bewegungen: bewegungenFor(spec.spannungen, sp), fugenAusnahmen: fugen });
  printBefunde(b);
  const fehler = b.some(x => x.schwere === "fehler");
  const warn = b.filter(x => x.schwere === "warnung");
  console.log(fehler ? "✗ Formprinzipien verletzt" : (warn.length ? "✓ Formprinzipien eingehalten (Warnungen, kein Fehler)" : "✓ Formprinzipien eingehalten (maschinell prüfbarer Teil)"));
  if (fehler) process.exit(1);
}

async function main(): Promise<void> {
  switch (cmd) {
    case "impuls": return cmdImpuls();
    case "resonanz": return cmdResonanz();
    case "fortschreibung": return cmdFortschreibung();
    case "review": return cmdReview();
    case "ausgabe": return cmdAusgabe();
    case "validate": { if (has("fix-anchors")) fixAnchors(); const r = runValidate(flag("base")); if (r.fehler) process.exit(1); return; }
    case "apparat": return cmdApparat();
    case "status": return cmdStatus();
    case "kandidaten": return cmdKandidaten();
    case "pruefe-text": return cmdPruefeText();
    default:
      console.log(fs.readFileSync(new URL(import.meta.url), "utf8").split("*/")[0]);
      process.exit(cmd ? 1 : 0);
  }
}

main().catch(e => die(e instanceof Error ? e.stack ?? e.message : String(e)));
