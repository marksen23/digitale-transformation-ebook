/**
 * Eingang: wohin eine neue Leser-Eingabe geschrieben wird.
 *
 * Ohne Schalter landet jede Eingabe sofort im öffentlichen Repository und als
 * `raw` im öffentlichen Index. Mit `EINGANG_REPO` (ein privates Repository,
 * `owner/name`) geht sie stattdessen dorthin und erscheint in keinem
 * öffentlichen Index. Das ist Schritt 1 von fünf: solange Bewertung und
 * Kuratierung den Eingang nicht lesen, bleibt dort jede Eingabe liegen.
 * **Den Schalter also erst setzen, wenn Schritt 3 gebaut ist.**
 *
 * Ein gesetzter, aber unlesbarer Wert schreibt NICHT ersatzweise öffentlich:
 * wer den Eingang einschaltet, will genau das ausschließen.
 *
 * Der Leser-Lauf bekommt keine Ausnahme. Seine Kopfzeile ist frei fälschbar
 * (server/lib/leserLauf.ts), eine Ausnahme wäre ein Weg am Eingang vorbei.
 */
export type LogTarget =
  | { kind: "public"; owner: string; repo: string; branch: string }
  | { kind: "eingang"; owner: string; repo: string; branch: string }
  | { kind: "invalid"; reason: string };

const REPO_NAME_PART = /^[A-Za-z0-9._-]+$/;

export function resolveLogTarget(env: NodeJS.ProcessEnv = process.env): LogTarget {
  const publicTarget = {
    owner: env.GITHUB_REPO_OWNER ?? "marksen23",
    repo: env.GITHUB_REPO_NAME ?? "digitale-transformation-ebook",
    branch: env.GITHUB_REPO_BRANCH ?? "main",
  };
  const raw = (env.EINGANG_REPO ?? "").trim();
  if (!raw) return { kind: "public", ...publicTarget };

  const parts = raw.split("/");
  if (parts.length !== 2 || !parts.every(p => REPO_NAME_PART.test(p))) {
    return { kind: "invalid", reason: "EINGANG_REPO muss die Form owner/name haben" };
  }
  const [owner, repo] = parts;
  if (owner.toLowerCase() === publicTarget.owner.toLowerCase() && repo.toLowerCase() === publicTarget.repo.toLowerCase()) {
    return { kind: "invalid", reason: "EINGANG_REPO zeigt auf das öffentliche Repository" };
  }
  return { kind: "eingang", owner, repo, branch: (env.EINGANG_BRANCH ?? "").trim() || "main" };
}
