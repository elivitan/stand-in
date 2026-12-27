// Where the owner talks to their agent and approves bags. The agent's machine
// never sees this side, so nothing said to the agent can approve anything.
import { randomUUID } from 'node:crypto'
import { normalizeEmail, pack, review } from './bag.js'
import { Refused } from './doorman.js'

export function createDesk({ platform, book, doorman, machine, owner, zone = 'UTC', now = Date.now }) {
  const { page, save } = book
  page.suggestions ??= {}
  page.talk ??= []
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

  function remember(who, text) {
    page.talk = [...page.talk, { who, text }].slice(-60)
    save()
  }

  async function say(text) {
    const message = String(text ?? '').trim()
    if (!message) throw new Refused('say something first')
    if (message.length > 8000) throw new Refused('that message is too long')
    remember('owner', message)
    const { reply, suggestions } = await deliver({ message })
    for (const s of suggestions) page.suggestions[normalizeEmail(s.guest)] = s
    remember('agent', reply)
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
    remember('agent', reply)
    return { stillThere, guests, debrief: reply }
  }

  // Everything the owner's page shows.
  function look() {
    const guests = Object.values(page.bags).map((bag) => {
      const visit = page.visits.findLast((v) => v.guest === bag.guest && v.state !== 'gone')
      return {
        guest: bag.guest,
        until: bag.expiresAt,
        items: bag.items.map((i) => i.title),
        here: Boolean(visit),
        asked: visit?.questions.length ?? 0,
      }
    })
    return { owner, away: page.away, talk: page.talk, waiting: waiting(), guests }
  }

  return { say, look, waiting, approve, turnDown, comeHome }
}
