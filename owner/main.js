// The owner's agent, listening for the front door and nobody else: only the
// door's machine is granted this port. Memory is one JSON file.
import { createServer } from 'node:http'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { debrief, emptyMemory, say } from './agent.js'

const MEMORY = '/home/sprite/memory.json'
const { url, voice } = JSON.parse(readFileSync('/opt/stand-in/model.json', 'utf8'))

function remembered() {
  try {
    return JSON.parse(readFileSync(MEMORY, 'utf8'))
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
    return emptyMemory()
  }
}

async function call(body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  })
  if (!res.ok) throw new Error(`the model answered ${res.status}`)
  return res.json()
}

async function answer(mail) {
  const memory = remembered()
  // The same message can arrive twice if the first answer got lost. Answer it once.
  if (memory.last?.id === mail.id) return memory.last.out
  memory.owner = mail.owner
  const out = mail.guests
    ? await debrief(memory, mail.guests, { call })
    : await say(memory, mail.message, { call, zone: mail.zone })
  memory.last = { id: mail.id, out }
  writeFileSync(`${MEMORY}.new`, JSON.stringify(memory, null, 2), { mode: 0o600 })
  renameSync(`${MEMORY}.new`, MEMORY)
  return out
}

async function deepgram(path, type, body) {
  const res = await fetch(`${voice}/v1/${path}`, {
    method: 'POST',
    headers: { 'content-type': type },
    body,
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) throw new Error(`Deepgram answered ${res.status}`)
  return res
}

async function speak(text) {
  const res = await deepgram('speak?model=aura-2-thalia-en&encoding=mp3', 'application/json', JSON.stringify({ text: text.slice(0, 1900) }))
  return Buffer.from(await res.arrayBuffer())
}

async function hear(sound, type) {
  const res = await deepgram('listen?model=nova-3&smart_format=true', type, sound)
  return (await res.json()).results?.channels?.[0]?.alternatives?.[0]?.transcript ?? ''
}

createServer(async (req, res) => {
  try {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    if (req.url === '/speak') res.end(await speak(body.toString()))
    else if (req.url === '/hear') res.end(await hear(body, req.headers['content-type']))
    else res.end(JSON.stringify(await answer(JSON.parse(body))))
  } catch (err) {
    console.error(err)
    res.writeHead(500).end()
  }
}).listen(8080, '0.0.0.0')
