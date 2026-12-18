import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { BundleError, compileModules, runtimeRequireSource, tokenize } from '../scripts/lib/module-bundler.mjs'

function runBundle(sources, entry) {
  const compiled = compileModules({ sources, entry })
  const script = `(function () {\n'use strict';\n${compiled.code}\n${runtimeRequireSource(entry)}\nreturn __wp_entry;\n})()`
  return { compiled, exports: runInNewContext(script, {}) }
}

test('each module gets its own scope: same-named consts and helper functions coexist', () => {
  const sources = {
    'src/a.js': [
      "const TAG = 'a'",
      "const React = 'local-react'",
      "const zh = 'local-zh'",
      "function helper() { return TAG + ':helper' }",
      'export function fromA() { return helper() }',
      'export const shadows = [React, zh].join("/")',
    ].join('\n'),
    'src/b.js': [
      "const TAG = 'b'",
      "function helper() { return TAG + ':helper' }",
      'export function fromB() { return helper() }',
    ].join('\n'),
    'src/main.js': [
      "import { fromA, shadows } from './a.js'",
      "import { fromB } from './b.js'",
      "export const result = fromA() + '|' + fromB() + '|' + shadows",
    ].join('\n'),
  }
  const { exports, compiled } = runBundle(sources, 'src/main.js')
  assert.equal(exports.result, 'a:helper|b:helper|local-react/local-zh')
  assert.deepEqual(compiled.order, ['src/a.js', 'src/b.js', 'src/main.js'])
})

test('aliased imports and export lists link; multiline imports, trailing commas and async/class exports work', async () => {
  const sources = {
    'src/lib/answer.js': [
      'const secret = 40',
      'export const two = 2',
      'export function add(a, b) { return a + b }',
      'export { secret as answer }',
      'export async function later(value) { return value }',
      'export class Box { constructor(value) { this.value = value } }',
    ].join('\n'),
    'src/main.js': [
      'import {',
      '  add as plus,',
      '  answer,',
      '  Box,',
      '  later,',
      "} from './lib/answer.js'",
      'export { plus as sum, Box }',
      'export async function delayed() { return later(7) }',
      'export const value = plus(answer, 2)',
    ].join('\n'),
  }
  const { exports, compiled } = runBundle(sources, 'src/main.js')
  assert.equal(exports.value, 42)
  assert.equal(exports.sum(20, 22), 42)
  assert.equal(new exports.Box(5).value, 5)
  assert.equal(await exports.delayed(), 7)
  assert.deepEqual(compiled.order, ['src/lib/answer.js', 'src/main.js'])
})

test('order is deterministic, key insertion order is irrelevant, unreachable modules are dropped', () => {
  const entries = [
    ['src/main.js', "import { x } from './a.js'\nimport { y } from './b.js'\nexport const out = x + y"],
    ['src/a.js', "import { z } from './c.js'\nexport const x = z + 'a'"],
    ['src/b.js', "export const y = 'b'"],
    ['src/c.js', "export const z = 'c'"],
    ['src/unused.js', "export const nope = 'unused'"],
  ]
  const forward = compileModules({ sources: Object.fromEntries(entries), entry: 'src/main.js' })
  const reverse = compileModules({ sources: Object.fromEntries([...entries].reverse()), entry: 'src/main.js' })
  assert.deepEqual(forward.order, ['src/c.js', 'src/a.js', 'src/b.js', 'src/main.js'])
  assert.deepEqual(reverse.order, forward.order)
  assert.equal(forward.code, reverse.code)
  assert.equal(forward.code.includes('unused'), false)
  assert.equal(forward.code.includes('src/unused.js'), false)
})

test('CRLF and LF sources compile to byte-identical code', () => {
  const lf = {
    'src/a.js': "export const x = `line1\nline2`\nexport function f() { return x }",
    'src/main.js': "import { f } from './a.js'\nexport const out = f()",
  }
  const crlf = Object.fromEntries(Object.entries(lf).map(([id, src]) => [id, src.replaceAll('\n', '\r\n')]))
  const a = compileModules({ sources: lf, entry: 'src/main.js' })
  const b = compileModules({ sources: crlf, entry: 'src/main.js' })
  assert.equal(a.code, b.code)
  assert.equal(a.code.includes('\r'), false)
  assert.equal(a.code.includes('`line1\nline2`'), true, 'template literal contents are preserved')
})

