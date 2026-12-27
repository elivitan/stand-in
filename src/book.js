// The doorman's book: a small JSON file, replaced whole on every change so a
// crash leaves either the old page or the new one.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export function openBook(path) {
  let page = { away: false, bags: {}, visits: [] }
  if (path) {
    try {
      page = JSON.parse(readFileSync(path, 'utf8'))
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
    }
  }
  return {
    page,
    save() {
      if (!path) return
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(`${path}.new`, JSON.stringify(page, null, 2), { mode: 0o600 })
      renameSync(`${path}.new`, path)
    },
  }
}
