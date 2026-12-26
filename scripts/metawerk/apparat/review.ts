/**
 * review.ts — menschliche Prüfung des Apparats (M4).
 *
 * Status wechselt an der bestehenden Datei: der Validator gibt dafür nur
 * `status` und ein angehängtes `audit_trail` frei. Alles andere ist eine
 * neue Fassung. These, Definition und Argument bekommen `@vN+1` mit
 * `vorgaenger`. Eine Literaturstelle ist unter derselben ID unveränderlich
 * (eine still geänderte Stelle wäre eine gefälschte Bestätigung), deshalb
 * entsteht eine neue Quelle. Nichts davon setzt eine Maschine, und nichts
 * davon gibt `aufgenommen` von selbst.
 */
import fs from "node:fs";
import path from "node:path";
import { stringify as stringifyYaml } from "yaml";
import {
  canTransition,
  type AuditEvent,
  type Problem,
  type Status,
} from "../lib/schema.js";
import { splitFrontmatter } from "../lib/spec.js";
import {
  ID_RE,
  bestaetigungsId,
  hashText,
  hashThese,
  renderArgument,
  renderQuelle,
  renderThese,
  verlangeMenschlichenActor,
  versionsRef,
  type ApparatDatei,
  type ApparatKind,
  type ArgumentRecord,
  type QuelleRecord,
  type TheseRecord,
} from "./schema.js";
import { loadApparat, type ApparatBestand } from "./store.js";

export type ReviewAktion =
  | { typ: "status"; to: Status; notiz?: string }
  | { typ: "lesart"; notiz?: string }
  | {
      typ: "stelle";
      angabe?: string;
      notiz?: string;
      /**
       * Pflicht bei `typ: "werk"`: prüft, dass das Zitat wörtlich an der
       * genannten Werkstelle steht und der Fingerabdruck sich mit dem heutigen
       * Werktext deckt. Gibt `null` zurück, wenn es stimmt, sonst den Grund.
       * Fehlt der Prüfer, wird die Bestätigung VERWEIGERT statt durchgelassen:
       * eine Bestätigung, die nichts geprüft hat, ist eine Behauptung.
       */
      werkBeleg?: (anker: string, zitat: string) => string | null;
    }
  | { typ: "grundsatz"; notiz?: string };

export interface ReviewSchritt {
  /** Pfad relativ zum Apparat-Ordner. */
  rel: string;
  text: string;
  /** false: nur Status und Audit. true: neue Fassung oder neue ID. */
  neu: boolean;
  beschreibung: string;
}

export interface ReviewPlan {
  ziel: string;
  actor: string;
  schritte: ReviewSchritt[];
}

export interface ReviewErgebnis {
  plan: ReviewPlan;
  text: string;
  geschrieben: boolean;
}

const VERSIONIERT = /^(THS|ARG|DEF)-([a-z0-9-]+)@v([1-9]\d*)$/;
const OFFEN = /^(QLL|EIN|ERW|PRF|OPP)-([a-z0-9-]+)$/;

export function parseApparatZiel(ziel: string): {
  id: string;
  version: number | null;
  kind: ApparatKind;
} {
  const v = VERSIONIERT.exec(ziel);
  if (v) {
    const kind: ApparatKind =
      v[1] === "THS" ? "these" : v[1] === "ARG" ? "argument" : "definition";
    return { id: `${v[1]}-${v[2]}`, version: Number(v[3]), kind };
  }
  const u = OFFEN.exec(ziel);
  if (u) {
    const kind = (
      { QLL: "quelle", EIN: "einwand", ERW: "erwiderung", PRF: "befund", OPP: "offen" } as const
    )[u[1] as "QLL" | "EIN" | "ERW" | "PRF" | "OPP"];
    return { id: ziel, version: null, kind };
  }
  throw new Error(
    `Ziel „${ziel}" ist keine Apparat-Referenz (THS-…@vN, ARG-…@vN, DEF-…@vN, QLL-…, EIN-…, ERW-…, PRF-…, OPP-…)`
  );
}

