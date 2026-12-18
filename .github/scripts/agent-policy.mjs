import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  EVENTS_PATH,
  loadEventSchema,
  validateEventsJsonlChange,
} from './event-log.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const TEMPLATE_PATH = join(SCRIPT_DIR, '..', 'pull_request_template.md')
const POLICY_PATH = join(SCRIPT_DIR, '..', 'agent-policy.json')

export const REQUIRED_SECTIONS = [
  'Intent',
  'Akzeptanzkriterien',
  'Ziel',
  'Risiken',
  'Evidence',
]

// Die Policy-Datei nennt die verbotenen Zeichenketten. Sie ist die Definition,
// kein Vorkommen im Seiteninhalt. Sonst könnte der Check sich nicht selbst anlegen.
export const STRING_SCAN_EXEMPT_PATHS = ['.github/agent-policy.json']

// Von der Vorlage ausgenommen sind zwei Maschinen-Autoren. Die Ausnahme gilt
// nur für die Vorlage. Verbotene Pfade und Zeichenketten bleiben in Kraft,
// sobald agent-policy.json welche nennt. Der Steckbrief nennt keine.
//
// github-actions[bot] öffnet die Metawerk-Entwürfe (gh pr create in
// .github/workflows/metawerk.yml, Token der Actions). Stand 11.12.2026:
// 11 solche PRs, Text immer „Maschinell erzeugt, Status raw, …“, ohne diese
// Vorlage. Offen ist #160. corpus-guardian-bot und history-snapshot-bot
// pushen direkt auf main und legen keine PRs an.
//
// dependabot[bot] öffnet die Abhängigkeits-PRs. Stand 18.12.2026: 21 solche
// PRs, Text immer „Bumps …“, ohne diese Vorlage. Markus hat die Ausnahme am
// 18.12.2026 entschieden. In #170 war dependabot[bot] ausdrücklich noch
// draußen, „bis Markus anders entscheidet“.
export const TEMPLATE_EXEMPT_LOGINS = [
  'github-actions[bot]',
  'dependabot[bot]',
]

const SHA = /^[0-9a-f]{40}$/i

export function isTemplateExemptLogin(login) {
  return TEMPLATE_EXEMPT_LOGINS.includes(String(login ?? ''))
}

/** Autor und Text aus dem Pull-Request-Ereignis. Kein Shell-Umweg. */
export function pullRequestFromEvent(event) {
  const pullRequest = event?.pull_request
  if (!pullRequest || typeof pullRequest !== 'object') return null
  const login =
    pullRequest.user && typeof pullRequest.user.login === 'string'
      ? pullRequest.user.login
      : ''
  return {
    body: pullRequest.body ?? '',
    login,
  }
}

/**
 * Vergleicht Pfade und Dateinamen exakt und groß-/kleinschreibungsgenau.
 * Ein Eintrag ohne Schrägstrich trifft den vollen Pfad und den letzten Pfadteil.
 * Ein Eintrag mit Schrägstrich trifft nur den vollen Pfad.
 * Eine leere Liste schaltet die Prüfung aus.
 */
export function findForbiddenPaths(changedPaths, forbiddenPaths) {
  const forbidden = forbiddenPaths.filter((entry) => entry !== '')
  return changedPaths.filter((changedPath) =>
    forbidden.some((entry) => {
      if (entry === changedPath) return true
      if (!entry.includes('/') && changedPath.split('/').at(-1) === entry) {
        return true
      }
      return false
    }),
  )
}

export function loadPolicy(text) {
  if (text == null || String(text).trim() === '') {
    return { forbiddenPaths: [], forbiddenStrings: [] }
  }
  let parsed
  try {
    parsed = JSON.parse(String(text))
  } catch {
    throw new Error(
      'Die Datei .github/agent-policy.json enthält kein gültiges JSON.',
    )
  }
  if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Die Datei .github/agent-policy.json muss ein Objekt sein.')
  }
  return {
    forbiddenPaths: readStringList(parsed, 'forbiddenPaths'),
    forbiddenStrings: readStringList(parsed, 'forbiddenStrings'),
  }
}

