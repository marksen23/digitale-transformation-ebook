/**
 * kennung.ts — deterministische Prüfung von DOI und ISBN.
 *
 * Kein Netz und keine Registry. Geprüft wird das Format (DOI) bzw. die
 * Prüfziffer (ISBN-10/ISBN-13), nicht ob der Titel existiert. Eine Kennung,
 * die hier besteht, ist damit nachprüfbar, aber noch nicht von einem Menschen
 * bestätigt — das ist ein eigenes Feld (`stelle.bestaetigt_von`).
 */

/** Fehlertext, oder null wenn die DOI formal gültig ist. */
export function checkDoi(value: string): string | null {
  const v = value.trim();
  if (!v) return "DOI ist leer";
  if (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(v) || /^doi:/i.test(v)) {
    return "DOI als nackte Kennung speichern (10.xxxx/…), nicht als URL";
  }
  if (!/^10\.\d{4,9}\/\S+$/.test(v)) {
    return "DOI-Format ungültig (erwartet 10.<4–9 Ziffern>/<suffix> ohne Leerzeichen)";
  }
  if (/[.,;:)]$/.test(v)) return "DOI endet auf Satzzeichen";
  return null;
}

/** Bindestriche und Leerzeichen fallen, Rest in Großbuchstaben (ISBN-10 „X“). */
export function isbnCompact(value: string): string {
  return value.replace(/[-\s]/g, "").toUpperCase();
}

export function isbn10Valid(digits: string): boolean {
  if (!/^\d{9}[\dX]$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const d = digits[i] === "X" ? 10 : Number(digits[i]);
    sum += d * (10 - i);
  }
  return sum % 11 === 0;
}

export function isbn13Valid(digits: string): boolean {
  if (!/^\d{13}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) {
    sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return sum % 10 === 0;
}

/** Fehlertext, oder null wenn ISBN-10 oder ISBN-13 die Prüfziffer trägt. */
export function checkIsbn(value: string): string | null {
  const d = isbnCompact(value.trim());
  if (!d) return "ISBN ist leer";
  if (d.length === 10)
    return isbn10Valid(d) ? null : "ISBN-10-Prüfziffer ungültig";
  if (d.length === 13)
    return isbn13Valid(d) ? null : "ISBN-13-Prüfziffer ungültig";
  return "ISBN muss 10 oder 13 Stellen haben (Bindestriche erlaubt)";
}