function finde(bestand: ApparatBestand, ziel: string): ApparatDatei {
  const parsed = parseApparatZiel(ziel);
  const datei = bestand.dateien.find(d => {
    if (d.rec.id !== parsed.id || d.rec.kind !== parsed.kind) return false;
    if (parsed.version == null) return true;
    return "version" in d.rec && d.rec.version === parsed.version;
  });
  if (!datei) throw new Error(`Apparat-Objekt ${ziel} nicht gefunden`);
  return datei;
}

function juengsteVersion(bestand: ApparatBestand, id: string): number {
  const vs = bestand.dateien.flatMap(d =>
    d.rec.id === id && "version" in d.rec && Number.isInteger(d.rec.version)
      ? [d.rec.version]
      : []
  );
  return vs.length ? Math.max(...vs) : 0;
}

function verlangeJuengste(bestand: ApparatBestand, id: string, version: number): void {
  const neueste = juengsteVersion(bestand, id);
  if (version !== neueste) {
    throw new Error(
      `Bestätigt wird die jüngste Fassung ${id}@v${neueste}, nicht @v${version}`
    );
  }
}

function created(
  ts: string,
  actor: string,
  contentHash: string,
  notiz: string
): AuditEvent[] {
  return [{ event: "created", ts, actor, content_hash: contentHash, notiz }];
}

function aendereStatusText(
  text: string,
  kind: ApparatKind,
  to: Status,
  actor: string,
  notiz: string | undefined,
  ts: string
): string {
  if (kind === "befund") return aendereStatusJson(text, to, actor, notiz, ts);
  const s = text.replace(/\r\n?/g, "\n");
  const m = s.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error("Frontmatter fehlt");
  const { fm } = splitFrontmatter(s);
  const from = fm.status;
  if (typeof from !== "string" || !canTransition(from as Status, to)) {
    throw new Error(`Übergang ${String(from)} → ${to} ist nicht erlaubt`);
  }
  const ev: AuditEvent = {
    event: "status-changed",
    ts,
    actor,
    from: from as Status,
    to,
    ...(notiz ? { notiz } : {}),
  };
  const next = {
    ...fm,
    status: to,
    audit_trail: [...((fm.audit_trail as AuditEvent[]) ?? []), ev],
  };
  return `---\n${stringifyYaml(next, { lineWidth: 0 }).trimEnd()}\n---\n${m[2]}`;
}

function aendereStatusJson(
  text: string,
  to: Status,
  actor: string,
  notiz: string | undefined,
  ts: string
): string {
  const fm = JSON.parse(text) as Record<string, unknown>;
  const from = fm.status;
  if (typeof from !== "string" || !canTransition(from as Status, to)) {
    throw new Error(`Übergang ${String(from)} → ${to} ist nicht erlaubt`);
  }
  const ev: AuditEvent = {
    event: "status-changed",
    ts,
    actor,
    from: from as Status,
    to,
    ...(notiz ? { notiz } : {}),
  };
  const trail = Array.isArray(fm.audit_trail) ? (fm.audit_trail as AuditEvent[]) : [];
  return `${JSON.stringify({ ...fm, status: to, audit_trail: [...trail, ev] }, null, 2)}\n`;
}

function planeStatus(datei: ApparatDatei, to: Status, actor: string, notiz: string | undefined, ts: string): ReviewSchritt {
  return {
    rel: datei.rel,
    text: aendereStatusText(datei.text, datei.rec.kind, to, actor, notiz, ts),
    neu: false,
    beschreibung: `${datei.rec.id}: ${datei.rec.status} → ${to}`,
  };
}

function planeLesartArgument(
  bestand: ApparatBestand,
  datei: ApparatDatei,
  actor: string,
  notiz: string | undefined,
  ts: string
): ReviewSchritt {
  if (datei.rec.kind !== "argument") throw new Error("Lesart eines Arguments braucht ARG-…@vN");
  const alt = datei.rec;
  verlangeJuengste(bestand, alt.id, alt.version);
  if (!alt.formalisierung) {
    throw new Error(`${versionsRef(alt.id, alt.version)} hat keine Formalisierung`);
  }
  if (alt.formalisierung.lesart_bestaetigt_von?.trim()) {
    throw new Error(
      `Lesart ist bereits von ${alt.formalisierung.lesart_bestaetigt_von} bestätigt`
    );
  }
  const version = alt.version + 1;
  const karte = alt.karte;
  const content_hash = hashText(karte);
  const rec: ArgumentRecord = {
    ...alt,
    version,
    vorgaenger: versionsRef(alt.id, alt.version),
    status: "raw",
    ts,
    vorlaeufig: true,
    content_hash,
    formalisierung: { ...alt.formalisierung, lesart_bestaetigt_von: actor },
    audit_trail: created(
      ts,
      actor,
      content_hash,
      notiz?.trim() || "Lesart der Formalisierung bestätigt"
    ),
  };
  return {
    rel: `argumente/${rec.id}/v${version}.md`,
    text: renderArgument(rec),
    neu: true,
    beschreibung: `${versionsRef(rec.id, version)}: lesart_bestaetigt_von = ${actor}`,
  };
}

