// Lets me run the doorman from my laptop on my own fly login, with no token
// lying around. Looks enough like fetch for src/sprites.js.
import { spawn } from 'node:child_process'

export const flyFetch = (org) => (url, { method, headers, body, signal }) =>
  new Promise((resolve, reject) => {
    const { pathname, search } = new URL(url)
    const args = ['sprites', 'api', '-o', org, pathname + search, '-X', method, '-w', '\n%{http_code}']
    for (const [k, v] of Object.entries(headers)) if (k !== 'authorization') args.push('-H', `${k}: ${v}`)
    if (body !== undefined) args.push('--data-binary', '@-')
    const fly = spawn('fly', args, { signal, windowsHide: true })
    let out = ''
    let err = ''
    fly.stdout.setEncoding('utf8').on('data', (d) => (out += d))
    fly.stderr.setEncoding('utf8').on('data', (d) => (err += d))
    fly.on('error', reject)
    fly.on('close', () => {
      const cut = out.lastIndexOf('\n')
      const status = Number(out.slice(cut + 1))
      if (!status) return reject(new Error(`fly gave no answer: ${err.slice(-300)}`))
      resolve({ status, ok: status < 300, text: async () => out.slice(0, cut) })
    })
    fly.stdin.end(body ?? '')
  })