function readStringList(parsed, key) {
  if (!(key in parsed)) return []
  const value = parsed[key]
  if (
    !Array.isArray(value) ||
    value.some((entry) => typeof entry !== 'string' || entry === '')
  ) {
    throw new Error(
      `${key} in .github/agent-policy.json muss eine Liste nicht leerer Zeichenketten sein.`,
    )
  }
  return value
}

export function normalizeSection(value) {
  return value
    .replace(/\r\n/g, '\n')
    .replace(/\.{3}/g, '…')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

export function parseSections(body) {
  const text = String(body ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
  const sections = new Map()
  const duplicates = []
  let current = null
  for (const line of text.split('\n')) {
    if (line.startsWith('###')) continue
    const match = /^##\s+(.+?)\s*$/.exec(line)
    if (!match) {
      if (current) sections.get(current).push(line)
      continue
    }
    const title = match[1].trim()
    if (sections.has(title)) {
      duplicates.push(title)
      current = null
      continue
    }
    sections.set(title, [])
    current = title
  }
  return { sections, duplicates }
}

function hasCheckedBox(content) {
  return /(^|\s)[-*+] \[[xX]\]/.test(content)
}

export function validatePrBody(body, template) {
  const expected = parseSections(template)
  for (const name of REQUIRED_SECTIONS) {
    if (
      !expected.sections.has(name) ||
      normalizeSection(expected.sections.get(name).join('\n')) === ''
    ) {
      throw new Error(`Die PR-Vorlage enthält den Abschnitt "${name}" nicht.`)
    }
  }

  const { sections, duplicates } = parseSections(body)
  const errors = []
  for (const name of duplicates) {
    if (REQUIRED_SECTIONS.includes(name)) {
      errors.push(`Abschnitt "${name}" kommt mehrfach vor.`)
    }
  }
  for (const name of REQUIRED_SECTIONS) {
    if (!sections.has(name)) {
      errors.push(`Abschnitt "${name}" fehlt.`)
      continue
    }
    const content = sections.get(name).join('\n')
    if (normalizeSection(content) === '') {
      errors.push(`Abschnitt "${name}" ist leer.`)
      continue
    }
    const placeholder = expected.sections.get(name).join('\n')
    if (normalizeSection(content) === normalizeSection(placeholder)) {
      errors.push(`Abschnitt "${name}" enthält nur den Platzhalter.`)
    }
    if (name === 'Ziel' && !hasCheckedBox(content)) {
      errors.push('Im Abschnitt "Ziel" ist kein Kästchen angekreuzt.')
    }
  }
  return { ok: errors.length === 0, errors }
}

function unquoteGitPath(token) {
  if (token.startsWith('"') && token.endsWith('"')) {
    return token
      .slice(1, -1)
      .replace(/\\([0-7]{3})/g, (_, oct) =>
        String.fromCharCode(Number.parseInt(oct, 8)),
      )
  }
  return token
}

function pathFromDiffGitLine(line) {
  const rest = line.slice('diff --git '.length)
  const tokens = []
  let index = 0
  while (index < rest.length && tokens.length < 2) {
    if (rest[index] === '"') {
      const end = rest.indexOf('"', index + 1)
      if (end === -1) return null
      tokens.push(rest.slice(index, end + 1))
      index = end + 1
    } else {
      const end = rest.indexOf(' ', index)
      if (end === -1) {
        tokens.push(rest.slice(index))
        break
      }
      tokens.push(rest.slice(index, end))
      index = end
    }
    if (rest[index] === ' ') index += 1
  }
  if (tokens.length < 2) return null
  const next = unquoteGitPath(tokens[1])
  if (!next.startsWith('b/')) return null
  return next.slice(2)
}

/** Hinzugefügte Zeilen je Pfad. Entfernte Zeilen und Dateiköpfe zählen nicht. */
export function addedLinesByPath(diffText) {
  const byPath = new Map()
  let current = null
  for (const line of String(diffText ?? '').replace(/\r\n/g, '\n').split('\n')) {
    if (line.startsWith('diff --git ')) {
      current = pathFromDiffGitLine(line)
      if (current != null && !byPath.has(current)) byPath.set(current, [])
      continue
    }
    if (current && line.startsWith('+') && !line.startsWith('+++')) {
      byPath.get(current).push(line.slice(1))
    }
  }
  return byPath
}

/**
 * Sucht verbotene Zeichenketten groß-/kleinschreibungsgenau in hinzugefügten Zeilen.
 * exemptPaths nimmt Definitionsdateien aus, die den Begriff nur benennen.
 */
export function findForbiddenStrings(
  addedByPath,
  forbiddenStrings,
  exemptPaths = STRING_SCAN_EXEMPT_PATHS,
) {
  const exempt = new Set(exemptPaths)
  const needles = forbiddenStrings.filter((entry) => entry !== '')
  const hits = []
  const seen = new Set()
  for (const [filePath, lines] of addedByPath) {
    if (exempt.has(filePath)) continue
    for (const line of lines) {
      for (const needle of needles) {
        if (!line.includes(needle)) continue
        const key = `${filePath}\0${needle}`
        if (seen.has(key)) continue
        seen.add(key)
        hits.push({ path: filePath, needle })
      }
    }
  }
  return hits
}

/**
 * Vorlage prüfen, außer der Autor ist von der Vorlage ausgenommen.
 * Pfad- und Zeichenkettenregeln gelten für jeden Autor.
 */
export function collectErrors({
  body,
  template,
  login = '',
  changedPaths = [],
  addedByPath = new Map(),
  policy = { forbiddenPaths: [], forbiddenStrings: [] },
}) {
  const templateExempt = isTemplateExemptLogin(login)
  const errors = []
  if (!templateExempt) {
    errors.push(...validatePrBody(body, template).errors)
  }
  if (policy.forbiddenPaths.length > 0 || policy.forbiddenStrings.length > 0) {
    errors.push(
      ...findForbiddenPaths(changedPaths, policy.forbiddenPaths).map(
        (changedPath) => `Verbotener Pfad wurde geändert: ${changedPath}`,
      ),
    )
    errors.push(
      ...findForbiddenStrings(addedByPath, policy.forbiddenStrings).map(
        (hit) =>
          `Verbotene Zeichenkette in hinzugefügter Zeile (${hit.path}): ${hit.needle}`,
      ),
    )
  }
  return { ok: errors.length === 0, errors, templateExempt }
}

function readPolicyFile() {
  if (!existsSync(POLICY_PATH)) {
    return { forbiddenPaths: [], forbiddenStrings: [] }
  }
  return loadPolicy(readFileSync(POLICY_PATH, 'utf8'))
}

function readEvent() {
  const eventPath = process.env.GITHUB_EVENT_PATH
  if (!eventPath) return null
  return JSON.parse(readFileSync(eventPath, 'utf8'))
}

function readPullRequest() {
  const fromEvent = pullRequestFromEvent(readEvent())
  if (fromEvent) return fromEvent
  if (typeof process.env.PR_BODY === 'string') {
    return {
      body: process.env.PR_BODY,
      login: typeof process.env.PR_LOGIN === 'string' ? process.env.PR_LOGIN : '',
    }
  }
  throw new Error(
    'Kein Pull-Request-Text gefunden. In Actions liegt er in der Event-Datei (GITHUB_EVENT_PATH); lokal kann PR_BODY gesetzt werden.',
  )
}

function readDiffText() {
  if (typeof process.env.DIFF === 'string') return process.env.DIFF
  const base = process.env.BASE_SHA ?? ''
  const head = process.env.HEAD_SHA ?? ''
  if (!SHA.test(base) || !SHA.test(head)) {
    throw new Error(
      'Der Diff ist nicht ermittelbar. BASE_SHA und HEAD_SHA (40 Hex-Zeichen) oder DIFF setzen.',
    )
  }
  return execFileSync(
    'git',
    ['diff', '--no-renames', '--unified=0', `${base}...${head}`],
    { encoding: 'utf8' },
  )
}

function git(args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, LC_ALL: 'C' },
  })
}

