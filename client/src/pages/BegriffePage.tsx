/**
 * /begriffe und /begriff/:id — eine Seite je Begriff, mit den Verbindungen
 * aus dem kanonischen Netz.
 */
import { Link } from "wouter";
import { useLocaleRouteParams } from "@/lib/localePath";
import { useTheme } from "@/contexts/ThemeContext";
import { EDGES, NODES } from "@/data/conceptGraph";
import { C_DARK, C_LIGHT, DISPLAY, MONO, SERIF, type Palette } from "@/lib/theme";
import SiteFooter from "@/components/SiteFooter";
import AufResonanzvernunft from "@/components/AufResonanzvernunft";

function relatedOf(id: string): Array<{ id: string; fullLabel: string }> {
  const ids = new Set<string>();
  for (const edge of EDGES) {
    if (edge.source === id) ids.add(edge.target);
    if (edge.target === id) ids.add(edge.source);
  }
  return NODES
    .filter(node => ids.has(node.id))
    .map(node => ({ id: node.id, fullLabel: node.fullLabel }))
    .sort((a, b) => a.fullLabel.localeCompare(b.fullLabel, "de"));
}

export default function BegriffePage() {
  const { theme } = useTheme();
  const C: Palette = theme === "dark" ? C_DARK : C_LIGHT;
  const params = useLocaleRouteParams("/begriff/:id");
  const id = params?.id ? decodeURIComponent(params.id) : "";
  const node = id ? NODES.find(item => item.id === id) : undefined;

  return (
    <div data-scroll style={{
      position: "fixed", top: "var(--app-frame-h, 48px)", left: 0, right: 0, bottom: 0,
      overflowY: "auto", background: C.void, color: C.text,
    }}>
      <article style={{ maxWidth: 720, margin: "0 auto", padding: "1.5rem 1.1rem 0" }}>
        {id ? <Concept C={C} id={id} node={node} /> : <Index C={C} />}
        <SiteFooter c={C} />
      </article>
    </div>
  );
}

function Index({ C }: { C: Palette }) {
  const nodes = [...NODES].sort((a, b) => a.fullLabel.localeCompare(b.fullLabel, "de"));
  return (
    <>
      <h1 style={{ fontFamily: DISPLAY, fontSize: "1.9rem", color: C.textBright }}>Begriffe</h1>
      <p style={{ fontFamily: SERIF, fontSize: "1.05rem", lineHeight: 1.5 }}>
        Jeder Begriff hat eine eigene Seite. Die <Link href="/landkarte" style={{ color: C.accentText }}>Landkarte</Link> zeigt dieselben Begriffe als Netz.
      </p>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: "0.35rem" }}>
        {nodes.map(node => (
          <li key={node.id}>
            <Link href={`/begriff/${node.id}`} style={{ fontFamily: SERIF, fontSize: "1.05rem", color: C.text }}>{node.fullLabel}</Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function Concept({ C, id, node }: { C: Palette; id: string; node: (typeof NODES)[number] | undefined }) {
  if (!node) {
    return (
      <>
        <h1 style={{ fontFamily: DISPLAY, color: C.textBright }}>Begriff nicht gefunden</h1>
        <p><Link href="/begriffe" style={{ color: C.accentText }}>Alle Begriffe</Link></p>
      </>
    );
  }
  const related = relatedOf(id);
  return (
    <>
      <p style={{ fontFamily: MONO, fontSize: "0.62rem" }}>
        <Link href="/begriffe" style={{ color: C.accentText, textDecoration: "none" }}>Alle Begriffe</Link>
      </p>
      <h1 style={{ fontFamily: DISPLAY, fontSize: "2rem", color: C.textBright, marginTop: 0 }}>{node.fullLabel}</h1>
      <AufResonanzvernunft surfaceId={node.id} />
      <p style={{ fontFamily: SERIF, fontSize: "1.08rem", lineHeight: 1.55 }}>{node.description}</p>
      <p>
        <Link href={`/landkarte?begriff=${encodeURIComponent(node.id)}`} style={{ color: C.accentText }}>In der Landkarte</Link>
        {" · "}
        <Link href="/begriffsnetz" style={{ color: C.accentText }}>Begriffsnetz</Link>
        {" · "}
        <Link href="/werk" style={{ color: C.accentText }}>Das Werk</Link>
      </p>
      {related.length > 0 && (
        <>
          <h2 style={{ fontFamily: DISPLAY, fontSize: "1.3rem", color: C.textBright }}>Verbindungen</h2>
          <ul style={{ listStyle: "none", padding: 0 }}>
            {related.map(rel => (
              <li key={rel.id} style={{ margin: "0.25rem 0" }}>
                <Link href={`/begriff/${rel.id}`} style={{ fontFamily: SERIF, fontSize: "1.05rem", color: C.text }}>{rel.fullLabel}</Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
