/**
 * concept-ripeness-utils.ts — Reifegrade werdender Verbindungen
 * (`client/public/concept-ripeness.json`, Roadmap „Das wachsende Werk",
 * Phase B). Rein, ohne IO.
 *
 * Die Frage, die Phase A nicht beantworten konnte: eine werdende Verbindung
 * steht mit einer Zahl da (zwei Begriffe, N gemeinsame Erkenntnisse) — aber
 * trägt sie, oder sind nur zwei häufige Begriffe zufällig oft im selben Text?
 *
 * Fünf Maße. Vier kommen aus dem Plan (`docs/begriffs-reifung.md` → B),
 * eines ist ersetzt, und das gehört gesagt:
 *
 *   - `evidence`   Zahl der GELEGENHEITEN, bei denen jemand BEIDE Begriffe
 *                  zusammengebracht hat (siehe unten). `entries` nennt daneben
 *                  die alte Zahl: kuratierte Einträge, die beide berühren.
 *   - `degree`     Zahl VERSCHIEDENER weiterer Begriffe, die diese Einträge
 *                  berühren. Der tragende Gedanke des Plans: eine Verbindung,
 *                  die nur zwischen zwei Begriffen pendelt, ist eine
 *                  Formulierung; eine, die in mehrere Richtungen aufgeht, ist
 *                  eine Nachbarschaft.
 *   - `spread`     Gleichmäßigkeit dieser Richtungen (normierte Entropie).
 *                  Schutz gegen die Fälschung: 20 Einträge, davon 18 mit
 *                  demselben dritten Begriff, haben `degree` 3 und `spread`
 *                  nahe 0.
 *   - `endpointSpread` dieselbe Rechnung über die `endpoint`-Felder. Eine
 *                  Verbindung, die nur aus `analyse/path` kommt, ist eine
 *                  Prompt-Schablone, keine Entdeckung.
 *   - `persistence` über wie viele AUFEINANDERFOLGENDE Tagespunkte am Ende
 *                  der Reihe sie durchhält. Das ist das Maß, für das Phase A
 *                  überhaupt gebaut wurde.
 *
 * **Statt `distinctness`: `lift`.** Der Plan nennt als fünftes Maß
 * `1 − maxCosine` — das ist das Maß eines *Begriffs-Kandidaten* und für ein
 * Begriffs-PAAR nicht definiert. Die Frage, die hier dieselbe Rolle spielt,
 * ist: kommt dieses Paar häufiger zusammen vor, als es bei unabhängiger
 * Verteilung zu erwarten wäre? `lift` = beobachtet / erwartet, mit
 * erwartet = n(a)·n(b)/N. Ein `lift` um 1 heißt: zwei häufige Begriffe
 * treffen sich so oft, wie der Zufall es vorsieht.
 *
 * **Gezählt werden Gelegenheiten, nicht Einträge** (seit 26.12.2026,
 * Entscheidung Markus). Drei Regeln, `toOccasions`:
 *
 *   1. Aus einer Pfad-Analyse zählen nur Start und Ziel. Die Begriffe
 *      dazwischen findet `bfsPath`/`dijkstraSurprisingPath` entlang der
 *      vorhandenen Kanten — zählten sie, belegte das Netz sich selbst. Alle
 *      sieben damals „reifen" Verbindungen trugen solche Belege, drei
 *      überwiegend: `dasein ↔ resonanz` galt als belegt, weil der Weg von `dasein` nach
 *      `spannung` an `resonanz` vorbeiführt.
 *   2. Mehrere Einträge zum selben Anker am selben Tag sind eine Gelegenheit.
 *   3. Master-Synthesen zählen nicht: sie fassen Einträge zusammen, statt
 *      selbst jemanden zu haben, der die Begriffe wählt. **Kosten:** bei 18 der
 *      57 kuratierten Master (26.12.2026) ist KEINE Einzelfassung kuratiert —
 *      deren Gelegenheit fällt ganz weg. Für die Reife machte es damals keinen
 *      Unterschied (0 reif, so oder so).
 *
 * `evidence`, `degree`, `spread`, `endpointSpread` und `lift` rechnen darauf.
 * `persistence` NICHT: der Gravitations-Verlauf ist fortgeschrieben und nicht
 * rekonstruierbar, seine alten Punkte zählen Einträge und bleiben so.
 *
 * Alle Schwellen sind GESETZTE Zahlen, keine abgeleiteten. Die Verteilung
 * misst `pnpm verify:concept-gravitation`; was davon eine Schwelle sein soll,
 * ist eine Autoren-Entscheidung.
 *
 * **Gemessen am 12.12.2026, 48 werdende Paare — und ein Befund, der gesagt
 * gehört:** `spread` schneidet NICHTS, was `degree` nicht schon schneidet.
 * Verworfen hat es 12 Paare, alle mit `degree` 1; die 25 Paare über der
 * `degree`-Schwelle liegen bei 0.890–1.000. Der Grund ist strukturell: bei
 * `evidence` 2–8 erscheint jeder Nachbar ein- bis zweimal, die Verteilung ist
 * per Konstruktion fast gleichmäßig. Die Schwelle bleibt als Boden stehen —
 * sie wird beißen, wenn die Evidenzzahlen wachsen —, aber **heute ist sie
 * kein Schutz.** Wer sich auf sie verlässt, verlässt sich auf nichts. Das ist
 * dasselbe Muster wie Fallstrick #19 (`CONCEPT_CAND_DISTINCT_MIN` unter dem
 * Minimum der Verteilung), hier vor der Inbetriebnahme gemessen statt nach
 * einem Jahr unbrauchbarer Vorschläge.
 *
 * Was den Zweck des Plans heute erfüllt, ist `endpointSpread`: 14 der 25
 * Paare über der `degree`-Schwelle haben **genau 0.00** — ihre ganze Evidenz
 * kommt aus einem einzigen Endpoint, also aus einer Prompt-Schablone. Die
 * Daten haben dort eine Lücke (0.00 → 0.81, nichts dazwischen), und die
 * Schwelle 0.5 liegt in dieser Lücke, nicht auf einer runden Zahl am Rand
 * der Verteilung — dieselbe Begründungsform wie `NOUN_SHARE` 0.40.
 */
