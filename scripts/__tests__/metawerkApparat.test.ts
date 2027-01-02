/**
 * Begründungsgang (M1): Zitat, Zyklen, Literaturkennung, Referenzen,
 * Unveränderlichkeit. Der Pilot muss ohne Fehler durchgehen. Die
 * Warnungen zu unbegründeten Prämissen sind E5, kein Defekt.
 */
import fs from "node:fs";
import path from "node:path";
import { stringify } from "yaml";
import { describe, expect, it } from "vitest";
import { geltenderStand } from "../metawerk/apparat/fassungen";
import { changeStatus } from "../metawerk/lib/store";
import { splitFrontmatter } from "../metawerk/lib/spec";
import {
  checkDoi,
  checkIsbn,
  isbn10Valid,
  isbn13Valid,
  isbnCompact,
} from "../metawerk/apparat/kennung";
import {
  derivationEdges,
  findCycle,
  unbegruendetePraemissen,
} from "../metawerk/apparat/graph";
import { zitatInChunk } from "../metawerk/apparat/zitat";
import { STATUS } from "../metawerk/lib/schema";
import {
  compareApparatRevision,
  hashText,
  hashThese,
  renderBefund,
  renderThese,
  type BefundRecord,
  type TheseRecord,
} from "../metawerk/apparat/schema";
import {
  apparatKontextAusRepo,
  validateApparat,
} from "../metawerk/apparat/validate";
import { loadApparat, loadApparatPrinzipien } from "../metawerk/apparat/store";
import { artForFile } from "../metawerk/lib/validate";
import { apparatArtForFile } from "../metawerk/apparat/schema";

const ROOT = path.resolve(__dirname, "../..");
const FIX = path.join(ROOT, "scripts/__tests__/fixtures/metawerk/apparat");
const TS = "2026-12-18T12:00:00.000Z";
const kontext = apparatKontextAusRepo(ROOT);

function regeln(dir: string): string[] {
  return validateApparat({ dir: path.join(FIX, dir), kontext }).map(
    p => `${p.schwere}:${p.regel}`
  );
}

describe("DOI und ISBN, ohne Netz", () => {
  it("nimmt die Handbuch-Beispiele an und weist die Nachbarn ab", () => {
    expect(checkDoi("10.1000/182")).toBeNull();
    expect(checkDoi("https://doi.org/10.1000/182")).toMatch(/nackte Kennung/);
    expect(checkDoi("10.123/abc")).toMatch(/Format/);
    expect(isbnCompact("0-306-40615-2")).toBe("0306406152");
    expect(isbn10Valid("0306406152")).toBe(true);
    expect(isbn10Valid("0306406153")).toBe(false);
    expect(checkIsbn("0-306-40615-2")).toBeNull();
    expect(isbn13Valid("9780306406157")).toBe(true);
    expect(checkIsbn("978-0-306-40615-7")).toBeNull();
    expect(checkIsbn("978-0-306-40615-8")).toMatch(/Prüfziffer/);
    expect(checkIsbn("123")).toMatch(/10 oder 13/);
  });
});

describe("Graphen", () => {
  it("findet einen Kreis und lässt eine Kette stehen", () => {
    expect(
      findCycle([
        ["A", "B"],
        ["B", "C"],
      ])
    ).toBeNull();
    expect(
      findCycle([
        ["A", "B"],
        ["B", "A"],
      ])
    ).toEqual(["A", "B", "A"]);
    expect(findCycle([["A", "A"]])).toEqual(["A", "A"]);
  });
  it("begründet eine Prämisse nur als Grundsatz oder als Folgerung", () => {
    const args = [
      {
        ref: "ARG-a@v1",
        status: "raw",
        praemissen: ["THS-g@v1"],
        folgerung: "THS-f@v1",
      },
      {
        ref: "ARG-b@v1",
        status: "raw",
        praemissen: ["THS-f@v1"],
        folgerung: "THS-h@v1",
      },
    ];
    const thesen = new Map([
      ["THS-g@v1", { ref: "THS-g@v1", art: "grundsatz", status: "raw" }],
      ["THS-f@v1", { ref: "THS-f@v1", art: "folgerung", status: "raw" }],
      ["THS-h@v1", { ref: "THS-h@v1", art: "folgerung", status: "raw" }],
    ]);
    expect(unbegruendetePraemissen(args, thesen)).toEqual([]);
    expect(findCycle(derivationEdges(args))).toBeNull();
  });
  it("lässt verworfene Argumente aus dem Kreis", () => {
    const edges = derivationEdges([
      {
        ref: "ARG-a@v1",
        status: "verworfen",
        praemissen: ["A"],
        folgerung: "B",
      },
      {
        ref: "ARG-b@v1",
        status: "verworfen",
        praemissen: ["B"],
        folgerung: "A",
      },
    ]);
    expect(findCycle(edges)).toBeNull();
  });
});

