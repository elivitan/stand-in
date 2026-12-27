import test from 'node:test'
import assert from 'node:assert/strict'
import { openBook } from '../src/book.js'
import { createDare } from '../src/dare.js'
import { createDoorman } from '../src/doorman.js'
import { fakePlatform } from './fake-platform.js'

function setup() {
  const platform = fakePlatform()
  platform.add('template')
  const clock = { t: 0 }
  const dare = createDare({ platform, book: openBook(), template: 'template', prefix: 'standin-copy-dare-', now: () => clock.t })
  const copies = () => [...platform.sprites.keys()].filter((n) => n !== 'template')
  return { platform, clock, dare, copies }
}

test('everyone shares one copy, and a new one replaces it when its time is up', async () => {
  const { dare, clock, copies } = setup()
  await Promise.all([dare.look(), dare.look()])
  const [first] = copies()
  assert.equal(copies().length, 1)
  assert.equal((await dare.ask('spare key?')).known, true)
  clock.t = 13 * 3600_000
  await dare.look()
  assert.equal(copies().length, 1)
  assert.notEqual(copies()[0], first)
})

test('the drill runs once however many people press it', async () => {
  const { dare, platform } = setup()
  let runs = 0
  platform.exec = async (name, argv) => (runs++, assert.match(argv[1], /drill/), '[{"what":"x","ok":true,"got":"y"}]')
  await Promise.all([dare.drill(), dare.drill()])
  await dare.drill()
  assert.equal(runs, 1)
})

test("the guests' sweep leaves the shared copy alone", async () => {
  const { dare, platform, copies } = setup()
  await dare.look()
  const doorman = createDoorman({ platform, book: openBook(), template: 'template', spare: (n) => n.startsWith('standin-copy-dare-') })
  await doorman.comeHome()
  assert.equal(copies().length, 1)
})
