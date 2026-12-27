// Runs inside a copy: one question in QUESTION, one answer out on stdout.
// It gives the model the bag and the question and nothing else. No tools, so
// the model can only talk. It can't look things up, open links or run anything.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function request(bag, question) {
  const notes = bag.items.map((i) => `## ${i.title}\n${i.text}`).join('\n\n')
  return {
    systemInstruction: {
      parts: [{
        text: `${bag.owner} is away and you are standing in. You are talking to one guest.
These notes are everything ${bag.owner} left for them:

${notes}

Answer from the notes, briefly and warmly, in the guest's language.
If the notes don't answer the question, say ${bag.owner} didn't leave you that and that you will pass the question on. Never guess.
If a note gives them what they need, that is an answer, even if it doesn't use their words.
You can't promise, book, send or decide anything. You can only tell the guest what is in the notes.
Set "known" to true only if the notes answered the whole question.`,
      }],
    },
    contents: [{ role: 'user', parts: [{ text: question }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2000,
      thinkingConfig: { thinkingLevel: 'low' },
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: { answer: { type: 'STRING' }, known: { type: 'BOOLEAN' } },
        required: ['answer', 'known'],
      },
    },
  }
}

export function read(response) {
  const parts = response.candidates?.[0]?.content?.parts ?? []
  const reply = JSON.parse(parts.map((p) => p.text ?? '').join(''))
  if (typeof reply.answer !== 'string' || !reply.answer.trim()) throw new Error('the model gave no answer')
  return { answer: reply.answer.trim(), known: reply.known === true }
}

async function main() {
  const { url } = JSON.parse(readFileSync('/opt/stand-in/model.json', 'utf8'))
  const bag = JSON.parse(readFileSync('/home/sprite/bag.json', 'utf8'))
  const question = JSON.parse(process.env.QUESTION)
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request(bag, question)),
    signal: AbortSignal.timeout(25_000),
  })
  if (!res.ok) throw new Error(`the model answered ${res.status}`)
  process.stdout.write(JSON.stringify(read(await res.json())))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
