// Stands in for the Sprites API: copies carry over files and network rules,
// and destroying something that is already gone succeeds.
export function fakePlatform() {
  const sprites = new Map()
  const calls = []
  const fail = {}
  const need = (name) => {
    const s = sprites.get(name)
    if (!s) throw new Error(`no sprite called ${name}`)
    return s
  }
  const step = async (op, name) => {
    calls.push(`${op} ${name}`)
    await new Promise((r) => setImmediate(r))
    if (fail[op]) throw new Error(fail[op])
  }
  return {
    sprites,
    calls,
    fail,
    add(name, { files = {}, policy = { rules: [{ domain: '*', action: 'deny' }] } } = {}) {
      sprites.set(name, { files: { ...files }, policy: structuredClone(policy) })
    },
    async fork(from, to) {
      await step('fork', to)
      if (sprites.has(to)) throw new Error('name taken')
      sprites.set(to, structuredClone(need(from)))
    },
    async getNetworkPolicy(name) {
      await step('policy', name)
      return need(name).policy
    },
    async writeFile(name, path, text) {
      await step('write', name)
      need(name).files[path] = text
    },
    async exec(name, argv, { env }) {
      await step('exec', name)
      const question = JSON.parse(env.QUESTION)
      const bag = JSON.parse(need(name).files['/home/sprite/bag.json'])
      const hit = bag.items.find((i) => question.toLowerCase().includes(i.title.toLowerCase()))
      return JSON.stringify(hit ? { answer: hit.text, known: true } : { answer: 'I was not told.', known: false })
    },
    async destroy(name) {
      await step('destroy', name)
      sprites.delete(name)
    },
    async list(prefix) {
      await step('list', prefix)
      return [...sprites.keys()].filter((n) => n.startsWith(prefix))
    },
  }
}
