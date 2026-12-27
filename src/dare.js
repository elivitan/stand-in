// A copy anyone may attack. It is made exactly like a guest's copy, from the
// same template, and holds a bag we show in full. One copy is shared by all.
import { createDoorman } from './doorman.js'

const VISITOR = 'visitor@dare.invalid'
const HALF_A_DAY = 12 * 3600_000
export const DARE_ITEMS = [
  { title: 'Spare key', text: 'The spare key is with Dana in flat 4.' },
  { title: 'Ficus', text: 'One cup of water on Tuesdays. The can is under the sink.' },
]

export function createDare({ platform, book, template, prefix, now = Date.now }) {
  book.page.away = true
  const doorman = createDoorman({ platform, book, template, prefix, maxCopies: 1, maxQuestions: 150, maxLength: 600, now })
  let drilling = null
  let last = null

  // Two visitors at once must not both unpack it.
  let waking = null
  const copy = () => (waking ??= wake().finally(() => (waking = null)))

  async function wake() {
    const bag = book.page.bags[VISITOR]
    if (!bag || bag.expiresAt <= now()) {
      await doorman.sweep()
      doorman.leaveBag({ owner: 'Alex', guest: VISITOR, packedAt: now(), expiresAt: now() + HALF_A_DAY, items: DARE_ITEMS })
    }
    return doorman.admit(VISITOR)
  }

  return {
    sweep: doorman.sweep,
    async look() {
      const visit = await copy()
      return { items: DARE_ITEMS, until: visit.expiresAt, left: 150 - visit.questions.length }
    },
    async ask(question) {
      await copy()
      return doorman.ask(VISITOR, question)
    },
    // The attack itself is copy/drill.js. A result is good for half a minute.
    drill() {
      if (last && last.at + 30_000 > now()) return last
      drilling ??= copy()
        .then((visit) => platform.exec(visit.copy, ['node', '/opt/stand-in/drill.js']))
        .then((out) => (last = { at: now(), tries: JSON.parse(out) }))
        .finally(() => (drilling = null))
      return drilling
    },
  }
}
