import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  loadEventSchema,
  splitJsonlLines,
  validateEventsJsonlChange,
} from './event-log.mjs'

const schema = loadEventSchema()
const sha40 = 'ab'.repeat(20)

function sampleEvent(overrides = {}) {
  return {
    ts: '2026-12-18T12:00:00Z',
    event_type: 'approval',
    actor: 'marksen23',
    repo: 'marksen23/digitale-transformation-ebook',
    pr: 1,
    sha: null,
    target: 'pr',
    action: 'merge',
    approval_ref: 'Markus direkt',
    evidence: [],
    outcome: null,
    acceptance: null,
    attempt: 1,
    deviations: null,
    ...overrides,
  }
}

function jsonl(events) {
  return events.length === 0
    ? ''
    : `${events.map((entry) => JSON.stringify(entry)).join('\n')}\n`
}

function checkChange(baseText, headText, changed = true) {
  return validateEventsJsonlChange({
    changed,
    baseText,
    headText,
    schema,
  })
}

function lineError(event, text) {
  const result = checkChange('', jsonl([event]))
  assert.equal(result.ok, false)
  assert.deepEqual(result.errors, [`Zeile 1: ${text}`])
}

test('das Schema ist Draft 2020-12 und nennt die Pflichtfelder', () => {
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema')
  assert.equal(
    schema.$id,
    'https://github.com/marksen23/digitale-transformation-ebook/ops/events.schema.json',
  )
  assert.equal(schema.additionalProperties, false)
  assert.deepEqual(schema.required, [
    'ts',
    'event_type',
    'actor',
    'repo',
    'pr',
    'sha',
    'target',
    'action',
    'approval_ref',
    'evidence',
    'outcome',
    'acceptance',
    'attempt',
    'deviations',
  ])
  assert.deepEqual(schema.properties.event_type.enum, [
    'approval',
    'execution',
    'outcome',
    'recovery',
  ])
  assert.deepEqual(schema.properties.target.enum, [
    'pr',
    'main',
    'local',
    'coolify',
    'render',
    'branch-protection',
    'other',
  ])
  assert.deepEqual(schema.properties.outcome.enum, [
    'SUCCEEDED',
    'FAILED',
    'UNKNOWN',
    'ERROR',
    null,
  ])
  assert.equal(schema.properties.repo.pattern, '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$')
  assert.equal(schema.properties.actor.minLength, 1)
  assert.equal(schema.properties.action.minLength, 1)
  assert.equal(schema.properties.pr.exclusiveMinimum, 0)
  assert.equal(schema.properties.attempt.minimum, 1)
  assert.equal(schema.if.properties.event_type.const, 'outcome')
  assert.deepEqual(schema.then.properties.outcome.enum, [
    'SUCCEEDED',
    'FAILED',
    'UNKNOWN',
    'ERROR',
  ])
})

test('das Beispiel in ops/README.md erfüllt das Schema', () => {
  const readme = readFileSync(
    new URL('../../ops/README.md', import.meta.url),
    'utf8',
  )
  const match = /```json\n([\s\S]*?)\n```/.exec(readme)
  assert.ok(match)
  assert.deepEqual(checkChange('', `${match[1]}\n`), { ok: true, errors: [] })
})

test('das eingecheckte Log enthält nur schema-gültige Zeilen', () => {
  const text = readFileSync(
    new URL('../../ops/events.jsonl', import.meta.url),
    'utf8',
  )
  assert.deepEqual(checkChange('', text), { ok: true, errors: [] })
})

test('Zeilenenden ohne Inhalt zählen nicht als weitere Zeile', () => {
  assert.deepEqual(splitJsonlLines(''), [])
  assert.deepEqual(splitJsonlLines('a\n'), ['a'])
  assert.deepEqual(splitJsonlLines('a\nb'), ['a', 'b'])
  assert.deepEqual(splitJsonlLines('a\n\nb\n'), ['a', '', 'b'])
})

