// Runs the front door on my laptop, with real copies on Fly.io.
//   WORKOS_CLIENT_ID=... OWNER=Alex node scripts/serve.js <org> <template> <checkpoint> <book.json>
import { flyFetch } from './fly-fetch.js'
import { createSprites } from '../src/sprites.js'
import { createDoorman } from '../src/doorman.js'
import { createSignIn } from '../src/signin.js'
import { createWeb } from '../src/web.js'
import { openBook } from '../src/book.js'

const [org, template, checkpoint, bookPath] = process.argv.slice(2)
const { WORKOS_CLIENT_ID: clientId, OWNER: owner, PORT: port = '4310' } = process.env
if (!clientId || !owner || !bookPath) throw new Error('see the top of this file for how to run it')

const base = `http://localhost:${port}`
const platform = createSprites({ token: '', checkpoint, fetch: flyFetch(org) })
const doorman = createDoorman({ platform, book: openBook(bookPath), template })
const signIn = createSignIn({ clientId, redirectUri: `${base}/signed-in` })
createWeb({ base, owner, doorman, signIn }).listen(Number(port), 'localhost', () => console.log(base))

const sweep = () => doorman.sweep().catch((err) => console.error('sweep failed:', err.message))
await sweep()
setInterval(sweep, 60_000)
