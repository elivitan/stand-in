import test from 'node:test'
import assert from 'node:assert/strict'
import { createSprites } from '../src/sprites.js'

// Answers each call from a list, and remembers what was asked.
function setup(...answers) {
  const asked = []
  const fetch = async (url, { method, body }) => {
    asked.push({ method, path: url.replace('https://api.sprites.dev', ''), body })
    const [status, reply] = answers.shift()
    const text = Array.isArray(reply) ? reply.map((r) => JSON.stringify(r)).join('\n') : JSON.stringify(reply ?? '')
    return { status, ok: status < 300, text: async () => text }
  }
  return { asked, sprites: createSprites({ token: 't', checkpoint: 'v1', fetch }) }
}
const said = (stdout, exit_status = 0) => [200, [{ type: 'exec_status' }, { type: 'exec', exit_status, stdout }]]

test('copies come from the chosen checkpoint', async () => {
  const { sprites, asked } = setup([200, [{ type: 'fork' }]])
  await sprites.fork('tpl', 'copy')
  assert.equal(asked[0].path, '/v1/sprites/tpl/fork')
  assert.deepEqual(JSON.parse(asked[0].body), { id: 'v1', new_sprite_name: 'copy' })
})

test('a failure hidden inside a 200 is still a failure', async () => {
  const { sprites } = setup([200, [{ type: 'error', error: { code: 'org_limit_exceeded' } }]])
  await assert.rejects(sprites.fork('tpl', 'copy'), /org_limit_exceeded/)
})

test('a stream that just stops is a failure', async () => {
  const { sprites } = setup([200, [{ type: 'exec_status' }]])
  await assert.rejects(sprites.exec('copy', ['true']), /before it finished/)
})

test('a sleeping copy is woken and asked again, once', async () => {
  const a = setup([408], [200, []], said('hi'))
  assert.equal(await a.sprites.exec('copy', ['x']), 'hi')
  assert.deepEqual(a.asked.map((c) => c.path.split('/').at(-1)), ['exec', 'start', 'exec'])
  const b = setup([408], [200, []], [408])
  await assert.rejects(b.sprites.exec('copy', ['x']), /408/)
})

test('a command that fails is reported', async () => {
  const { sprites } = setup(said('', 1))
  await assert.rejects(sprites.exec('copy', ['node']), /node exited 1/)
})

test('destroying something already gone is fine, anything else is not', async () => {
  await setup([404]).sprites.destroy('copy')
  await assert.rejects(setup([500]).sprites.destroy('copy'), /500/)
})

test('the list follows every page', async () => {
  const { sprites, asked } = setup(
    [200, { sprites: [{ name: 'a' }], has_more: true, next_continuation_token: 'n=1' }],
    [200, { sprites: [{ name: 'b' }], has_more: false }],
  )
  assert.deepEqual(await sprites.list('standin-copy-'), ['a', 'b'])
  assert.match(asked[1].path, /continuation_token=n%3D1/)
})
