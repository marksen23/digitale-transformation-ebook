/**
 * Begründungsgang (/begruendungsgang) — die öffentliche Spalte neben der Prosa.
 *
 * Liest nur das exportierte JSON. Solange nichts aufgenommen ist, bleibt die
 * Seite leer und ruhig. Formale Prüfungen tragen das Badge
 * „gültig relativ zu Prämissen“.
 */
import { useEffect, useState, type CSSProperties } from "react";
import { useTheme } from "@/contexts/ThemeContext";
import {
  argumentKarten,
  ladeBegruendungsgang,
  type ArgumentKarte,
  type Begruendungsgang,
  type GangEinwand,
  type GangOffen,
  type GangQuelle,
  type PraemisseZeile,
  freistehendeThesen,} from "@/lib/begruendungsgang";
import { C_DARK, C_LIGHT, DISPLAY, MAX_WIDTH, MONO, RADIUS, SERIF, type Palette } from "@/lib/theme";
import SiteFooter from "@/components/SiteFooter";

const SCHLUSSFORM: Record<string, string> = {
  deduktiv: "deduktiv",
  abduktiv: "abduktiv",
  transzendental: "transzendental",
  analogisch: "analogisch",
};

export default function BegruendungsgangPage() {
  const { theme } = useTheme();
  const c: Palette = theme === "dark" ? C_DARK : C_LIGHT;
  const [doc, setDoc] = useState<Begruendungsgang | null>(null);

  useEffect(() => {
    let aktiv = true;
    ladeBegruendungsgang().then(gang => {
      if (aktiv) setDoc(gang);
    });
    return () => {
      aktiv = false;
    };
  }, []);

  return (
    <div
      data-scroll
      style={{
        position: "fixed",
        top: "var(--app-frame-h, 48px)",
        left: 0,
        right: 0,
        bottom: 0,
        overflowY: "auto",
        background: c.void,
        color: c.text,
      }}
    >
      <article style={{ maxWidth: MAX_WIDTH.content, margin: "0 auto", padding: "1.8rem 1.4rem 0" }}>
        <p style={kicker(c)}>Begründungsgang</p>
        <h1 style={h1(c)}>Begründungsgang</h1>
        {doc === null ? (
          <p role="status" style={graf(c)}>lädt …</p>
        ) : (
          <BegruendungsgangAnsicht doc={doc} c={c} />
        )}
        <SiteFooter c={c} />
      </article>
    </div>
  );
}

