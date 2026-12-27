// Makes the front door's key and puts it straight on the door's machine. It is
// never printed or kept here. It covers only machines named standin-copy-*, so
// not the agent, not the door itself. It can't change a copy's network rules.
//   node scripts/give-key.js <org> <door machine> [days]
import { flyFetch } from './fly-fetch.js'
import { createSprites } from '../src/sprites.js'

const [org, door, days = '30'] = process.argv.slice(2)
if (!door) throw new Error('usage: node scripts/give-key.js <org> <door machine> [days]')
const fetch = flyFetch(org)
const res = await fetch('https://api.sprites.dev/v1/tokens', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'sprites-api-version': '2026-12-01' },
  body: JSON.stringify({
    description: 'stand-in front door',
    ttl: Number(days) * 86_400,
    name_prefix: 'standin-copy-',
    max_sprites: 200,
    sprites: { '*': ['read', 'create', 'fork', 'start', 'destroy', 'exec', 'fs'] },
  }),
})
const reply = JSON.parse(await res.text())
if (!res.ok) throw new Error(`no key: ${res.status} ${reply.error?.message ?? reply.error}`)
await createSprites({ token: '', fetch }).writeFile(door, '/opt/stand-in/key', reply.token)
console.log(`key ${reply.id} works until ${reply.expires_at}`)
