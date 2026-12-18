import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const SCHEMA_PATH = join(SCRIPT_DIR, '..', '..', 'ops', 'events.schema.json')

export const EVENTS_PATH = 'ops/events.jsonl'

const SUPPORTED = new Set([
  '$schema',
  '$id',
  'title',
  'description',
  'type',
  'enum',
  'const',
  'required',
  'properties',
  'additionalProperties',
  'minLength',
  'minimum',
  'exclusiveMinimum',
  'pattern',
  'format',
  'items',
  'if',
  'then',
])

const TYPES = new Set([
  'string',
  'integer',
  'number',
  'boolean',
  'array',
  'object',
  'null',
])

const DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-](\d{2}):(\d{2}))$/

const TYPE_PHRASE = {
  string: 'eine Zeichenkette',
  integer: 'eine Ganzzahl',
  number: 'eine Zahl',
  boolean: 'ein Wahrheitswert',
  array: 'eine Liste',
  object: 'ein Objekt',
  null: 'null',
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function typePhrase(types) {
  return types.map((type) => TYPE_PHRASE[type] ?? type).join(' oder ')
}

function matchesType(value, type) {
  switch (type) {
    case 'string':
      return typeof value === 'string'
    case 'boolean':
      return typeof value === 'boolean'
    case 'null':
      return value === null
    case 'array':
      return Array.isArray(value)
    case 'object':
      return isPlainObject(value)
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value)
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
    default:
      return false
  }
}

function childPath(parent, key) {
  return parent === 'Ereignis' ? key : `${parent}.${key}`
}

/**
 * Echte Kalendertage. Date.parse schiebt 31. Februar still auf März.
 * Draft 2020-12 behandelt format sonst nur als Anmerkung; der Check erzwingt es.
 */
function isDateTime(value) {
  const match = DATE_TIME.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  const zone = match[8]
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return false
  }
  if (zone !== 'Z') {
    const offsetHour = Number(match[9])
    const offsetMinute = Number(match[10])
    if (offsetHour > 23 || offsetMinute > 59) return false
  }
  const utc = new Date(Date.UTC(year, month - 1, day))
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  )
}

function assertSupportedSchema(schema, path = 'schema') {
  if (!isPlainObject(schema)) {
    throw new Error(`${path} muss ein Objekt sein.`)
  }
  for (const key of Object.keys(schema)) {
    if (!SUPPORTED.has(key)) {
      throw new Error(`Schema-Schlüssel "${key}" wird nicht unterstützt.`)
    }
  }
  if ('type' in schema) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type]
    for (const type of types) {
      if (!TYPES.has(type)) {
        throw new Error(`Schema-Typ "${type}" wird nicht unterstützt.`)
      }
    }
  }
  if (
    'additionalProperties' in schema &&
    typeof schema.additionalProperties !== 'boolean'
  ) {
    throw new Error('additionalProperties als Schema wird nicht unterstützt.')
  }
  if ('format' in schema && schema.format !== 'date-time') {
    throw new Error(`Schema-Format "${schema.format}" wird nicht unterstützt.`)
  }
  if (schema.items) assertSupportedSchema(schema.items, `${path}.items`)
  if (isPlainObject(schema.properties)) {
    for (const [key, value] of Object.entries(schema.properties)) {
      assertSupportedSchema(value, `${path}.properties.${key}`)
    }
  }
  if (schema.if) assertSupportedSchema(schema.if, `${path}.if`)
  if (schema.then) assertSupportedSchema(schema.then, `${path}.then`)
}

export function loadEventSchema() {
  let text
  try {
    text = readFileSync(SCHEMA_PATH, 'utf8')
  } catch {
    throw new Error('ops/events.schema.json fehlt.')
  }
  let schema
  try {
    schema = JSON.parse(text)
  } catch {
    throw new Error('ops/events.schema.json enthält kein gültiges JSON.')
  }
  assertSupportedSchema(schema)
  return schema
}

