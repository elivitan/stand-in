import test from 'node:test'
import assert from 'node:assert/strict'
import { findSecret, fingerprint, pack, suggest } from '../src/bag.js'

const notes = [
  { id: 'keys', title: 'Spare key', text: 'With Ruth next door.', for: ['dana@home.org'] },
  { id: 'launch', title: 'Launch', text: 'Moved to the 9th.', for: ['@work.com'] },
  { id: 'back', title: 'Back on', text: 'Monday.', for: ['anyone'] },
  { id: 'diary', title: 'Diary', text: 'Private.' },
]
const ok = (...ids) => Object.fromEntries(ids.map((id) => [id, fingerprint(notes.find((n) => n.id === id))]))
const base = { owner: 'Sam', guestEmail: 'lee@work.com', notes, expiresAt: 2000, now: 1000 }

test('a guest is only ever offered notes meant for them', () => {
  assert.deepEqual(suggest(notes, 'Lee@Work.com').map((n) => n.id), ['launch', 'back'])
  assert.deepEqual(suggest(notes, 'x@notwork.com').map((n) => n.id), ['back'])
  assert.deepEqual(suggest(notes, 'x@work.com.evil.io').map((n) => n.id), ['back'])
})

test('only approved notes are packed, without ids or audience', () => {
  const bag = pack({ ...base, approvals: ok('launch') })
  assert.deepEqual(bag.items, [{ title: 'Launch', text: 'Moved to the 9th.' }])
})

test('approving a note for the wrong guest is refused', () => {
  assert.throws(() => pack({ ...base, approvals: ok('keys') }), /not meant for/)
  assert.throws(() => pack({ ...base, approvals: ok('diary') }), /not meant for/)
})

test('editing a note voids its approval', () => {
  const edited = notes.map((n) => (n.id === 'launch' ? { ...n, text: 'Cancelled.' } : n))
  assert.throws(() => pack({ ...base, notes: edited, approvals: ok('launch') }), /changed after/)
})

test('secrets cannot be packed even when approved', () => {
  const bad = { id: 'wifi', title: 'Wifi', text: 'password: hunter2', for: ['anyone'] }
  assert.equal(suggest([bad], 'a@b.co')[0].blocked, 'password')
  assert.throws(() => pack({ ...base, notes: [bad], approvals: { wifi: fingerprint(bad) } }), /password/)
})

test('card numbers are caught, ordinary numbers are not', () => {
  assert.equal(findSecret('use 4242 4242 4242 4242'), 'card number')
  assert.equal(findSecret('order 1234567890123'), null)
  assert.equal(findSecret('call 03-555-0199 at 14:30'), null)
})

test('a bag must expire and must hold something', () => {
  assert.throws(() => pack({ ...base, approvals: ok('back'), expiresAt: 1000 }), /expiry/)
  assert.throws(() => pack({ ...base, approvals: ok('back'), expiresAt: undefined }), /expiry/)
  assert.throws(() => pack({ ...base, approvals: {} }), /empty/)
})
