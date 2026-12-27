// One turn in a conversation. Always plain text, whoever said it.
export function turn(who, text, agent = false) {
  const li = document.createElement('li')
  li.className = agent ? 'turn turn-agent' : 'turn'
  const speaker = Object.assign(document.createElement('span'), { className: 'speaker', textContent: who })
  const words = Object.assign(document.createElement('div'), { className: 'utterance', textContent: text })
  li.append(speaker, words)
  li.say = (t) => (words.textContent = t)
  return li
}
