/**
 * Formular und Gate rechnen mit demselben Default.
 *
 * `CONFIG_FIELDS` speist das Admin-Formular, `resolveAutoCurateConfig` den
 * Schutzwall. Bis zum 26.12.2026 stand jeder Default an BEIDEN Stellen — einmal
 * im Feld, einmal als Literal im `numOverride`-Aufruf. Wer nur eine änderte,
 * bekam ein Formular, das 3 anzeigt, und ein Gate, das mit 4 rechnet: der
 * Bruch aus CLAUDE.md #25, zwei Schreibweisen an zwei Orten.
 *
 * Seitdem zieht `numOverride` den Default aus `CONFIG_FIELDS`. Dieser Test hält
 * das zusammen, ohne eine Zahl festzuschreiben — er vergleicht, was beide
 * Seiten sagen (die Tagesform einer Schwelle ist eine Autoren-Entscheidung,
 * ihre Einheitlichkeit nicht).
 *
 * Der Test rechnet OHNE gespeicherten Override. `getConfigOverrides` holt
 * `content/admin-config.json` über das Netz vom Live-Branch; bis zum
 * 01.01.2027 tat es das auch hier. Solange die Datei nicht existierte, fiel
 * das nicht auf. Mit dem Sync #321 kam sie mit `AUTO_PROMOTE_EDGE_MAX: 1` nach
 * main, und zwei Tests wurden rot, an jedem PR, ohne dass sich Code geändert
 * hätte: sie maßen die Tagesform einer Autoren-Entscheidung statt der
 * Default-Auflösung. Seitdem steht `fetch` hier auf einer Attrappe; dass ein
 * gespeicherter Wert Vorrang hat, prüft ein eigener Test am Ende.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONFIG_FIELDS,
  resolveAutoCurateConfig,
  resolveAutoPromoteConfig,
  resolveConceptNewConfig,
} from "../lib/adminConfig";

/** Env-Overrides dieser Keys stören die Messung des Defaults. */
const KEYS = CONFIG_FIELDS.filter(f => f.type === "number").map(f => f.key);

/** Antwort des Live-Branch auf die Frage nach `content/admin-config.json`. */
function stelleOverrides(values: Record<string, number | string> | null): void {
  vi.stubGlobal("fetch", vi.fn(async () =>
    values === null
      ? new Response("Not Found", { status: 404 })
      : new Response(JSON.stringify({ v: 1, updatedAt: "2027-01-01T00:00:00.000Z", updatedBy: "test", values }), { status: 200 }),
  ));
}

beforeEach(() => {
  for (const k of KEYS) delete process.env[k];
  stelleOverrides(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("adminConfig · Defaults", () => {
  it("löst jeden numerischen Default auf den Wert aus CONFIG_FIELDS auf", async () => {
    const feld = (key: string) => CONFIG_FIELDS.find(f => f.key === key)!.default;
    const auto = await resolveAutoCurateConfig();
    expect(auto.aiMin).toBe(feld("AUTO_CURATE_AI_MIN"));
    expect(auto.corpusMin).toBe(feld("AUTO_CURATE_CORPUS_MIN"));
    expect(auto.aiReject).toBe(feld("AUTO_CURATE_AI_REJECT"));
    expect(auto.corpusReject).toBe(feld("AUTO_CURATE_CORPUS_REJECT"));
    expect(auto.werkMin).toBe(feld("AUTO_CURATE_WERK_MIN"));
    expect(auto.conceptMin).toBe(feld("AUTO_CURATE_CONCEPT_MIN"));
    expect(auto.conceptReject).toBe(feld("AUTO_CURATE_CONCEPT_REJECT"));

    const neu = await resolveConceptNewConfig();
    expect(neu.distinctMin).toBe(feld("CONCEPT_NEW_DISTINCT_MIN"));
    expect(neu.evidenceSim).toBe(feld("CONCEPT_NEW_EVIDENCE_SIM"));
    expect(neu.evidenceMin).toBe(feld("CONCEPT_NEW_EVIDENCE_MIN"));

    expect((await resolveAutoPromoteConfig()).max).toBe(feld("AUTO_PROMOTE_EDGE_MAX"));
  });

  it("lässt die Env-Variable vor dem Default gelten", async () => {
    process.env.AUTO_CURATE_AI_MIN = "4.5";
    expect((await resolveAutoCurateConfig()).aiMin).toBe(4.5);
  });

  it("lässt den Automaten aus, wenn die Env-Variable keine Zahl ist", async () => {
    process.env.AUTO_PROMOTE_EDGE_MAX = "an";
    expect((await resolveAutoPromoteConfig()).max).toBe(0);
    process.env.AUTO_PROMOTE_EDGE_MAX = "2.9";
    expect((await resolveAutoPromoteConfig()).max).toBe(2);
  });

  it("hält jeden Default in seinen eigenen Grenzen", () => {
    for (const f of CONFIG_FIELDS) {
      if (f.type !== "number" || typeof f.default !== "number") continue;
      if (f.min !== undefined) expect(f.default, `${f.key} unter min`).toBeGreaterThanOrEqual(f.min);
      if (f.max !== undefined) expect(f.default, `${f.key} über max`).toBeLessThanOrEqual(f.max);
    }
  });

  it("lehnt eine Freigabe-Schwelle ab, die unter der Ablehnungs-Schwelle läge", async () => {
    const { aiMin, aiReject, corpusMin, corpusReject } = await resolveAutoCurateConfig();
    expect(aiMin, "aiMin muss über aiReject liegen, sonst überlappen Freigabe und Ablehnung")
      .toBeGreaterThan(aiReject);
    expect(corpusMin).toBeGreaterThan(corpusReject);
  });

  // Zuletzt, weil adminConfig einen einmal geladenen Override eine Minute im
  // Modul-Cache hält: danach rechnete jeder weitere Test dieser Datei mit ihm.
  it("lässt einen gespeicherten Override vor Env und Default gelten", async () => {
    stelleOverrides({ AUTO_PROMOTE_EDGE_MAX: 1 });
    process.env.AUTO_PROMOTE_EDGE_MAX = "3";
    expect((await resolveAutoPromoteConfig()).max).toBe(1);
  });
});
