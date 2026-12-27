// Builds or updates the front door's machine. Run give-key.js after the first time.
//   node scripts/build-door.js <org> <door machine> <settings.json>
import { readFileSync, readdirSync } from 'node:fs'
import { flyFetch } from './fly-fetch.js'
import { createSprites } from '../src/sprites.js'

const [org, door, settingsPath] = process.argv.slice(2)
if (!settingsPath) throw new Error('usage: node scripts/build-door.js <org> <door machine> <settings.json>')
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

if (!(await sprites.list(door)).includes(door)) await send('POST', '', { name: door })
const root = new URL('../', import.meta.url)
const files = ['src', 'page'].flatMap((dir) => readdirSync(new URL(dir, root)).map((f) => `${dir}/${f}`))
await sprites.writeFile(door, '/opt/stand-in/package.json', '{"type":"module"}')
await sprites.writeFile(door, '/opt/stand-in/settings.json', readFileSync(settingsPath, 'utf8'))
await Promise.all(files.map((f) => sprites.writeFile(door, `/opt/stand-in/${f}`, readFileSync(new URL(f, root), 'utf8'))))

// It needs exactly two places on the internet.
await send('POST', `/${door}/policy/network`, {
  rules: [
    { domain: 'api.sprites.dev', action: 'allow' },
    { domain: 'api.workos.com', action: 'allow' },
    { domain: '*', action: 'deny' },
  ],
})
await send('PUT', `/${door}/services/http`, {
  endpoint: { port: 8080, protocol: 'http' },
  restart: 'always',
  process: { argv: ['node', '/opt/stand-in/src/main.js'] },
})
// Copies must go on time even if nobody visits, and a sleeping door can't sweep.
await send('PUT', `/${door}/automations/sweep`, {
  when: { type: 'cron', expression: '0 * * * *' },
  action: { type: 'wake', timeout: 90 },
})
console.log('built', door)