describe("Fehler-Fixtures", () => {
  it("erkennt ein Zitat, das nicht im Chunk steht", () => {
    const r = regeln("zitat-erfunden");
    expect(r).toContain("fehler:zitat-treue");
    expect(new Set(r)).toEqual(new Set(["fehler:zitat-treue"]));
  });
  it("erkennt einen Zirkelschluss im Ableitungsgraphen", () => {
    expect(new Set(regeln("zirkelschluss"))).toEqual(
      new Set(["fehler:zirkelschluss"])
    );
  });
  it("erkennt eine Zirkeldefinition", () => {
    expect(new Set(regeln("zirkeldefinition"))).toEqual(
      new Set(["fehler:zirkeldefinition"])
    );
  });
  it("warnt bei einer unbegründeten Prämisse und macht daraus keinen Fehler", () => {
    const r = regeln("unbegruendete-praemisse");
    expect(r).toEqual(["warnung:unbegruendete-praemisse"]);
  });
  it("erkennt ungültige und ungeprüfte Literaturkennungen", () => {
    const probs = validateApparat({
      dir: path.join(FIX, "literatur-kennung"),
      kontext,
    });
    const von = (id: string) =>
      probs
        .filter(p => p.id === id)
        .map(p => p.regel)
        .sort();
    expect(von("QLL-doi-falsch")).toEqual(["doi"]);
    expect(von("QLL-isbn-falsch")).toEqual(["isbn"]);
    expect(von("QLL-ohne-kennung").sort()).toEqual(
      ["literatur-kennung", "literatur-kennung", "literatur-stelle"].sort()
    );
    expect(von("QLL-stelle-offen")).toEqual(["literatur-stelle"]);
    expect(probs.some(p => p.schwere === "warnung")).toBe(false);
  });
  it("erkennt gebrochene Referenzen und Schemafehler, darunter einen Beweis-Anspruch", () => {
    const probs = validateApparat({
      dir: path.join(FIX, "referenz-schema"),
      kontext,
    });
    const reg = new Set(probs.map(p => p.regel));
    expect(reg.has("referenz")).toBe(true);
    expect(reg.has("schema")).toBe(true);
    expect(probs.some(p => /gibt-es-nicht/.test(p.detail))).toBe(true);
    expect(probs.some(p => /Satz leer/.test(p.detail))).toBe(true);
    expect(probs.some(p => /nie bewiesen wahr/.test(p.detail))).toBe(true);
    expect(
      probs.some(p => p.id === "EIN-ins-leere" && p.regel === "referenz")
    ).toBe(true);
    expect(
      probs.some(p => p.id === "ERW-ins-leere" && p.regel === "referenz")
    ).toBe(true);
    expect(
      probs.some(p => p.id === "OPP-ins-leere" && p.regel === "referenz")
    ).toBe(true);
    expect(probs.filter(p => p.schwere === "fehler").length).toBe(probs.length);
  });
});

