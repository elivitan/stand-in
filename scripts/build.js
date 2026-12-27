// Builds one of the two standing machines and seals it off from the network.
//   MODEL_URL=... node scripts/build.js <org> template <name>
//   MODEL_URL=... VOICE_URL=... node scripts/build.js <org> owner <name>
// The template is what guests' copies are made from. It never holds anything
// personal. It also gets a checkpoint, taken after sealing, and prints its id.
// Its name has to start with standin-copy-, or the door's key can't copy it.
// Everyone is made from the checkpoint, so nothing done to it later matters.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { flyFetch } from './fly-fetch.js'
import { createSprites } from '../src/sprites.js'
import { assertSealed } from '../src/doorman.js'

const PROGRAMS = { template: ['copy/answer.js', 'copy/drill.js'], owner: ['owner/main.js', 'owner/agent.js'] }

const [org, kind, name] = process.argv.slice(2)
const { MODEL_URL: model, VOICE_URL: voice } = process.env
if (!PROGRAMS[kind] || !name || !model) throw new Error('usage: MODEL_URL=... node scripts/build.js <org> template|owner <name>')

const fetch = flyFetch(org)
const sprites = createSprites({ token: '', fetch })
async function send(method, path, body) {
  const res = await fetch(`https://api.sprites.dev/v1/sprites${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'sprites-api-version': '2026-12-01' },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok || text.includes('"type":"error"')) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 300)}`)
}

const isNew = !(await sprites.list(name)).includes(name)
if (isNew) await send('POST', '', { name })
else if (kind === 'template') throw new Error('a template is never changed, build a new one')
for (const file of PROGRAMS[kind]) {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  await sprites.writeFile(name, `/opt/stand-in/${basename(file)}`, text)
}
await sprites.writeFile(name, '/opt/stand-in/package.json', '{"type":"module"}')
await sprites.writeFile(name, '/opt/stand-in/model.json', JSON.stringify({ url: model, ...(kind === 'owner' && { voice }) }))
await send('POST', `/${name}/policy/network`, { rules: [{ domain: '*', action: 'deny' }] })
assertSealed(await sprites.getNetworkPolicy(name), [])

if (kind === 'template') {
  const checkpoint = `sealed-${Date.now()}`
  await send('POST', `/${name}/checkpoint`, { id: checkpoint })
  console.log(checkpoint)
}
if (kind === 'owner') {
  await send('PUT', `/${name}/services/agent`, {
    endpoint: { port: 8080, protocol: 'http' },
    restart: 'always',
    process: { argv: ['node', '/opt/stand-in/main.js'] },
  })
}