function planeLesartFormel(
  bestand: ApparatBestand,
  datei: ApparatDatei,
  actor: string,
  notiz: string | undefined,
  ts: string
): ReviewSchritt {
  if (datei.rec.kind !== "these") throw new Error("Eine Grundsatz-Formel steht an THS-…@vN");
  const alt = datei.rec;
  verlangeJuengste(bestand, alt.id, alt.version);
  if (alt.art !== "grundsatz" || !alt.formel) {
    throw new Error(
      `${versionsRef(alt.id, alt.version)} trägt keine Grundsatz-Formel. Eine Formel bestätigt man an einem Grundsatz, der sie schon nennt.`
    );
  }
  if (alt.formel.lesart_bestaetigt_von?.trim()) {
    throw new Error(`Formel-Lesart ist bereits von ${alt.formel.lesart_bestaetigt_von} bestätigt`);
  }
  const version = alt.version + 1;
  const content_hash = hashThese(alt.satz, alt.zitat);
  const rec: TheseRecord = {
    ...alt,
    version,
    vorgaenger: versionsRef(alt.id, alt.version),
    status: "raw",
    ts,
    vorlaeufig: true,
    content_hash,
    formel: { ...alt.formel, lesart_bestaetigt_von: actor },
    audit_trail: created(ts, actor, content_hash, notiz?.trim() || "Lesart der Grundsatz-Formel bestätigt"),
  };
  return {
    rel: `thesen/${rec.id}/v${version}.md`,
    text: renderThese(rec),
    neu: true,
    beschreibung: `${versionsRef(rec.id, version)}: formel.lesart_bestaetigt_von = ${actor}`,
  };
}

function planeGrundsatz(
  bestand: ApparatBestand,
  datei: ApparatDatei,
  actor: string,
  notiz: string | undefined,
  ts: string
): ReviewSchritt {
  if (datei.rec.kind !== "these") throw new Error("Einen Grundsatz setzt man an THS-…@vN");
  const alt = datei.rec;
  verlangeJuengste(bestand, alt.id, alt.version);
  if (alt.art === "grundsatz") {
    throw new Error(`${versionsRef(alt.id, alt.version)} ist bereits ein Grundsatz`);
  }
  const version = alt.version + 1;
  const content_hash = hashThese(alt.satz, alt.zitat);
  const { vorschlag: _weg, ...ohneVorschlag } = alt;
  const rec: TheseRecord = {
    ...ohneVorschlag,
    version,
    vorgaenger: versionsRef(alt.id, alt.version),
    art: "grundsatz",
    herkunft: "human-redaktion",
    status: "raw",
    ts,
    vorlaeufig: true,
    content_hash,
    audit_trail: created(
      ts,
      actor,
      content_hash,
      notiz?.trim() || "Grundsatz gesetzt. Die Maschine hatte höchstens einen Vorschlag (ausgangssatz)."
    ),
  };
  return {
    rel: `thesen/${rec.id}/v${version}.md`,
    text: renderThese(rec),
    neu: true,
    beschreibung: `${versionsRef(rec.id, version)}: art grundsatz, herkunft human-redaktion, kein vorschlag`,
  };
}