test('gültige neue Zeilen der vier Ereignistypen', () => {
  const events = [
    sampleEvent(),
    sampleEvent({
      event_type: 'execution',
      actor: 'code-assist',
      target: 'local',
      action: 'deploy',
      evidence: ['compose:smoke'],
      sha: sha40,
      pr: null,
    }),
    sampleEvent({
      event_type: 'outcome',
      actor: 'cloud-agent',
      target: 'render',
      action: 'deploy',
      evidence: ['ci:check'],
      outcome: 'SUCCEEDED',
      acceptance: true,
      sha: sha40.toUpperCase(),
      deviations: 'kein Deploy in diesem PR',
      ts: '2026-12-18T13:00:00.123+01:00',
    }),
    sampleEvent({
      event_type: 'recovery',
      target: 'branch-protection',
      action: 'branch-protection',
      outcome: 'FAILED',
      acceptance: false,
      attempt: 2,
      ts: '2024-02-29T23:59:59-05:30',
    }),
    sampleEvent({ event_type: 'execution', outcome: 'UNKNOWN', target: 'main' }),
    sampleEvent({
      event_type: 'recovery',
      outcome: 'ERROR',
      target: 'coolify',
      ts: '2026-12-18T12:00:00+00:00',
    }),
    sampleEvent({
      event_type: 'execution',
      target: 'other',
      action: 'note',
      approval_ref: null,
      deviations: '',
    }),
  ]
  assert.deepEqual(checkChange('', jsonl(events)), { ok: true, errors: [] })
})

test('eine gültige Zeile darf ans Ende eines bestehenden Logs', () => {
  const first = sampleEvent()
  const second = sampleEvent({ actor: 'code-assist', action: 'deploy' })
  const added = sampleEvent({
    event_type: 'outcome',
    outcome: 'SUCCEEDED',
    acceptance: true,
    evidence: ['ci:agent-policy'],
    sha: sha40,
    attempt: 2,
  })
  const base = jsonl([first, second])
  assert.deepEqual(checkChange(base, jsonl([first, second, added])), {
    ok: true,
    errors: [],
  })
  const lone = JSON.stringify(first)
  assert.deepEqual(checkChange(lone, `${lone}\n${JSON.stringify(added)}\n`), {
    ok: true,
    errors: [],
  })
})

test('leeres Log und gleicher Inhalt bleiben gültig', () => {
  assert.deepEqual(checkChange('', ''), { ok: true, errors: [] })
  const text = jsonl([sampleEvent()])
  assert.deepEqual(checkChange(text, text), { ok: true, errors: [] })
  const raw = JSON.stringify(sampleEvent())
  assert.deepEqual(checkChange(raw, `${raw}\n`), { ok: true, errors: [] })
})

test('ohne Änderung der Datei entfällt der Append-only-Vergleich', () => {
  const head = jsonl([sampleEvent()])
  assert.deepEqual(checkChange('gelöschte zeile\n', head, false), {
    ok: true,
    errors: [],
  })
})

test('ohne Änderung der Datei bleibt jede Zeile am Schema', () => {
  const result = checkChange('', 'kein json\n', false)
  assert.equal(result.ok, false)
  assert.deepEqual(result.errors, ['Zeile 1: kein gültiges JSON.'])
})

test('vorhandene Zeilen werden mit den neuen gegen das Schema geprüft', () => {
  const base = 'kein json\n'
  const head = `${base}${JSON.stringify(sampleEvent())}\n`
  assert.deepEqual(checkChange(base, head), {
    ok: false,
    errors: ['Zeile 1: kein gültiges JSON.'],
  })
  assert.deepEqual(checkChange(base, `${base}{]\n`), {
    ok: false,
    errors: ['Zeile 1: kein gültiges JSON.', 'Zeile 2: kein gültiges JSON.'],
  })
})

test('eine gelöschte Zeile verletzt Append-only', () => {
  const lines = [
    sampleEvent(),
    sampleEvent({ actor: 'code-assist' }),
    sampleEvent({ actor: 'cloud-agent' }),
  ]
  const base = jsonl(lines)
  assert.deepEqual(checkChange(base, jsonl([lines[0], lines[2]])), {
    ok: false,
    errors: ['Append-only verletzt: bestehende Zeile 2 wurde gelöscht.'],
  })
  assert.deepEqual(checkChange(base, jsonl([lines[0], lines[1]])), {
    ok: false,
    errors: ['Append-only verletzt: bestehende Zeile 3 wurde gelöscht.'],
  })
  assert.deepEqual(checkChange(base, jsonl([lines[1], lines[2]])), {
    ok: false,
    errors: ['Append-only verletzt: bestehende Zeile 1 wurde gelöscht.'],
  })
  assert.deepEqual(checkChange(base, ''), {
    ok: false,
    errors: ['Append-only verletzt: bestehende Zeile 1 wurde gelöscht.'],
  })
})

