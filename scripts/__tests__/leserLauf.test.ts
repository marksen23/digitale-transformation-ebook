import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { EDGES, NODES } from "../../client/src/data/conceptGraph.js";
import { chaptersFromEbook } from "../../server/lib/askChapter.js";
import { resolveClusterNodes } from "../../server/lib/clusterNodes.js";
import { prepareConversation, prepareGraphChat } from "../../server/lib/conversationPrompt.js";
import { prepareCorpusAnchor, resolveDialogAnchor } from "../../server/lib/dialogAnchor.js";
import { joinChunks, selectionInSource } from "../../server/lib/passageGuard.js";
import { prepareWeiterdenken } from "../../server/lib/weiterdenkenPrompt.js";
import {
  anfrage, ersteSaetze, leseTexte, pfadPaar, planeLauf, PASSAGE_TEXT_MAX, schreibAuftrag, textMangel,
  type KorpusEintrag, type LaufQuellen, type OffeneFrage, type Schritt, type Textstelle,
} from "../lib/leser-lauf-utils.js";

const root = path.resolve(import.meta.dirname, "../..");
const lies = <T>(datei: string) => JSON.parse(fs.readFileSync(path.join(root, "client/public", datei), "utf8")) as T;
const stellen = lies<{ chunks: Array<Textstelle & { position: number }> }>("werk-chunks.json").chunks;
const quellen: LaufQuellen = {
  begriffe: NODES,
  kanten: EDGES,
  eintraege: lies<{ entries: KorpusEintrag[] }>("resonanzen-index.json").entries,
  fragen: lies<{ questions: OffeneFrage[] }>("resonanzen-questions.json").questions,
  stellen,
};
const TEXT = "Bei uns auf Station fragt nachts niemand nach Begriffen, aber alle nach Nähe.";

// Zwanzig Läufe: ein einzelner Seed träfe eine Lücke nur mit Glück.
const plaene = Array.from({ length: 20 }, (_, i) => planeLauf(quellen, `2027-01-${i + 1}`));
const alle = plaene.flat();
const nachArt = (art: Schritt["art"]) => alle.filter(s => s.art === art);

describe("Leser-Lauf: jede Anfrage besteht die Prüfung des Servers", () => {
  it("Analysen: Begriffe bekannt, Anker neu", () => {
    const vorhanden = new Set(quellen.eintraege.map(e => e.anchor));
    const quelle = new Map(NODES.map(n => [n.id, n]));
    expect(nachArt("analyse").length).toBeGreaterThan(0);
    for (const s of nachArt("analyse")) {
      const res = resolveClusterNodes(anfrage(s).nodes, quelle, new Map());
      expect(res.ok, s.anker).toBe(true);
      expect(vorhanden.has(s.anker), s.anker).toBe(false);
      expect(prepareCorpusAnchor("analyse", s.anker)?.anchor).toBe(s.anker);
    }
  });

  it("Pfade: drei bis fünf Stationen entlang echter Kanten", () => {
    const kanten = new Set(EDGES.flatMap(e => [`${e.source}|${e.target}`, `${e.target}|${e.source}`]));
    expect(nachArt("pfad").length).toBeGreaterThan(0);
    for (const s of nachArt("pfad")) {
      const b = anfrage(s) as { shortest: string[]; surprising?: string[]; from: string; to: string };
      for (const p of [b.shortest, ...(b.surprising ? [b.surprising] : [])]) {
        expect(p.length).toBeGreaterThanOrEqual(3);
        expect(p.length).toBeLessThanOrEqual(5);
        expect([p[0], p[p.length - 1]]).toEqual([b.from, b.to]);
        p.slice(1).forEach((id, i) => expect(kanten.has(`${p[i]}|${id}`)).toBe(true));
      }
    }
  });

  it("Dialoge: der Server legt sie unter genau dem geplanten Anker ab", () => {
    expect(nachArt("dialog").length).toBeGreaterThan(0);
    for (const s of nachArt("dialog")) {
      const b = anfrage(s, TEXT);
      expect("error" in prepareWeiterdenken(b)).toBe(false);
      expect(resolveDialogAnchor(b.focus, b.focusedNodeIds, "weiterdenken")?.anchor).toBe(s.anker);
    }
  });

  it("Kapitel, Passage, Graph-Chat und Enkidu werden angenommen", () => {
    const kapitel = chaptersFromEbook(fs.readFileSync(path.join(root, "client/public/ebook_content.md"), "utf8"));
    for (const s of nachArt("kapitel")) expect(kapitel.has(String(anfrage(s, TEXT).chapterId)), s.anker).toBe(true);
    for (const s of nachArt("passage")) {
      const b = anfrage(s, TEXT) as { chunkId: string; selectedText: string };
      const chunk = stellen.find(c => c.id === b.chunkId);
      const ganz = joinChunks(stellen.filter(c => c.chapter === chunk?.chapter).sort((x, y) => x.position - y.position).map(c => c.text));
      expect(selectionInSource(b.selectedText, [ganz]), s.anker).toBe(true);
      expect(prepareCorpusAnchor("passage", s.anker)?.anchor).toBe(s.anker);
    }
    for (const s of nachArt("graph-chat")) expect("error" in prepareGraphChat(anfrage(s, TEXT))).toBe(false);
    for (const s of nachArt("enkidu")) {
      expect("error" in prepareConversation({ messages: anfrage(s, TEXT).messages, userRoles: ["user"], assistantRoles: ["assistant"] })).toBe(false);
    }
    for (const plan of plaene) for (const art of ["kapitel", "passage", "enkidu"] as const) expect(plan.filter(s => s.art === art)).toHaveLength(1);
  });

  it("schickt keinen Schritt ohne Lesertext ab", () => {
    expect(() => anfrage(nachArt("enkidu")[0])).toThrow(/Lesertext fehlt/);
  });
});