function readGitFile(sha, filePath) {
  try {
    git(['cat-file', '-e', `${sha}^{commit}`])
  } catch {
    throw new Error(
      `Commit ${sha} ist nicht vorhanden. Der Append-only-Vergleich braucht die Historie (fetch-depth: 0).`,
    )
  }
  try {
    return git(['show', `${sha}:${filePath}`])
  } catch (error) {
    const stderr = String(error.stderr ?? '')
    if (
      stderr.includes('does not exist in') ||
      stderr.includes('exists on disk, but not in')
    ) {
      return ''
    }
    const detail = stderr.trim()
    throw new Error(
      detail === ''
        ? `Die Datei ${filePath} ist an ${sha} nicht lesbar.`
        : `Die Datei ${filePath} ist an ${sha} nicht lesbar: ${detail}`,
    )
  }
}

function listChangedPaths(base, head) {
  return git(['diff', '--name-only', '--no-renames', `${base}...${head}`])
    .split('\n')
    .filter(Boolean)
}

/**
 * Jeder Pull Request gegen main: jede Zeile von ops/events.jsonl gegen das
 * Schema. Append-only gegen den Base-Commit nur, wenn die Datei im Diff liegt.
 * Ohne BASE_SHA/HEAD_SHA bleibt lokal die Vorlagenprüfung lauffähig.
 * In Actions fehlt dann die Grundlage und der Lauf bricht ab.
 */
