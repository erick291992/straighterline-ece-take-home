import { createHash, timingSafeEqual } from 'node:crypto'

/**
 * Validates the X-API-Key request header against process.env.API_KEY.
 *
 * Why hash-then-compare: a naive string compare (===) short-circuits on the
 * first differing character, so an attacker can measure response time to leak
 * which characters of the key are correct. timingSafeEqual takes constant time,
 * but throws when the buffers differ in length — which itself leaks the
 * expected key length. Hashing both keys to fixed-size SHA-256 buffers (32
 * bytes) before comparison gives us constant-time AND constant-size, regardless
 * of how long either side's key is.
 *
 * Returns:
 *   - null when the header matches process.env.API_KEY
 *   - a 401 Response otherwise (missing header, missing env var, or mismatch)
 *
 * The caller pattern in the route handler is: `const denied = requireApiKey(req);
 * if (denied) return denied;`
 */
export function requireApiKey(req: Request): Response | null {
  const provided = req.headers.get('x-api-key') ?? ''
  const expected = process.env.API_KEY ?? ''

  // Server misconfiguration: env var not set. Treat as unauthorized rather
  // than 500 — refusing the request is safer than potentially auth-bypassing.
  if (expected.length === 0) {
    return unauthorizedResponse()
  }

  if (timingSafeEqual(sha256(provided), sha256(expected))) {
    return null
  }

  return unauthorizedResponse()
}

function sha256(input: string): Buffer {
  return createHash('sha256').update(input).digest()
}

function unauthorizedResponse(): Response {
  return new Response(JSON.stringify({ error: 'unauthorized' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  })
}