function allowsType(instance, schema, path, errors) {
  if (!('type' in schema)) return true
  const types = Array.isArray(schema.type) ? schema.type : [schema.type]
  if (types.some((type) => matchesType(instance, type))) return true
  errors.push(`${path}: muss ${typePhrase(types)} sein.`)
  return false
}

function checkEnum(instance, schema, path, errors) {
  if (!Array.isArray(schema.enum)) return
  if (schema.enum.some((entry) => sameJson(entry, instance))) return
  errors.push(`${path}: ${JSON.stringify(instance)} ist nicht erlaubt.`)
}

function checkConst(instance, schema, path, errors) {
  if (!Object.hasOwn(schema, 'const')) return
  if (sameJson(instance, schema.const)) return
  errors.push(`${path}: muss ${JSON.stringify(schema.const)} sein.`)
}

function checkNumber(instance, schema, path, errors) {
  if (typeof instance !== 'number') return
  if (
    typeof schema.exclusiveMinimum === 'number' &&
    instance <= schema.exclusiveMinimum
  ) {
    errors.push(`${path}: muss größer als ${schema.exclusiveMinimum} sein.`)
  }
  if (typeof schema.minimum === 'number' && instance < schema.minimum) {
    errors.push(`${path}: muss mindestens ${schema.minimum} sein.`)
  }
}

function checkString(instance, schema, path, errors) {
  if (typeof instance !== 'string') return
  if (
    typeof schema.minLength === 'number' &&
    instance.length < schema.minLength
  ) {
    errors.push(
      schema.minLength === 1 && instance.length === 0
        ? `${path}: darf nicht leer sein.`
        : `${path}: muss mindestens ${schema.minLength} Zeichen haben.`,
    )
  }
  let patternOk = true
  if (typeof schema.pattern === 'string') {
    let regex
    try {
      regex = new RegExp(schema.pattern, 'u')
    } catch {
      throw new Error(`Schema-Muster für ${path} ist kein gültiger Ausdruck.`)
    }
    patternOk = regex.test(instance)
  }
  const formatOk = schema.format !== 'date-time' || isDateTime(instance)
  if (schema.format === 'date-time' && (!patternOk || !formatOk)) {
    errors.push(`${path}: ist kein ISO-8601-Zeitstempel mit Zeitzone.`)
    return
  }
  if (!patternOk) errors.push(`${path}: entspricht nicht dem Muster.`)
}

function checkObject(instance, schema, path, errors) {
  if (!isPlainObject(instance)) return
  if (Array.isArray(schema.required)) {
    for (const key of schema.required) {
      if (!Object.hasOwn(instance, key)) {
        errors.push(`${childPath(path, key)}: Pflichtfeld fehlt.`)
      }
    }
  }
  if (isPlainObject(schema.properties)) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      if (!Object.hasOwn(instance, key)) continue
      for (const error of visit(
        instance[key],
        propSchema,
        childPath(path, key),
      )) {
        errors.push(error)
      }
    }
  }
  if (schema.additionalProperties === false) {
    const known = new Set(Object.keys(schema.properties ?? {}))
    for (const key of Object.keys(instance)) {
      if (!known.has(key)) {
        errors.push(
          `${childPath(path, key)}: zusätzliches Feld ist nicht erlaubt.`,
        )
      }
    }
  }
}

function checkArray(instance, schema, path, errors) {
  if (!Array.isArray(instance) || !isPlainObject(schema.items)) return
  instance.forEach((item, index) => {
    for (const error of visit(item, schema.items, `${path}[${index}]`)) {
      errors.push(error)
    }
  })
}

function checkIfThen(instance, schema, path, errors) {
  if (!isPlainObject(schema.if)) return
  if (visit(instance, schema.if, path).length > 0) return
  if (!isPlainObject(schema.then)) return
  for (const error of visit(instance, schema.then, path)) errors.push(error)
}

