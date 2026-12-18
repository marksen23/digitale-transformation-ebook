/**
 * begriffe.ts — das Begriffsnetz, aus dem S2 Definitionen vorschlägt.
 *
 * Kanon ist `conceptGraph.ts` (Knoten und Prinzip-Gruppen). Erhobene
 * Knoten aus `concept-nodes.json` lagern sich an. Dieselbe Menge nutzt
 * der Validator, sonst bestünde eine Definition eines erhobenen Begriffs
 * die Extraktion und scheiterte an der Referenz.
 */
import fs from "node:fs";
import path from "node:path";
import { NODES, PRINZIP_GROUPS } from "../../../client/src/data/conceptGraph.js";
import { normWerkText } from "../lib/schema.js";
import { ROOT } from "../lib/store.js";

export interface BegriffEintrag {
  id: string;
  label: string;
  description: string;
}

function labelVon(label: string, fullLabel?: string): string {
  const voll = fullLabel?.trim();
  if (voll) return voll;
  return label.replace(/-?\n/g, "").trim();
}

export function ladeBegriffe(root = ROOT): BegriffEintrag[] {
  const map = new Map<string, BegriffEintrag>();
  for (const n of NODES) {
    map.set(n.id, {
      id: n.id,
      label: labelVon(n.label, n.fullLabel),
      description: n.description,
    });
  }
  for (const g of PRINZIP_GROUPS) {
    if (!map.has(g.id)) {
      map.set(g.id, { id: g.id, label: g.label, description: g.description });
    }
  }
  const datei = path.join(root, "client/public/concept-nodes.json");
  if (fs.existsSync(datei)) {
    const raw = JSON.parse(fs.readFileSync(datei, "utf8")) as {
      nodes?: Array<{ id?: unknown; label?: unknown; fullLabel?: unknown; description?: unknown }>;
    };
    for (const n of raw.nodes ?? []) {
      if (typeof n.id !== "string" || !n.id || map.has(n.id)) continue;
      const label = typeof n.fullLabel === "string" && n.fullLabel.trim()
        ? n.fullLabel
        : typeof n.label === "string"
          ? n.label
          : n.id;
      const description = typeof n.description === "string" ? n.description : "";
      map.set(n.id, { id: n.id, label, description });
    }
  }
  return [...map.values()];
}

/**
 * Zuerst die Begriffe der Spannung, in deren Reihenfolge, dann weitere,
 * deren Bezeichnung im Abschnittstext steht. Kurze Bezeichnungen
 * (unter fünf Zeichen) nur über die Spannungsliste, sonst fängt „Welt“
 * halbe Kapitel. `maxZusatz` begrenzt die zweite Gruppe.
 */
export function waehleBegriffe(
  alle: BegriffEintrag[],
  bevorzugt: string[],
  text: string,
  maxZusatz = 12
): BegriffEintrag[] {
  const nachId = new Map(alle.map(b => [b.id, b]));
  const gewaehlt: BegriffEintrag[] = [];
  const gesehen = new Set<string>();
  for (const id of bevorzugt) {
    const b = nachId.get(id);
    if (!b || gesehen.has(b.id)) continue;
    gesehen.add(b.id);
    gewaehlt.push(b);
  }
  const heuhaufen = ` ${normWerkText(text)} `;
  const extra = alle
    .filter(b => !gesehen.has(b.id))
    .filter(b => {
      const nadel = normWerkText(b.label);
      if (nadel.length < 5) return false;
      return heuhaufen.includes(` ${nadel} `);
    })
    .sort((a, b) => b.label.length - a.label.length || a.id.localeCompare(b.id))
    .slice(0, maxZusatz);
  return [...gewaehlt, ...extra];
}
