/**
 * AdminSettingsPage (/admin/settings) — Kuratierungs-Schwellenwerte +
 * KI-Backend-Wahl, bisher nur über Env-Vars (Render-Redeploy nötig)
 * änderbar. Liest/schreibt server/lib/adminConfig.ts über
 * GET/POST /api/admin/config. Desktop-only (siehe AdminLayout.tsx) —
 * Schwellenwert-Tuning ist kein glanceable mobiler Anwendungsfall.
 *
 * Eine Änderung ist erst gespeichert, wenn der Server sie hat. Am 31.12.2026
 * stand ein Wert dreimal „auf 1" im Feld und kam nie im Repo an: der Knopf
 * saß unter der letzten Gruppe, das Feld sagte nichts, Enter tat nichts.
 * Seitdem: die Zeile nennt den ungespeicherten Stand, die Leiste mit dem
 * Knopf bleibt am unteren Fensterrand stehen, Enter speichert, und wer die
 * Seite mit offenen Änderungen verlässt, wird gefragt.
 */
import { SEMANTIC } from "@/lib/theme";
import { useEffect, useState } from "react";
import { Section, useAdminTheme, MONO, SERIF } from "./adminShared";
import { callAdminAction, callAdminGet } from "@/lib/adminAuth";
import { recordAction } from "@/lib/adminActionLog";

interface ConfigField {
  key: string;
  label: string;
  group: string;
  type: "number" | "enum";
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  value: number | string;
  source: "override" | "default";
  envDefault: number | string;
}
interface ConfigResponse { ok: boolean; fields: ConfigField[]; updatedAt: string | null }

/** Felder, deren Eingabe vom Stand des Servers abweicht. */
function dirtyKeysOf(fields: ConfigField[], edits: Record<string, string>): string[] {
  return Object.keys(edits).filter(k => {
    const f = fields.find(x => x.key === k);
    return f !== undefined && edits[k] !== String(f.value);
  });
}

