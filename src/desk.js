// Where the owner talks to their agent and approves bags. The agent's machine
// never sees this side, so nothing said to the agent can approve anything.
import { randomUUID } from 'node:crypto'
import { normalizeEmail, pack, review } from './bag.js'
import { Refused } from './doorman.js'

export function createDesk({ platform, book, doorman, machine, owner, zone = 'UTC', now = Date.now }) {
  const { page, save } = book
  page.suggestions ??= {}
  let queue = Promise.resolve()

  // One message at a time: they share an inbox file.
  function deliver(mail) {
    const turn = queue.then(async () => {
      await platform.writeFile(machine, '/home/sprite/inbox.json', JSON.stringify({ id: randomUUID(), owner, zone, ...mail }))
      return JSON.parse(await platform.exec(machine, ['node', '/opt/stand-in/main.js']))
    })
    queue = turn.catch(() => {})
    return turn
  }

  async function say(message) {
    const { reply, suggestions } = await deliver({ message })
    for (const s of suggestions) page.suggestions[normalizeEmail(s.guest)] = s
    save()
    return { reply, waiting: waiting() }
  }

  // What the owner is shown: the exact words that would be packed.
  function waiting() {
    return Object.values(page.suggestions).map((s) => ({ ...s, notes: review(s.notes), others: review(s.others) }))
  }

  // approvals: { noteId: fingerprint }, for the notes the owner ticked.
  function approve(guestEmail, approvals) {
    const guest = normalizeEmail(guestEmail)
    const s = page.suggestions[guest]
    if (!s) throw new Refused('nothing is waiting for this guest')
    const bag = pack({ owner, guestEmail: guest, notes: [...s.notes, ...s.others], approvals, expiresAt: s.until, now: now() })
    doorman.leaveBag(bag)
    delete page.suggestions[guest]
    save()
    return bag
  }

  function turnDown(guestEmail) {
    delete page.suggestions[normalizeEmail(guestEmail)]
    save()
  }

  // The copies go first. The debrief can wait, or fail, without leaving one behind.
  async function comeHome() {
    page.suggestions = {}
    const { stillThere, guests } = await doorman.comeHome()
    const { reply } = await deliver({ guests })
    return { stillThere, guests, debrief: reply }
  }

  return { say, waiting, approve, turnDown, comeHome }
}
