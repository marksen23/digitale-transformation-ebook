/** Anonyme Kennung für das Wasserzeichen im PDF, einmal pro Gerät erzeugt. */
const KEY = "ebook-wm-id";

export function watermarkId(): string {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (typeof saved === "string" && saved) return saved;
  } catch { /* unlesbar: neu erzeugen */ }
  let hex = "XXXX";
  try {
    hex = Array.from(crypto.getRandomValues(new Uint8Array(2)), b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  } catch { /* ohne crypto bleibt der Platzhalter */ }
  const id = `DT-${hex}-${new Date().toISOString().slice(0, 10)}`;
  try { localStorage.setItem(KEY, JSON.stringify(id)); } catch { /* gilt dann nur jetzt */ }
  return id;
}
