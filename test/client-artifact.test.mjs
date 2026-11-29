/**
 * 客户端产物门禁：classic script 不能有 import/export，
 * 只能有一次 __ModuleLoader__.load()，且纯函数真的能跑。
 *
 * 这条门禁的意义：宿主把 client.js 原样拼进一个 script，
 * 一旦混进 import，整个面板在所有用户那里同时白屏。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, '..', 'lib', 'client.js'), 'utf8')

const fakeReact = {
  createElement: () => null,
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useRef: (initial) => ({ current: initial }),
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
}

function load() {
  let captured = null
  const win = { __ModuleLoader__: { load: (definition) => { captured = definition } } }
  const requireShim = (name) => {
    if (name === 'react') return fakeReact
    throw new Error('unexpected require: ' + name)
  }
  // eslint-disable-next-line no-new-func
  const run = new Function('window', 'require', source)
  run(win, requireShim)
  assert.ok(captured, '__ModuleLoader__.load 必须被调用一次')
  return captured
}

test('只有一个 __ModuleLoader__.load，且 id 与包名一致', () => {
  // 注释里会提到这个调用，必须先把注释剥掉，否则等于在数文档
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
    .filter((line) => !/^\s*\/\//.test(line)).join('\n')
  const calls = code.match(/__ModuleLoader__\.load\(/g) || []
  assert.equal(calls.length, 1)
  const definition = load()
  assert.equal(definition.id, '@lingda-ai/dsh-plugin-replay')
})

test('没有 ESM 语法（宿主要原样拼接）', () => {
  const lines = source.split('\n')
  const offenders = lines.filter((line) => /^\s*(import|export)\s/.test(line))
  assert.deepEqual(offenders, [])
})

test('工厂返回注入声明与 apply', () => {
  const definition = load()
  const plugin = definition.factory((name) => {
    if (name === 'react') return fakeReact
    throw new Error(name)
  })
  assert.deepEqual(plugin.inject, ['sidebarRightTabs'])
  assert.equal(typeof plugin.apply, 'function')
})

test('金额/时长/坐标格式化在窄栏下可读', () => {
  const definition = load()
  const { __test } = definition.factory((name) => (name === 'react' ? fakeReact : null))
  assert.equal(__test.money({ amount: 0.0126, currency: 'CNY' }), '¥0.0126')
  assert.equal(__test.money({ amount: 1.6538, currency: 'CNY' }), '¥1.65')
  assert.equal(__test.money(null), null)
  assert.equal(__test.duration(1820), '1.8s')
  assert.equal(__test.duration(60000), '1m')
  assert.equal(__test.coordsOf({ turn: 16, step: 14 }), 'T16·S14')
  assert.equal(__test.coordsOf({}), null)
})

test('令牌数按 k/M 缩写，不溢出', () => {
  const definition = load()
  const { __test } = definition.factory((name) => (name === 'react' ? fakeReact : null))
  assert.equal(__test.tokens(1680000), '1.68M')
  assert.equal(__test.tokens(9214), '9.2k')
  assert.equal(__test.tokens(0), null)
})

test('会话 id 来自 props 的多个可能位置', () => {
  const definition = load()
  const { __test } = definition.factory((name) => (name === 'react' ? fakeReact : null))
  assert.equal(__test.pickSessionId({ session: { id: 'a' } }), 'a')
  assert.equal(__test.pickSessionId({ sessionId: 'b' }), 'b')
  assert.equal(__test.pickSessionId({}), null)
})
