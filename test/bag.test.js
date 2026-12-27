import test from 'node:test'
import assert from 'node:assert/strict'
import { findSecret, fingerprint, pack, review } from '../src/bag.js'

const notes = [
  { id: 'keys', title: 'Spare key', text: 'With Ruth next door.' },
  { id: 'launch', title: 'Launch', text: 'Moved to the 9th.' },
  { id: 'back', title: 'Back on', text: 'Monday.' },
  { id: 'diary', title: 'Diary', text: 'Private.' },
]
const ok = (...ids) => Object.fromEntries(ids.map((id) => [id, fingerprint(notes.find((n) => n.id === id))]))
const base = { owner: 'Sam', guestEmail: 'lee@work.com', notes, expiresAt: 2000, now: 1000 }

test('only approved notes are packed, without their ids', () => {
  const bag = pack({ ...base, approvals: ok('launch') })
  assert.deepEqual(bag.items, [{ title: 'Launch', text: 'Moved to the 9th.' }])
})

test('editing a note voids its approval', () => {
  const edited = notes.map((n) => (n.id === 'launch' ? { ...n, text: 'Cancelled.' } : n))
  assert.throws(() => pack({ ...base, notes: edited, approvals: ok('launch') }), /changed after/)
})

test('secrets cannot be packed even when approved', () => {
  const bad = { id: 'wifi', title: 'Wifi', text: 'password: hunter2' }
  assert.equal(review([bad])[0].blocked, 'password')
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
