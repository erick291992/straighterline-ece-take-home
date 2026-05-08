import { triage, RiskFlags, type TriageResult } from '@/lib/application/triage'
import type { ApplicationInput } from '@/lib/application/schema'

// Pinned reference time so age math is deterministic across machines and
// across days. Without this, a test that says "computed age 17" would silently
// flip to 18 on the applicant's birthday.
const REFERENCE_NOW = new Date('2026-05-05T12:00:00Z')

const baseValidApplication: ApplicationInput = {
  firstName: 'Sarah',
  lastName: 'Lee',
  email: 'sarah@daycare.com',
  phone: '5551234567',
  dateOfBirth: '1990-03-15', // ~36 years old at REFERENCE_NOW
  ssn: '234-56-7890',         // not unusual under any rule
  addressLine1: '123 Main St',
  addressLine2: undefined,
  city: 'Oakland',
  state: 'CA',
  zip: '94601',
  programName: 'Pre-K Curriculum Foundations',
  amountRequested: 500,
  agreement: true,
}

describe('triage — happy path (standard tier)', () => {
  it('returns standard tier with no flags for a valid baseline application', () => {
    const result = triage(baseValidApplication, REFERENCE_NOW)
    expect(result).toEqual<TriageResult>({
      reviewTier: 'standard',
      riskFlags: [],
    })
  })
})

describe('triage — single-rule cases', () => {
  it('amount > $1000 → amount_above_threshold flag, manual_review', () => {
    const result = triage(
      { ...baseValidApplication, amountRequested: 1500 },
      REFERENCE_NOW,
    )
    expect(result.reviewTier).toBe('manual_review')
    expect(result.riskFlags).toContain(RiskFlags.AmountAboveThreshold)
    expect(result.riskFlags).toHaveLength(1)
  })

  it('amount exactly at threshold ($1000) does NOT flag', () => {
    const result = triage(
      { ...baseValidApplication, amountRequested: 1000 },
      REFERENCE_NOW,
    )
    expect(result.riskFlags).not.toContain(RiskFlags.AmountAboveThreshold)
  })

  it('applicant under 18 → applicant_under_18 flag', () => {
    const result = triage(
      { ...baseValidApplication, dateOfBirth: '2010-01-01' }, // 16 at ref
      REFERENCE_NOW,
    )
    expect(result.riskFlags).toContain(RiskFlags.ApplicantUnder18)
    expect(result.reviewTier).toBe('manual_review')
  })

  it('age > 120 → improbable_date_of_birth flag', () => {
    const result = triage(
      { ...baseValidApplication, dateOfBirth: '1900-01-01' }, // 126 at ref
      REFERENCE_NOW,
    )
    expect(result.riskFlags).toContain(RiskFlags.ImprobableDateOfBirth)
  })

  it('state not in 50+DC → unknown_state_code flag', () => {
    const result = triage(
      { ...baseValidApplication, state: 'PR' }, // territory, not in our list
      REFERENCE_NOW,
    )
    expect(result.riskFlags).toContain(RiskFlags.UnknownStateCode)
  })

  it('state DC is treated as valid (federal stipend programs include DC)', () => {
    const result = triage(
      { ...baseValidApplication, state: 'DC' },
      REFERENCE_NOW,
    )
    expect(result.riskFlags).not.toContain(RiskFlags.UnknownStateCode)
    expect(result.reviewTier).toBe('standard')
  })
})

describe('triage — unusual SSN patterns', () => {
  it.each([
    ['000-12-3456',  'area 000 (never issued)'],
    ['666-12-3456',  'area 666 (never issued)'],
    ['900-12-3456',  'area 9xx (reserved for ITINs, never issued as SSN)'],
    ['123-00-4567',  'group 00 (reserved)'],
    ['123-45-0000',  'serial 0000 (reserved)'],
    ['111-11-1111',  'all-same-digit'],
    ['123-45-6789',  'sequential ascending'],
    ['987-65-4321',  'sequential descending'],
  ])('flags %s as invalid_ssn_pattern (%s)', (ssn) => {
    const result = triage({ ...baseValidApplication, ssn }, REFERENCE_NOW)
    expect(result.riskFlags).toContain(RiskFlags.InvalidSsnPattern)
  })

  it('does NOT flag a normal SSN', () => {
    const result = triage(
      { ...baseValidApplication, ssn: '234-56-7890' },
      REFERENCE_NOW,
    )
    expect(result.riskFlags).not.toContain(RiskFlags.InvalidSsnPattern)
  })

  it('handles undashed SSN (normalization is internal)', () => {
    const result = triage(
      { ...baseValidApplication, ssn: '234567890' },
      REFERENCE_NOW,
    )
    expect(result.riskFlags).not.toContain(RiskFlags.InvalidSsnPattern)
  })
})

describe('triage — multi-flag combinations', () => {
  it('combines all relevant flags when multiple rules fire', () => {
    const result = triage(
      {
        ...baseValidApplication,
        amountRequested: 5000,       // amount_above_threshold
        dateOfBirth: '2010-01-01',   // applicant_under_18
        ssn: '666-12-3456',          // invalid_ssn_pattern (area 666)
        state: 'XX',                 // unknown_state_code
      },
      REFERENCE_NOW,
    )
    expect(result.reviewTier).toBe('manual_review')
    expect(result.riskFlags).toEqual(
      expect.arrayContaining([
        RiskFlags.AmountAboveThreshold,
        RiskFlags.ApplicantUnder18,
        RiskFlags.InvalidSsnPattern,
        RiskFlags.UnknownStateCode,
      ]),
    )
    expect(result.riskFlags).toHaveLength(4)
  })

  it('returns flags in the same order across runs (deterministic)', () => {
    const overrides = {
      amountRequested: 5000,
      dateOfBirth: '2010-01-01',
      ssn: '666-12-3456',
      state: 'XX',
    }
    const a = triage({ ...baseValidApplication, ...overrides }, REFERENCE_NOW)
    const b = triage({ ...baseValidApplication, ...overrides }, REFERENCE_NOW)
    expect(a.riskFlags).toEqual(b.riskFlags)
  })
})
