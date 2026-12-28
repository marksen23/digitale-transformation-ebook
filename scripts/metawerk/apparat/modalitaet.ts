/**
 * modalitaet.ts — geht im Satz eine Einschränkung verloren, die das Zitat macht?
 *
 * Anlass (28.12.2026, #283): Das Werk schreibt, Antwortfähigkeit „kann“ eine
 * Eigenschaft der Relation sein; der vorgeschlagene Satz sagte „erweist sich
 * als“. Das Zitat war wörtlich, jede Prüfung grün, und aus einer Möglichkeit
 * war eine Behauptung geworden.
 *
 * Eine Wortliste erkennt keinen Sinn. Deshalb ist das Ergebnis ein Hinweis für
 * den, der den Entwurf liest, und verwirft nichts: Die Einschränkung kann in
 * einem Teil des Zitats stehen, von dem der Satz gar nicht handelt.
 */
const vor = "(?<!\\p{L})";
const nach = "(?!\\p{L})";

/** Wörter, die eine Aussage zur Möglichkeit oder Vermutung abschwächen. */
const MOEGLICHKEIT = [
  "kann", "können", "könne", "könnte", "könnten", "mag", "mögen", "dürfte", "dürften",
  "möglich", "möglicherweise", "womöglich", "vielleicht", "denkbar",
  "vermutlich", "wahrscheinlich", "scheint", "scheinen",
] as const;

const MOEGLICHKEIT_RE = new RegExp(`${vor}(?:${MOEGLICHKEIT.join("|")})${nach}`, "iu");
/** „nicht … sein muss“ und „muss nicht“: verneinte Notwendigkeit, keine Verneinung. */
const NICHT_NOTWENDIG_RE = new RegExp(
  `${vor}(?:nicht|kein\\p{L}*)${nach}[^.;:!?]*${vor}(?:muss|müssen)${nach}` +
    `|${vor}(?:muss|müssen)${nach}\\s+(?:\\p{L}+\\s+){0,2}(?:nicht|kein\\p{L}*)${nach}`,
  "iu"
);
/** Andere Weisen, dieselbe Einschränkung im Satz zu halten. */
const GEHALTEN_RE = new RegExp(
  `${vor}(?:Möglichkeit\\p{L}*|ermöglich\\p{L}*|nicht (?:notwendig|zwingend)\\p{L}*)${nach}`,
  "iu"
);

/** Die Einschränkung aus dem Zitat, die im Satz fehlt; sonst null. */
export function verloreneEinschraenkung(satz: string, zitat: string): string | null {
  const treffer = zitat.match(MOEGLICHKEIT_RE)?.[0] ?? (NICHT_NOTWENDIG_RE.test(zitat) ? "muss nicht" : null);
  if (!treffer) return null;
  const gehalten = [MOEGLICHKEIT_RE, NICHT_NOTWENDIG_RE, GEHALTEN_RE].some(re => re.test(satz));
  return gehalten ? null : treffer;
}
