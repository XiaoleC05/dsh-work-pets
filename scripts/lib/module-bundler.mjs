/**
 * Zero-dependency bundler for the client's static ESM subset.
 *
 * Supported:
 *   import { a, b as c } from './x.js'
 *   export const a = ...
 *   export function f() {}
 *   export async function g() {}
 *   export class C {}
 *   export { local as pub }
 *
 * Rejected at build time:
 *   default / namespace / side-effect imports, bare imports, dynamic import(),
 *   import.meta, export default, export *, re-exports, export let/var,
 *   multiple declarators in `export const a = 1, b = 2`.
 *
 * Each module becomes its own factory scope. The graph is acyclic by contract;
 * imports are snapshots of immutable bindings, taken after the dependency has
 * been evaluated. That matches const/function/class exports but is NOT a live
 * binding, which is why export let/var is rejected.
 */
import { posix } from 'node:path'
import { Script } from 'node:vm'

export class BundleError extends Error {
  constructor(message, options = {}) {
    super(message, options)
    this.name = 'BundleError'
  }
}

const REGEX_PREFIX_KEYWORDS = new Set([
  'return', 'typeof', 'void', 'delete', 'new', 'in', 'of', 'instanceof',
  'case', 'do', 'else', 'yield', 'await', 'throw',
])
const VALUE_KEYWORDS = new Set(['this', 'true', 'false', 'null', 'super'])
const PUNCTUATORS = [
  '>>>=', '...', '===', '!==', '>>>', '**=', '<<=', '>>=', '&&=', '||=', '??=',
  '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=',
  '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>',
]

const isIdStart = ch => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$'
const isIdPart = ch => isIdStart(ch) || (ch >= '0' && ch <= '9')
const isDigit = ch => ch >= '0' && ch <= '9'

function regexAllowed(previous) {
  if (previous === null) return true
  if (previous.type === 'id') {
    if (VALUE_KEYWORDS.has(previous.value)) return false
    return REGEX_PREFIX_KEYWORDS.has(previous.value)
  }
  if (previous.type === 'punct') return ![')', ']', '++', '--'].includes(previous.value)
  return false
}

/* Returns the index after a regex literal, or -1 when this is a division. */
function regexEnd(source, start) {
  let i = start + 1
  let inClass = false
  while (i < source.length) {
    const ch = source[i]
    if (ch === '\\') { i += 2; continue }
    if (ch === '\n' || ch === '\r') return -1
    if (inClass) {
      if (ch === ']') inClass = false
      i++
      continue
    }
    if (ch === '[') { inClass = true; i++; continue }
    if (ch === '/') {
      i++
      while (i < source.length && isIdPart(source[i])) i++
      return i
    }
    i++
  }
  return -1
}

/**
 * Tokenizes enough JavaScript to find module syntax and to ignore anything that
 * only looks like it (comments, strings, templates, regex literals).
 * Tokens inside template `${...}` expressions are tracked for nesting and not emitted.
 */
