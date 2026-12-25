/**
 * AreaLinks — die Bereiche einer Sammelseite als ruhige Liste. Quelle ist
 * der Navigations-Katalog (`siteNav`, Feld `under`): was dort gebündelt ist,
 * erscheint hier von selbst.
 */
import { Link } from "wouter";
import { DISPLAY, SERIF, type Palette } from "@/lib/theme";
import { navItemsUnder } from "@/lib/siteNav";
import { localizeHref } from "@/lib/localePath";
import { useLocale, useT } from "@/i18n";

export default function AreaLinks({ c, hub }: { c: Palette; hub: string }) {
  const tr = useT();
  const locale = useLocale();
  return (
    <ul style={{ listStyle: "none", margin: "0 0 1.5rem", padding: 0 }}>
      {navItemsUnder(hub).map(item => (
        <li key={item.href} style={{ borderBottom: `1px solid ${c.border}` }}>
          <Link
            href={localizeHref(item.href, locale)}
            style={{ display: "block", padding: "0.9rem 0", minHeight: 44, textDecoration: "none" }}
          >
            <span style={{ display: "block", fontFamily: DISPLAY, fontSize: "1.2rem", color: c.accentText }}>
              {tr(item.i18nKey)}
            </span>
            <span style={{ display: "block", fontFamily: SERIF, fontSize: "0.95rem", color: c.textDim, lineHeight: 1.5 }}>
              {item.hint}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
