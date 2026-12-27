import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openBook } from '../src/book.js'
import { assertSealed, createDoorman, Refused } from '../src/doorman.js'
import { fakePlatform } from './fake-platform.js'

const LEE = 'lee@work.com'
const DANA = 'dana@home.org'
const bagFor = (guest, title = 'Launch', text = 'Moved to the 9th.') => ({
  owner: 'Sam', guest, packedAt: 0, expiresAt: 1000, items: [{ title, text }],
})

function setup(options = {}) {
  const platform = fakePlatform()
  platform.add('template')
  const clock = { t: 0 }
  const book = options.book ?? openBook()
  book.page.away = true
  const doorman = createDoorman({ platform, book, template: 'template', now: () => clock.t, ...options })
  const copies = () => [...platform.sprites.keys()].filter((n) => n !== 'template')
  return { platform, clock, book, doorman, copies }
}

test('a guest gets a copy holding their bag and nobody else\'s', async () => {
  const { doorman, platform } = setup()
  doorman.leaveBag(bagFor(LEE))
  doorman.leaveBag(bagFor(DANA, 'Spare key', 'With Ruth.'))
  const visit = await doorman.admit(LEE)
  await doorman.admit(DANA)
  const files = JSON.stringify(platform.sprites.get(visit.copy).files)
  assert.match(files, /Moved to the 9th/)
  assert.doesNotMatch(files, /Ruth/)
  assert.equal((await doorman.ask(LEE, 'Any news on the launch?')).answer, 'Moved to the 9th.')
  assert.equal((await doorman.ask(LEE, 'Where is the spare key?')).known, false)
})

test('strangers get nothing and no copy is made', async () => {
  const { doorman, copies } = setup()
  await assert.rejects(doorman.admit('who@else.com'), Refused)
  assert.equal(copies().length, 0)
})

test('two tabs share one copy', async () => {
  const { doorman, copies } = setup()
  doorman.leaveBag(bagFor(LEE))
  const [a, b] = await Promise.all([doorman.admit(LEE), doorman.admit(LEE)])
  assert.equal(a.copy, b.copy)
  assert.equal(copies().length, 1)
})

test('an unsealed copy is destroyed before the bag goes in', async () => {
  const { doorman, platform, copies } = setup()
  platform.add('template', { policy: { rules: [] } })
  doorman.leaveBag(bagFor(LEE))
  await assert.rejects(doorman.admit(LEE), /not sealed/)
  assert.equal(copies().length, 0)
  assert.ok(!platform.calls.some((c) => c.startsWith('write')))
})

test('sealed means deny everything except hosts we named', () => {
  const deny = { domain: '*', action: 'deny' }
  assertSealed({ rules: [deny] }, [])
  assertSealed({ rules: [deny, { domain: 'gw.example', action: 'allow' }] }, ['gw.example'])
  assert.throws(() => assertSealed({ rules: [deny, { domain: 'evil.example', action: 'allow' }] }, []))
  assert.throws(() => assertSealed({ rules: [deny, { include: 'defaults' }] }, []))
  assert.throws(() => assertSealed({ rules: [deny, { cidr: '0.0.0.0/0', action: 'allow' }] }, []))
  assert.throws(() => assertSealed(null, []))
})

test('a failed handover leaves no copy behind', async () => {
  const { doorman, platform, copies } = setup()
  platform.fail.write = 'disk full'
  doorman.leaveBag(bagFor(LEE))
  await assert.rejects(doorman.admit(LEE), /disk full/)
  assert.equal(copies().length, 0)
})

test('time runs out: no more answers, and the sweep destroys the copy', async () => {
  const { doorman, clock, copies } = setup()
  doorman.leaveBag(bagFor(LEE))
  await doorman.admit(LEE)
  clock.t = 1000
  await assert.rejects(doorman.ask(LEE, 'launch?'), Refused)
  assert.equal(await doorman.sweep(), 0)
  assert.equal(copies().length, 0)
  await assert.rejects(doorman.admit(LEE), Refused)
})

