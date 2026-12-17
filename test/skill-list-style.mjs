/** Issue #6 regression: every skill-list item — including the last one in a group — keeps the same dim style.
 *
 * The settings panel lists skills grouped by category. Each item is dimmed (opacity 0.4) with a dashed
 * bottom border; the last item of a group only drops the border. When its style object lacked the shared
 * opacity/fontSize, the last row rendered at full brightness and looked "highlighted".
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const hooks = []
let hookIndex = 0
const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children } }
  },
  useState(initial) {
    const index = hookIndex++
    if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial
    return [hooks[index], (value) => {
      hooks[index] = typeof value === 'function' ? value(hooks[index]) : value
    }]
  },
}

// Seed the section's first state hook so the first render opens the Skill 模块 tab directly.
hooks[0] = 'skills'

const responses = {
  '/metabolic?probe=install': { ok: true, value: { installed: false } },
  '/editing?probe=install': { ok: true, value: { installed: false } },
  '/protein?probe=install': { ok: true, value: { installed: false } },
  '/skills': {
    ok: true,
    value: {
      main: { name: 'dsh-bio-genie-expert', category: 'main', description: '主 skill' },
      skills: [
        { name: 'bio-seq', category: 'domain', description: '序列分析' },
        { name: 'bio-aln', category: 'domain', description: '比对' },
        { name: 'bio-phylo', category: 'domain', description: '建树' },
      ],
      guides: [],
    },
  },
}
const fetch = (url) => {
  const path = url.replace('/api/dsh-bio-genie', '')
  assert.ok(path in responses, `unexpected UI request: ${url}`)
  return Promise.resolve({ status: 200, json: () => Promise.resolve(responses[path]) })
}

let plugin
const window = { __ModuleLoader__: { load({ factory }) {
  plugin = factory((name) => {
    assert.equal(name, 'react')
    return React
  })
} } }
runInNewContext(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), { window, fetch })
let section
plugin.apply({ slots: {
  inject(_name, register) { register() },
  register(entry, component) { if (entry && entry.name === 'settings.section') section = component },
} })
assert.equal(typeof section, 'function')

function expand(node) {
  if (Array.isArray(node)) return node.flatMap(expand)
  if (node === null || node === undefined || node === false) return []
  if (typeof node !== 'object') return [node]
  if (typeof node.type === 'function') return expand(node.type(node.props))
  return [{ ...node, children: expand(node.props.children) }]
}
function render() {
  hookIndex = 0
  return expand(section())
}
function flatten(nodes) {
  return nodes.flatMap((node) => node && typeof node === 'object'
    ? [node, ...flatten(node.children ?? [])] : [node])
}

let elements = flatten(render())
// SkillsView's mount effect kicks off /skills; let the promise chain settle, then re-render.
await new Promise((resolve) => setImmediate(resolve))
await new Promise((resolve) => setImmediate(resolve))
elements = flatten(render())

const items = elements.filter((node) => node?.type === 'div'
  && node.props?.style && node.props.style.padding === '4px 0' && node.props.style.fontFamily === undefined)
assert.equal(items.length, 4, `expected 4 skill items (1 main + 3 domain), got ${items.length}`)

// Every item — last of a group included — must share the same dim opacity and font size.
for (const item of items) {
  assert.equal(item.props.style.opacity, 0.4, 'skill item must be dimmed (opacity 0.4)')
  assert.equal(item.props.style.fontSize, '0.9em', 'skill item must keep the list font size')
}
const bordered = items.filter((item) => item.props.style.borderBottom)
const borderless = items.filter((item) => !item.props.style.borderBottom)
assert.equal(bordered.length, 2, 'non-last items of a 3-item group carry the dashed bottom border')
assert.equal(borderless.length, 2, 'each group keeps exactly one borderless last item')

console.log('skill-list-style: 4 items dimmed consistently, borderless last items keep opacity 0.4 — PASS')