function eventLogErrors() {
  const base = process.env.BASE_SHA ?? ''
  const head = process.env.HEAD_SHA ?? ''
  if (!SHA.test(base) || !SHA.test(head)) {
    if (process.env.GITHUB_ACTIONS === 'true') {
      throw new Error(
        'BASE_SHA und HEAD_SHA (40 Hex-Zeichen) werden für das Event-Log gebraucht.',
      )
    }
    return []
  }
  const changed = listChangedPaths(base, head).includes(EVENTS_PATH)
  return validateEventsJsonlChange({
    changed,
    baseText: changed ? readGitFile(base, EVENTS_PATH) : '',
    headText: readGitFile(head, EVENTS_PATH),
    schema: loadEventSchema(),
  }).errors
}

function main() {
  const template = readFileSync(TEMPLATE_PATH, 'utf8')
  const pullRequest = readPullRequest()
  const policy = readPolicyFile()
  let changedPaths = []
  let addedByPath = new Map()
  if (policy.forbiddenPaths.length > 0 || policy.forbiddenStrings.length > 0) {
    addedByPath = addedLinesByPath(readDiffText())
    changedPaths =
      typeof process.env.CHANGED_PATHS === 'string'
        ? process.env.CHANGED_PATHS.split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
        : [...addedByPath.keys()]
  }
  const result = collectErrors({
    body: pullRequest.body,
    template,
    login: pullRequest.login,
    changedPaths,
    addedByPath,
    policy,
  })
  const errors = [...result.errors, ...eventLogErrors()]
  if (result.templateExempt) {
    console.log(
      `agent-policy: Vorlage ausgesetzt für ${pullRequest.login}.`,
    )
  }
  if (errors.length > 0) {
    console.error('agent-policy: die Repo-Konvention ist nicht erfüllt.')
    for (const error of errors) console.error(`- ${error}`)
    process.exit(1)
  }
  console.log('agent-policy: die Repo-Konvention ist erfüllt.')
}

const entry = process.argv[1]
if (entry && import.meta.url === pathToFileURL(entry).href) {
  try {
    main()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`agent-policy: ${message}`)
    process.exit(1)
  }
}
