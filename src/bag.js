// Decides what goes into a guest's bag. No model is involved: an agent may
// suggest notes, but only notes the owner approved, word for word, get packed.
import { createHash } from 'node:crypto'

const MAX_BAG_CHARS = 60_000

const SECRET_SHAPES = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['API key', /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/],
  ['access token', /\b(?:gh[pousr]_|github_pat_|xox[abprs]-|fm2_|AKIA)[A-Za-z0-9_\/+=-]{12,}/],
  ['password', /\b(?:password|passcode|pwd)\s*(?:is|[:=])\s*\S+/i],
]

export function normalizeEmail(email) {
  const clean = String(email ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error('not an email address')
  return clean
}

// Approval is tied to this, so editing a note after approving it voids the approval.
export function fingerprint(note) {
  return createHash('sha256').update(JSON.stringify([note.title, note.text])).digest('hex')
}

export function findSecret(text) {
  const hit = SECRET_SHAPES.find(([, shape]) => shape.test(text)) ?? (hasCardNumber(text) ? ['card number'] : null)
  return hit ? hit[0] : null
}

function hasCardNumber(text) {
  for (const [run] of text.matchAll(/\b\d(?:[ -]?\d){12,18}\b/g)) {
    const digits = run.replace(/\D/g, '')
    let sum = 0
    for (let i = 0; i < digits.length; i++) {
      let d = Number(digits[digits.length - 1 - i])
      if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2
      sum += d
    }
    if (sum % 10 === 0) return true
  }
  return false
}

// note.for lists who may hear it: an address, "@company.com", or "anyone".
export function isFor(note, email) {
  const domain = email.slice(email.lastIndexOf('@'))
  return (note.for ?? []).some((who) => {
    const w = who.trim().toLowerCase()
    return w === 'anyone' || w === email || w === domain
  })
}

// What the owner is shown before packing.
export function suggest(notes, guestEmail) {
  const email = normalizeEmail(guestEmail)
  return notes
    .filter((note) => isFor(note, email))
    .map((note) => ({
      id: note.id,
      title: note.title,
      text: note.text,
      fingerprint: fingerprint(note),
      blocked: findSecret(`${note.title}\n${note.text}`),
    }))
}

// approvals: { noteId: fingerprint }
export function pack({ owner, guestEmail, notes, approvals, expiresAt, now = Date.now() }) {
  const email = normalizeEmail(guestEmail)
  if (!Number.isFinite(expiresAt) || expiresAt <= now) throw new Error('a bag needs an expiry in the future')

  const items = []
  for (const [id, approved] of Object.entries(approvals)) {
    const note = notes.find((n) => n.id === id)
    if (!note) throw new Error(`note ${id} no longer exists`)
    if (!isFor(note, email)) throw new Error(`note ${id} is not meant for ${email}`)
    if (fingerprint(note) !== approved) throw new Error(`note ${id} changed after it was approved`)
    const secret = findSecret(`${note.title}\n${note.text}`)
    if (secret) throw new Error(`note ${id} looks like it contains a ${secret}`)
    items.push({ title: note.title, text: note.text })
  }
  if (!items.length) throw new Error('the bag is empty')
  if (JSON.stringify(items).length > MAX_BAG_CHARS) throw new Error('the bag is too big')

  return { owner, guest: email, packedAt: now, expiresAt, items }
}