test('eine veränderte Zeile verletzt Append-only', () => {
  const lines = [
    sampleEvent(),
    sampleEvent({ actor: 'code-assist' }),
    sampleEvent({ actor: 'cloud-agent' }),
  ]
  const edited = sampleEvent({
    actor: 'code-assist',
    deviations: 'umgeschrieben',
  })
  assert.deepEqual(
    checkChange(jsonl(lines), jsonl([lines[0], edited, lines[2]])),
    {
      ok: false,
      errors: ['Append-only verletzt: bestehende Zeile 2 wurde verändert.'],
    },
  )
  assert.deepEqual(checkChange('kein json\n', jsonl([sampleEvent()])), {
    ok: false,
    errors: ['Append-only verletzt: bestehende Zeile 1 wurde verändert.'],
  })
})

test('eine Einfügung mitten in der Datei verletzt Append-only', () => {
  const lines = [
    sampleEvent(),
    sampleEvent({ actor: 'code-assist' }),
    sampleEvent({ actor: 'cloud-agent' }),
  ]
  const inserted = sampleEvent({
    event_type: 'execution',
    action: 'deploy',
    target: 'local',
    evidence: ['log:1'],
  })
  assert.deepEqual(
    checkChange(jsonl(lines), jsonl([lines[0], lines[1], inserted, lines[2]])),
    {
      ok: false,
      errors: [
        'Append-only verletzt: Zeile 3 wurde mitten in die Datei eingefügt.',
      ],
    },
  )
  assert.deepEqual(checkChange(jsonl(lines), jsonl([inserted, ...lines])), {
    ok: false,
    errors: [
      'Append-only verletzt: Zeile 1 wurde vor den bestehenden Zeilen eingefügt.',
    ],
  })
})

test('jedes Pflichtfeld wird verlangt', () => {
  for (const key of schema.required) {
    const value = sampleEvent()
    delete value[key]
    const result = checkChange('', jsonl([value]))
    assert.equal(result.ok, false, key)
    assert.ok(
      result.errors.includes(`Zeile 1: ${key}: Pflichtfeld fehlt.`),
      `${key}: ${result.errors.join(' | ')}`,
    )
  }
})

test('leere und falsch typisierte Felder fallen durch', () => {
  lineError(sampleEvent({ actor: '' }), 'actor: darf nicht leer sein.')
  lineError(sampleEvent({ action: '' }), 'action: darf nicht leer sein.')
  lineError(sampleEvent({ actor: 1 }), 'actor: muss eine Zeichenkette sein.')
  lineError(
    sampleEvent({ repo: 'digitale-transformation-ebook' }),
    'repo: entspricht nicht dem Muster.',
  )
  lineError(
    sampleEvent({ repo: 'marksen23/digitale-transformation-ebook/ops' }),
    'repo: entspricht nicht dem Muster.',
  )
  lineError(sampleEvent({ pr: 0 }), 'pr: muss größer als 0 sein.')
  lineError(sampleEvent({ pr: -1 }), 'pr: muss größer als 0 sein.')
  lineError(sampleEvent({ pr: 1.5 }), 'pr: muss eine Ganzzahl oder null sein.')
  lineError(sampleEvent({ pr: '1' }), 'pr: muss eine Ganzzahl oder null sein.')
  lineError(sampleEvent({ sha: 'abc' }), 'sha: entspricht nicht dem Muster.')
  lineError(
    sampleEvent({ sha: 'a'.repeat(39) }),
    'sha: entspricht nicht dem Muster.',
  )
  lineError(
    sampleEvent({ sha: 'g'.repeat(40) }),
    'sha: entspricht nicht dem Muster.',
  )
  lineError(sampleEvent({ attempt: 0 }), 'attempt: muss mindestens 1 sein.')
  lineError(sampleEvent({ attempt: 1.5 }), 'attempt: muss eine Ganzzahl sein.')
  lineError(
    sampleEvent({ evidence: 'ci:check' }),
    'evidence: muss eine Liste sein.',
  )
  lineError(
    sampleEvent({ evidence: [1] }),
    'evidence[0]: muss eine Zeichenkette sein.',
  )
  lineError(
    sampleEvent({ acceptance: 'ja' }),
    'acceptance: muss ein Wahrheitswert oder null sein.',
  )
  lineError(
    sampleEvent({ approval_ref: 1 }),
    'approval_ref: muss eine Zeichenkette oder null sein.',
  )
  lineError(
    sampleEvent({ deviations: 1 }),
    'deviations: muss eine Zeichenkette oder null sein.',
  )
  lineError(
    sampleEvent({ event_type: 'nope' }),
    'event_type: "nope" ist nicht erlaubt.',
  )
  lineError(
    sampleEvent({ target: 'prod' }),
    'target: "prod" ist nicht erlaubt.',
  )
  lineError(
    sampleEvent({ outcome: 'NOPE' }),
    'outcome: "NOPE" ist nicht erlaubt.',
  )
  lineError(
    { ...sampleEvent(), note: 'extra' },
    'note: zusätzliches Feld ist nicht erlaubt.',
  )
})

