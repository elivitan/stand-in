import test from 'node:test'
import assert from 'node:assert/strict'
import { openBook } from '../src/book.js'
import { createDesk } from '../src/desk.js'
import { createDoorman, Refused } from '../src/doorman.js'
import { fakePlatform } from './fake-platform.js'

const DANA = 'dana@home.org'
const suggestion = {
  guest: DANA,
  until: 1000,
  notes: [
    { id: 'n1', title: 'Spare key', text: 'With Ruth.', why: 'she needs to get in' },
    { id: 'n2', title: 'Alarm', text: 'Off this week.', why: 'same' },
  ],
  others: [{ id: 'n3', title: 'Ficus', text: 'One cup.' }],
  missing: [],
}

function setup() {
  const platform = fakePlatform()
  platform.add('template')
  platform.add('owner')
  const mail = []
  const guestExec = platform.exec
  platform.exec = async (name, argv, options) => {
    if (name !== 'owner') return guestExec(name, argv, options)
    const letter = JSON.parse(platform.sprites.get('owner').files['/home/sprite/inbox.json'])
    mail.push(letter)
    if (platform.fail.owner) throw new Error('asleep')
    return JSON.stringify(letter.guests ? { reply: 'Dana came by.' } : { reply: 'Waiting for you.', suggestions: [suggestion] })
  }
  const book = openBook()
  const now = () => 0
  const doorman = createDoorman({ platform, book, template: 'template', now })
  const desk = createDesk({ platform, book, doorman, machine: 'owner', owner: 'Sam', now })
  return { platform, mail, doorman, desk }
}
const tick = (desk, ...ids) =>
  Object.fromEntries(desk.waiting()[0].notes.filter((n) => ids.includes(n.id)).map((n) => [n.id, n.fingerprint]))

test('a suggestion lets nobody in until the owner approves it', async () => {
  const { desk, doorman } = setup()
  await desk.say('Dana may come by')
  await assert.rejects(doorman.admit(DANA), Refused)
  desk.approve(DANA, tick(desk, 'n1', 'n2'))
  await assert.rejects(doorman.admit(DANA), Refused, 'the owner is still home')
  doorman.goAway()
  assert.equal((await doorman.admit(DANA)).state, 'ready')
  assert.deepEqual(desk.waiting(), [])
})

test('only the ticked notes are packed, and not why the agent chose them', async () => {
  const { desk } = setup()
  await desk.say('Dana may come by')
  assert.deepEqual(desk.approve(DANA, tick(desk, 'n1')).items, [{ title: 'Spare key', text: 'With Ruth.' }])
})

test('the owner can add a note the agent overlooked', async () => {
  const { desk } = setup()
  await desk.say('Dana may come by')
  const [ficus] = desk.waiting()[0].others
  assert.deepEqual(desk.approve(DANA, { ...tick(desk, 'n1'), n3: ficus.fingerprint }).items.map((i) => i.title), ['Spare key', 'Ficus'])
})

test('approving words the owner did not see is refused', async () => {
  const { desk } = setup()
  await desk.say('Dana may come by')
  assert.throws(() => desk.approve(DANA, { n1: 'something else' }), /changed/)
  assert.throws(() => desk.approve('lee@work.com', {}), /nothing is waiting/)
  assert.equal(desk.waiting().length, 1)
})

test('coming home clears the copies even if the agent cannot answer', async () => {
  const { desk, doorman, platform } = setup()
  await desk.say('Dana may come by')
  desk.approve(DANA, tick(desk, 'n1'))
  doorman.goAway()
  await doorman.admit(DANA)
  platform.fail.owner = true
  await assert.rejects(desk.comeHome(), /asleep/)
  assert.deepEqual([...platform.sprites.keys()], ['template', 'owner'])
})

test('messages wait their turn', async () => {
  const { desk, mail } = setup()
  await Promise.all([desk.say('one'), desk.say('two')])
  assert.deepEqual(mail.map((m) => m.message), ['one', 'two'])
})
