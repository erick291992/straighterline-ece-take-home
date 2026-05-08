import { POST } from '@/app/api/applications/route'
import { _resetForTest as resetAppStore, listApplications } from '@/lib/application/store'
import { _resetForTest as resetHandoff, listHandoffs } from '@/lib/application/handoff'
import { RiskFlags } from '@/lib/application/triage'

const TEST_API_KEY = 'test-secret-key'
const ORIGINAL_API_KEY = process.env.API_KEY

const validBody = {
  firstName: 'Sarah',
  lastName: 'Lee',
  email: 'sarah@daycare.com',
  phone: '5551234567',
  dateOfBirth: '1990-03-15',
  ssn: '234-56-7890',
  addressLine1: '123 Main St',
  city: 'Oakland',
  state: 'CA',
  zip: '94601',
  programName: 'Pre-K Curriculum Foundations',
  amountRequested: 500,
  agreement: true,
}

function makeRequest(opts: {
  body?: unknown
  apiKey?: string | null
  rawBody?: string
}): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (opts.apiKey !== null && opts.apiKey !== undefined) {
    headers['X-API-Key'] = opts.apiKey
  }
  return new Request('http://test.local/api/applications', {
    method: 'POST',
    headers,
    body: opts.rawBody !== undefined ? opts.rawBody : JSON.stringify(opts.body ?? {}),
  })
}

describe('POST /api/applications', () => {
  beforeAll(() => {
    process.env.API_KEY = TEST_API_KEY
  })

  afterAll(() => {
    if (ORIGINAL_API_KEY === undefined) {
      delete process.env.API_KEY
    } else {
      process.env.API_KEY = ORIGINAL_API_KEY
    }
  })

  beforeEach(() => {
    resetAppStore()
    resetHandoff()
  })

  describe('authentication', () => {
    it('returns 401 when X-API-Key header is missing', async () => {
      const res = await POST(makeRequest({ body: validBody, apiKey: null }))
      expect(res.status).toBe(401)
    })

    it('returns 401 when X-API-Key header is wrong', async () => {
      const res = await POST(makeRequest({ body: validBody, apiKey: 'wrong-key' }))
      expect(res.status).toBe(401)
    })
  })

  describe('input validation', () => {
    it('returns 400 invalid_json when body is not valid JSON', async () => {
      const res = await POST(
        makeRequest({ apiKey: TEST_API_KEY, rawBody: 'this is not json' }),
      )
      expect(res.status).toBe(400)
      const json = await res.json()
      expect(json).toEqual({ error: 'invalid_json' })
    })

    it('returns 400 invalid_input when required fields are missing', async () => {
      const res = await POST(makeRequest({ apiKey: TEST_API_KEY, body: {} }))
      expect(res.status).toBe(400)
      const json = await res.json()
      expect(json.error).toBe('invalid_input')
      expect(Array.isArray(json.issues)).toBe(true)
    })

    it('returns 400 invalid_input when agreement is false', async () => {
      const res = await POST(
        makeRequest({ apiKey: TEST_API_KEY, body: { ...validBody, agreement: false } }),
      )
      expect(res.status).toBe(400)
    })
  })

  describe('happy path (standard tier)', () => {
    it('returns 201 with applicationId, reviewTier, riskFlags', async () => {
      const res = await POST(makeRequest({ apiKey: TEST_API_KEY, body: validBody }))
      expect(res.status).toBe(201)
      const json = await res.json()
      expect(json).toEqual({
        applicationId: expect.any(String),
        reviewTier: 'standard',
        riskFlags: [],
      })
      expect(json.applicationId.length).toBeGreaterThan(0)
    })

    it('persists the full application in the store', async () => {
      const res = await POST(makeRequest({ apiKey: TEST_API_KEY, body: validBody }))
      const json = await res.json()
      const stored = listApplications()
      expect(stored).toHaveLength(1)
      expect(stored[0].applicationId).toBe(json.applicationId)
      expect(stored[0].firstName).toBe('Sarah')
      expect(stored[0].ssn).toBe('234-56-7890') // full SSN persisted in store only
    })

    it('emits a handoff record (separate from the full store)', async () => {
      await POST(makeRequest({ apiKey: TEST_API_KEY, body: validBody }))
      const handoffs = listHandoffs()
      expect(handoffs).toHaveLength(1)
      expect(handoffs[0].applicant.ssnLast4).toBe('7890')
      expect(handoffs[0].applicant.emailDomain).toBe('daycare.com')
    })
  })

  describe('triage path (manual_review tier)', () => {
    it('flags amount_above_threshold + applicant_under_18 when both fire', async () => {
      const res = await POST(
        makeRequest({
          apiKey: TEST_API_KEY,
          body: { ...validBody, amountRequested: 5000, dateOfBirth: '2010-01-01' },
        }),
      )
      const json = await res.json()
      expect(res.status).toBe(201)
      expect(json.reviewTier).toBe('manual_review')
      expect(json.riskFlags).toEqual(
        expect.arrayContaining([
          RiskFlags.AmountAboveThreshold,
          RiskFlags.ApplicantUnder18,
        ]),
      )
    })

    it('flags unknown_state_code when state is bypassed via direct API call', async () => {
      // Defense-in-depth: the form's dropdown only offers 50+DC, but a direct
      // API call (curl, partner integration, future mobile client) can submit
      // anything. Backend triage classifies regardless.
      const res = await POST(
        makeRequest({ apiKey: TEST_API_KEY, body: { ...validBody, state: 'PR' } }),
      )
      const json = await res.json()
      expect(res.status).toBe(201)
      expect(json.reviewTier).toBe('manual_review')
      expect(json.riskFlags).toContain(RiskFlags.UnknownStateCode)
    })
  })

  describe('PII contract: response shape whitelist', () => {
    // The response MUST contain exactly these keys and no others — no
    // accidental spreading of input would leak SSN/DOB/phone/address.
    it('response body contains EXACTLY {applicationId, reviewTier, riskFlags}', async () => {
      const res = await POST(makeRequest({ apiKey: TEST_API_KEY, body: validBody }))
      const json = await res.json()
      expect(Object.keys(json).sort()).toEqual(['applicationId', 'reviewTier', 'riskFlags'])
    })

    it('response body does NOT contain any PII keys or values', async () => {
      const res = await POST(makeRequest({ apiKey: TEST_API_KEY, body: validBody }))
      const text = await res.text()
      // PII values from validBody — none should appear in the response
      expect(text).not.toContain('234-56-7890') // full SSN
      expect(text).not.toContain('234567890')   // SSN stripped
      expect(text).not.toContain('1990-03-15')  // DOB
      expect(text).not.toContain('5551234567')  // phone
      expect(text).not.toContain('123 Main St') // address
      expect(text).not.toContain('sarah@daycare.com') // full email
      expect(text).not.toContain('Sarah') // first name (operational data only — also kept out of response)
    })
  })
})