function planeStelle(
  bestand: ApparatBestand,
  datei: ApparatDatei,
  actor: string,
  angabe: string | undefined,
  notiz: string | undefined,
  ts: string,
  werkBeleg?: (anker: string, zitat: string) => string | null
): ReviewSchritt {
  // Hier stand `typ !== "literatur"` — und damit war E8 für Werkstellen
  // unerfüllbar: `quelleDarfRaus` verlangt `stelle.bestaetigt_von` für JEDE
  // Quelle (docs/metawerk-apparat.md, Z. 732; export.ts behandelt `werk`
  // eigens), aber die einzige Aktion, die das Feld schreibt, wies den Typ ab.
  // Die fünf Pilot-Werkstellen standen deshalb am 26.12.2026 ohne Beleg
  // draußen, und CLAUDE.md nannte einen Befehl, der sie nicht schließen konnte.
  if (datei.rec.kind !== "quelle") {
    throw new Error("Eine Stelle bestätigt man an einer Quelle (QLL-…)");
  }
  const alt = datei.rec;
  if (alt.typ === "werk") {
    const anker = alt.werk_anker?.trim();
    if (!anker) throw new Error("Werkquelle ohne werk_anker: die Stelle ist nicht nachprüfbar");
    if (!alt.zitat?.trim()) throw new Error("Werkquelle ohne zitat: die Stelle ist nicht nachprüfbar");
    if (!werkBeleg) {
      throw new Error(
        "Werkstelle ohne Beleg-Prüfer: eine Bestätigung, die das Zitat nicht am Werktext prüft, wäre eine Behauptung"
      );
    }
    const grund = werkBeleg(anker, alt.zitat);
    if (grund) throw new Error(`Werkstelle nicht belegt: ${grund}`);
  }
  if (alt.stelle?.bestaetigt_von?.trim()) {
    throw new Error(`Stelle ist bereits von ${alt.stelle.bestaetigt_von} bestätigt`);
  }
  const ort = (angabe ?? alt.stelle?.angabe ?? "").trim();
  if (!ort) throw new Error("--angabe fehlt: die Stelle braucht eine Angabe");
  const id = bestaetigungsId(alt.id);
  if (!ID_RE.quelle.test(id)) throw new Error(`Nachfolge-ID ${id} ist keine QLL-ID`);
  if (bestand.dateien.some(d => d.rec.id === id)) {
    throw new Error(`Quelle ${id} existiert schon`);
  }
  const nachweis = [
    alt.nachweis.trim(),
    "",
    `Stelle ${ort}, bestätigt von ${actor}. Die Bestätigung nennt, wer die Stelle meint. Sie beweist den Satz nicht.`,
  ].join("\n");
  const content_hash = hashText(nachweis);
  const rec: QuelleRecord = {
    ...alt,
    id,
    ts,
    status: "raw",
    vorlaeufig: true,
    stelle: { angabe: ort, bestaetigt_von: actor },
    geprueft_von: null,
    nachweis,
    content_hash,
    audit_trail: created(
      ts,
      actor,
      content_hash,
      notiz?.trim() || `Stelle bestätigt; Nachfolger von ${alt.id}. Dieselbe ID umzuschreiben wäre eine gefälschte Bestätigung.`
    ),
  };
  return {
    rel: `quellen/${id}.md`,
    text: renderQuelle(rec),
    neu: true,
    beschreibung: `${id}: stelle.bestaetigt_von = ${actor} (${ort}). ${alt.id} bleibt unverändert.`,
  };
}

export function planeReview(
  bestand: ApparatBestand,
  ziel: string,
  aktion: ReviewAktion,
  actorRoh: string | undefined,
  ts: string
): ReviewPlan {
  const actor = verlangeMenschlichenActor(actorRoh);
  const datei = finde(bestand, ziel);
  let schritt: ReviewSchritt;
  if (aktion.typ === "status") {
    schritt = planeStatus(datei, aktion.to, actor, aktion.notiz, ts);
  } else if (aktion.typ === "lesart") {
    if (datei.rec.kind === "argument") {
      schritt = planeLesartArgument(bestand, datei, actor, aktion.notiz, ts);
    } else if (datei.rec.kind === "these") {
      schritt = planeLesartFormel(bestand, datei, actor, aktion.notiz, ts);
    } else {
      throw new Error("Eine Lesart bestätigt man an ARG-…@vN oder an einer Grundsatz-Formel THS-…@vN");
    }
  } else if (aktion.typ === "stelle") {
    schritt = planeStelle(bestand, datei, actor, aktion.angabe, aktion.notiz, ts, aktion.werkBeleg);
  } else {
    schritt = planeGrundsatz(bestand, datei, actor, aktion.notiz, ts);
  }
  if (schritt.neu && bestand.dateien.some(d => d.rel === schritt.rel)) {
    throw new Error(`Fassung ${schritt.rel} existiert schon`);
  }
  return { ziel, actor, schritte: [schritt] };
}

