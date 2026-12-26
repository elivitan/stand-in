// Builds the one machine guests' copies are made from. It holds the answering
// program and the model's address, never anything personal, and it is sealed
// before the checkpoint is taken.
//   MODEL_URL=... node scripts/build-template.js <org> <name>
import { readFileSync } from 'node:fs'
import { flyFetch } from './fly-fetch.js'
import { createSprites } from '../src/sprites.js'
import { assertSealed } from '../src/doorman.js'

const [org, name] = process.argv.slice(2)
const model = process.env.MODEL_URL
if (!org || !name || !model) throw new Error('usage: MODEL_URL=... node scripts/build-template.js <org> <name>')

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

await send('POST', '', { name })
await sprites.writeFile(name, '/opt/stand-in/answer.js', readFileSync(new URL('../copy/answer.js', import.meta.url), 'utf8'))
await sprites.writeFile(name, '/opt/stand-in/package.json', '{"type":"module"}')
await sprites.writeFile(name, '/opt/stand-in/model.json', JSON.stringify({ url: model }))
await send('POST', `/${name}/policy/network`, { rules: [{ domain: '*', action: 'deny' }] })
assertSealed(await sprites.getNetworkPolicy(name), [])

const checkpoint = `sealed-${Date.now()}`
await send('POST', `/${name}/checkpoint`, { id: checkpoint })
console.log(checkpoint)
