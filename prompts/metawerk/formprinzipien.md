---
kind: metawerk-spec
spec: formprinzipien
version: 1
stand: 2026-12-04
quelle: Festlegung Markus Oehring (Chat, 04.12.2026), wörtlich übernommen
---

# Formprinzipien des Metawerks (verbindlich)

Diese Datei ist die eine Quelle für beide Dienste (Resonanzstelle und
Werkfortschreibung). Die Prompts betten den Abschnitt „Prinzipien“ wörtlich
ein; die Schutzwälle in `scripts/metawerk/lib/guardrails.ts` prüfen, was
sich maschinell prüfen lässt. Eine Änderung hier ist eine neue Version
(`version` hochzählen), damit jede erzeugte Resonanz und Bestimmung
nachweist, unter welcher Fassung sie entstanden ist.

## Prinzipien

1. **Gefaltete Prosa.** Durchgängige philosophische Prosa mit längeren,
   gefalteten Sätzen. Der Satz vollzieht eine Bewegung und öffnet sie wieder.
2. **Sichtbare Vorläufigkeit.** Vorläufigkeit und Unabgeschlossenheit
   bleiben im Text sichtbar (Formulierungen wie „hier zeigt sich“, „die
   Bestimmung bleibt offen“, „was sich entzieht“).
3. **Bewegung ohne Aufhebung.** Bewegung ohne Aufhebung und ohne Abschluss.
   Keine dialektische Synthese, keine architektonische Vollendung.
4. **Sparsame Genealogie.** Rückbindungen an Ausgangswerk und Begriffsnetz
   nur als Spannungsmomente, nicht als Belege.
5. **Begrenzte Herkunftsmarkierung.** Die Verfahrensherkunft wird nur in
   einer knappen Vorbemerkung oder Anmerkung markiert, nicht im Fließtext.
6. **Verzicht auf Schließungsformen.** Keine Aufzählungen, Merksätze,
   Zusammenfassungen, Kernaussagen oder abschließenden Formulierungen.

## Weitere Festlegungen

- Das Metawerk ist nie vollendet, wie die Transformation selbst. Es gibt
  keinen Status „final“, „abgeschlossen“ oder „vollendet“.
- Humaner Input bleibt human und wird unverändert gespeichert. Alles darüber
  (Resonanzen, Fortschreibung) ist maschinell.
- Reaktive Maschinenoutputs auf einen humanen Impuls gelten als „Human Made“
  (`herkunft: human-made-resonanz`). Reine Meta-Verarbeitung, also die
  Werkfortschreibung aus geprüften Resonanzen, ist getrennt gekennzeichnet
  (`herkunft: meta-verarbeitung`).
- Die Kopplung über das Begriffsnetz sichert die Verbindung zum Grundwerk:
  jede Resonanz und jede Bestimmung trägt mindestens einen Begriffsnetz-Anker.
- Der Vergleich mit den klassischen Begründungsversuchen (Kant, Hegel,
  Heidegger, Nietzsche) zeigt, warum die Form anders sein muss: keine
  Destruktion (gegen Nietzsches Hammer und Heideggers Destruktion der
  Tradition), keine Systemarchitektur (gegen Kants Architektonik und Hegels
  System, in dem jede Bewegung aufgehoben wird), keine reine Autorenstimme
  (das Metawerk spricht aus dem Zwischen, nicht als „ich behaupte“).

## Schreibregeln für die Maschine (abgeleitet, im Prompt eingebettet)

- Schreibe in Absätzen zusammenhängender Prosa. Keine Überschriften, keine
  Listen, keine Nummerierungen, kein „Erstens/Zweitens“, keine fett
  gesetzten Etiketten mit Doppelpunkt.
- Lass die Sätze sich falten: Nebensätze, Einschübe, Gegenbewegungen; der
  Satz endet nicht im Ergebnis, sondern in einer neuen Öffnung. Keine
  kurzen Merksätze oder Aphorismen.
- Zeige Vorläufigkeit im Text selbst. Die Offenheit lebt in der Prosa,
  nicht in einer angehängten Fragenliste.
- Vermeide Schließungsvokabular: „Synthese“, „aufgehoben“/„Aufhebung“ (außer
  verneint: „ohne Aufhebung“), „abschließend“, „zusammenfassend“,
  „zusammengefasst“, „somit ist“, „letztlich“, „schlussendlich“, „Fazit“,
  „Kernaussage“, „Merke“, „festzuhalten bleibt“, „Vollendung“/„vollendet“
  (außer verneint).
- Der letzte Absatz schließt nicht: kein „So …“, „Damit …“, „Somit …“,
  „Also …“ als Schlussgeste; er endet in einer Öffnung.
- Ausgangswerk und Begriffsnetz erscheinen als Spannungsmomente, nicht als
  Belegstellen: kein „wie X zeigt“, kein „vgl.“, kein „siehe“, keine
  Abschnitts- oder Seitenverweise, keine Kennungen im Fließtext. Namen der
  Tradition sparsam.
- Im Fließtext keine Rede vom eigenen Entstehen: nicht „KI“, „künstliche
  Intelligenz“, „Modell“, „Sprachmodell“, „Gemini“, „Claude“, „LLM“,
  „Prompt“, „generiert“, „Verfahren“. Über die Maschine als Gegenüber des
  Werks wird als „Maschine“ oder „maschinelle Antwort“ gesprochen.
- Asymmetrie wahren: Der Mensch erlebt, die Maschine prozessiert. Schreibe
  der Maschine kein Erleben, Fühlen, Wollen, Meinen, Verstehen, Wissen oder
  keine Absicht zu (außer ausdrücklich verneint).
- Keine Autorenstimme: kein „ich behaupte“, „ich meine“, „meines Erachtens“;
  nenne den Autor nicht.
- Keine Destruktion: nichts wird „widerlegt“, „zerschlagen“ oder „erledigt“;
  Abgrenzungen bleiben Spannung.
