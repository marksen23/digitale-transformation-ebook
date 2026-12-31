/**
 * Korpus-Markdown von GitHub laden, festgemacht an EINEM Commit.
 *
 * Bis 31.12.2026 las der Rebuild jede Datei über
 * `raw.githubusercontent.com/<owner>/<repo>/<branch>/<pfad>`. Diese Adresse
 * liefert GitHubs CDN bis zu fünf Minuten aus dem Zwischenspeicher. Am
 * 29.12.2026 liefen zwei Rebuilds zwei Minuten nacheinander; der zweite bekam
 * für 13 eben freigegebene Einträge die alte Fassung und schrieb `raw` in den
 * Index (Fallstrick #14 in CLAUDE.md).
 *
 * Eine Adresse mit Commit-SHA zeigt immer auf denselben Inhalt und kann
 * deshalb nicht veralten. Baum und Dateien stammen so auch aus demselben Stand.
 */
export interface RemoteCorpusSource {
  owner: string;
  repo: string;
  branch: string;
  token?: string;
  fetchImpl?: typeof fetch;
  warn?: (message: string) => void;
}

export interface RemoteCorpus {
  commit: string;
  treeSize: number;
  files: Array<{ path: string; md: string }>;
}

const isCorpusMarkdown = (p: string) =>
  p.startsWith("content/resonanzen/") && p.endsWith(".md") && !p.endsWith("README.md");

function apiHeaders(src: RemoteCorpusSource, accept: string): Record<string, string> {
  return {
    Accept: accept,
    "User-Agent": "dt-resonanzen-index",
    ...(src.token ? { Authorization: `Bearer ${src.token}` } : {}),
  };
}

/** Der Commit, auf den der Branch jetzt zeigt. Über die API, nicht über das CDN. */
export async function resolveCommit(src: RemoteCorpusSource): Promise<string> {
  const doFetch = src.fetchImpl ?? fetch;
  const url = `https://api.github.com/repos/${src.owner}/${src.repo}/commits/${encodeURIComponent(src.branch)}`;
  const res = await doFetch(url, { headers: apiHeaders(src, "application/vnd.github.sha") });
  if (!res.ok) throw new Error(`Commit API ${res.status} ${res.statusText} für ${src.branch}`);
  const sha = (await res.text()).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`Commit API lieferte keinen SHA für ${src.branch}: ${sha.slice(0, 60)}`);
  return sha;
}

export async function loadRemoteCorpus(src: RemoteCorpusSource): Promise<RemoteCorpus> {
  const doFetch = src.fetchImpl ?? fetch;
  const warn = src.warn ?? (() => {});
  const commit = await resolveCommit(src);

  const treeRes = await doFetch(
    `https://api.github.com/repos/${src.owner}/${src.repo}/git/trees/${commit}?recursive=1`,
    { headers: apiHeaders(src, "application/vnd.github+json") },
  );
  if (!treeRes.ok) throw new Error(`Tree API ${treeRes.status} ${treeRes.statusText}: ${(await treeRes.text()).slice(0, 200)}`);
  const tree = ((await treeRes.json()) as { tree?: Array<{ path: string; type: string }> }).tree ?? [];
  const paths = tree.filter(e => e.type === "blob").map(e => e.path).filter(isCorpusMarkdown);

  const files: RemoteCorpus["files"] = [];
  const BATCH = 10;
  for (let i = 0; i < paths.length; i += BATCH) {
    const results = await Promise.allSettled(paths.slice(i, i + BATCH).map(async p => {
      // kein Rate-Limit, schnell, und mit SHA statt Branch nie veraltet
      const res = await doFetch(`https://raw.githubusercontent.com/${src.owner}/${src.repo}/${commit}/${p}`);
      if (!res.ok) throw new Error(`Raw fetch ${res.status} ${res.statusText} for ${p}`);
      return { path: p, md: await res.text() };
    }));
    for (const r of results) {
      if (r.status === "fulfilled") files.push(r.value);
      else warn(`skip: ${r.reason}`);
    }
  }
  return { commit, treeSize: tree.length, files };
}