export function formatReview(plan: ReviewPlan): string {
  return [
    `Review ${plan.ziel} · ${plan.actor}`,
    ...plan.schritte.map(s => `${s.neu ? "neu" : "status"} ${s.rel} — ${s.beschreibung}`),
  ].join("\n");
}

function dateienUnter(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (abs: string) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const p = path.join(abs, entry.name);
      if (entry.isDirectory()) walk(p);
      else out.push(path.relative(dir, p).split(path.sep).join("/"));
    }
  };
  walk(dir);
  return out.sort();
}

function snapshot(dir: string): Map<string, Buffer> {
  const m = new Map<string, Buffer>();
  for (const rel of dateienUnter(dir)) m.set(rel, fs.readFileSync(path.join(dir, rel)));
  return m;
}

function wiederherstellen(dir: string, stand: Map<string, Buffer>): void {
  for (const rel of dateienUnter(dir)) {
    if (!stand.has(rel)) fs.unlinkSync(path.join(dir, rel));
  }
  for (const [rel, buf] of stand) {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
  }
}

/** Schnappschuss von Dateien ausserhalb des Apparat-Verzeichnisses. `null` = gab es nicht. */
function externerStand(dateien: readonly string[]): Map<string, Buffer | null> {
  const m = new Map<string, Buffer | null>();
  for (const f of dateien) m.set(f, fs.existsSync(f) ? fs.readFileSync(f) : null);
  return m;
}

function externWiederherstellen(stand: Map<string, Buffer | null>): void {
  for (const [f, buf] of stand) {
    if (buf === null) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
      continue;
    }
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
  }
}

function schreibe(dir: string, plan: ReviewPlan): void {
  for (const s of plan.schritte) {
    const file = path.join(dir, s.rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (s.neu) {
      if (fs.existsSync(file)) throw new Error(`Datei existiert schon: ${s.rel}`);
      fs.writeFileSync(file, s.text, { encoding: "utf8", flag: "wx" });
    } else {
      fs.writeFileSync(file, s.text, "utf8");
    }
  }
}

export function fuehreReview(opts: {
  dir: string;
  bestand?: ApparatBestand;
  ziel: string;
  aktion: ReviewAktion;
  actor: string | undefined;
  ts: string;
  dryRun?: boolean;
  pruefen?: () => Problem[];
  /**
   * Zieht abgeleitete Artefakte im selben Schreibvorgang nach, bevor `pruefen`
   * misst. Ohne das ist `aufgenommen` unerreichbar: der Veröffentlichungs-
   * Wächter verlangt ein Artefakt, das die neuen Einträge enthält, geschrieben
   * wird es aber erst vom Export — also nach der Prüfung, die den Statuswechsel
   * längst zurückgerollt hat. `dateien` gehören deshalb mit in den Schnappschuss:
   * sonst bliebe bei einem Rollback ein halb nachgezogenes Artefakt stehen.
   */
  nachziehen?: { dateien: readonly string[]; ausfuehren: () => void };
}): ReviewErgebnis {
  const bestand = opts.bestand ?? loadApparat(opts.dir);
  const plan = planeReview(bestand, opts.ziel, opts.aktion, opts.actor, opts.ts);
  const text = formatReview(plan);
  if (opts.dryRun) return { plan, text, geschrieben: false };
  const stand = snapshot(opts.dir);
  const extern = externerStand(opts.nachziehen?.dateien ?? []);
  schreibe(opts.dir, plan);
  opts.nachziehen?.ausfuehren();
  if (opts.pruefen) {
    const fehler = opts.pruefen().filter(p => p.schwere === "fehler");
    if (fehler.length) {
      wiederherstellen(opts.dir, stand);
      externWiederherstellen(extern);
      throw new Error(
        fehler.map(p => `${p.id} ${p.regel}: ${p.detail}`).join("\n")
      );
    }
  }
  return { plan, text, geschrieben: true };
}
