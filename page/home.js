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
  const buttons = [...document.querySelectorAll('button')]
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
    return false
  } finally {
    for (const b of buttons) b.disabled = false
  }
}

function draw(state) {
  away = state.away
  $('title').textContent = `Hello, ${state.owner}`
  $('where').textContent = away ? 'You are away. Your guests can come in.' : 'You are home. Nobody can come in yet.'
  $('switch').textContent = away ? "I'm back" : "I'm leaving"
  $('talk').replaceChildren(...state.talk.map((t) => el('p', t.text, { className: t.who === 'owner' ? 'guest' : 'copy' })))
  $('waiting').replaceChildren(...state.waiting.map(suggestion))
  $('guests').replaceChildren(...(state.guests.length ? [el('h2', 'Packed'), ...state.guests.map(packed)] : []))
}

function suggestion(s) {
  const form = el('form')
  form.append(el('h2', `For ${s.guest}`), el('p', `Until ${when(s.until)}. They will know only what you tick here.`))
  const row = (note, ticked) => {
    const label = el('label', '', { className: 'note' })
    const box = el('input', '', { type: 'checkbox', checked: ticked && !note.blocked, disabled: Boolean(note.blocked) })
    box.dataset.id = note.id
    box.dataset.fingerprint = note.fingerprint
    label.append(box, el('span', `${note.title}: ${note.text}`))
    if (note.blocked) label.append(el('em', ` This can't be packed. Looks like: ${note.blocked}.`))
    return label
  }
  form.append(...s.notes.map((n) => row(n, true)))
  if (s.others.length) {
    const more = el('details')
    more.append(el('summary', `${s.others.length} left out`), ...s.others.map((n) => row(n, false)))
    form.append(more)
  }
  if (s.missing.length) form.append(el('p', `They may also ask: ${s.missing.join(' ')}`))
  const no = el('button', 'Not now', { type: 'button' })
  no.addEventListener('click', () => act('turn-down', { guest: s.guest }))
  form.append(el('button', 'Pack this'), ' ', no)
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const ticked = [...form.querySelectorAll('input:checked')]
    act('approve', { guest: s.guest, approvals: Object.fromEntries(ticked.map((b) => [b.dataset.id, b.dataset.fingerprint])) })
  })
  return form
}

function packed(g) {
  const p = el('p', `${g.guest}: ${g.items.join(', ')}. Until ${when(g.until)}. ${g.here ? `Here now, ${g.asked} asked.` : 'Has not come by.'} `)
  const back = el('button', 'Take it back', { type: 'button' })
  back.addEventListener('click', () => act('take-back', { guest: g.guest }))
  p.append(back)
  return p
}

$('say').addEventListener('submit', async (e) => {
  e.preventDefault()
  const message = $('message').value.trim()
  if (!message) return
  const mine = el('p', message, { className: 'guest' })
  const waiting = el('p', '…', { className: 'copy' })
  $('talk').append(mine, waiting)
  if (await act('say', { message })) $('message').value = ''
  else waiting.remove()
})

$('switch').addEventListener('click', () => act(away ? 'return' : 'leave'))

if ((await (await fetch('/me')).json()).guest) {
  $('inside').hidden = !(await act('look'))
  if ($('inside').hidden) $('title').textContent = 'This page is not yours'
} else {
  $('title').textContent = 'Who is it?'
  $('door').hidden = false
}
