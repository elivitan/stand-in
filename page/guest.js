import { turn } from './turn.js'

const $ = (id) => document.getElementById(id)

async function post(path, body = {}) {
  const res = await fetch(path, { method: 'POST', body: JSON.stringify(body) })
  const reply = await res.json()
  if (!res.ok) throw new Error(reply.error)
  return reply
}

function add(...what) {
  const li = turn(...what)
  $('talk').append(li)
  li.scrollIntoView({ block: 'nearest' })
  return li
}

const { owner, guest } = await (await fetch('/me')).json()
const standIn = `${owner}’s stand-in`

function closed(text) {
  $('away').textContent = `${owner} is away`
  $('lede').textContent = text
  $('in').hidden = true
  $('out').hidden = false
}

if (!guest) {
  closed(location.search === '?again'
    ? 'That sign-in did not work. Please try again.'
    : `${owner} is out of reach, but may have left you a temporary copy of their agent, with just the notes meant for you.`)
} else {
  $('title').textContent = 'A note for you'
  $('note').textContent = 'Making a copy just for you. This takes a few seconds.'
  $('in').hidden = false
  try {
    const { until, questions } = await post('/arrive')
    const when = new Date(until).toLocaleString('en', { weekday: 'long', hour: 'numeric', minute: '2-digit' })
    $('note').textContent = `This copy will be gone ${when}, or sooner if ${owner} gets home early.`
    add(standIn, `Hello. I only know what ${owner} left for you. ${owner} will hear what you asked.`, true)
    for (const q of questions) {
      add('You', q.question)
      if (q.answer) add(standIn, q.answer, true)
    }
    $('ask').hidden = false
    $('question').focus()
  } catch (err) {
    $('note').textContent = `Sorry, ${err.message}.`
  }
}

$('ask').addEventListener('submit', async (e) => {
  e.preventDefault()
  const question = $('question').value.trim()
  const button = $('ask').querySelector('button')
  if (!question || button.disabled) return
  add('You', question)
  $('question').value = ''
  button.disabled = true
  const waiting = add(standIn, '…', true)
  try {
    waiting.say((await post('/ask', { question })).answer)
  } catch (err) {
    waiting.say(`Sorry, ${err.message}.`)
  }
  waiting.scrollIntoView({ block: 'nearest' })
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
