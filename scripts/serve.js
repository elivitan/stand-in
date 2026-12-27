// Runs the front door on my laptop, with real copies on Fly.io.
//   WORKOS_CLIENT_ID=... OWNER=Alex OWNER_EMAIL=... node scripts/serve.js <org> <owner machine> <template> <checkpoint> <book.json>
import { flyFetch } from './fly-fetch.js'
import { laptopAgent } from './laptop-agent.js'
import { createSprites } from '../src/sprites.js'
import { createDoorman } from '../src/doorman.js'
import { createDesk } from '../src/desk.js'
import { normalizeEmail } from '../src/bag.js'
import { createSignIn } from '../src/signin.js'
import { createWeb } from '../src/web.js'
import { openBook } from '../src/book.js'

const [org, machine, template, checkpoint, bookPath] = process.argv.slice(2)
const { WORKOS_CLIENT_ID: clientId, OWNER: owner, OWNER_EMAIL, PORT: port = '4310' } = process.env
if (!clientId || !owner || !OWNER_EMAIL || !bookPath) throw new Error('see the top of this file for how to run it')

const base = `http://localhost:${port}`
const platform = createSprites({ token: '', checkpoint, fetch: flyFetch(org) })
const book = openBook(bookPath)
const doorman = createDoorman({ platform, book, template })
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const desk = createDesk({ agent: laptopAgent(platform, machine), book, doorman, owner, zone })
const signIn = createSignIn({ clientId, redirectUri: `${base}/signed-in` })
createWeb({ base, book, owner, ownerEmail: normalizeEmail(OWNER_EMAIL), desk, doorman, signIn }).listen(Number(port), 'localhost', () => console.log(base))

const sweep = () => doorman.sweep().catch((err) => console.error('sweep failed:', err.message))
await sweep()
setInterval(sweep, 60_000)