describe("Leser-Lauf: Auswahl", () => {
  const begriffe = ["a", "b", "c", "d", "e", "f"].map(id => ({ id, fullLabel: id.toUpperCase(), description: "" }));
  const leer: LaufQuellen = { begriffe, kanten: [], eintraege: [], fragen: [], stellen: [] };

  it("ist für denselben Lauf gleich und für einen anderen verschieden", () => {
    expect(planeLauf(quellen, "x")).toEqual(planeLauf(quellen, "x"));
    expect(planeLauf(quellen, "x")).not.toEqual(planeLauf(quellen, "y"));
  });

  it("beginnt mit dem Begriff, der am seltensten vorkommt", () => {
    const eintraege = ["a", "b", "c", "d", "e"].map(id => ({ endpoint: "analyse", anchor: `analyse:${id}`, nodeIds: [id] }));
    expect(planeLauf({ ...leer, eintraege }, "s")[0].anker.split(":")[1].split("+")).toContain("f");
  });

  it("nimmt echte offene Fragen zuerst und lässt Serien aus", () => {
    const frage = (anchor: string, extra: Partial<OffeneFrage> = {}): OffeneFrage => ({ question: `${anchor}?`, anchor, answered: false, ts: "2026-01-01", ...extra });
    const serie = Array.from({ length: 3 }, () => ({ endpoint: "dialog", anchor: "dialog:c+d", nodeIds: ["c", "d"] }));
    const plan = planeLauf({
      ...leer, eintraege: serie,
      fragen: [
        frage("analyse:a+b", { followUp: true }), frage("analyse:e+f"), frage("dialog:c+d"),
        frage("analyse:a+c", { answered: true }), frage("enkidu"), frage("chapter:band1-kap1"), frage("path-analyse:e+f"),
      ],
    }, "s").filter(s => s.art === "dialog");
    expect(plan.map(s => s.anker)).toEqual(["dialog:e+f", "dialog:a+b"]);
  });

  it("gibt einer offenen Frage den Text mit, auf den sie sich bezieht", () => {
    const quelle = { id: "Q1", endpoint: "path-analyse", anchor: "path-analyse:a+b", prompt: "Pfad-Vergleich: A vs. B", response: "Zwei Routen." };
    const [s] = planeLauf({
      ...leer, eintraege: [quelle],
      fragen: [{ sourceId: "Q1", question: "Welche der beiden Routen?", anchor: "path-analyse:a+b", answered: false }],
    }, "s").filter(x => x.art === "dialog");
    expect(s.stoff).toContain("Zwei Routen.");
    const bereit = prepareWeiterdenken(anfrage(s, TEXT));
    expect("error" in bereit ? [] : bereit.thread.map(t => t.text)).toEqual(["Pfad-Vergleich: A vs. B", "Zwei Routen."]);
  });

  it("der zweite Weg meidet die Zwischenstationen des ersten", () => {
    const k = (s: string) => s.split(" ").map(p => ({ source: p[0], target: p[1] }));
    expect(pfadPaar(k("ab bz ac cd dz"), "a", "z")).toEqual({ shortest: ["a", "b", "z"], surprising: ["a", "c", "d", "z"] });
    expect(pfadPaar(k("ab bz"), "a", "z")).toEqual({ shortest: ["a", "b", "z"] });
    expect(pfadPaar(k("az"), "a", "z")).toBeNull();
  });

  it("schneidet eine Stelle nur an Satzenden", () => {
    expect(ersteSaetze("Eins ist kurz. Zwei auch! Drei ist deutlich länger.", 30)).toBe("Eins ist kurz. Zwei auch!");
  });

  it("verliert kein Zeichen zwischen zwei Sätzen", () => {
    // Der Fall aus Teil V: Satzende in der Klammer, der Punkt danach.
    const text = "Von der Wahrheitsfrage („Was ist wahr?“) zur Antwortfrage („Was antwortet?“). Diese Verschiebung trägt. Mehr in Abschnitt 3.3: Responsivität.";
    expect(ersteSaetze(text, 110)).toBe("Von der Wahrheitsfrage („Was ist wahr?“) zur Antwortfrage („Was antwortet?“). Diese Verschiebung trägt.");
    // „3." mitten in „3.3" ist kein Satzende.
    expect(ersteSaetze(text, 130)).toBe(ersteSaetze(text, 110));
  });

  it("markiert an jeder Stelle des Werks einen wörtlichen Anfang", () => {
    // Zwanzig Pläne treffen eine Lücke nur mit Glück, also jede Stelle prüfen.
    const abweichend = stellen.filter(s => !s.text.trim().startsWith(ersteSaetze(s.text, 480))).map(s => s.id.slice(0, 8));
    expect(abweichend).toEqual([]);
    expect(stellen.filter(s => ersteSaetze(s.text, 480).length >= 80).length).toBeGreaterThan(stellen.length / 2);
  });
});

