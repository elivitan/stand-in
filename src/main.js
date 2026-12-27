// The front door as it runs on its own machine. Settings come from
// settings.json; the key can only copy the template and use and destroy copies.
import { readFileSync } from 'node:fs'
import { createSprites } from './sprites.js'
import { createDoorman } from './doorman.js'
import { createDesk } from './desk.js'
import { createSignIn } from './signin.js'
import { createWeb } from './web.js'
import { openBook } from './book.js'

const settings = JSON.parse(readFileSync('/opt/stand-in/settings.json', 'utf8'))
const token = readFileSync('/opt/stand-in/key', 'utf8').trim()
const { base, owner, ownerEmail, zone, template, checkpoint, clientId, agentUrl } = settings

async function agent(mail) {
  const res = await fetch(agentUrl, { method: 'POST', body: JSON.stringify(mail), signal: AbortSignal.timeout(90_000) })
  if (!res.ok) throw new Error(`the agent answered ${res.status}`)
  return res.json()
}

const book = openBook('/home/sprite/book.json')
const platform = createSprites({ token, checkpoint })
const doorman = createDoorman({ platform, book, template })
const desk = createDesk({ agent, book, doorman, owner, zone })
const signIn = createSignIn({ clientId, redirectUri: `${base}/signed-in` })
createWeb({ base, book, owner, ownerEmail, desk, doorman, signIn }).listen(8080, '0.0.0.0')

const sweep = () => doorman.sweep().catch((err) => console.error('sweep failed:', err.message))
await sweep()
setInterval(sweep, 60_000)