describe("Pilot: Spannung 2, Teil V 1.3", () => {
  const probs = validateApparat({ kontext });
  const bestand = loadApparat();

  it("hat keine Fehler", () => {
    expect(
      probs
        .filter(p => p.schwere === "fehler")
        .map(p => `${p.id} ${p.regel}: ${p.detail}`)
    ).toEqual([]);
  });
  // Hier stand eine Liste von fünf Warnungen und fünf Thesen-IDs — der Stand des
  // Pilot-Arguments vom 18.12.2026. Mit dem ersten weiteren Argument war sie falsch
  // (9 statt 5), obwohl nichts kaputt war. Geprüft wird jetzt die REGEL: eine Prämisse
  // ohne Grundsatz-Rang und ohne tragendes Argument wird gewarnt, eine getragene nicht.
  it("warnt bei jeder Prämisse, die weder Grundsatz noch Folgerung eines Arguments ist", () => {
    // Nur Fehler sperren. Eine andere Warnung ist ein Hinweis an den Leser: hier
    // stand „keine außer dieser“, und der erste Hinweis `modalitaet` an einem
    // Entwurf machte dessen CI rot (#290).
    expect(probs.filter(p => p.schwere === "fehler")).toEqual([]);

    // Der geltende Stand: ein Grundsatz `@v2` löst die Prämisse `@v1` ab.
    const stand = geltenderStand(bestand.dateien.map(d => d.rec));
    // Ein verworfenes Argument ohne Nachfassung bleibt in `stand` stehen, begründet
    // aber nichts und wird nicht gewarnt (`unbegruendetePraemissen`).
    const argumente = stand.flatMap(r =>
      r.kind === "argument" && r.status !== "verworfen" ? [r] : []
    );
    const grundsaetze = new Set(
      stand.flatMap(r => (r.kind === "these" && r.art === "grundsatz" ? [`${r.id}@v${r.version}`] : []))
    );
    const folgerungen = new Set(argumente.flatMap(a => (a.folgerung ? [a.folgerung] : [])));
    const erwartet = new Set(
      argumente.flatMap(a => a.praemissen.filter(ref => !grundsaetze.has(ref) && !folgerungen.has(ref)))
    );

    const gewarnt = new Set(
      [...erwartet, ...folgerungen, ...grundsaetze].filter(ref =>
        probs.some(p => p.detail.includes(ref))
      )
    );
    expect(gewarnt).toEqual(erwartet);
    // Der Kern: was ein anderes Argument trägt, wird NICHT gewarnt.
    for (const ref of folgerungen) {
      if (!erwartet.has(ref)) expect(probs.some(p => p.detail.includes(ref))).toBe(false);
    }
    // Nicht `erwartet.size > 0`: null unbegründete Prämissen sind das Ziel.
    expect(argumente.length, "ohne Argument prüfte der Test nichts").toBeGreaterThan(0);
  });
  // Hier stand bis zum 25.12.2026 `status === "raw"` und `model === "keines"`
  // über JEDE Apparat-Datei — und `loadApparat()` lädt den ganzen Apparat, nicht
  // nur den Piloten. Beides war ein Moment, keine Regel, und beides sperrte
  // genau die nächsten Schritte:
  //   · `status`: eine einzige menschliche Prüfung macht den Test rot
  //     (nachgestellt: `pnpm metawerk apparat review … --status geprueft` →
  //     „expected 'geprueft' to be 'raw'"). Der Status SOLL sich ändern.
  //   · `model`: ein maschinell erzeugtes Objekt nennt sein Modell — so sagt es
  //     `lauf.ts` („nennt das Modell") und CLAUDE.md über das Laufprotokoll.
  //     Am 25.12. brach daran der erste echte Apparat-Lauf (PR #227).
  // Geblieben ist, was wirklich gilt: `vorlaeufig` (vom Validator als Regel
  // `nie-vollendet` erzwungen), die Wörtlichkeit der Werkzitate, und dass
  // Herkunft und Modell zusammenpassen.
  it("trägt nur wörtliche Zitate, bleibt vorläufig, Herkunft und Modell passen zusammen", () => {
    for (const d of bestand.dateien) {
      expect(STATUS, `Status von ${d.rec.id}`).toContain(d.rec.status);
      expect(d.rec.vorlaeufig).toBe(true);
      // Nur diese eine Richtung gilt: was von Hand kommt, nennt kein Modell.
      // Die Umkehrung NICHT — `ARG-vierfache-abgrenzung-rosa` trägt
      // `herkunft: meta-rekonstruktion` und `model: keines`, weil der Pilot
      // vom 18.12.2026 von Hand rekonstruiert wurde. Eine Herkunft sagt also
      // nicht, dass ein Modell im Spiel war; das wäre hier erfunden.
      if ("model" in d.rec && (d.rec.herkunft === "werk-zitat" || d.rec.herkunft === "human-redaktion")) {
        // Setzt ein Mensch den Satz eines Modells als Grundsatz, bleibt das
        // Modell genannt: der Wortlaut stammt von ihm. Dann aber nur das der
        // Vorfassung, kein neues. Ein Werkzitat nennt nie ein Modell, auch wenn
        // es den Satz eines Modells ablöst: sein Wortlaut stammt aus dem Werk.
        const vorfassung =
          d.rec.kind === "these" && d.rec.herkunft === "human-redaktion" && d.rec.vorgaenger
            ? bestand.dateien.find(
                v => v.rec.kind === "these" && `${v.rec.id}@v${v.rec.version}` === (d.rec as TheseRecord).vorgaenger
              )?.rec
            : undefined;
        const erlaubt = vorfassung?.model ?? "keines";
        expect(d.rec.model, `${d.rec.id} kommt von Hand`).toBe(erlaubt);
      }
    }
    const arg = bestand.dateien.find(d => d.rec.kind === "argument");
    expect(
      arg &&
        arg.rec.kind === "argument" &&
        arg.rec.formalisierung?.lesart_bestaetigt_von
    ).toBeNull();
    for (const d of bestand.dateien) {
      if (d.rec.kind !== "these" || d.rec.herkunft !== "werk-zitat") continue;
      const id = d.rec.werk_anker?.slice("werk:".length) ?? "";
      const text = kontext.werkTexte.get(id) ?? "";
      expect(zitatInChunk(d.rec.zitat, text), d.rec.id).toBe(true);
      expect(d.rec.satz).toBe(d.rec.zitat);
    }
  });
});