test('a copy that will not die is retried, never reported as gone', async () => {
  const { doorman, platform, clock, copies } = setup()
  doorman.leaveBag(bagFor(LEE))
  await doorman.admit(LEE)
  clock.t = 1000
  platform.fail.destroy = 'try later'
  assert.equal(await doorman.sweep().catch(() => 'threw'), 1)
  delete platform.fail.destroy
  assert.equal(await doorman.sweep(), 0)
  assert.equal(copies().length, 0)
})

test('the sweep clears strays but leaves the template and other machines alone', async () => {
  const { doorman, platform } = setup()
  platform.add('standin-copy-stray')
  platform.add('standin-owner')
  await doorman.sweep()
  assert.deepEqual([...platform.sprites.keys()], ['template', 'standin-owner'])
})

test('a sweep does not disturb a guest who is just arriving', async () => {
  const { doorman } = setup()
  doorman.leaveBag(bagFor(LEE))
  const coming = doorman.admit(LEE)
  await doorman.sweep()
  assert.equal((await coming).state, 'ready')
})

test('a guest who arrives while the sweep is listing keeps their copy', async () => {
  const { doorman, platform, copies } = setup()
  doorman.leaveBag(bagFor(LEE))
  const list = platform.list
  platform.list = async (prefix) => {
    await doorman.admit(LEE)
    return list(prefix)
  }
  await doorman.sweep()
  assert.equal(copies().length, 1)
})

test('coming home empties the house, even mid-arrival', async () => {
  const { doorman, copies } = setup()
  doorman.leaveBag(bagFor(LEE))
  doorman.leaveBag(bagFor(DANA))
  await doorman.admit(LEE)
  await doorman.ask(LEE, 'launch?')
  await doorman.ask(LEE, 'salary?')
  const late = doorman.admit(DANA)
  late.catch(() => {})
  const home = await doorman.comeHome()
  await assert.rejects(late, Refused)
  assert.equal(copies().length, 0)
  assert.deepEqual(home, {
    stillThere: 0,
    guests: [{ guest: LEE, asked: ['launch?', 'salary?'], unanswered: ['salary?'] }],
  })
  doorman.leaveBag(bagFor(LEE))
  await assert.rejects(doorman.admit(LEE), Refused)
})

test('limits on guests, questions and length', async () => {
  const { doorman } = setup({ maxCopies: 1, maxQuestions: 1, maxLength: 10 })
  doorman.leaveBag(bagFor(LEE))
  doorman.leaveBag(bagFor(DANA))
  await doorman.admit(LEE)
  await assert.rejects(doorman.admit(DANA), /too many/)
  await assert.rejects(doorman.ask(LEE, 'x'.repeat(11)), /too long/)
  await doorman.ask(LEE, 'launch')
  await assert.rejects(doorman.ask(LEE, 'again'), /no more/)
})

test('after a crash mid-arrival, a new doorman cleans up from the book', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'standin-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'book.json')
  const first = openBook(path)
  first.page.visits.push({ copy: 'standin-copy-half', guest: LEE, state: 'arriving', expiresAt: 1000, questions: [] })
  first.save()
  const { doorman, platform, copies } = setup({ book: openBook(path) })
  platform.add('standin-copy-half')
  assert.equal(await doorman.sweep(), 0)
  assert.equal(copies().length, 0)
})

test('taking a bag back destroys the copy, even one still starting', async () => {
  const { doorman, copies } = setup()
  doorman.leaveBag(bagFor(LEE))
  await doorman.admit(LEE)
  assert.equal(await doorman.takeBack(LEE), true)
  assert.deepEqual(copies(), [])
  doorman.leaveBag(bagFor(LEE))
  const arriving = doorman.admit(LEE)
  await Promise.all([assert.rejects(arriving, Refused), doorman.takeBack(LEE)])
  assert.deepEqual(copies(), [])
})