export function tokenize(source, file = '<module>') {
  const tokens = []
  let i = 0
  let line = 1
  let last = null
  let rawMode = false
  const templates = [] // { start, braceDepth, line }
  const fail = (message, atLine = line) => {
    throw new BundleError(`${file}:${atLine}: ${message}`)
  }

  while (i < source.length) {
    if (rawMode) {
      const ch = source[i]
      if (ch === '\\') {
        if (source[i + 1] === '\n') line++
        i += 2
        continue
      }
      if (ch === '`') {
        const ctx = templates.pop()
        i++
        last = { type: 'template' }
        if (templates.length === 0) {
          tokens.push({ type: 'template', value: '`', start: ctx.start, end: i, line: ctx.line })
        }
        rawMode = false
        continue
      }
      if (ch === '$' && source[i + 1] === '{') {
        templates[templates.length - 1].braceDepth = 0
        rawMode = false
        last = null
        i += 2
        continue
      }
      if (ch === '\n') line++
      i++
      continue
    }

    const ch = source[i]
    if (ch === '\n') { line++; i++; continue }
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f' || ch === '\v' || ch === '\u00a0' || ch === '\ufeff') { i++; continue }
    if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i++
      continue
    }
    if (ch === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2)
      if (end < 0) fail('unterminated block comment')
      for (let k = i; k < end + 2; k++) if (source[k] === '\n') line++
      i = end + 2
      continue
    }
    if (ch === '`') {
      templates.push({ start: i, braceDepth: 0, line })
      i++
      rawMode = true
      continue
    }

    const inExpr = templates.length > 0
    const start = i
    const tokenLine = line
    let token
    if (ch === '"' || ch === "'") {
      const quote = ch
      let raw = ''
      i++
      let closed = false
      while (i < source.length) {
        const c = source[i]
        if (c === '\\') { raw += source.slice(i, i + 2); i += 2; continue }
        if (c === quote) { i++; closed = true; break }
        if (c === '\n' || c === '\r') break
        raw += c
        i++
      }
      if (!closed) fail('unterminated string literal', tokenLine)
      token = { type: 'string', value: raw, start, end: i, line: tokenLine }
      // keep the raw text for regex heuristics, but track escaped newlines for line numbers
      if (raw.includes('\\\n')) line += raw.split('\\\n').length - 1
    } else if (isDigit(ch)) {
      i++
      while (i < source.length && /[0-9A-Za-z_.]/.test(source[i])) i++
      token = { type: 'number', value: source.slice(start, i), start, end: i, line: tokenLine }
    } else if (isIdStart(ch)) {
      i++
      while (i < source.length && isIdPart(source[i])) i++
      token = { type: 'id', value: source.slice(start, i), start, end: i, line: tokenLine }
    } else if (ch === '/' && regexAllowed(last)) {
      const end = regexEnd(source, i)
      if (end > 0) {
        i = end
        token = { type: 'regex', value: source.slice(start, i), start, end: i, line: tokenLine }
      } else {
        i++
        token = { type: 'punct', value: '/', start, end: i, line: tokenLine }
      }
    } else {
      let value = ch
      for (const candidate of PUNCTUATORS) {
        if (source.startsWith(candidate, i)) { value = candidate; break }
      }
      i += value.length
      token = { type: 'punct', value, start, end: i, line: tokenLine }
    }

    if (inExpr) {
      if (token.type === 'id' && token.value === 'import') {
        throw new BundleError(`${file}:${token.line}: dynamic import() and import.meta are not supported inside template expressions`)
      }
      const top = templates[templates.length - 1]
      if (token.type === 'punct') {
        if (token.value === '{') top.braceDepth++
        else if (token.value === '}') {
          if (top.braceDepth === 0) {
            rawMode = true
            last = null
            continue
          }
          top.braceDepth--
        }
      }
      last = token
      continue
    }
    tokens.push(token)
    last = token
  }
  if (templates.length > 0) fail('unterminated template literal')
  return tokens
}

function resolveImport(fromId, specifier) {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
    throw new BundleError(
      `import '${specifier}' is not allowed: only relative modules; React comes from host require('react') in the outer factory`,
    )
  }
  if (!specifier.endsWith('.js')) {
    throw new BundleError(`import '${specifier}' must use an explicit .js extension`)
  }
  const resolved = posix.normalize(posix.join(posix.dirname(fromId), specifier))
  if (resolved === '..' || resolved.startsWith('../') || posix.isAbsolute(resolved)) {
    throw new BundleError(`import '${specifier}' escapes the module root`)
  }
  return resolved
}

function applyEdits(source, edits) {
  const sorted = [...edits].sort((a, b) => a.start - b.start)
  let out = ''
  let cursor = 0
  for (const edit of sorted) {
    if (edit.start < cursor) throw new BundleError('internal: overlapping module edits')
    out += source.slice(cursor, edit.start) + edit.text
    cursor = edit.end
  }
  return out + source.slice(cursor)
}

/**
 * Parses one module: strips its static import/export syntax and collects the
 * export table. The body is kept byte-for-byte otherwise (CRLF normalized).
 */