test('export const accepts multiline initializers whose commas are nested', () => {
  const source = [
    'export const config = {',
    "  label: 'a,b',",
    '  nested: [1, 2, 3],',
    '}',
    'export const arrow = (a, b) => a + b',
    'export const total = [1, 2].reduce((sum, value) => sum + value, 0)',
    'const hidden = 1, other = 2',
    'export { hidden as visible }',
  ].join('\n')
  const { exports } = runBundle({ 'src/main.js': source }, 'src/main.js')
  assert.equal(exports.config.label, 'a,b')
  assert.deepEqual(Array.from(exports.config.nested), [1, 2, 3])
  assert.equal(exports.arrow(20, 22), 42)
  assert.equal(exports.total, 3)
  assert.equal(exports.visible, 1)
})

test('circular imports fail with the whole chain', () => {
  const sources = {
    'src/a.js': "import { b } from './b.js'\nexport const a = 1",
    'src/b.js': "import { c } from './c.js'\nexport const b = 2",
    'src/c.js': "import { a } from './a.js'\nexport const c = 3",
  }
  assert.throws(() => compileModules({ sources, entry: 'src/a.js' }), error => {
    assert.ok(error instanceof BundleError)
    assert.match(error.message, /circular import: src\/a\.js -> src\/b\.js -> src\/c\.js -> src\/a\.js/)
    return true
  })
  assert.throws(
    () => compileModules({ sources: { 'src/self.js': "import { y } from './self.js'\nexport const x = 1" }, entry: 'src/self.js' }),
    /circular import: src\/self\.js -> src\/self\.js/,
  )
})

test('missing exports, duplicate exports and unresolved files fail at build time', () => {
  assert.throws(
    () => compileModules({
      sources: { 'src/a.js': 'export const a = 1', 'src/main.js': "import { missing } from './a.js'\nexport const x = missing" },
      entry: 'src/main.js',
    }),
    /src\/main\.js:1: '\.\/a\.js' does not export 'missing'/,
  )
  assert.throws(
    () => compileModules({
      sources: { 'src/a.js': "export const a = 1\nexport const a = 2" },
      entry: 'src/a.js',
    }),
    /duplicate export 'a'/,
  )
  assert.throws(
    () => compileModules({
      sources: { 'src/main.js': "import { a } from './nope.js'\nexport const x = a" },
      entry: 'src/main.js',
    }),
    /cannot resolve '\.\/nope\.js'/,
  )
  assert.throws(
    () => compileModules({
      sources: { 'src/main.js': "export { ghost }" },
      entry: 'src/main.js',
    }),
    /export \{ ghost \} references 'ghost'/,
  )
  assert.throws(
    () => compileModules({
      sources: { 'src/main.js': "import { a } from '../../outside.js'\nexport const x = a", 'src/a.js': 'export const a = 1' },
      entry: 'src/main.js',
    }),
    /src\/main\.js:1: import '\.\.\/\.\.\/outside\.js' escapes the module root/,
  )
  assert.throws(
    () => compileModules({
      sources: { 'src/main.js': "import { a } from './a'\nexport const x = a", 'src/a.js': 'export const a = 1' },
      entry: 'src/main.js',
    }),
    /src\/main\.js:1: import '\.\/a' must use an explicit \.js extension/,
  )
  assert.throws(
    () => compileModules({
      sources: { 'src/main.js': 'let count = 0\nexport { count }' },
      entry: 'src/main.js',
    }),
    /src\/main\.js:2: export \{ count \} refers to a mutable let\/var binding/,
  )
})

test('unsupported module forms are rejected with a file:line message', () => {
  const cases = [
    ["export default function nope() {}", /default exports are not supported/],
    ["const x = import('./a.js')", /dynamic import\(\) is not supported/],
    ["function f() { return import('./a.js') }", /only supported at module top level/],
    ["const meta = import.meta.url", /import\.meta is not supported/],
    ["const x = `${import('./a.js')}`", /dynamic import\(\) and import\.meta are not supported inside template expressions/],
    ["const meta = `${import.meta.url}`", /dynamic import\(\) and import\.meta are not supported inside template expressions/],
    ["export * from './a.js'", /export \* re-exports are not supported/],
    ["export let count = 0", /export let\/var is not supported/],
    ["export var count = 0", /export let\/var is not supported/],
    ["import React from './a.js'", /default imports are not supported/],
    ["import * as ns from './a.js'", /namespace imports \(import \* as \.\.\.\) are not supported/],
    ["import { x } from 'react'", /import 'react' is not allowed/],
    ["import './side-effect.js'", /side-effect-only imports are not supported/],
    ["export { a } from './a.js'", /re-export from is not supported/],
    ["export const a = 1, b = 2", /export const a must declare exactly one binding/],
    ["export const a = 1\n  , b = 2", /export const a must declare exactly one binding/],
    ["export const f = value => value, g = 2", /export const f must declare exactly one binding/],
    ["import { a as x } from './a.js'\nconst x = 1", /import binding 'x' conflicts with a top-level declaration/],
  ]
  for (const [source, pattern] of cases) {
    assert.throws(() => compileModules({
      sources: { 'src/main.js': source, 'src/a.js': 'export const a = 1', 'src/side-effect.js': '' },
      entry: 'src/main.js',
    }), error => {
      assert.ok(error instanceof BundleError, source)
      assert.match(error.message, /^src\/main\.js:\d+: /, source)
      assert.match(error.message, pattern, source)
      return true
    })
  }
})

