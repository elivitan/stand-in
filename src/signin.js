// Guests prove their address with WorkOS AuthKit. This uses PKCE, so there is
// no WorkOS key anywhere, only the public client id.
// https://workos.com/docs/reference/authkit/authentication
import { createHash, randomBytes } from 'node:crypto'
import { normalizeEmail } from './bag.js'

const API = 'https://api.workos.com/user_management'

export function createSignIn({ clientId, redirectUri, fetch = globalThis.fetch }) {
  // The state and verifier wait in the guest's own cookie. A link started in
  // someone else's browser can't finish in this one, and nothing is lost if
  // this machine sleeps while they look for the code.
  function start() {
    const state = randomBytes(24).toString('base64url')
    const verifier = randomBytes(48).toString('base64url')
    const url = `${API}/authorize?${new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      provider: 'authkit',
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    })}`
    return { keep: `${state}.${verifier}`, url }
  }

  async function finish({ code, state, kept }) {
    const [keptState, verifier] = (kept ?? '').split('.')
    if (!code || !state || !verifier || state !== keptState) throw new Error('this sign-in is stale')
    const res = await fetch(`${API}/authenticate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`WorkOS answered ${res.status}`)
    const { user } = await res.json()
    if (user?.email_verified !== true) throw new Error('this address is not verified')
    return normalizeEmail(user.email)
  }

  return { start, finish }
}