export function analyzeModule(id, rawSource) {
  const source = rawSource.replace(/\r\n?/g, '\n')
  const tokens = tokenize(source, id)
  const depths = []
  let depth = 0
  for (const token of tokens) {
    if (token.type === 'punct' && (token.value === ')' || token.value === ']' || token.value === '}')) {
      depth = Math.max(0, depth - 1)
    }
    depths.push(depth)
    if (token.type === 'punct' && (token.value === '(' || token.value === '[' || token.value === '{')) depth++
  }

  const edits = []
  const imports = []
  const exports = []
  const topDeclared = new Set()
  const mutableTop = new Set()
  const importedLocals = new Set()
  const fail = (message, token) => {
    const at = token ? `:${token.line}` : ''
    throw new BundleError(`${id}${at}: ${message}`)
  }

  const addExport = (entry, token) => {
    if (entry.exported === 'default') fail('default exports are not supported', token)
    exports.push(entry)
  }

  const CONTINUES_EXPRESSION = new Set([
    '.', '?.', '(', '[', '+', '-', '*', '/', '%', '**', '==', '===', '!=', '!==',
    '<', '>', '<=', '>=', '&&', '||', '??', '?', ':', '&', '|', '^', '<<', '>>', '>>>',
    '=>', ',', '=', '+=', '-=', '*=', '/=', '%=', '**=', '&&=', '||=', '??=', '&=', '|=',
    '^=', '<<=', '>>=', '>>>=',
  ])
  const END_EXPRESSION_PUNCTUATORS = new Set([')', ']', '}', '++', '--'])
  const canContinueExpression = tok =>
    (tok.type === 'punct' && CONTINUES_EXPRESSION.has(tok.value))
    || tok.type === 'template'
    || (tok.type === 'id' && (tok.value === 'in' || tok.value === 'instanceof'))
  const canEndExpression = tok => {
    if (tok.type === 'number' || tok.type === 'string' || tok.type === 'template' || tok.type === 'regex') return true
    if (tok.type === 'id') return !REGEX_PREFIX_KEYWORDS.has(tok.value)
    if (tok.type === 'punct') return END_EXPRESSION_PUNCTUATORS.has(tok.value)
    return false
  }
  // `export const a = 1, b = 2` would silently export only `a`; reject the second declarator.
  const assertSingleConstDeclarator = (nameTok, equalsIndex) => {
    let depth = 0
    let prev = tokens[equalsIndex]
    for (let k = equalsIndex + 1; k < tokens.length; k++) {
      const t = tokens[k]
      if (depth === 0 && t.line > prev.line && canEndExpression(prev) && !canContinueExpression(t)) break
      if (t.type === 'punct') {
        if (t.value === '(' || t.value === '[' || t.value === '{') { depth++; prev = t; continue }
        if (t.value === ')' || t.value === ']' || t.value === '}') { depth = Math.max(0, depth - 1); prev = t; continue }
        if (depth === 0 && t.value === ';') break
        if (depth === 0 && t.value === ',') {
          fail(`export const ${nameTok.value} must declare exactly one binding; split comma-separated declarators into separate export const statements`, t)
        }
      }
      prev = t
    }
  }

  const recordDeclarationExport = (exportIndex, keywordTok, nameIndex) => {
    const exportTok = tokens[exportIndex]
    let nameTok = tokens[nameIndex]
    if (nameTok?.type === 'punct' && nameTok.value === '*') nameTok = tokens[nameIndex + 1]
    if (!nameTok || nameTok.type !== 'id') fail(`expected a declaration name after 'export ${keywordTok.value}'`, nameTok ?? keywordTok)
    addExport({ exported: nameTok.value, local: nameTok.value, kind: 'declaration', line: nameTok.line }, nameTok)
    topDeclared.add(nameTok.value)
    edits.push({ start: exportTok.start, end: keywordTok.start, text: source.slice(exportTok.start, keywordTok.start).replace(/[^\n]/g, '') })
    return exportIndex + 1
  }

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (token.type !== 'id') continue
    if (token.value === 'import' || token.value === 'export') {
      if (depths[index] !== 0) {
        fail(`'${token.value}' is only supported at module top level (dynamic import, import.meta and nested export are rejected)`, token)
      }
      if (token.value === 'import') {
        let j = index + 1
        if (tokens[j]?.type === 'punct' && tokens[j].value === '(') fail('dynamic import() is not supported', tokens[j])
        if (tokens[j]?.type === 'punct' && tokens[j].value === '.') fail('import.meta is not supported', tokens[j])
        if (tokens[j]?.type === 'punct' && tokens[j].value === '*') fail('namespace imports (import * as ...) are not supported; use named imports', tokens[j])
        if (tokens[j]?.type === 'string') fail('side-effect-only imports are not supported; use named imports', tokens[j])
        if (tokens[j]?.type === 'id') fail('default imports are not supported; use named imports', tokens[j])
        if (tokens[j]?.type !== 'punct' || tokens[j].value !== '{') {
          fail("only named imports are supported: import { a, b as c } from './x.js'", tokens[j] ?? token)
        }
        j++
        const specifiers = []
        for (;;) {
          const name = tokens[j]
          if (!name) fail('unterminated import list', token)
          if (name.type === 'punct' && name.value === '}') { j++; break }
          if (name.type !== 'id') fail('expected an import name', name)
          if (name.value === 'default') fail('default imports are not supported', name)
          let local = name.value
          j++
          if (tokens[j]?.type === 'id' && tokens[j].value === 'as') {
            const alias = tokens[j + 1]
            if (!alias || alias.type !== 'id') fail("expected a local name after 'as'", tokens[j])
            local = alias.value
            j += 2
          }
          if (importedLocals.has(local)) fail(`duplicate import binding '${local}'`, name)
          importedLocals.add(local)
          specifiers.push({ imported: name.value, local })
          const sep = tokens[j]
          if (sep?.type === 'punct' && sep.value === ',') { j++; continue }
          if (sep?.type === 'punct' && sep.value === '}') { j++; break }
          fail("expected ',' or '}' in import list", sep ?? name)
        }
        const fromTok = tokens[j]
        if (!fromTok || fromTok.type !== 'id' || fromTok.value !== 'from') fail("expected 'from' after the import list", fromTok ?? token)
        const specTok = tokens[j + 1]
        if (!specTok || specTok.type !== 'string') fail('expected a module specifier string', specTok ?? fromTok)
        if (specTok.value.includes('\\')) fail('escape sequences in module specifiers are not supported', specTok)
        if (tokens[j + 2]?.type === 'id' && (tokens[j + 2].value === 'with' || tokens[j + 2].value === 'assert')) {
          fail('import attributes are not supported', tokens[j + 2])
        }
        let endIndex = j + 2
        if (tokens[endIndex]?.type === 'punct' && tokens[endIndex].value === ';') endIndex++
        const end = tokens[endIndex - 1].end
        imports.push({ source: specTok.value, specifiers, start: token.start, end, line: token.line })
        edits.push({ start: token.start, end, text: source.slice(token.start, end).replace(/[^\n]/g, '') })
        index = endIndex - 1
        continue
      }

      const next = tokens[index + 1]
      if (!next) fail('incomplete export statement', token)
      if (next.type === 'id' && next.value === 'default') fail('default exports are not supported; use named exports', next)
      if (next.type === 'punct' && next.value === '*') fail('export * re-exports are not supported', next)
      if (next.type === 'id' && (next.value === 'let' || next.value === 'var')) {
        fail('export let/var is not supported: imports are snapshots, not live bindings; export const instead', next)
      }
      if (next.type === 'id' && next.value === 'const') {
        const nameTok = tokens[index + 2]
        if (!nameTok || nameTok.type !== 'id') fail('exported const must use a simple identifier declarator (destructuring is not supported)', nameTok ?? next)
        const after = tokens[index + 3]
        if (!after || after.type !== 'punct' || after.value !== '=') {
          fail('exported const must be a simple `export const name = value` declaration', after ?? nameTok)
        }
        assertSingleConstDeclarator(nameTok, index + 3)
        addExport({ exported: nameTok.value, local: nameTok.value, kind: 'declaration', line: nameTok.line }, nameTok)
        topDeclared.add(nameTok.value)
        edits.push({ start: token.start, end: next.start, text: source.slice(token.start, next.start).replace(/[^\n]/g, '') })
        // Continue scanning after `const`; the declaration is also collected below.
        continue
      }
      if (next.type === 'id' && (next.value === 'function' || next.value === 'class')) {
        index = recordDeclarationExport(index, next, index + 2)
        continue
      }
      if (next.type === 'id' && next.value === 'async') {
        const fnTok = tokens[index + 2]
        if (!fnTok || fnTok.type !== 'id' || fnTok.value !== 'function') fail("only 'export async function name' is supported", fnTok ?? next)
        index = recordDeclarationExport(index, next, index + 3)
        continue
      }
      if (next.type === 'punct' && next.value === '{') {
        let j = index + 2
        const list = []
        for (;;) {
          const localTok = tokens[j]
          if (!localTok) fail('unterminated export list', token)
          if (localTok.type === 'punct' && localTok.value === '}') { j++; break }
          if (localTok.type !== 'id') fail('expected a local name in export list', localTok)
          let exported = localTok.value
          let local = localTok.value
          j++
          if (tokens[j]?.type === 'id' && tokens[j].value === 'as') {
            const alias = tokens[j + 1]
            if (!alias || alias.type !== 'id') fail("expected an exported name after 'as'", tokens[j])
            exported = alias.value
            j += 2
          }
          list.push({ exported, local, kind: 'list', line: localTok.line })
          const sep = tokens[j]
          if (sep?.type === 'punct' && sep.value === ',') { j++; continue }
          if (sep?.type === 'punct' && sep.value === '}') { j++; break }
          fail("expected ',' or '}' in export list", sep ?? localTok)
        }
        const afterTok = tokens[j]
        if (afterTok?.type === 'id' && afterTok.value === 'from') fail('re-export from is not supported; import then export locally', afterTok)
        if (afterTok?.type === 'id' && (afterTok.value === 'with' || afterTok.value === 'assert')) fail('export attributes are not supported', afterTok)
        let endIndex = j
        if (tokens[endIndex]?.type === 'punct' && tokens[endIndex].value === ';') endIndex++
        const end = tokens[endIndex - 1].end
        for (const entry of list) addExport(entry, { line: entry.line })
        edits.push({ start: token.start, end, text: source.slice(token.start, end).replace(/[^\n]/g, '') })
        index = endIndex - 1
        continue
      }
      fail(`unsupported export form; supported: export const|function|async function|class|{ ... }`, next)
    }

    if (depths[index] !== 0) continue
    if (token.value === 'let' || token.value === 'var') {
      const nameTok = tokens[index + 1]
      if (nameTok?.type === 'id') {
        topDeclared.add(nameTok.value)
        mutableTop.add(nameTok.value)
      }
    } else if (token.value === 'const') {
      const nameTok = tokens[index + 1]
      if (nameTok?.type === 'id') topDeclared.add(nameTok.value)
    } else if (token.value === 'function' || token.value === 'class') {
      let nameTok = tokens[index + 1]
      if (nameTok?.type === 'punct' && nameTok.value === '*') nameTok = tokens[index + 2]
      if (nameTok?.type === 'id') topDeclared.add(nameTok.value)
    }
  }

  for (const entry of exports) {
    if (entry.kind === 'list' && !topDeclared.has(entry.local) && !importedLocals.has(entry.local)) {
      fail(`export { ${entry.local} } references '${entry.local}', which is not a top-level declaration or import`, { line: entry.line })
    }
    if (entry.kind === 'list' && mutableTop.has(entry.local)) {
      fail(`export { ${entry.local} } refers to a mutable let/var binding; imports are snapshots, not live bindings; export const instead`, { line: entry.line })
    }
  }
  for (const local of importedLocals) {
    if (topDeclared.has(local)) fail(`import binding '${local}' conflicts with a top-level declaration`, { line: 1 })
  }
  const exportedNames = new Set()
  for (const entry of exports) {
    if (exportedNames.has(entry.exported)) fail(`duplicate export '${entry.exported}'`, { line: entry.line })
    exportedNames.add(entry.exported)
  }

  const body = applyEdits(source, edits)
  // Syntax-check each transformed module on its own so errors keep the source file:line.
  // A class static block rejects top-level return/await like a module body; it is never executed.
  try {
    new Script('(class { static {\n' + body + '\n} })', { filename: id })
  } catch (error) {
    let syntaxLine = 1
    const prefix = id + ':'
    for (const stackLine of String(error.stack ?? '').split('\n')) {
      if (!stackLine.startsWith(prefix)) continue
      const parsed = Number(stackLine.slice(prefix.length).split(':')[0])
      if (Number.isFinite(parsed)) { syntaxLine = Math.max(1, parsed - 1); break }
    }
    throw new BundleError(`${id}:${syntaxLine}: ${error.name}: ${error.message}`, { cause: error })
  }
  return { id, imports, exports, body }
}

