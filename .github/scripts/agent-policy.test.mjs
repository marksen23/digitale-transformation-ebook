import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  REQUIRED_SECTIONS,
  STRING_SCAN_EXEMPT_PATHS,
  TEMPLATE_EXEMPT_LOGINS,
  addedLinesByPath,
  collectErrors,
  findForbiddenPaths,
  findForbiddenStrings,
  isTemplateExemptLogin,
  loadPolicy,
  pullRequestFromEvent,
  validatePrBody,
} from './agent-policy.mjs'

const VERBOTENE_SCHRIFT = ['Moderne', 'Fraktur'].join(' ')
const ERLAUBTE_SCHRIFT = 'UnifrakturMaguntia'
const METAWERK_BODY =
  'Maschinell erzeugt, Status raw, nicht geprüft. Lesen, dann entscheiden.'

const template = readFileSync(
  new URL('../pull_request_template.md', import.meta.url),
  'utf8',
)

const valid = [
  '## Intent',
  'Agent-Policy-Gate anlegen. · Auftraggeber/Kanal: Markus direkt',
  '',
  '## Akzeptanzkriterien',
  '- [x] Die fünf Abschnitte sind geprüft',
  '',
  '## Ziel',
  '- [x] nur PR',
  '- [ ] Merge in main',
  '- [ ] lokal Coolify',
  '- [ ] Render live',
  '',
  '„Render live“ nur mit Markus\' direkter Freigabe oder einem GitHub-Review.',
  '',
  '## Risiken',
  'Migration: nein · Mail: nein · Credentials: nein · externe Dienste: nein',
  '',
  '## Evidence',
  'Head-SHA: abcdef · CI-Lauf: lokal · Checks: Tests grün',
  '',
].join('\n')

test('fünf Überschriften', () => {
  assert.deepEqual(REQUIRED_SECTIONS, [
    'Intent',
    'Akzeptanzkriterien',
    'Ziel',
    'Risiken',
    'Evidence',
  ])
})

test('gültiger Text', () => {
  assert.deepEqual(validatePrBody(valid, template), { ok: true, errors: [] })
})

test('HTML-Kommentare und weitere Abschnitte bleiben gültig', () => {
  const body = [
    '<!-- CURSOR_AGENT_PR_BODY_BEGIN -->',
    valid,
    '## Vorschlag Branch-Schutz (nicht gesetzt)',
    'Nicht gesetzt.',
    '## Vorschlag Deploy-Gate Render (nicht gesetzt)',
    'Nicht gesetzt.',
    '<!-- CURSOR_AGENT_PR_BODY_END -->',
    '<div>Footer</div>',
  ].join('\n')
  assert.deepEqual(validatePrBody(body, template), { ok: true, errors: [] })
})