test('module syntax errors keep the source file:line instead of a generated-bundle line', () => {
  assert.throws(() => compileModules({
    sources: { 'src/bad.js': 'export function broken() {\n  return (1 + 2\n}\n' },
    entry: 'src/bad.js',
  }), error => {
    assert.ok(error instanceof BundleError)
    assert.match(error.message, /^src\/bad\.js:3: SyntaxError: /)
    return true
  })
  assert.throws(() => compileModules({
    sources: { 'src/return.js': 'export const a = 1\nreturn a\n' },
    entry: 'src/return.js',
  }), error => {
    assert.ok(error instanceof BundleError)
    assert.match(error.message, /^src\/return\.js:2: SyntaxError: Illegal return statement/)
    return true
  })
})

test('tokens inside comments, strings, templates and regex literals are not module syntax', () => {
  const source = [
    "// import { fake } from './nope.js'",
    "/* export default 1 */",
    'export const text = "export const fake = 1"',
    "export const tpl = `import x from './nope.js'\n${text}`",
    'export const re = /export\\s+default/g',
    'export function check() { return re.test("export default") }',
  ].join('\n')
  const { exports, compiled } = runBundle({ 'src/main.js': source }, 'src/main.js')
  assert.equal(exports.text, 'export const fake = 1')
  assert.equal(exports.tpl, "import x from './nope.js'\n" + 'export const fake = 1')
  assert.equal(exports.check(), true)
  assert.equal(compiled.code.includes('src/nope.js'), false)
  assert.ok(tokenize(source, 'src/main.js').length > 0)
})

test('shipped client.js has one host require (react), no eval/Function/dynamic import/export residue', () => {
  const built = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const requires = [...built.matchAll(/\brequire\s*\(([^)]*)\)/g)].map(match => match[1].trim())
  assert.deepEqual(requires, ["'react'"])
  assert.equal(/\beval\s*\(/.test(built), false, 'eval(')
  assert.equal(/\bFunction\b/.test(built), false, 'Function')
  assert.equal(/\bimport\s*\(/.test(built), false, 'dynamic import')
  assert.equal(/^\s*import\s/m.test(built), false, 'import statement residue')
  assert.equal(/^\s*export\s/m.test(built), false, 'export statement residue')
  assert.equal(/\bexport\s+(?:const|function|class|default|\{|\*)/.test(built), false, 'export keyword residue')
  assert.equal(built.includes('\r'), false, 'bundle is LF-only')
  assert.ok(built.includes('window.__ModuleLoader__.load({'), 'ModuleLoader shell')
  assert.ok(built.includes('createOfficeClient(React, MANIFEST, ASSET_IMAGES, zh, en)'), 'entry call')
  const factories = [...built.matchAll(/^__wp_define\("([^"]+)"/gm)].map(match => match[1])
  assert.ok(factories.length >= 12, 'expected at least 12 reachable factories, got ' + factories.length)
  assert.equal(new Set(factories).size, factories.length, 'factory ids are unique')
  for (const id of [
    'src/client/motion.js', 'src/client/office-store.js', 'src/client/tooltip.js',
    'src/shared/iso.js', 'src/client/stage-model.js', 'src/client/detail-card.js',
    'src/client/constants.js', 'src/client/office-controller.js', 'src/client/client-runtime.js',
  ]) {
    assert.ok(factories.includes(id), id)
  }
  assert.equal(factories.at(-1), 'src/client/client-runtime.js', 'entry is evaluated last')
  assert.equal(factories.includes('src/host/tool-category.js'), false, 'unreachable host module is not bundled')
})