function visit(instance, schema, path) {
  const errors = []
  if (!allowsType(instance, schema, path, errors)) return errors
  checkEnum(instance, schema, path, errors)
  checkConst(instance, schema, path, errors)
  checkNumber(instance, schema, path, errors)
  checkString(instance, schema, path, errors)
  checkObject(instance, schema, path, errors)
  checkArray(instance, schema, path, errors)
  checkIfThen(instance, schema, path, errors)
  return errors
}

export function splitJsonlLines(text) {
  const lines = String(text ?? '').split('\n')
  if (lines.at(-1) === '') lines.pop()
  return lines
}

function isPrefix(prefix, lines) {
  if (prefix.length > lines.length) return false
  for (let index = 0; index < prefix.length; index++) {
    if (prefix[index] !== lines[index]) return false
  }
  return true
}

function isSubsequence(needle, haystack) {
  let index = 0
  for (const line of haystack) {
    if (index < needle.length && line === needle[index]) index++
  }
  return index === needle.length
}

function firstMismatch(left, right) {
  const limit = Math.min(left.length, right.length)
  for (let index = 0; index < limit; index++) {
    if (left[index] !== right[index]) return index + 1
  }
  return limit + 1
}

function firstMissingLine(baseLines, headLines) {
  let headIndex = 0
  for (let index = 0; index < baseLines.length; index++) {
    if (
      headIndex < headLines.length &&
      baseLines[index] === headLines[headIndex]
    ) {
      headIndex++
      continue
    }
    return index + 1
  }
  return baseLines.length
}

export function checkAppendOnly(baseText, headText) {
  const baseLines = splitJsonlLines(baseText)
  const headLines = splitJsonlLines(headText)
  if (isPrefix(baseLines, headLines)) {
    return {
      ok: true,
      errors: [],
      newLines: headLines.slice(baseLines.length),
    }
  }
  if (
    headLines.length < baseLines.length &&
    isSubsequence(headLines, baseLines)
  ) {
    const lineNo = firstMissingLine(baseLines, headLines)
    return {
      ok: false,
      errors: [
        `Append-only verletzt: bestehende Zeile ${lineNo} wurde gelöscht.`,
      ],
      newLines: [],
    }
  }
  if (isSubsequence(baseLines, headLines)) {
    const lineNo = firstMismatch(baseLines, headLines)
    const place =
      lineNo === 1
        ? 'vor den bestehenden Zeilen eingefügt'
        : 'mitten in die Datei eingefügt'
    return {
      ok: false,
      errors: [`Append-only verletzt: Zeile ${lineNo} wurde ${place}.`],
      newLines: [],
    }
  }
  const lineNo = firstMismatch(baseLines, headLines)
  return {
    ok: false,
    errors: [
      `Append-only verletzt: bestehende Zeile ${lineNo} wurde verändert.`,
    ],
    newLines: [],
  }
}

export function validateEventLine(line, schema, lineNo) {
  assertSupportedSchema(schema)
  if (line.trim() === '') return [`Zeile ${lineNo}: leer.`]
  let value
  try {
    value = JSON.parse(line)
  } catch {
    return [`Zeile ${lineNo}: kein gültiges JSON.`]
  }
  return [...new Set(visit(value, schema, 'Ereignis'))].map(
    (error) => `Zeile ${lineNo}: ${error}`,
  )
}

/**
 * changed === true: Append-only gegen den Base-Stand, danach jede Zeile
 * des Ergebnisses. changed === false: kein Append-only-Vergleich, die
 * Zeilen von headText werden trotzdem gegen das Schema geprüft.
 * Vorhandene und neue Zeilen gelten gleich.
 */
export function validateEventsJsonlChange({
  changed,
  baseText,
  headText,
  schema,
}) {
  if (changed) {
    const append = checkAppendOnly(baseText, headText)
    if (!append.ok) return { ok: false, errors: append.errors }
  }
  const errors = []
  const lines = splitJsonlLines(headText)
  for (let index = 0; index < lines.length; index++) {
    for (const error of validateEventLine(lines[index], schema, index + 1)) {
      errors.push(error)
    }
  }
  return { ok: errors.length === 0, errors }
}
