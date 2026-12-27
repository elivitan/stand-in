// The front door: sign in, meet your copy, ask. Everything a guest sends is
// tied to the address they signed in with, never to one they typed.
import { createServer } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Refused } from './doorman.js'

const file = (name) => readFileSync(new URL(`../page/${name}`, import.meta.url))
const FILES = {
  '/': ['text/html', file('guest.html')],
  '/home': ['text/html', file('home.html')],
  '/home.js': ['text/javascript', file('home.js')],
  '/guest.js': ['text/javascript', file('guest.js')],
  '/guest.css': ['text/css', file('guest.css')],
}
const HALF_A_DAY = 12 * 3600_000
const HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
}

export function createWeb({ base, book, owner, ownerEmail, desk, doorman, signIn, now = Date.now }) {
  const sessions = (book.page.sessions ??= {})
  const origin = new URL(base).origin
  const secure = origin.startsWith('https:') ? '; Secure' : ''
  const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`

  function guestOf(cookies) {
    const s = cookies.session && sessions[hash(cookies.session)]
    return s && s.until > now() ? s.email : null
  }

  async function atHome(action, body) {
    if (action === 'say') await desk.say(body.message)
    else if (action === 'approve') desk.approve(body.guest, body.approvals ?? {})
    else if (action === 'turn-down') desk.turnDown(body.guest)
    else if (action === 'take-back') await doorman.takeBack(body.guest)
    else if (action === 'leave') doorman.goAway()
    else if (action === 'return') await desk.comeHome()
    else if (action !== 'look') throw new Refused('not here')
    return desk.look()
  }

  async function handle(req) {
    const url = new URL(req.url, origin)
    const cookies = Object.fromEntries((req.headers.cookie ?? '').split(/; */).map((c) => c.split('=')))
    const route = `${req.method} ${url.pathname}`

    if (req.method === 'GET' && FILES[url.pathname]) {
      const [type, body] = FILES[url.pathname]
      return { status: 200, headers: { 'content-type': `${type}; charset=utf-8` }, body }
    }
    if (route === 'GET /signin') {
      const { keep, url: there } = signIn.start()
      return redirect(there, cookie('signin', keep, 600))
    }
    if (route === 'GET /signed-in') {
      let email
      try {
        const { code, state } = Object.fromEntries(url.searchParams)
        email = await signIn.finish({ code, state, kept: cookies.signin })
      } catch (err) {
        console.error('sign-in failed:', err.message)
        return redirect('/?again', cookie('signin', '', 0))
      }
      const id = randomBytes(32).toString('base64url')
      for (const [key, s] of Object.entries(sessions)) if (s.until <= now()) delete sessions[key]
      sessions[hash(id)] = { email, until: now() + HALF_A_DAY }
      book.save()
      return redirect(email === ownerEmail ? '/home' : '/', cookie('session', id, HALF_A_DAY / 1000), cookie('signin', '', 0))
    }

    const guest = guestOf(cookies)
    if (route === 'GET /me') return json(200, { owner, guest })
    // Browsers always send Origin on a POST, so another site can't press our buttons.
    if (req.method !== 'POST' || req.headers.origin !== origin) return json(404, { error: 'not here' })
    if (route === 'POST /signout') {
      if (cookies.session) delete sessions[hash(cookies.session)]
      book.save()
      return { ...json(200, {}), headers: { 'set-cookie': cookie('session', '', 0) } }
    }
    if (!guest) return json(401, { error: 'sign in first' })
    if (url.pathname.startsWith('/home/')) {
      if (guest !== ownerEmail) return json(403, { error: 'this page is not yours' })
      return json(200, await atHome(route.slice('POST /home/'.length), await readJson(req)))
    }
    if (route === 'POST /arrive') {
      const visit = await doorman.admit(guest)
      return json(200, {
        until: visit.expiresAt,
        questions: visit.questions.map(({ question, answer, known }) => ({ question, answer, known })),
      })
    }
    if (route === 'POST /ask') return json(200, await doorman.ask(guest, (await readJson(req)).question))
    return json(404, { error: 'not here' })
  }

  return createServer(async (req, res) => {
    const out = await handle(req).catch((err) => {
      if (err instanceof Refused) return json(403, { error: err.message })
      console.error(err)
      return json(500, { error: 'something went wrong, try again' })
    })
    res.writeHead(out.status, { ...HEADERS, ...out.headers }).end(out.body)
  })
}

// The book never holds a session id someone could use.
const hash = (id) => createHash('sha256').update(id).digest('hex')
const json = (status, value) => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) })
const redirect = (to, ...cookies) => ({ status: 302, headers: { location: to, 'set-cookie': cookies } })

async function readJson(req) {
  let text = ''
  for await (const chunk of req) {
    text += chunk
    if (text.length > 20_000) throw new Refused('that message is too long')
  }
  try {
    return JSON.parse(text) ?? {}
  } catch {
    throw new Refused('say something first')
  }
}
