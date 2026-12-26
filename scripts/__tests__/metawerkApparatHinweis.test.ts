/**
 * Der Prüfhinweis muss ankommen — und nur dort, wo er hingehört.
 *
 * `metawerk.yml` nennt die Eingabe `hinweis` „Steuert den Fokus". Bis zum
 * 26.12.2026 stimmte das für die Prosa-Dienste und für keinen Apparat-Dienst:
 * `HINWEIS_ARGS` ging nur an `resonanz` und `fortschreibung`, und kein
 * Apparat-Prompt hatte einen Platz dafür. Der Dienst war damit nicht anzielbar
 * — auf einen Satz, den noch kein Argument trägt, konnte niemand zeigen.
 * Dreizehntes Vorkommen des Musters aus CLAUDE.md #14…#26.
 *
 * Die zweite Hälfte ist die wichtigere: Zweitstimme und Kohärenz-Richter
 * bekommen den Hinweis NICHT. Einen Prüfer zu lenken hieße, die Prüfung zu
 * lenken — und dann prüfte sie nur noch, was man ihr gesagt hat.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fuellePrompt, montierePrompt } from "../metawerk/apparat/extraktion";

const ROOT = path.resolve(__dirname, "../..");
const PROMPTS = path.join(ROOT, "prompts/metawerk/apparat");
const lies = (n: string) => fs.readFileSync(path.join(PROMPTS, n), "utf8");

/** Dienste, die ein Mensch lenken darf — sie schlagen vor. */
const LENKBAR = ["thesen-extraktion.md", "begriffe-extraktion.md", "argumente-rekonstruktion.md"];
/** Dienste, die niemand lenken darf — sie prüfen. */
const UNGELENKT = {
  "einwaende-kritik.md": "Zweitstimme: ein Einwand, den man bestellt hat, ist keiner",
  "kohaerenz-richter.md": "Prüfer: ein gelenkter Richter prüft nur noch den Hinweis",
};

function montage(hinweis?: string) {
  return montierePrompt({
    abschnittId: "teil-vi",
    abschnittTitel: "Probe",
    spannung: "probe",
    spannungTitel: "Probe-Spannung",
    chunks: [],
    begriffe: [],
    bestandThesen: [],
    bestandDefinitionen: [],
    bestandArgumente: [],
    prinzipienVersion: 1,
    prinzipienText: "(keine)",
    prompt: { system: "System {{HINWEIS}}", user: "User {{HINWEIS}}" },
    ...(hinweis ? { hinweis } : {}),
  } as Parameters<typeof montierePrompt>[0]);
}

describe("Prüfhinweis im Apparat", () => {
  it("steht in jedem Prompt, den die Verrohrung lenken kann", () => {
    for (const name of LENKBAR) {
      expect(lies(name), `${name} hat keinen Platz für den Hinweis`).toContain("{{HINWEIS}}");
    }
  });

  it("steht in keinem Prompt, der prüft — mit Grund", () => {
    for (const [name, grund] of Object.entries(UNGELENKT)) {
      expect(lies(name), `${name} darf nicht lenkbar sein — ${grund}`).not.toContain("{{HINWEIS}}");
    }
  });

  it("erreicht den Prompt, wenn einer gesetzt ist", () => {
    const m = montage("Bitte die These über Echo und Quantifizierung tragen.");
    expect(m.system).toContain("Echo und Quantifizierung");
    expect(m.user).toContain("Echo und Quantifizierung");
    expect(m.offen).toEqual([]);
  });

  it("sagt (keiner), wenn keiner gesetzt ist — nie einen leeren Platzhalter", () => {
    const m = montage();
    expect(m.system).toContain("(keiner)");
    expect(m.system).not.toContain("{{HINWEIS}}");
  });

  it("meldet einen Platzhalter, den niemand füllt (die Montage schweigt nicht)", () => {
    const { text, offen } = fuellePrompt("A {{GIBT_ES_NICHT}}", {});
    expect(text).toContain("{{GIBT_ES_NICHT}}");
    expect(offen).toEqual(["GIBT_ES_NICHT"]);
  });

  it("reicht den Hinweis im Workflow an die Extraktions-Dienste, nicht an die Zweitstimme", () => {
    const yml = fs.readFileSync(path.join(ROOT, ".github/workflows/metawerk.yml"), "utf8");
    const extraktion = /SUB=argumente[\s\S]*?pnpm metawerk "\$\{ARGS\[@\]\}"([^\n]*)/.exec(yml);
    expect(extraktion?.[1], "Extraktion bekommt HINWEIS_ARGS nicht").toContain("HINWEIS_ARGS");
    const zweitstimme = /ARGS=\(apparat einwaende[\s\S]*?pnpm metawerk "\$\{ARGS\[@\]\}"([^\n]*)/.exec(yml);
    expect(zweitstimme?.[1] ?? "", "Zweitstimme darf nicht gelenkt werden").not.toContain("HINWEIS_ARGS");
  });
});