function emitModule(mod) {
  const lines = []
  lines.push(`__wp_define(${JSON.stringify(mod.id)}, function (__wp_require) {`)
  lines.push("'use strict';")
  for (const imp of mod.imports) {
    const target = JSON.stringify(imp.resolved)
    if (imp.specifiers.length === 0) {
      lines.push(`__wp_require(${target});`)
    } else {
      const bindings = imp.specifiers.map(spec =>
        spec.imported === spec.local ? spec.imported : `${spec.imported}: ${spec.local}`)
      lines.push(`const { ${bindings.join(', ')} } = __wp_require(${target});`)
    }
  }
  // Never re-indent module bodies: template literal contents must stay byte-identical.
  lines.push(mod.body)
  const returns = mod.exports.map(entry =>
    entry.exported === entry.local ? entry.exported : `${entry.exported}: ${entry.local}`)
  lines.push(`return { ${returns.join(', ')} };`)
  lines.push('});')
  return lines.join('\n')
}

/**
 * Links a source map { 'src/client/a.js': '...' } from an entry. Returns the
 * deterministic evaluation order (dependencies first) and factory definitions.
 */
export function compileModules({ sources, entry }) {
  if (!Object.prototype.hasOwnProperty.call(sources, entry)) {
    throw new BundleError(`entry module not found: ${entry}`)
  }
  const parsed = new Map()
  const parsedOf = id => {
    if (!parsed.has(id)) parsed.set(id, analyzeModule(id, sources[id]))
    return parsed.get(id)
  }
  const state = new Map()
  const order = []
  const stack = []
  const visit = id => {
    const current = state.get(id) ?? 0
    if (current === 2) return
    if (current === 1) {
      const cycle = [...stack.slice(stack.indexOf(id)), id]
      throw new BundleError('circular import: ' + cycle.join(' -> '))
    }
    state.set(id, 1)
    stack.push(id)
    const mod = parsedOf(id)
    for (const imp of mod.imports) {
      let resolved
      try {
        resolved = resolveImport(id, imp.source)
      } catch (error) {
        throw new BundleError(`${id}:${imp.line}: ${error.message}`)
      }
      if (!Object.prototype.hasOwnProperty.call(sources, resolved)) {
        throw new BundleError(`${id}:${imp.line}: cannot resolve '${imp.source}' (looked for ${resolved})`)
      }
      imp.resolved = resolved
      visit(resolved)
    }
    stack.pop()
    state.set(id, 2)
    order.push(id)
  }
  visit(entry)

  const exportsBy = new Map()
  for (const id of order) {
    const mod = parsedOf(id)
    const map = new Map()
    for (const entryExport of mod.exports) {
      if (map.has(entryExport.exported)) {
        throw new BundleError(`${id}:${entryExport.line}: duplicate export '${entryExport.exported}'`)
      }
      map.set(entryExport.exported, entryExport.local)
    }
    exportsBy.set(id, map)
  }
  for (const id of order) {
    const mod = parsedOf(id)
    for (const imp of mod.imports) {
      const available = exportsBy.get(imp.resolved)
      for (const spec of imp.specifiers) {
        if (!available.has(spec.imported)) {
          throw new BundleError(
            `${id}:${imp.line}: '${imp.source}' does not export '${spec.imported}' (exports: ${[...available.keys()].join(', ') || 'none'})`,
          )
        }
      }
    }
  }

  const definitions = order.map(id => emitModule(parsedOf(id))).join('\n')
  const code = [
    'var __wp_factories = Object.create(null);',
    'function __wp_define(id, factory) { __wp_factories[id] = factory; }',
    definitions,
  ].join('\n')
  return { entry, order, code, modules: order.map(id => parsed.get(id)) }
}

/** Runtime require/cache snippet for the host factory; expects __wp_factories in scope. */
export function runtimeRequireSource(entry) {
  return [
    'var __wp_cache = Object.create(null);',
    'function __wp_require(id) {',
    '  if (Object.prototype.hasOwnProperty.call(__wp_cache, id)) return __wp_cache[id];',
    '  var factory = __wp_factories[id];',
    "  if (typeof factory !== 'function') throw new Error('dsh-work-pets: unknown module ' + id);",
    '  var exports = factory(__wp_require);',
    '  __wp_cache[id] = exports;',
    '  return exports;',
    '}',
    `var __wp_entry = __wp_require(${JSON.stringify(entry)});`,
  ].join('\n')
}
