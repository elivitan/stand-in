// The doorman's hands: the few Sprites API calls it needs, and no others.
// https://docs.fly.io/sprites/api
const API = 'https://api.sprites.dev'

export function createSprites({ token, checkpoint, fetch = globalThis.fetch }) {
  const at = (name, rest = '') => `/v1/sprites/${encodeURIComponent(name)}${rest}`

  async function call(method, path, { json, raw, wait = 60_000 } = {}) {
    const headers = { authorization: `Bearer ${token}`, 'sprites-api-version': '2026-12-01' }
    if (json) headers['content-type'] = 'application/json'
    if (raw !== undefined) headers['content-type'] = 'application/octet-stream'
    const res = await fetch(API + path, {
      method,
      headers,
      body: json ? JSON.stringify(json) : raw,
      signal: AbortSignal.timeout(wait),
    })
    const body = await res.text()
    if (!res.ok) throw failure(`${method} ${path.split('?')[0]}`, res.status, body)
    return body
  }

  // Long calls answer 200 straight away and report how it went line by line,
  // so a failure can hide inside a 200.
  async function follow(path, json, last) {
    const events = (await call('POST', path, { json })).split('\n').filter(Boolean).map((l) => JSON.parse(l))
    const bad = events.find((e) => e.type === 'error')
    if (bad) throw failure(path, 200, JSON.stringify(bad))
    const end = events.findLast((e) => last.includes(e.type))
    if (!end) throw new Error(`${path} stopped before it finished`)
    return end
  }

  return {
    async fork(from, to) {
      await follow(at(from, '/fork'), { id: checkpoint, new_sprite_name: to }, ['fork'])
    },

    async getNetworkPolicy(name) {
      return JSON.parse(await call('GET', at(name, '/policy/network')))
    },

    // Files land owned by root, so the answering program can read them but not change them.
    async writeFile(name, path, text) {
      await call('PUT', at(name, `/fs/write?path=${encodeURIComponent(path)}&mode=0644`), { raw: text })
    },

    // The first command on a sleeping copy can time out. Wake it and try once
    // more if that still happens. Only use this for commands that are safe to repeat.
    async exec(name, argv, { env } = {}) {
      const run = () => follow(at(name, '/exec'), { argv, env, stream: false, timeout_ms: 40_000 }, ['exec'])
      const result = await run().catch(async (err) => {
        if (err.status !== 408) throw err
        await call('POST', at(name, '/start'), { json: {} })
        return run()
      })
      if (result.exit_status !== 0) {
        throw new Error(`${argv[0]} exited ${result.exit_status}: ${(result.stderr ?? '').slice(-300)}`)
      }
      return result.stdout ?? ''
    },

    async destroy(name) {
      await call('DELETE', at(name)).catch((err) => {
        if (err.status !== 404) throw err
      })
    },

    async list(prefix) {
      const names = []
      let next = ''
      do {
        const query = new URLSearchParams({ prefix, max_results: '500' })
        if (next) query.set('continuation_token', next)
        const page = JSON.parse(await call('GET', `/v1/sprites?${query}`))
        names.push(...page.sprites.map((s) => s.name))
        next = page.has_more ? page.next_continuation_token : ''
      } while (next)
      return names
    },
  }
}

function failure(what, status, body) {
  const err = new Error(`${what} failed (${status}): ${body.slice(0, 300)}`)
  err.status = status
  return err
}
