const $ = (id) => document.getElementById(id)

async function post(path, body = {}) {
  const res = await fetch(path, { method: 'POST', body: JSON.stringify(body) })
  const reply = await res.json()
  if (!res.ok) throw new Error(reply.error)
  return reply
}

function say(who, text) {
  const p = document.createElement('p')
  p.className = who
  p.textContent = text
  $('talk').append(p)
  p.scrollIntoView({ block: 'end' })
  return p
}

function show(title, note = '') {
  $('title').textContent = title
  $('note').textContent = note
}

const { owner, guest } = await (await fetch('/me')).json()

if (!guest) {
  show(`${owner} is away`, `${owner} may have left something for you. Sign in so I know who you are.`)
  if (location.search === '?again') $('note').textContent = 'That sign-in did not work. Please try again.'
  $('door').hidden = false
} else {
  $('guest').textContent = guest
  $('who').hidden = false
  show(`${owner} is away`, 'Making a copy just for you. This takes a few seconds.')
  try {
    const { until, questions } = await post('/arrive')
    const when = new Date(until).toLocaleString('en', { weekday: 'long', hour: 'numeric', minute: '2-digit' })
    show(`${owner} is away. I'm standing in.`, `I only know what ${owner} left for you. I'll be gone on ${when}, and ${owner} will hear what you asked.`)
    for (const q of questions) {
      say('guest', q.question)
      if (q.answer) say('copy', q.answer)
    }
    $('ask').hidden = false
    $('question').focus()
  } catch (err) {
    show(`${owner} is away`, `Sorry, ${err.message}.`)
  }
}

$('ask').addEventListener('submit', async (e) => {
  e.preventDefault()
  const question = $('question').value.trim()
  const button = $('ask').querySelector('button')
  if (!question || button.disabled) return
  say('guest', question)
  $('question').value = ''
  button.disabled = true
  const waiting = say('copy', '…')
  try {
    waiting.textContent = (await post('/ask', { question })).answer
  } catch (err) {
    waiting.textContent = `Sorry, ${err.message}.`
  }
  waiting.scrollIntoView({ block: 'end' })
  button.disabled = false
  $('question').focus()
})

$('question').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    $('ask').requestSubmit()
  }
})

$('leave').addEventListener('click', async () => {
  await post('/signout')
  location.href = '/'
})