test('fehlender Abschnitt', () => {
  const body = valid.replace(/## Evidence\n[\s\S]*$/, '').trimEnd()
  const result = validatePrBody(body, template)
  assert.equal(result.ok, false)
  assert.deepEqual(result.errors, ['Abschnitt "Evidence" fehlt.'])
})

test('leerer Abschnitt', () => {
  const body = valid.replace(
    'Agent-Policy-Gate anlegen. · Auftraggeber/Kanal: Markus direkt',
    '   ',
  )
  const result = validatePrBody(body, template)
  assert.equal(result.ok, false)
  assert.deepEqual(result.errors, ['Abschnitt "Intent" ist leer.'])
})

test('kein Ziel angekreuzt', () => {
  const body = valid.replace(
    '- [x] nur PR',
    '- [ ] nur PR, bewusst nicht angekreuzt',
  )
  const result = validatePrBody(body, template)
  assert.equal(result.ok, false)
  assert.deepEqual(result.errors, [
    'Im Abschnitt "Ziel" ist kein Kästchen angekreuzt.',
  ])
})

test('die Vorlage allein ist nur Platzhalter', () => {
  const result = validatePrBody(template, template)
  assert.equal(result.ok, false)
  assert.deepEqual(result.errors, [
    'Abschnitt "Intent" enthält nur den Platzhalter.',
    'Abschnitt "Akzeptanzkriterien" enthält nur den Platzhalter.',
    'Abschnitt "Ziel" enthält nur den Platzhalter.',
    'Im Abschnitt "Ziel" ist kein Kästchen angekreuzt.',
    'Abschnitt "Risiken" enthält nur den Platzhalter.',
    'Abschnitt "Evidence" enthält nur den Platzhalter.',
  ])
})

test('drei Punkte gelten als derselbe Platzhalter', () => {
  const body = template.replaceAll('…', '...')
  const result = validatePrBody(body, template)
  assert.equal(result.ok, false)
  assert.ok(
    result.errors.includes('Abschnitt "Evidence" enthält nur den Platzhalter.'),
  )
})

test('Render-live-Hinweis steht in der Vorlage', () => {
  assert.match(
    template,
    /„Render live“ nur mit Markus' direkter Freigabe oder einem GitHub-Review\./,
  )
  assert.match(template, /- \[ \] nur PR/)
  assert.match(template, /- \[ \] Merge in main/)
  assert.match(template, /- \[ \] lokal Coolify/)
  assert.match(template, /- \[ \] Render live/)
})

test('forbiddenPaths trifft exakt und unterscheidet Großschreibung', () => {
  assert.deepEqual(
    findForbiddenPaths(
      ['Apps/api/src/app.ts', 'apps/api/src/app.ts'],
      ['apps/api/src/app.ts'],
    ),
    ['apps/api/src/app.ts'],
  )
  assert.deepEqual(findForbiddenPaths(['apps/api/src/app.ts'], []), [])
  assert.deepEqual(
    findForbiddenPaths(['apps/api/src/app.ts'], ['apps/api']),
    [],
  )
})

test('Dateiname wird exakt und groß-/kleinschreibungsgenau getroffen', () => {
  assert.deepEqual(
    findForbiddenPaths(
      ['Speisekarte.html', 'speisekarte.html', 'SPEISEKARTE.html'],
      ['Speisekarte.html'],
    ),
    ['Speisekarte.html'],
  )
  assert.deepEqual(
    findForbiddenPaths(
      ['ordner/Speisekarte.html', 'ordner/speisekarte.html'],
      ['Speisekarte.html'],
    ),
    ['ordner/Speisekarte.html'],
  )
  assert.deepEqual(
    findForbiddenPaths(['speisekarte.html'], ['Speisekarte.html']),
    [],
  )
})

test('die mitgelieferte Policy nennt keine verbotenen Pfade oder Zeichenketten', () => {
  const raw = readFileSync(
    new URL('../agent-policy.json', import.meta.url),
    'utf8',
  )
  assert.deepEqual(loadPolicy(raw), {
    forbiddenPaths: [],
    forbiddenStrings: [],
  })
  assert.equal(raw.includes(VERBOTENE_SCHRIFT), false)
})

test('forbiddenPaths und forbiddenStrings lehnen ungültige Werte ab', () => {
  assert.throws(
    () => loadPolicy('{"forbiddenPaths":[""]}'),
    /forbiddenPaths in \.github\/agent-policy\.json muss eine Liste nicht leerer Zeichenketten sein/,
  )
  assert.throws(
    () => loadPolicy('{"forbiddenStrings":[""]}'),
    /forbiddenStrings in \.github\/agent-policy\.json muss eine Liste nicht leerer Zeichenketten sein/,
  )
})

test('hinzugefügte Zeilen: verbotene Schrift trifft, erlaubte Schrift nicht', () => {
  const diff = [
    'diff --git a/speisekarte.html b/speisekarte.html',
    '--- a/speisekarte.html',
    '+++ b/speisekarte.html',
    '@@ -1 +1 @@',
    '-' + 'alt ' + VERBOTENE_SCHRIFT,
    '+' + ERLAUBTE_SCHRIFT,
    'diff --git a/assets/css/style.css b/assets/css/style.css',
    '--- a/assets/css/style.css',
    '+++ b/assets/css/style.css',
    '@@ -1,0 +1 @@',
    '+' + 'font-family: ' + VERBOTENE_SCHRIFT + ';',
    'diff --git "a/note board.css" "b/note board.css"',
    '--- "a/note board.css"',
    '+++ "b/note board.css"',
    '@@ -1,0 +1 @@',
    '+moderne fraktur',
  ].join('\n')
  const added = addedLinesByPath(diff)
  assert.deepEqual(added.get('speisekarte.html'), [ERLAUBTE_SCHRIFT])
  assert.deepEqual(findForbiddenPaths([...added.keys()], ['Speisekarte.html']), [])
  const hits = findForbiddenStrings(added, [VERBOTENE_SCHRIFT])
  assert.deepEqual(hits, [
    { path: 'assets/css/style.css', needle: VERBOTENE_SCHRIFT },
  ])
})

test('die Policy-Datei ist vom Zeichenketten-Scan ausgenommen', () => {
  assert.deepEqual(
    findForbiddenStrings(
      new Map([['.github/agent-policy.json', ['font-family: ' + VERBOTENE_SCHRIFT]]]),
      [VERBOTENE_SCHRIFT],
    ),
    [],
  )
  assert.deepEqual(
    findForbiddenStrings(
      new Map([['index.html', ['font-family: ' + VERBOTENE_SCHRIFT]]]),
      [VERBOTENE_SCHRIFT],
      [],
    ).map((hit) => hit.path),
    ['index.html'],
  )
  assert.deepEqual(STRING_SCAN_EXEMPT_PATHS, ['.github/agent-policy.json'])
})

test('Quelltext des Checks enthält die hanffs-Schrift nicht als Klartext', () => {
  for (const relative of [
    './agent-policy.mjs',
    './agent-policy.test.mjs',
    './event-log.mjs',
    './event-log.test.mjs',
    '../agent-policy.json',
    '../pull_request_template.md',
    '../workflows/agent-policy.yml',
  ]) {
    const raw = readFileSync(new URL(relative, import.meta.url), 'utf8')
    assert.equal(raw.includes(VERBOTENE_SCHRIFT), false, relative)
  }
})

test('github-actions[bot] besteht ohne Vorlage, andere Autoren nicht', () => {
  assert.deepEqual(TEMPLATE_EXEMPT_LOGINS, [
    'github-actions[bot]',
    'dependabot[bot]',
  ])
  const bot = collectErrors({
    body: METAWERK_BODY,
    template,
    login: 'github-actions[bot]',
  })
  assert.equal(bot.ok, true)
  assert.equal(bot.templateExempt, true)
  assert.deepEqual(bot.errors, [])

  const human = collectErrors({
    body: METAWERK_BODY,
    template,
    login: 'marksen23',
  })
  assert.equal(human.ok, false)
  assert.equal(human.templateExempt, false)
  assert.ok(human.errors.some((error) => error.includes('Intent')))

  assert.equal(isTemplateExemptLogin('github-actions[bot] '), false)
  assert.equal(isTemplateExemptLogin('GitHub-Actions[bot]'), false)
  assert.equal(isTemplateExemptLogin('corpus-guardian-bot'), false)
})

const DEPENDABOT_BODY =
  'Bumps [nanoid](https://github.com/ai/nanoid) from 5.1.7 to 6.0.2.'

test('dependabot[bot] besteht ohne Vorlage, Pfad- und Zeichenkettenregeln bleiben', () => {
  assert.equal(isTemplateExemptLogin('dependabot[bot]'), true)
  assert.equal(isTemplateExemptLogin('Dependabot[bot]'), false)
  assert.equal(isTemplateExemptLogin('dependabot[bot] '), false)
  assert.equal(isTemplateExemptLogin('dependabot'), false)

  const bot = collectErrors({
    body: DEPENDABOT_BODY,
    template,
    login: 'dependabot[bot]',
  })
  assert.equal(bot.ok, true)
  assert.equal(bot.templateExempt, true)
  assert.deepEqual(bot.errors, [])

  const human = collectErrors({
    body: DEPENDABOT_BODY,
    template,
    login: 'marksen23',
  })
  assert.equal(human.ok, false)
  assert.equal(human.templateExempt, false)
  assert.ok(human.errors.some((error) => error.includes('Intent')))

  const added = new Map([['render.yaml', ['autoDeploy: no']]])
  const guarded = collectErrors({
    body: DEPENDABOT_BODY,
    template,
    login: 'dependabot[bot]',
    changedPaths: ['render.yaml'],
    addedByPath: added,
    policy: {
      forbiddenPaths: ['render.yaml'],
      forbiddenStrings: ['autoDeploy: no'],
    },
  })
  assert.equal(guarded.templateExempt, true)
  assert.equal(guarded.ok, false)
  assert.deepEqual(guarded.errors, [
    'Verbotener Pfad wurde geändert: render.yaml',
    'Verbotene Zeichenkette in hinzugefügter Zeile (render.yaml): autoDeploy: no',
  ])
})

test('die Vorlage-Ausnahme hebt Pfad- und Zeichenkettenregeln nicht auf', () => {
  const added = new Map([['render.yaml', ['autoDeploy: no']]])
  const result = collectErrors({
    body: METAWERK_BODY,
    template,
    login: 'github-actions[bot]',
    changedPaths: ['render.yaml'],
    addedByPath: added,
    policy: {
      forbiddenPaths: ['render.yaml'],
      forbiddenStrings: ['autoDeploy: no'],
    },
  })
  assert.equal(result.templateExempt, true)
  assert.equal(result.ok, false)
  assert.deepEqual(result.errors, [
    'Verbotener Pfad wurde geändert: render.yaml',
    'Verbotene Zeichenkette in hinzugefügter Zeile (render.yaml): autoDeploy: no',
  ])
})

test('der Autor wird aus der Event-Datei gelesen', () => {
  const parsed = pullRequestFromEvent({
    pull_request: {
      body: null,
      user: { login: 'github-actions[bot]' },
    },
  })
  assert.deepEqual(parsed, { body: '', login: 'github-actions[bot]' })
  assert.equal(pullRequestFromEvent({}), null)
  assert.equal(pullRequestFromEvent(null), null)
})

test('der Workflow setzt den Check-Namen und liest den PR-Text nicht aus der Shell', () => {
  const yml = readFileSync(
    new URL('../workflows/agent-policy.yml', import.meta.url),
    'utf8',
  )
  const source = readFileSync(new URL('./agent-policy.mjs', import.meta.url), 'utf8')
  assert.match(yml, /^name: agent-policy$/m)
  assert.match(yml, /types: \[opened, edited, synchronize, reopened\]/)
  assert.match(yml, /branches: \[main\]/)
  assert.match(yml, /contents: read/)
  assert.match(yml, /pull-requests: read/)
  assert.match(yml, / {2}agent-policy:\n {4}name: agent-policy/)
  assert.match(yml, /node --test \.github\/scripts\/agent-policy\.test\.mjs/)
  assert.match(yml, /node --test \.github\/scripts\/agent-policy\.test\.mjs \.github\/scripts\/event-log\.test\.mjs/)
  assert.match(yml, /fetch-depth: 0/)
  assert.match(yml, /BASE_SHA:/)
  assert.match(yml, /HEAD_SHA:/)
  assert.match(source, /validateEventsJsonlChange/)
  assert.match(source, /EVENTS_PATH/)
  assert.equal(yml.includes('pull_request.body'), false)
  assert.equal(yml.includes('pull_request.title'), false)
  assert.equal(yml.includes('pull_request.user'), false)
  assert.match(source, /GITHUB_EVENT_PATH/)
  assert.equal(source.includes("execFileSync(\n    'sh'"), false)
  assert.equal(source.includes('biome'), false)
})