describe("Unveränderlichkeit des Apparats", () => {
  const satz = "Ein Satz für die Revision.";
  const rec: TheseRecord = {
    kind: "these",
    id: "THS-revision",
    slug: "revision",
    version: 1,
    vorgaenger: null,
    vorlaeufig: true,
    ts: TS,
    herkunft: "human-redaktion",
    model: "keines",
    status: "raw",
    art: "these",
    spannungen: ["epistemologische-wendung-rosa"],
    anker: ["begriff:resonanz"],
    apparatprinzipien_version: 1,
    content_hash: hashThese(satz, ""),
    audit_trail: [
      {
        event: "created",
        ts: TS,
        actor: "apparat-pilot",
        content_hash: hashThese(satz, ""),
      },
    ],
    satz,
    zitat: "",
  };
  const md = renderThese(rec);

  it("lässt einen Statuswechsel zu und einen umgeschriebenen Satz nicht", () => {
    const next = changeStatus(md, "geprueft", "Markus Oehring", "gelesen", TS);
    expect(compareApparatRevision("these", md, next)).toEqual([]);
    expect(
      compareApparatRevision("these", md, md.replace(satz, "Ein anderer Satz."))
    ).not.toEqual([]);
  });
  it("lässt einen Anker nur mit korrektur-Event nachziehen", () => {
    const ohne = md.replace("begriff:resonanz", "begriff:vernunft");
    expect(compareApparatRevision("these", md, ohne).join(" ")).toMatch(
      /anker/
    );
    const { fm, body } = splitFrontmatter(md);
    const trail = [
      ...(fm.audit_trail as object[]),
      {
        event: "korrektur",
        ts: TS,
        actor: "apparat-pilot",
        content_hash: fm.content_hash,
        notiz: "Anker nachgezogen",
      },
    ];
    const neu = `---\n${stringify({ ...fm, anker: ["begriff:vernunft"], audit_trail: trail }, { lineWidth: 0 }).trimEnd()}\n---\n${body}`;
    expect(compareApparatRevision("these", md, neu)).toEqual([]);
  });
  it("gibt einen Befund auch per Korrektur nicht zum Umschreiben frei", () => {
    const b: BefundRecord = {
      kind: "befund",
      id: "PRF-rev",
      pruefart: "schema",
      ergebnis: "offen",
      werkzeug: "metawerk-apparat",
      werkzeug_version: "1",
      eingabe_hash: "0123456789abcdef",
      reproduzierbar: true,
      ziel: "ARG-x@v1",
      vorlaeufig: true,
      ts: TS,
      herkunft: "meta-rekonstruktion",
      model: "keines",
      status: "raw",
      apparatprinzipien_version: 1,
      content_hash: hashText("x"),
      audit_trail: [
        {
          event: "created",
          ts: TS,
          actor: "apparat-pilot",
          content_hash: hashText("x"),
        },
      ],
    };
    const json = renderBefund(b);
    const anders =
      JSON.stringify(
        { ...JSON.parse(json), ergebnis: "nicht-gueltig" },
        null,
        2
      ) + "\n";
    expect(compareApparatRevision("befund", json, anders).join(" ")).toMatch(
      /Befund wurde verändert/
    );
  });
});

describe("Schichtgrenze", () => {
  it("lässt die Formprinzipien unangetastet und versioniert die Apparatprinzipien daneben", () => {
    const formen = fs.readFileSync(
      path.join(ROOT, "prompts/metawerk/formprinzipien.md"),
      "utf8"
    );
    expect(formen).not.toContain("Begründungsgang");
    expect(formen).not.toContain("apparatprinzipien");
    const p = loadApparatPrinzipien(ROOT);
    expect(p.version).toBe(1);
    expect(p.text).toContain("gültig relativ zu Prämissen");
    expect(p.text).toContain("lesart_bestaetigt_von");
    expect(p.text).toContain("Zwei Schichten");
  });
  it("ordnet jede Datei unter content/metawerk einer Schicht zu", () => {
    const root = path.join(ROOT, "content/metawerk");
    const dateien: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else dateien.push(p);
      }
    };
    walk(root);
    const offen: string[] = [];
    for (const file of dateien) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      if (rel.endsWith("/README.md")) continue;
      if (!artForFile(rel) && !apparatArtForFile(rel)) offen.push(rel);
    }
    expect(offen).toEqual([]);
  });
});