import { CURATED_STATUSES, type GravitationHistory } from "./concept-gravitation-utils.js";

export interface RipenessEntry {
  status: string;
  endpoint?: string;
  nodeIds?: string[];
  anchor?: string;
  ts?: string;
  is_master?: boolean;
}

/** Eine Gelegenheit: jemand hat diese Begriffe zusammengebracht. */
export interface Occasion {
  endpoint: string;
  nodeIds: string[];
}

/** Die Begriffe hinter dem Doppelpunkt: `path-analyse:echo+erkenntnis`. */
function anchorIds(anchor: string | undefined): string[] {
  if (!anchor || !anchor.includes(":")) return [];
  return anchor.slice(anchor.indexOf(":") + 1).split("+").filter(Boolean);
}

/**
 * Die Begriffe, die ein Mensch gewählt hat. Bei Pfad-Analysen nennt sie der
 * Anker (Start und Ziel); `nodeIds` enthält dort auch die vom Netz gefundenen
 * Zwischenstationen — oder, bei älteren Einträgen, gar nichts.
 */
export function chosenNodeIds(e: RipenessEntry): string[] {
  return e.endpoint === "path-analyse" ? anchorIds(e.anchor) : (e.nodeIds ?? []);
}

/**
 * Kuratierte Einträge → Gelegenheiten (Regeln im Dateikopf). Die Reihenfolge
 * der Begriffe im Anker ist egal. Ein Eintrag ohne Anker oder Zeit lässt sich
 * keiner Gelegenheit zuordnen und bleibt eine eigene.
 */
export function toOccasions(entries: RipenessEntry[]): Occasion[] {
  const groups = new Map<string, { endpoint: string; ids: Set<string> }>();
  entries.forEach((e, i) => {
    if (!CURATED_STATUSES.has(e.status) || e.is_master) return;
    const endpoint = e.endpoint ?? "unbekannt";
    const topic = anchorIds(e.anchor).sort().join("+") || e.anchor;
    const key = topic && e.ts ? `${endpoint}|${topic}|${e.ts.slice(0, 10)}` : `einzeln|${i}`;
    const group = groups.get(key) ?? { endpoint, ids: new Set<string>() };
    for (const id of chosenNodeIds(e)) group.ids.add(id);
    groups.set(key, group);
  });
  return Array.from(groups.values()).map(g => ({ endpoint: g.endpoint, nodeIds: Array.from(g.ids) }));
}

export interface RipenessThresholds {
  /** Mindestzahl verschiedener Richtungen. Aus dem Plan: 3. */
  degreeMin: number;
  /** Boden für die Gleichmäßigkeit der Richtungen (0–1). Siehe die
   *  Messung im Kopf dieser Datei: heute schneidet er nichts, was
   *  `degreeMin` nicht schon schneidet. */
  spreadMin: number;
  /** Boden für die Gleichmäßigkeit der Endpoints (0–1). Die Bedingung, die
   *  den Zweck des Plans heute tatsächlich erfüllt. */
  endpointSpreadMin: number;
  /** Zahl aufeinanderfolgender Tagespunkte am Ende der Reihe. */
  persistenceMin: number;
  /** Mindestzahl tragender Gelegenheiten. */
  evidenceMin: number;
  /** Mindest-Überzufälligkeit (beobachtet/erwartet). */
  liftMin: number;
}

