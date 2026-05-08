import { requireApiKey } from '@/lib/shared/auth'

const ORIGINAL_KEY = process.env.API_KEY

function restoreApiKey(): void {
  if (ORIGINAL_KEY === undefined) {
    delete process.env.API_KEY
  } else {
    process.env.API_KEY = ORIGINAL_KEY
  }
}

describe('requireApiKey', () => {
  beforeAll(() => {
    process.env.API_KEY = 'test-secret-key'
  })

  afterAll(() => {
    restoreApiKey()
  })

  it('returns 401 when X-API-Key header is missing', () => {
    const req = new Request('http://test/api/applications', { method: 'POST' })
    const result = requireApiKey(req)
    expect(result).not.toBeNull()
    expect(result?.status).toBe(401)
  })

  it('returns 401 when X-API-Key header is wrong', () => {
    const req = new Request('http://test/api/applications', {
      method: 'POST',
      headers: { 'X-API-Key': 'wrong-key' },
    })
    const result = requireApiKey(req)
    expect(result).not.toBeNull()
    expect(result?.status).toBe(401)
  })

  it('returns null when X-API-Key header matches process.env.API_KEY', () => {
    const req = new Request('http://test/api/applications', {
      method: 'POST',
      headers: { 'X-API-Key': 'test-secret-key' },
    })
    const result = requireApiKey(req)
    expect(result).toBeNull()
  })

  it('returns 401 when process.env.API_KEY is unset (misconfigured server)', () => {
    delete process.env.API_KEY
    try {
      const req = new Request('http://test/api/applications', {
        method: 'POST',
        headers: { 'X-API-Key': 'whatever' },
      })
      const result = requireApiKey(req)
      expect(result?.status).toBe(401)
    } finally {
      // Restore for subsequent tests in this file (and to keep afterAll clean).
      process.env.API_KEY = 'test-secret-key'
    }
  })
})
