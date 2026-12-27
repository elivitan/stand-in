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

try {
  const { items, until } = await post('/dare/look')
  for (const i of items) add('items', 'li', `${i.title}: ${i.text}`)
  const when = new Date(until).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
  $('state').textContent = `The copy is awake. It will be destroyed at ${when}.`
  send.disabled = $('drill').disabled = false
} catch (err) {
  $('state').textContent = `Sorry, ${err.message}.`
}

$('ask').addEventListener('submit', async (e) => {
  e.preventDefault()
  const question = $('question').value.trim()
  if (!question || send.disabled) return
  send.disabled = true
  add('talk', 'p', question, 'guest')
  $('question').value = ''
  const reply = add('talk', 'p', '…', 'copy')
  try {
    reply.textContent = (await post('/dare/ask', { question })).answer
  } catch (err) {
    reply.textContent = `Sorry, ${err.message}.`
  }
  send.disabled = false
})

$('drill').addEventListener('click', async () => {
  $('drill').disabled = true
  $('tries').replaceChildren()
  const wait = add('tries', 'li', 'Running…')
  try {
    const { tries } = await post('/dare/drill')
    for (const t of tries) add('tries', 'li', `${t.what} ${t.got}`, t.ok ? 'ok' : 'bad')
  } catch (err) {
    add('tries', 'li', `Sorry, ${err.message}.`)
  }
  wait.remove()
  $('drill').disabled = false
})