export function ripenessThresholdsFromEnv(env: Record<string, string | undefined>): RipenessThresholds {
  const num = (key: string, fallback: number) => {
    const raw = env[key];
    const n = raw === undefined ? NaN : parseFloat(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    degreeMin: num("RIPENESS_DEGREE_MIN", 3),
    spreadMin: num("RIPENESS_SPREAD_MIN", 0.5),
    endpointSpreadMin: num("RIPENESS_ENDPOINT_SPREAD_MIN", 0.5),
    persistenceMin: num("RIPENESS_PERSISTENCE_MIN", 3),
    evidenceMin: num("RIPENESS_EVIDENCE_MIN", 3),
    liftMin: num("RIPENESS_LIFT_MIN", 1.5),
  };
}

export interface EdgeRipeness {
  a: string;
  b: string;
  /** Gelegenheiten, bei denen beide Begriffe gewählt wurden. */
  evidence: number;
  /** Kuratierte Einträge, die beide berühren — die Zählung bis 26.12.2026,
   *  samt Zwischenstationen, Wiederholungen und Mastern. Nur zur Anzeige. */
  entries: number;
  degree: number;
  spread: number;
  endpointSpread: number;
  persistence: number;
  /** Punkte insgesamt, in denen das Paar steht (nicht notwendig zusammenhängend). */
  runs: number;
  firstSeen: string | null;
  lastSeen: string | null;
  lift: number;
  /** Die stärksten Richtungen, als Beleg für den Leser. */
  topNeighbours: Array<{ id: string; count: number }>;
  ripe: boolean;
  /** Welche Bedingungen fehlen. Leer genau dann, wenn `ripe`. */
  missing: string[];
}

/** Normierte Entropie (Gleichmäßigkeit) einer Häufigkeitsverteilung: 0 = alles
 *  auf einem Wert, 1 = völlig gleich verteilt. Bei weniger als zwei Werten
 *  gibt es keine Verteilung — dann 0, nicht 1. Das ist eine Festlegung: „eine
 *  Richtung" soll keinen Boden überspringen können. */
export function evenness(counts: number[]): number {
  const positive = counts.filter(n => n > 0);
  if (positive.length < 2) return 0;
  const total = positive.reduce((s, n) => s + n, 0);
  let h = 0;
  for (const n of positive) {
    const p = n / total;
    h -= p * Math.log(p);
  }
  return h / Math.log(positive.length);
}

/** Wie viele Punkte am ENDE der Reihe enthalten den Schlüssel, ohne Lücke?
 *  Eine Verbindung, die vier Tage stand, einen Tag fehlte und heute wieder
 *  da ist, hat `persistence` 1 und `runs` 5 — beide Zahlen stehen im
 *  Artefakt, damit der Unterschied sichtbar bleibt. */
export function trailingPersistence(history: GravitationHistory, key: string): number {
  let n = 0;
  for (let i = history.snapshots.length - 1; i >= 0; i--) {
    if (!(key in history.snapshots[i].emerging)) break;
    n++;
  }
  return n;
}

export interface RipenessResult {
  /** Was `evidence` zählt. Dateien ohne dieses Feld zählten Einträge. */
  counting: "occasions";
  thresholds: RipenessThresholds;
  edges: EdgeRipeness[];
  stats: {
    curated: number;
    /** Gelegenheiten im kuratierten Korpus — Grundgesamtheit von `lift`. */
    occasions: number;
    points: number;
    pairs: number;
    ripe: number;
    maxPersistence: number;
    maxDegree: number;
    /** Verteilungen zur Kalibrierung — Median und Spitzenwert je Maß. */
    medianDegree: number;
    medianSpread: number;
    medianLift: number;
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = values.slice().sort((x, y) => x - y);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Rechnet die Reifegrade. Die Paare kommen aus dem JÜNGSTEN Punkt des
 * Verlaufs — also aus dem, was der Build gerade gemessen hat; `persistence`
 * aus der Reihe. `degree`, `spread` und `lift` aus dem heutigen Korpus, nicht
 * aus der Reihe: der Verlauf speichert bewusst keine Eintrags-IDs, und eine
 * Nachbarschaft von gestern sagt über die Richtung von heute nichts.
 */
export function computeEdgeRipeness(input: {
  history: GravitationHistory;
  entries: RipenessEntry[];
  knownNodeIds: Iterable<string>;
  thresholds: RipenessThresholds;
}): RipenessResult {
  const t = input.thresholds;
  const known = new Set(input.knownNodeIds);
  const curated = input.entries.filter(e => CURATED_STATUSES.has(e.status));
  const occasions = toOccasions(input.entries);
  const newest = input.history.snapshots[input.history.snapshots.length - 1];
  const pairs = newest ? Object.keys(newest.emerging) : [];

  // Einzelhäufigkeit je Begriff — Grundlage des Erwartungswerts für `lift`.
  const single = new Map<string, number>();
  const ids: string[][] = occasions.map(o => o.nodeIds.filter(id => known.has(id)));
  for (const list of ids) for (const id of list) single.set(id, (single.get(id) ?? 0) + 1);
  const N = occasions.length;

  const edges: EdgeRipeness[] = [];
  for (const key of pairs) {
    const [a, b] = key.split("|");
    const carriers: number[] = [];
    for (let i = 0; i < ids.length; i++) {
      if (ids[i].includes(a) && ids[i].includes(b)) carriers.push(i);
    }
    const neighbours = new Map<string, number>();
    const endpoints = new Map<string, number>();
    for (const i of carriers) {
      for (const id of ids[i]) {
        if (id === a || id === b) continue;
        neighbours.set(id, (neighbours.get(id) ?? 0) + 1);
      }
      const ep = occasions[i].endpoint;
      endpoints.set(ep, (endpoints.get(ep) ?? 0) + 1);
    }

    const evidence = carriers.length;
    const entries = curated.filter(e => e.nodeIds?.includes(a) && e.nodeIds.includes(b)).length;
    const degree = neighbours.size;
    const spread = evenness(Array.from(neighbours.values()));
    const endpointSpread = evenness(Array.from(endpoints.values()));
    const persistence = trailingPersistence(input.history, key);
    const runs = input.history.snapshots.filter(s => key in s.emerging).length;
    const dates = input.history.snapshots.filter(s => key in s.emerging).map(s => s.date);
    const expected = N > 0 ? ((single.get(a) ?? 0) * (single.get(b) ?? 0)) / N : 0;
    const lift = expected > 0 ? evidence / expected : 0;

    const missing: string[] = [];
    if (degree < t.degreeMin) missing.push(`degree ${degree} < ${t.degreeMin}`);
    if (spread < t.spreadMin) missing.push(`spread ${spread.toFixed(2)} < ${t.spreadMin}`);
    if (endpointSpread < t.endpointSpreadMin) missing.push(`endpointSpread ${endpointSpread.toFixed(2)} < ${t.endpointSpreadMin}`);
    if (persistence < t.persistenceMin) missing.push(`persistence ${persistence} < ${t.persistenceMin}`);
    if (evidence < t.evidenceMin) missing.push(`evidence ${evidence} < ${t.evidenceMin}`);
    if (lift < t.liftMin) missing.push(`lift ${lift.toFixed(2)} < ${t.liftMin}`);

    edges.push({
      a, b, evidence, entries, degree,
      spread: Number(spread.toFixed(3)),
      endpointSpread: Number(endpointSpread.toFixed(3)),
      persistence, runs,
      firstSeen: dates[0] ?? null,
      lastSeen: dates[dates.length - 1] ?? null,
      lift: Number(lift.toFixed(2)),
      topNeighbours: Array.from(neighbours.entries())
        .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
        .slice(0, 5)
        .map(([id, count]) => ({ id, count })),
      ripe: missing.length === 0,
      missing,
    });
  }

  edges.sort((x, y) =>
    Number(y.ripe) - Number(x.ripe)
    || y.persistence - x.persistence
    || y.degree - x.degree
    || y.evidence - x.evidence
    || `${x.a}|${x.b}`.localeCompare(`${y.a}|${y.b}`));

  return {
    counting: "occasions",
    thresholds: t,
    edges,
    stats: {
      curated: curated.length,
      occasions: N,
      points: input.history.snapshots.length,
      pairs: edges.length,
      ripe: edges.filter(e => e.ripe).length,
      maxPersistence: Math.max(0, ...edges.map(e => e.persistence)),
      maxDegree: Math.max(0, ...edges.map(e => e.degree)),
      medianDegree: median(edges.map(e => e.degree)),
      medianSpread: Number(median(edges.map(e => e.spread)).toFixed(3)),
      medianLift: Number(median(edges.map(e => e.lift)).toFixed(2)),
    },
  };
}

/** Eine Zeile pro reifer Verbindung, für `::notice::` im Rebuild. Das Signal,
 *  nicht die Tat: erhoben wird von Hand (`/api/admin/promote-edge`). */
export function ripeNotices(result: RipenessResult): string[] {
  return result.edges.filter(e => e.ripe).map(e =>
    `${e.a} ↔ ${e.b} ist reif: ${e.evidence} Gelegenheiten, ${e.degree} Richtungen `
    + `(spread ${e.spread}), hält ${e.persistence} Punkte, lift ${e.lift}. `
    + `Erheben ist eine Entscheidung, keine Folge.`);
}
