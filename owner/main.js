// Runs on the owner's machine, once per message: reads the message from
// inbox.json, prints the reply. Memory is one JSON file next to it.
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { debrief, emptyMemory, say } from './agent.js'

const HOME = '/home/sprite'
const { url } = JSON.parse(readFileSync('/opt/stand-in/model.json', 'utf8'))
const mail = JSON.parse(readFileSync(`${HOME}/inbox.json`, 'utf8'))

let memory = emptyMemory()
try {
  memory = JSON.parse(readFileSync(`${HOME}/memory.json`, 'utf8'))
} catch (err) {
  if (err.code !== 'ENOENT') throw err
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

// The same message can be delivered twice if the machine was asleep. Answer it once.
if (memory.last?.id !== mail.id) {
  memory.owner = mail.owner
  const out = mail.guests
    ? await debrief(memory, mail.guests, { call })
    : await say(memory, mail.message, { call, zone: mail.zone })
  memory.last = { id: mail.id, out }
  writeFileSync(`${HOME}/memory.json.new`, JSON.stringify(memory, null, 2), { mode: 0o600 })
  renameSync(`${HOME}/memory.json.new`, `${HOME}/memory.json`)
}
process.stdout.write(JSON.stringify(memory.last.out))