export default function AdminSettingsPage() {
  const C = useAdminTheme();
  const [fields, setFields] = useState<ConfigField[] | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ ok: boolean; text: string } | null>(null);

  function load() {
    setError(null);
    callAdminGet<ConfigResponse>("config").then(res => {
      if (!res.ok || !res.data) { setError(res.error ?? "Konfiguration nicht ladbar"); return; }
      setFields(res.data.fields);
      setUpdatedAt(res.data.updatedAt);
      setEdits({});
    });
  }
  useEffect(load, []);

  const dirtyKeys = fields ? dirtyKeysOf(fields, edits) : [];
  const hasDirty = dirtyKeys.length > 0;
  // Der Browser fragt nach, bevor ungespeicherte Werte mit dem Tab verschwinden.
  useEffect(() => {
    if (!hasDirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasDirty]);

  if (error) {
    return <p style={{ fontStyle: "italic", color: SEMANTIC.warnung }}>{error}</p>;
  }
  if (!fields) {
    return <p style={{ fontStyle: "italic", color: C.textDim }}>lädt …</p>;
  }

  const groups = Array.from(new Set(fields.map(f => f.group)));

  async function handleSave() {
    const patch: Record<string, number | string> = {};
    for (const key of dirtyKeys) {
      const f = fields!.find(x => x.key === key)!;
      patch[key] = f.type === "number" ? parseFloat(edits[key]) : edits[key];
    }
    if (Object.keys(patch).length === 0) return;
    setSaving(true);
    setSaved(null);
    const r = await callAdminAction<{ updatedKeys: string[] }>("config", { values: patch });
    recordAction({
      type: "config-update", targetCount: Object.keys(patch).length, ok: r.ok,
      reason: r.ok ? undefined : r.error,
      payload: patch,
    });
    setSaving(false);
    if (r.ok) {
      setSaved({ ok: true, text: `${Object.keys(patch).length} Einstellung(en) gespeichert.` });
      load();
    } else {
      // Die Eingaben bleiben stehen: was nicht gespeichert ist, soll man noch sehen.
      setSaved({ ok: false, text: `Nicht gespeichert: ${r.error ?? "unbekannter Fehler"}` });
    }
  }

  return (
    <>
      <p style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: "0.85rem", color: C.textDim, lineHeight: 1.5, marginTop: 0 }}>
        Schwellenwerte für Auto-Kuratierung, neue Begriffe und die KI-Backend-Wahl für
        Pre-Score/Master-Synthese. Änderungen werden nach <code style={{ fontFamily: MONO, color: C.accentText }}>content/admin-config.json</code> geschrieben
        (Git-Commit) und wirken serverseitig sofort — kein Redeploy nötig.
        {updatedAt && <> Letzte Änderung: {new Date(updatedAt).toLocaleString("de-DE")}.</>}
      </p>

      {groups.map(group => (
        <Section key={group} title={group} c={C}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
            {fields.filter(f => f.group === group).map(f => {
              const currentVal = edits[f.key] ?? String(f.value);
              const isDirty = dirtyKeys.includes(f.key);
              return (
                <div key={f.key} style={{
                  display: "flex", alignItems: "center", gap: "0.8rem", flexWrap: "wrap",
                  padding: "0.5rem 0.7rem",
                  background: isDirty ? "rgba(126,184,200,0.06)" : C.surface,
                  border: `1px solid ${isDirty ? "rgba(126,184,200,0.35)" : C.border}`,
                  borderLeft: `3px solid ${isDirty ? "#5aacb8" : C.border}`,
                }}>
                  <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                    <div style={{ fontFamily: MONO, fontSize: "0.65rem", color: C.text }}>{f.label}</div>
                    <div style={{ fontFamily: MONO, fontSize: "0.48rem", color: C.muted, letterSpacing: "0.03em", marginTop: "0.15rem" }}>
                      {f.key} · {f.source === "override" ? "eigener Wert" : `Env-Default (${f.envDefault})`}
                      {isDirty && <span style={{ color: C.accentText }}> · noch nicht gespeichert (bisher {String(f.value)})</span>}
                    </div>
                  </div>
                  {f.type === "number" ? (
                    <input
                      type="number"
                      aria-label={f.label}
                      onKeyDown={e => { if (e.key === "Enter") void handleSave(); }}
                      value={currentVal}
                      min={f.min} max={f.max} step={f.step}
                      onChange={e => setEdits(v => ({ ...v, [f.key]: e.target.value }))}
                      style={{
                        fontFamily: MONO, fontSize: "0.7rem", color: C.text,
                        background: C.void, border: `1px solid ${C.border}`,
                        padding: "0.35rem 0.5rem", width: 90, minHeight: 32,
                      }}
                    />
                  ) : (
                    <select
                      aria-label={f.label}
                      value={currentVal}
                      onChange={e => setEdits(v => ({ ...v, [f.key]: e.target.value }))}
                      style={{
                        fontFamily: MONO, fontSize: "0.7rem", color: C.text,
                        background: C.void, border: `1px solid ${C.border}`,
                        padding: "0.35rem 0.5rem", minHeight: 32,
                      }}
                    >
                      {f.options?.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      ))}

      {/* Bleibt am unteren Fensterrand stehen: der Knopf ist neben jedem Feld zu sehen. */}
      <div style={{
        position: "sticky", bottom: 0, zIndex: 2,
        display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap",
        marginTop: "1.2rem", padding: "0.7rem 0",
        background: C.void, borderTop: `1px solid ${hasDirty ? C.accentText : C.border}`,
      }}>
        <button
          onClick={() => void handleSave()}
          disabled={dirtyKeys.length === 0 || saving}
          style={{
            fontFamily: MONO, fontSize: "0.6rem", letterSpacing: "0.1em", textTransform: "uppercase",
            color: dirtyKeys.length === 0 ? C.muted : C.void,
            background: dirtyKeys.length === 0 ? "none" : SEMANTIC.wachstum,
            border: `1px solid ${dirtyKeys.length === 0 ? C.border : SEMANTIC.wachstum}`,
            padding: "0.6rem 1rem", minHeight: 36,
            cursor: dirtyKeys.length === 0 || saving ? "default" : "pointer",
            opacity: saving ? 0.6 : 1,
          }}
        >
          {saving ? "speichert …" : dirtyKeys.length > 0 ? `${dirtyKeys.length} Änderung(en) speichern` : "Speichern"}
        </button>
        {dirtyKeys.length > 0 && !saving && (
          <button
            onClick={() => setEdits({})}
            style={{
              fontFamily: MONO, fontSize: "0.55rem", letterSpacing: "0.08em", textTransform: "uppercase",
              color: C.muted, background: "none", border: "none", cursor: "pointer",
              textDecoration: "underline", textDecorationStyle: "dotted", textUnderlineOffset: "3px",
            }}
          >
            verwerfen
          </button>
        )}
        {hasDirty && !saving ? (
          <span role="status" style={{ fontFamily: MONO, fontSize: "0.65rem", color: C.accentText }}>
            {dirtyKeys.length === 1 ? "1 Änderung ist" : `${dirtyKeys.length} Änderungen sind`} noch nicht gespeichert.
          </span>
        ) : saved?.ok ? (
          <span role="status" style={{ fontFamily: MONO, fontSize: "0.65rem", color: SEMANTIC.wachstum }}>{saved.text}</span>
        ) : null}
        {saved && !saved.ok && (
          <span role="alert" style={{ fontFamily: MONO, fontSize: "0.65rem", color: SEMANTIC.warnung }}>{saved.text}</span>
        )}
      </div>
    </>
  );
}
