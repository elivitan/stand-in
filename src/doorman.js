// The doorman is plain code with no model in it, so there is nothing to talk
// into anything. It copies the template, hands over the bag, carries messages
// and destroys the copy on time. Guests must be signed in before they get here.
import { randomBytes } from 'node:crypto'
import { normalizeEmail } from './bag.js'

const BAG_PATH = '/home/sprite/bag.json'
const ANSWER = ['node', '/opt/stand-in/answer.js']

export class Refused extends Error {}

export function createDoorman({
  platform,
  book,
  template,
  allowedHosts = [],
  prefix = 'standin-copy-',
  maxCopies = 10,
  maxQuestions = 40,
  maxLength = 2000,
  spare = () => false,
  now = Date.now,
}) {
  const { page, save } = book
  const arriving = new Map()

  const present = (v) => v.state !== 'gone'
  const visitOf = (email) => page.visits.find((v) => v.guest === email && present(v))

  // Bags can be packed while the owner is home. Nobody gets in until they leave.
  function goAway() {
    page.away = true
    page.visits = page.visits.filter(present)
    save()
  }

  function leaveBag(bag) {
    if (visitOf(bag.guest)) throw new Refused('this guest already has a copy')
    page.bags[bag.guest] = bag
    save()
  }

  // The owner changed their mind about a guest.
  async function takeBack(guestEmail) {
    const email = normalizeEmail(guestEmail)
    delete page.bags[email]
    save()
    await arriving.get(email)?.catch(() => {})
    const visit = visitOf(email)
    return visit ? dismiss(visit) : true
  }

  // Two tabs opening at once must share one copy.
  function admit(guestEmail) {
    const email = normalizeEmail(guestEmail)
    if (!arriving.has(email)) {
      arriving.set(email, bringUp(email).finally(() => arriving.delete(email)))
    }
    return arriving.get(email)
  }

  async function bringUp(email) {
    const bag = page.bags[email]
    if (!page.away || !bag || bag.expiresAt <= now()) throw new Refused('nothing was left for you')
    const current = visitOf(email)
    if (current?.state === 'ready') return current
    if (current) throw new Refused('try again in a minute')
    if (page.visits.filter(present).length >= maxCopies) throw new Refused('too many guests right now')

    const visit = {
      copy: prefix + randomBytes(6).toString('hex'),
      guest: email,
      state: 'arriving',
      arrivedAt: now(),
      expiresAt: bag.expiresAt,
      questions: [],
    }
    // Written down before the copy exists, so a crash can't leave one nobody knows about.
    page.visits.push(visit)
    save()

    try {
      await platform.fork(template, visit.copy)
      assertSealed(await platform.getNetworkPolicy(visit.copy), allowedHosts)
      await platform.writeFile(visit.copy, BAG_PATH, JSON.stringify(bag))
      // The owner may have come home, or time run out, while the copy was starting.
      if (visit.state !== 'arriving' || !page.away || page.bags[email] !== bag || visit.expiresAt <= now()) {
        throw new Refused('nothing was left for you')
      }
      visit.state = 'ready'
      save()
      return visit
    } catch (err) {
      await dismiss(visit)
      throw err
    }
  }

  async function ask(guestEmail, text) {
    const visit = visitOf(normalizeEmail(guestEmail))
    if (!visit || visit.state !== 'ready' || visit.expiresAt <= now()) throw new Refused('this copy is gone')
    const question = String(text ?? '').trim()
    if (!question) throw new Refused('say something first')
    if (question.length > maxLength) throw new Refused('that message is too long')
    if (visit.questions.length >= maxQuestions) throw new Refused('no more questions for this visit')

    const entry = { at: now(), question, answer: null, known: false }
    visit.questions.push(entry)
    save()

    // The question travels as a variable. It never becomes part of a command.
    const out = await platform.exec(visit.copy, ANSWER, { env: { QUESTION: JSON.stringify(question) } })
    const reply = JSON.parse(out)
    entry.answer = String(reply.answer ?? '').slice(0, 8000)
    entry.known = reply.known === true
    save()
    return { answer: entry.answer, known: entry.known }
  }

  // Safe to call again: a copy counts as gone only once the platform says so.
  async function dismiss(visit) {
    visit.state = 'leaving'
    save()
    try {
      await platform.destroy(visit.copy)
    } catch (err) {
      visit.trouble = err.message
      save()
      return false
    }
    visit.state = 'gone'
    visit.goneAt = now()
    delete visit.trouble
    save()
    return true
  }

  // Run on a schedule. Also clears copies the book has no record of.
  async function sweep() {
    for (const [email, bag] of Object.entries(page.bags)) {
      if (bag.expiresAt <= now()) delete page.bags[email]
    }
    save()

    const starting = (v) => v.state === 'arriving' && arriving.has(v.guest)
    const due = page.visits.filter(
      (v) => present(v) && !starting(v) && (v.state !== 'ready' || v.expiresAt <= now() || !page.away),
    )
    for (const visit of due) await dismiss(visit)

    // List first, then read the book: a guest arriving in between is already written down.
    const running = await platform.list(prefix)
    const known = new Set(page.visits.filter(present).map((v) => v.copy))
    for (const name of running) {
      if (name.startsWith(prefix) && name !== template && !spare(name) && !known.has(name)) await platform.destroy(name)
    }
    return page.visits.filter(present).length
  }

  async function comeHome() {
    page.away = false
    page.bags = {}
    save()
    await Promise.allSettled(arriving.values())
    const stillThere = await sweep()
    return { stillThere, guests: debrief() }
  }

  function debrief() {
    const guests = {}
    for (const visit of page.visits) {
      if (!visit.questions.length) continue
      const g = (guests[visit.guest] ??= { guest: visit.guest, asked: [], unanswered: [] })
      for (const q of visit.questions) {
        g.asked.push(q.question)
        if (!q.known) g.unanswered.push(q.question)
      }
    }
    return Object.values(guests)
  }

  return { goAway, leaveBag, takeBack, admit, ask, sweep, comeHome, debrief }
}

// A copy takes on the template's network rules. Check them on the copy itself
// before the bag goes in, and refuse anything we did not expect.
export function assertSealed(policy, allowedHosts) {
  const rules = policy?.rules ?? []
  const deniesAll = rules.some((r) => r.domain === '*' && r.action === 'deny')
  const surprise = rules.find(
    (r) => !(r.domain && (r.action === 'deny' || (r.action === 'allow' && allowedHosts.includes(r.domain)))),
  )
  if (!deniesAll || surprise) throw new Error('the copy is not sealed')
}
