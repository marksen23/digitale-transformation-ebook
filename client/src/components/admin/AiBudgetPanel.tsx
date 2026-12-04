/**
 * Admin: Zähler und Warnung der Leser-KI.
 */
import { useEffect, useState } from "react";
import { callAdminGet } from "@/lib/adminAuth";
import { MONO, SERIF, type Palette } from "@/lib/theme";
import SectionLabel from "@/components/SectionLabel";

interface Snapshot {
  day: string;
  killed: boolean;
  requests: number;
  tokens: number;
  requestBudget: number | null;
  tokenBudget: number | null;
  warning: string | null;
  endpoints: Array<{ endpoint: string; requests: number; tokens: number }>;
}

export default function AiBudgetPanel({ C }: { C: Palette }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    callAdminGet<Snapshot>("ai-budget").then(result => {
      if (result.ok && result.data) setSnap(result.data);
      else setError(result.error ?? "Kontingent nicht lesbar");
    });
  }, []);

  const quota = (used: number, budget: number | null) => budget === null ? `${used} / offen` : `${used} / ${budget}`;

  return (
    <section style={{ marginTop: "1.6rem" }}>
      <SectionLabel c={C}>KI-Kontingent</SectionLabel>
      {error && <p style={{ fontFamily: SERIF, color: "#b91c1c" }}>{error}</p>}
      {snap?.warning && (
        <p style={{ fontFamily: SERIF, color: snap.killed || snap.warning.includes("erreicht") || snap.warning.includes("ausgeschöpft") ? "#b45309" : C.textDim }}>
          {snap.warning}
        </p>
      )}
      {snap && (
        <>
          <p style={{ fontFamily: SERIF, color: C.textDim }}>
            {snap.day} · Anfragen {quota(snap.requests, snap.requestBudget)} · Tokens {quota(snap.tokens, snap.tokenBudget)}
          </p>
          <div style={{ display: "grid", gap: "0.25rem" }}>
            {snap.endpoints.map(item => (
              <div key={item.endpoint} style={{ fontFamily: MONO, fontSize: "0.62rem", color: C.muted }}>
                {item.endpoint} · {item.requests} Anfragen · {item.tokens} Tokens
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