describe("Leser-Lauf: Lesertexte", () => {
  const s = (id: string, art: Schritt["art"]): Schritt => ({ id, art, route: "", anker: "", body: {}, rolle: "Rolle", stoff: "Stoff" });

  it("nimmt Brauchbares an und nennt für den Rest den Grund", () => {
    const antwort = "```json\n" + JSON.stringify([
      { id: "s1", text: TEXT }, { id: "s2", text: TEXT }, { id: "s3", text: `${"x".repeat(PASSAGE_TEXT_MAX)}?` },
    ]) + "\n```";
    const { texte, maengel } = leseTexte(antwort, [s("s1", "dialog"), s("s2", "enkidu"), s("s3", "passage"), s("s4", "kapitel")]);
    expect(Array.from(texte.keys())).toEqual(["s1"]);
    expect(maengel.get("s2")).toContain("Fragezeichen");
    expect(maengel.get("s3")).toContain("zu lang");
    expect(maengel.get("s4")).toContain("fehlt");
  });

  it("übersteht eine Antwort ohne JSON", () => {
    expect(leseTexte("Gern, hier sind die Fragen.", [s("s1", "enkidu")]).maengel.size).toBe(1);
  });

  it("sagt dem Modell, was der Prüfer verlangt, auch beim zweiten Versuch", () => {
    const auftrag = schreibAuftrag([s("s1", "passage")], ["Alte Frage?"], new Map([["s1", "zu lang"]]));
    expect(auftrag).toContain(`Höchstens ${PASSAGE_TEXT_MAX} Zeichen`);
    expect(auftrag).toContain("abgelehnt: zu lang");
    expect(auftrag).toContain("Alte Frage?");
    expect(textMangel("dialog", `Zu Ihrer Frage: ${TEXT}`)).toContain("Zu Ihrer Frage");
  });
});

describe("Leser-Lauf: Workflow", () => {
  it("schickt nur auf main ab, vom Zeitplan oder mit gesetztem Haken", () => {
    const yml = fs.readFileSync(path.join(root, ".github/workflows/leser-lauf.yml"), "utf8");
    expect(yml).toContain("SENDEN: ${{ github.ref == 'refs/heads/main' && (github.event_name == 'schedule' || inputs.senden == true) }}");
    expect(yml.match(/--senden/g)).toHaveLength(1);
  });

  it("startet danach genau einen Rebuild, unter derselben Bedingung wie das Abschicken", () => {
    const text = fs.readFileSync(path.join(root, ".github/workflows/leser-lauf.yml"), "utf8");
    const doc = YAML.parse(text) as {
      permissions: Record<string, string>;
      jobs: Record<string, { if?: string; needs?: string; permissions?: Record<string, string>; steps: Array<{ run?: string; env?: Record<string, string> }> }>;
    };
    const senden = doc.jobs.lauf.steps.map(s => s.env?.SENDEN).find(Boolean)!.replace(/^\$\{\{ | \}\}$/g, "");
    expect(doc.jobs.rebuild.if).toBe(`always() && ${senden}`);
    expect(doc.jobs.rebuild.needs).toBe("lauf");
    expect(doc.jobs.rebuild.permissions).toEqual({ actions: "write" });
    expect(doc.permissions).toEqual({ contents: "read" });
    expect(text.match(/validate-corpus\.yml\/dispatches/g)).toHaveLength(1);
  });

  it("der Frische-Alarm liest den Branch, auf dem die Einträge entstehen", () => {
    const lade = (datei: string) => YAML.parse(fs.readFileSync(path.join(root, ".github/workflows", datei), "utf8"));
    const checkout = lade("corpus-freshness-alert.yml").jobs.alert.steps
      .find((s: { uses?: string }) => s.uses?.startsWith("actions/checkout"));
    expect(checkout.with.ref).toBe(lade("validate-corpus.yml").env.DATA_BRANCH);
  });
});