export function BegruendungsgangAnsicht({ doc, c }: { doc: Begruendungsgang; c: Palette }) {
  const karten = argumentKarten(doc);
  const freieThesen = freistehendeThesen(doc);
  const stellen = new Map(doc.quellen.map(q => [q.id, q]));
  const hinweis = doc.hinweis || "Was hier erscheint, hat ein Mensch aufgenommen.";
  return (
    <>
      <p style={graf(c)}>{hinweis}</p>
      {doc.anzahl === 0 ? (
        <p role="status" style={graf(c)}>
          Noch ist kein Satz aufgenommen. Der Gang bleibt leer, bis ein Mensch ihn freigibt.
        </p>
      ) : (
        <>
          {karten.length > 0 && (
            <section aria-labelledby="gang-argumente">
              <h2 id="gang-argumente" style={h2(c)}>Argumente</h2>
              {karten.map(karte => (
                <ArgumentKarteAnsicht key={karte.id} karte={karte} stellen={stellen} c={c} />
              ))}
            </section>
          )}
          {freieThesen.length > 0 && (
            <section aria-labelledby="gang-thesen">
              <h2 id="gang-thesen" style={h2(c)}>Thesen</h2>
              <p style={meta(c)}>
                Aufgenommen, aber von keinem aufgenommenen Argument getragen.
              </p>
              <ul style={liste(c)}>
                {freieThesen.map(these => (
                  <li key={these.id} style={listenPunkt}>
                    {these.grundsatz && <span style={tag(c)}>Grundsatz </span>}
                    {these.satz}
                    <BelegZeile zeile={these} stellen={stellen} c={c} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {doc.einwaende.length > 0 && (
            <section aria-labelledby="gang-einwaende">
              <h2 id="gang-einwaende" style={h2(c)}>Einwände</h2>
              <ul style={liste(c)}>
                {doc.einwaende.map(einwand => (
                  <li key={einwand.id} style={listenPunkt}>
                    <EinwandZeile einwand={einwand} c={c} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {doc.quellen.some(q => q.typ === "literatur") && (
            <section aria-labelledby="gang-stellen">
              <h2 id="gang-stellen" style={h2(c)}>Literaturstellen</h2>
              <ul style={liste(c)}>
                {doc.quellen.filter(q => q.typ === "literatur").map(quelle => (
                  <li key={quelle.id} style={listenPunkt}>
                    <StelleZeile quelle={quelle} c={c} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {doc.quellen.some(q => q.typ !== "literatur") && (
            <section aria-labelledby="gang-weitere-stellen">
              <h2 id="gang-weitere-stellen" style={h2(c)}>Weitere bestätigte Stellen</h2>
              <ul style={liste(c)}>
                {doc.quellen.filter(q => q.typ !== "literatur").map(quelle => (
                  <li key={quelle.id} style={listenPunkt}>
                    <StelleZeile quelle={quelle} c={c} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {doc.offen.length > 0 && (
            <section aria-labelledby="gang-offen">
              <h2 id="gang-offen" style={h2(c)}>Offene Punkte</h2>
              <ul style={liste(c)}>
                {doc.offen.map(punkt => (
                  <li key={punkt.id} style={listenPunkt}>
                    <OffenerPunkt punkt={punkt} c={c} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}

function ArgumentKarteAnsicht({
  karte,
  stellen,
  c,
}: {
  karte: ArgumentKarte;
  stellen: Map<string, GangQuelle>;
  c: Palette;
}) {
  const form = SCHLUSSFORM[karte.schlussform] ?? karte.schlussform;
  return (
    <article style={karteStil(c)} aria-labelledby={`arg-${karte.id}`}>
      <h3 id={`arg-${karte.id}`} style={h3(c)}>{form}</h3>
      {karte.rahmen && <p style={badge(c)}>{karte.rahmen}</p>}
      {karte.kennzeichnung && karte.kennzeichnung !== karte.rahmen && (
        <p style={meta(c)}>{karte.kennzeichnung}</p>
      )}
      <h4 style={h4(c)}>Prämissen</h4>
      {karte.praemissen.length === 0 ? (
        <p style={meta(c)}>Keine aufgenommene Prämisse.</p>
      ) : (
        <ul style={liste(c)}>
          {karte.praemissen.map(p => (
            <li key={p.id} style={listenPunkt}>
              {p.grundsatz && <span style={tag(c)}>Grundsatz </span>}
              {p.satz}
              <BelegZeile zeile={p} stellen={stellen} c={c} />
            </li>
          ))}
        </ul>
      )}
      <h4 style={h4(c)}>Schlussform</h4>
      <p style={graf(c)}>{form}</p>
      <h4 style={h4(c)}>Folgerung</h4>
      {karte.folgerung ? (
        <p style={graf(c)}>
          {karte.folgerung.grundsatz && <span style={tag(c)}>Grundsatz </span>}
          {karte.folgerung.satz}
          <BelegZeile zeile={karte.folgerung} stellen={stellen} c={c} />
        </p>
      ) : (
        <p style={meta(c)}>Keine aufgenommene Folgerung.</p>
      )}
      <h4 style={h4(c)}>Grundsätze</h4>
      {karte.grundsaetze.length === 0 ? (
        <p style={meta(c)}>Kein Grundsatz in diesem Gang.</p>
      ) : (
        <ul style={liste(c)}>
          {karte.grundsaetze.map(g => (
            <li key={`g-${g.id}`} style={listenPunkt}>{g.satz}</li>
          ))}
        </ul>
      )}
      {karte.karte && <p style={graf(c)}>{karte.karte}</p>}
    </article>
  );
}

function EinwandZeile({ einwand, c }: { einwand: GangEinwand; c: Palette }) {
  return (
    <p style={graf(c)}>
      <span style={tag(c)}>{einwand.rolle} </span>
      {einwand.steelman}
    </p>
  );
}

/**
 * Nennt die bestätigte Stelle, auf die ein Satz sich stützt. Zeigt nichts, wenn
 * der Satz keine hat oder sie nicht aufgenommen ist — eine behauptete Herkunft
 * wäre schlimmer als keine.
 */
function BelegZeile({
  zeile,
  stellen,
  c,
}: {
  zeile: PraemisseZeile;
  stellen: Map<string, GangQuelle>;
  c: Palette;
}) {
  const quelle = zeile.quelle ? stellen.get(zeile.quelle) : undefined;
  if (!quelle) return null;
  return (
    <span style={meta(c)}>
      {" "}Beleg: {quelle.stelle.angabe}, bestätigt von {quelle.stelle.bestaetigt_von}.
    </span>
  );
}

function StelleZeile({ quelle, c }: { quelle: GangQuelle; c: Palette }) {
  const titel = [quelle.titel, quelle.jahr].filter(Boolean).join(", ");
  return (
    <p style={graf(c)}>
      {titel && <span>{titel}. </span>}
      <span>Stelle: {quelle.stelle.angabe}. </span>
      <span>Bestätigt von {quelle.stelle.bestaetigt_von}.</span>
    </p>
  );
}

function OffenerPunkt({ punkt, c }: { punkt: GangOffen; c: Palette }) {
  return <p style={graf(c)}>{punkt.frage}</p>;
}

function kicker(c: Palette): CSSProperties {
  return {
    fontFamily: MONO,
    fontSize: "0.55rem",
    letterSpacing: "0.16em",
    textTransform: "uppercase",
    color: c.accentText,
    margin: 0,
  };
}
function h1(c: Palette): CSSProperties {
  return {
    fontFamily: DISPLAY,
    fontSize: "2rem",
    lineHeight: 1.2,
    color: c.textBright,
    margin: "0.3rem 0 1rem",
  };
}
function h2(c: Palette): CSSProperties {
  return {
    fontFamily: DISPLAY,
    fontSize: "1.35rem",
    color: c.textBright,
    margin: "1.6rem 0 0.6rem",
  };
}
function h3(c: Palette): CSSProperties {
  return {
    fontFamily: DISPLAY,
    fontSize: "1.2rem",
    color: c.textBright,
    margin: "0 0 0.4rem",
    textTransform: "capitalize",
  };
}
function h4(c: Palette): CSSProperties {
  return {
    fontFamily: MONO,
    fontSize: "0.62rem",
    letterSpacing: "0.12em",
    textTransform: "uppercase",
    color: c.accentText,
    margin: "0.9rem 0 0.3rem",
  };
}
function graf(c: Palette): CSSProperties {
  return { fontFamily: SERIF, fontSize: "1.05rem", lineHeight: 1.55, color: c.text, margin: "0 0 0.8rem" };
}
function meta(c: Palette): CSSProperties {
  return { fontFamily: SERIF, fontSize: "0.95rem", lineHeight: 1.5, color: c.textDim, margin: "0 0 0.8rem" };
}
function tag(c: Palette): CSSProperties {
  return { fontFamily: MONO, fontSize: "0.72rem", letterSpacing: "0.04em", color: c.accentText };
}
function liste(c: Palette): CSSProperties {
  return { margin: "0 0 0.4rem", paddingLeft: "1.1rem", color: c.text };
}
const listenPunkt: CSSProperties = { margin: "0 0 0.35rem" };
function karteStil(c: Palette): CSSProperties {
  return {
    border: `1px solid ${c.border}`,
    borderRadius: RADIUS.card,
    background: c.surface,
    padding: "1rem 1.1rem 0.6rem",
    margin: "0 0 1rem",
  };
}
function badge(c: Palette): CSSProperties {
  return {
    display: "inline-block",
    fontFamily: MONO,
    fontSize: "0.72rem",
    letterSpacing: "0.02em",
    color: c.accentText,
    border: `1px solid ${c.accentDim}`,
    borderRadius: RADIUS.micro,
    padding: "0.15rem 0.45rem",
    margin: "0 0 0.7rem",
  };
}
