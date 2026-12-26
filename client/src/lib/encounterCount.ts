/**
 * Zahl der Begegnungen fürs Cover. Kommt aus dem letzten Punkt der Zeitreihe
 * (~25 KB) statt aus dem Korpus-Index (~2,6 MB): eine Zeile auf der
 * Startseite darf nicht den ganzen Korpus laden.
 */
import { useEffect, useState } from "react";
import { fetchCorpus } from "@/lib/corpusFetch";

export function latestEncounterCount(data: unknown): number | null {
  const buckets = (data as { buckets?: unknown } | null)?.buckets;
  if (!Array.isArray(buckets)) return null;
  const total = (buckets[buckets.length - 1] as { totalEntries?: unknown } | undefined)?.totalEntries;
  return typeof total === "number" && total > 0 ? total : null;
}

/** null, solange nichts geladen ist oder der Abruf scheitert — dann keine Zeile. */
export function useEncounterCount(): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    fetchCorpus("/resonanzen-timeline.json")
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (live) setCount(latestEncounterCount(d)); })
      .catch(() => { /* Cover bleibt ohne Zahl vollständig */ });
    return () => { live = false; };
  }, []);
  return count;
}