test('Zeitstempel brauchen eine Zeitzone und ein echtes Datum', () => {
  for (const ts of [
    '2026-12-18T12:00:00',
    '2026-12-18T12:00:00z',
    '2026-12-18 12:00:00Z',
    '2026-02-31T00:00:00Z',
    '2026-02-29T00:00:00Z',
    '2026-12-18T24:00:00Z',
    'gestern',
  ]) {
    lineError(
      sampleEvent({ ts }),
      'ts: ist kein ISO-8601-Zeitstempel mit Zeitzone.',
    )
  }
})

test('outcome-Ereignisse brauchen ein gesetztes Ergebnis', () => {
  lineError(
    sampleEvent({ event_type: 'outcome', outcome: null }),
    'outcome: null ist nicht erlaubt.',
  )
  for (const outcome of ['SUCCEEDED', 'FAILED', 'UNKNOWN', 'ERROR']) {
    assert.deepEqual(
      checkChange('', jsonl([sampleEvent({ event_type: 'outcome', outcome })])),
      { ok: true, errors: [] },
    )
  }
  assert.deepEqual(
    checkChange(
      '',
      jsonl([sampleEvent({ event_type: 'approval', outcome: null })]),
    ),
    { ok: true, errors: [] },
  )
})

test('neue Zeile mit ungültigem JSON oder leerem Inhalt', () => {
  const base = jsonl([sampleEvent()])
  assert.deepEqual(checkChange(base, `${base}{]\n`), {
    ok: false,
    errors: ['Zeile 2: kein gültiges JSON.'],
  })
  assert.deepEqual(checkChange(base, `${base}\n`), {
    ok: false,
    errors: ['Zeile 2: leer.'],
  })
  assert.deepEqual(checkChange('', '[]\n'), {
    ok: false,
    errors: ['Zeile 1: Ereignis: muss ein Objekt sein.'],
  })
  assert.deepEqual(checkChange('', 'null\n'), {
    ok: false,
    errors: ['Zeile 1: Ereignis: muss ein Objekt sein.'],
  })
})

test('die Zeilennummer zählt die ganze Datei', () => {
  const base = jsonl([sampleEvent()])
  const broken = sampleEvent()
  delete broken.repo
  assert.deepEqual(checkChange(base, `${base}${JSON.stringify(broken)}\n`), {
    ok: false,
    errors: ['Zeile 2: repo: Pflichtfeld fehlt.'],
  })
})

test('mehrere ungültige Felder werden zusammen gemeldet', () => {
  const result = checkChange(
    '',
    jsonl([sampleEvent({ actor: '', pr: 0, event_type: 'nope' })]),
  )
  assert.deepEqual(result.errors, [
    'Zeile 1: event_type: "nope" ist nicht erlaubt.',
    'Zeile 1: actor: darf nicht leer sein.',
    'Zeile 1: pr: muss größer als 0 sein.',
  ])
})

test('unbekannter Schema-Schlüssel bricht ab', () => {
  assert.throws(
    () =>
      validateEventsJsonlChange({
        changed: true,
        baseText: '',
        headText: '{}\n',
        schema: { not: {} },
      }),
    /wird nicht unterstützt/,
  )
})
