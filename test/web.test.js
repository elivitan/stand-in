import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { openBook } from '../src/book.js'
import { createDesk } from '../src/desk.js'
import { createDoorman } from '../src/doorman.js'
import { createSignIn } from '../src/signin.js'
import { createWeb } from '../src/web.js'
import { fakePlatform } from './fake-platform.js'

const BASE = 'http://stand-in.test'
const LEE = 'lee@work.com'

async function setup(t, user = { email: 'Lee@Work.com', email_verified: true }) {
  const platform = fakePlatform()
  platform.add('template')
  const book = openBook()
  const doorman = createDoorman({ platform, book, template: 'template' })
  const desk = createDesk({ platform, book, doorman, machine: 'owner', owner: 'Sam' })
  doorman.goAway()
  doorman.leaveBag({ owner: 'Sam', guest: LEE, expiresAt: Date.now() + 60_000, items: [{ title: 'Launch', text: 'The 9th.' }] })
  const sent = []
  const workos = async (url, options) => {
    sent.push(JSON.parse(options.body))
    return Response.json({ user })
  }
  const signIn = createSignIn({ clientId: 'client_1', redirectUri: `${BASE}/signed-in`, fetch: workos })
  const server = createWeb({ base: BASE, owner: 'Sam', ownerEmail: 'sam@home.org', desk, doorman, signIn })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())

  // A browser, more or less.
  const jar = new Map()
  const go = async (path, { method = 'GET', body, origin = BASE } = {}) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      body: body && JSON.stringify(body),
      redirect: 'manual',
      headers: { cookie: [...jar].map((c) => c.join('=')).join('; '), ...(method === 'POST' && { origin }) },
    })
    for (const c of res.headers.getSetCookie()) {
      const [name, value] = c.split(';')[0].split('=')
      if (value) jar.set(name, value)
      else jar.delete(name)
    }
    return res
  }
  const signInAs = async () => {
    const there = new URL((await go('/signin')).headers.get('location'))
    return { there, back: await go(`/signed-in?code=abc&state=${there.searchParams.get('state')}`) }
  }
  const post = (path, body = {}, rest) => go(path, { method: 'POST', body, ...rest })
  return { platform, sent, jar, go, post, signInAs }
}

test('sign in, meet the copy, ask', async (t) => {
  const { signInAs, sent, post, go } = await setup(t)
  const { there, back } = await signInAs()
  assert.equal(back.headers.get('location'), '/')
  assert.equal(there.searchParams.get('code_challenge'), createHash('sha256').update(sent[0].code_verifier).digest('base64url'))
  assert.equal('client_secret' in sent[0], false)
  assert.deepEqual(await (await go('/me')).json(), { owner: 'Sam', guest: LEE })
  assert.equal((await post('/arrive')).status, 200)
  assert.deepEqual(await (await post('/ask', { question: 'When is the launch?' })).json(), { answer: 'The 9th.', known: true })
  assert.equal((await (await post('/arrive')).json()).questions.length, 1)
})

test('nobody gets a copy without signing in', async (t) => {
  const { post, platform } = await setup(t)
  assert.equal((await post('/arrive')).status, 401)
  assert.equal((await post('/ask', { question: 'Launch?', guest: LEE })).status, 401)
  assert.equal(platform.sprites.size, 1)
})

test('an unverified address does not count', async (t) => {
  const { signInAs, jar } = await setup(t, { email: LEE, email_verified: false })
  assert.equal((await signInAs()).back.headers.get('location'), '/?again')
  assert.equal(jar.has('session'), false)
})

test('a sign-in link from another browser does not work here, or twice', async (t) => {
  const { go, jar, signInAs } = await setup(t)
  const { there } = await signInAs()
  const state = there.searchParams.get('state')
  jar.set('signin', state)
  assert.equal((await go(`/signed-in?code=abc&state=${state}`)).headers.get('location'), '/?again')
  const fresh = new URL((await go('/signin')).headers.get('location')).searchParams.get('state')
  jar.delete('signin')
  assert.equal((await go(`/signed-in?code=abc&state=${fresh}`)).headers.get('location'), '/?again')
})

test('someone with no bag is told so, and other sites cannot post', async (t) => {
  const { signInAs, post } = await setup(t, { email: 'x@y.org', email_verified: true })
  await signInAs()
  const res = await post('/arrive')
  assert.equal(res.status, 403)
  assert.deepEqual(await res.json(), { error: 'nothing was left for you' })
  assert.equal((await post('/arrive', {}, { origin: 'https://evil.example' })).status, 404)
})

test('signing out ends the session', async (t) => {
  const { signInAs, post, jar } = await setup(t)
  await signInAs()
  const old = jar.get('session')
  await post('/signout')
  jar.set('session', old)
  assert.equal((await post('/arrive')).status, 401)
})

test('only the owner gets into the owner\'s side', async (t) => {
  const { signInAs, post } = await setup(t)
  assert.equal((await post('/home/look')).status, 401)
  await signInAs()
  for (const action of ['look', 'say', 'approve', 'leave', 'return']) {
    assert.equal((await post(`/home/${action}`, { guest: LEE })).status, 403)
  }
})

test('the owner sees who is in and can take a bag back', async (t) => {
  const { signInAs, post, platform } = await setup(t, { email: 'sam@home.org', email_verified: true })
  assert.equal((await signInAs()).back.headers.get('location'), '/home')
  const { guests, away } = await (await post('/home/look')).json()
  assert.equal(away, true)
  assert.deepEqual(guests.map((g) => [g.guest, g.items, g.here]), [[LEE, ['Launch'], false]])
  assert.deepEqual((await (await post('/home/take-back', { guest: LEE })).json()).guests, [])
  assert.equal(platform.sprites.size, 1)
})
