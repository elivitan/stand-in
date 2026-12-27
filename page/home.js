import { turn } from './turn.js'

const $ = (id) => document.getElementById(id)
let away = false

function el(tag, text, props = {}) {
  const e = Object.assign(document.createElement(tag), props)
  if (text) e.textContent = text
  return e
}

const when = (t) => new Date(t).toLocaleString('en', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })

// Every action answers with the whole state, and the page is redrawn from it.
async function act(action, body = {}) {
  const buttons = [...document.querySelectorAll('button, [name=presence]')]
  for (const b of buttons) b.disabled = true
  $('trouble').textContent = ''
  try {
    const res = await fetch(`/home/${action}`, { method: 'POST', body: JSON.stringify(body) })
    const reply = await res.json()
    if (!res.ok) throw new Error(reply.error)
    draw(reply)
    return true
  } catch (err) {
    $('trouble').textContent = `Sorry, ${err.message}.`
    $(away ? 'at-large' : 'at-home').checked = true
    return false
  } finally {
    for (const b of buttons) b.disabled = false
  }
}

function draw(state) {
  away = state.away
  $(away ? 'at-large' : 'at-home').checked = true
  $('where').textContent = away
    ? 'You’re away. Your guests can come in.'
    : 'You’re home. Pack what you like, nobody can come in yet.'
  $('talk').replaceChildren(...state.talk.map((t) => (t.who === 'owner' ? turn('You', t.text) : turn('Your agent', t.text, true))))
  $('waiting').hidden = !state.waiting.length
  $('waiting').replaceChildren(el('h2', 'Ready to pack', { className: 'section-label' }), ...state.waiting.map(suggestion))
  $('guests').hidden = !state.guests.length
  const list = el('ul', '', { className: 'packed-list' })
  list.append(...state.guests.map(packed))
  $('guests').replaceChildren(el('h2', 'Packed guests', { className: 'section-label' }), list)
}

function noteRow(note, ticked) {
  const label = el('label', '', { className: 'check-row' })
  const box = el('input', '', { type: 'checkbox', checked: ticked })
  box.dataset.id = note.id
  box.dataset.fingerprint = note.fingerprint
  const words = el('span', `${note.title}: ${note.text}`)
  if (note.why) words.append(el('span', note.why, { className: 'check-why' }))
  label.append(box, words)
  const li = el('li')
  li.append(label)
  return li
}

function noteList(notes, ticked) {
  const ul = el('ul', '', { className: 'note-list' })
  ul.append(...notes.map((n) => noteRow(n, ticked)))
  return ul
}

function suggestion(s) {
  const form = el('form', '', { className: 'guest-packet' })
  const head = el('div', '', { className: 'guest-header' })
  head.append(el('h3', s.guest), el('p', `Until ${when(s.until)}. They will know only what you tick, word for word.`))
  const fine = (notes) => notes.filter((n) => !n.blocked)
  form.append(head, noteList(fine(s.notes), true))
  const others = fine(s.others)
  if (others.length) {
    const more = el('details', '', { className: 'left-out' })
    more.append(el('summary', `Left out (${others.length})`), noteList(others, false))
    form.append(more)
  }
  for (const n of [...s.notes, ...s.others].filter((n) => n.blocked)) {
    const p = el('p', '', { className: 'blocked-note' })
    p.append(el('span', 'Blocked', { className: 'blocked-tag' }), `${n.title}. It looks like it holds a secret (${n.blocked}), so it can’t be packed.`)
    form.append(p)
  }
  if (s.missing.length) form.append(el('p', `They may also ask: ${s.missing.join(' ')}`, { className: 'meta' }))
  const actions = el('div', '', { className: 'packet-actions' })
  const no = el('button', 'Not now', { type: 'button', className: 'btn-secondary' })
  no.addEventListener('click', () => act('turn-down', { guest: s.guest }))
  actions.append(el('button', 'Pack this'), no)
  form.append(actions)
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const ticked = [...form.querySelectorAll('input:checked')]
    act('approve', { guest: s.guest, approvals: Object.fromEntries(ticked.map((b) => [b.dataset.id, b.dataset.fingerprint])) })
  })
  return form
}

function packed(g) {
  const li = el('li', '', { className: 'packed-row' })
  const about = el('div')
  const seen = g.here ? `${g.asked} asked` : 'not opened yet'
  about.append(
    el('span', g.guest, { className: 'packed-name' }),
    el('span', `${g.items.join(', ')} · ${seen} · disappears ${when(g.until)}`, { className: 'packed-meta' }),
  )
  const back = el('button', 'Take it back', { type: 'button', className: 'btn-quiet' })
  back.addEventListener('click', () => act('take-back', { guest: g.guest }))
  li.append(about, back)
  return li
}

$('say').addEventListener('submit', async (e) => {
  e.preventDefault()
  const message = $('message').value.trim()
  if (!message) return
  const waiting = turn('Your agent', '…', true)
  $('talk').append(turn('You', message), waiting)
  if (await act('say', { message })) $('message').value = ''
  else waiting.remove()
})

$('at-large').addEventListener('change', () => act('leave'))
$('at-home').addEventListener('change', async () => {
  // A stray click here would destroy every copy.
  if (!$('guests').hidden && !confirm('Come home? Every copy will be destroyed.')) {
    $('at-large').checked = true
    return
  }
  $('where').textContent = 'Sending your guests’ copies away…'
  if (!(await act('return'))) return
  $('slip').hidden = false
  $('voice').src = `/home/debrief.mp3?${Date.now()}`
  $('voice').play().catch(() => {})
})

// Talk instead of typing. The words land in the box, so they can be fixed before sending.
let recorder
$('mic').hidden = !navigator.mediaDevices || !window.MediaRecorder
$('mic').addEventListener('click', async () => {
  if (recorder?.state === 'recording') return recorder.stop()
  $('trouble').textContent = ''
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const chunks = []
    recorder = new MediaRecorder(stream)
    recorder.ondataavailable = (e) => chunks.push(e.data)
    recorder.onstop = async () => {
      for (const track of stream.getTracks()) track.stop()
      $('mic').textContent = 'Listening back\u2026'
      const res = await fetch('/home/hear', { method: 'POST', headers: { 'content-type': recorder.mimeType }, body: new Blob(chunks) })
      const { text } = await res.json()
      if (text) $('message').value = `${$('message').value} ${text}`.trim()
      else $('trouble').textContent = 'Sorry, I did not catch that.'
      $('mic').textContent = 'Talk'
    }
    recorder.start()
    $('mic').textContent = 'Stop'
    setTimeout(() => recorder.state === 'recording' && recorder.stop(), 120_000)
  } catch {
    $('trouble').textContent = 'I need the microphone for that.'
  }
})

if ((await (await fetch('/me')).json()).guest) $('inside').hidden = !(await act('look'))
if ($('inside').hidden) {
  if ($('trouble').textContent) $('who').textContent = 'This table is someone else’s'
  $('door').hidden = false
}
