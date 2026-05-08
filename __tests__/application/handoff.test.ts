import { buildHandoffRecord, type HandoffMeta } from '@/lib/application/handoff'
import { RiskFlags } from '@/lib/application/triage'
import type { ApplicationInput } from '@/lib/application/schema'

const validInput: ApplicationInput = {
  firstName: 'Sarah',
  lastName: 'Lee',
  email: 'sarah@daycare.com',
  phone: '5551234567',
  dateOfBirth: '1990-03-15',
  ssn: '234-56-7890',
  addressLine1: '123 Main St',
  addressLine2: undefined,
  city: 'Oakland',
  state: 'CA',
  zip: '94601',
  programName: 'Pre-K Curriculum Foundations',
  amountRequested: 500,
  agreement: true,
}

const baseMeta: HandoffMeta = {
  applicationId: 'app-test-uuid',
  submittedAt: '2026-05-05T12:00:00.000Z',
  reviewTier: 'standard',
  riskFlags: [],
}

describe('buildHandoffRecord — what IS present', () => {
  it('includes applicationId, submittedAt, reviewTier, riskFlags', () => {
    const record = buildHandoffRecord(validInput, baseMeta)
    expect(record.applicationId).toBe('app-test-uuid')
    expect(record.submittedAt).toBe('2026-05-05T12:00:00.000Z')
    expect(record.reviewTier).toBe('standard')
    expect(record.riskFlags).toEqual([])
  })

  it('includes operational fields: programName, amountRequested', () => {
    const record = buildHandoffRecord(validInput, baseMeta)
    expect(record.programName).toBe('Pre-K Curriculum Foundations')
    expect(record.amountRequested).toBe(500)
  })

  it('includes minimal applicant identification (name + state)', () => {
    const record = buildHandoffRecord(validInput, baseMeta)
    expect(record.applicant.firstName).toBe('Sarah')
    expect(record.applicant.lastName).toBe('Lee')
    expect(record.applicant.state).toBe('CA')
  })

  it('includes ssnLast4 (only the last 4 digits, never the full SSN)', () => {
    const record = buildHandoffRecord(validInput, baseMeta)
    expect(record.applicant.ssnLast4).toBe('7890')
    expect(record.applicant.ssnLast4).toMatch(/^\d{4}$/)
  })

  it('includes emailDomain (only the domain, never the local part)', () => {
    const record = buildHandoffRecord(validInput, baseMeta)
    expect(record.applicant.emailDomain).toBe('daycare.com')
    expect(record.applicant.emailDomain).not.toContain('@')
    expect(record.applicant.emailDomain).not.toContain('sarah')
  })

  it('forwards riskFlags exactly as the route handler computed them', () => {
    const record = buildHandoffRecord(validInput, {
      ...baseMeta,
      reviewTier: 'manual_review',
      riskFlags: [RiskFlags.AmountAboveThreshold, RiskFlags.ApplicantUnder18],
    })
    expect(record.reviewTier).toBe('manual_review')
    expect(record.riskFlags).toEqual([
      RiskFlags.AmountAboveThreshold,
      RiskFlags.ApplicantUnder18,
    ])
  })
})

describe('buildHandoffRecord — what is NOT present (PII contract)', () => {
  // Negative-space tests: assert the absence of sensitive fields in the
  // serialized record. If a future change accidentally widens the handoff
  // (e.g., spreading `...input` into the applicant block), THESE break first.

  it('does NOT contain the full SSN anywhere', () => {
    const record = buildHandoffRecord(validInput, baseMeta)
    const json = JSON.stringify(record)
    expect(json).not.toContain('234-56-7890')
    expect(json).not.toContain('234567890')
  })

  it('does NOT contain dateOfBirth', () => {
    const record = buildHandoffRecord(validInput, baseMeta)
    const json = JSON.stringify(record)
    expect(json).not.toContain('1990-03-15')
    expect(record).not.toHaveProperty('dateOfBirth')
    expect(record.applicant).not.toHaveProperty('dateOfBirth')
  })

  it('does NOT contain phone', () => {
    const record = buildHandoffRecord(validInput, baseMeta)
    const json = JSON.stringify(record)
    expect(json).not.toContain('5551234567')
    expect(record).not.toHaveProperty('phone')
    expect(record.applicant).not.toHaveProperty('phone')
  })

  it('does NOT contain address lines, city, or zip', () => {
    const record = buildHandoffRecord(validInput, baseMeta)
    const json = JSON.stringify(record)
    expect(json).not.toContain('123 Main St')
    expect(json).not.toContain('Oakland')
    expect(json).not.toContain('94601')
  })

  it('does NOT contain the full email (only emailDomain)', () => {
    const record = buildHandoffRecord(validInput, baseMeta)
    const json = JSON.stringify(record)
    expect(json).not.toContain('sarah@daycare.com')
    expect(record.applicant).not.toHaveProperty('email')
  })
})

describe('buildHandoffRecord — handles unusual but valid input', () => {
  it('correctly extracts ssnLast4 from undashed SSN', () => {
    const record = buildHandoffRecord({ ...validInput, ssn: '234567890' }, baseMeta)
    expect(record.applicant.ssnLast4).toBe('7890')
  })

  it('correctly extracts emailDomain from email with subdomain', () => {
    const record = buildHandoffRecord(
      { ...validInput, email: 'erick@learner.straighterline.com' },
      baseMeta,
    )
    expect(record.applicant.emailDomain).toBe('learner.straighterline.com')
  })
})
