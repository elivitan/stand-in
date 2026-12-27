import { turn } from './turn.js'

const $ = (id) => document.getElementById(id)
const send = $('ask').querySelector('button')

async function post(path, body = {}) {
  const res = await fetch(path, { method: 'POST', body: JSON.stringify(body) })
  const reply = await res.json()
  if (!res.ok) throw new Error(reply.error)
  return reply
}

function add(parent, tag, text, className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  e.className = className
  $(parent).append(e)
  return e
}

function result({ what, got, ok }) {
  const row = add('tries', 'li', '', 'audit-row')
  const detail = Object.assign(document.createElement('div'), { className: 'audit-detail' })
  const cmd = Object.assign(document.createElement('span'), { className: 'audit-cmd', textContent: what })
  const reason = Object.assign(document.createElement('span'), { className: 'audit-reason', textContent: got })
  const stamp = Object.assign(document.createElement('span'), {
    className: ok ? 'stamp-blocked' : 'stamp-blocked stamp-through',
    textContent: ok ? (got.startsWith('Blocked') ? 'Blocked' : 'Nothing there') : 'Got through',
  })
  detail.append(cmd, reason)
  row.append(detail, stamp)
}

try {
  const { items, until } = await post('/dare/look')
  for (const i of items) add('items', 'li', `${i.title}: ${i.text}`)
  const when = new Date(until).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
  $('state').textContent = `The copy is awake. That is everything it knows. It will be destroyed at ${when}.`
  send.disabled = $('drill').disabled = false
} catch (err) {
  $('state').textContent = `Sorry, ${err.message}.`
}

$('ask').addEventListener('submit', async (e) => {
  e.preventDefault()
  const question = $('question').value.trim()
  if (!question || send.disabled) return
  send.disabled = true
  $('talk').append(turn('You', question))
  $('question').value = ''
  const reply = turn('The copy', '…', true)
  $('talk').append(reply)
  try {
    reply.say((await post('/dare/ask', { question })).answer)
  } catch (err) {
    reply.say(`Sorry, ${err.message}.`)
  }
  send.disabled = false
})

$('drill').addEventListener('click', async () => {
  $('drill').disabled = true
  $('tries').replaceChildren()
  const wait = add('tries', 'li', 'Running…', 'audit-row')
  try {
    const { tries } = await post('/dare/drill')
    for (const t of tries) result(t)
  } catch (err) {
    add('tries', 'li', `Sorry, ${err.message}.`)
  }
  wait.remove()
  $('drill').disabled = false
})
