import type { ApplicationInput } from './schema'
import { VALID_STATE_CODES } from './states'
import { normalizeSsn } from '@/lib/shared/pii'

/**
 * Output shape of the triage layer.
 *
 * - `reviewTier` answers "what should happen next?" (auto vs human).
 * - `riskFlags`  answers "why was that decided?" (audit + reviewer context).
 *
 * Splitting the decision from the reasoning is the standard pattern in any
 * automated-classification system (loan decisioning, fraud scoring, KYC
 * triage). Routing logic checks the tier; humans read the flags.
 */
export type ReviewTier = 'standard' | 'manual_review'

/**
 * The complete catalog of risk flags this system can emit.
 *
 * Declared as an `as const` object so callers get dot-syntax —
 * `RiskFlags.AmountAboveThreshold` — and the runtime values are iterable
 * via `Object.values(RiskFlags)`. The `RiskFlag` type below is derived from
 * the object's values, so adding a new entry updates both the type AND the
 * runtime list automatically — no parallel arrays to keep in sync.
 *
 * The wire format remains the snake_case string ('amount_above_threshold');
 * the PascalCase identifier is purely a callsite ergonomic.
 */
export const RiskFlags = {
  AmountAboveThreshold: 'amount_above_threshold',
  ApplicantUnder18: 'applicant_under_18',
  InvalidSsnPattern: 'invalid_ssn_pattern',
  ImprobableDateOfBirth: 'improbable_date_of_birth',
  UnknownStateCode: 'unknown_state_code',
} as const

export type RiskFlag = (typeof RiskFlags)[keyof typeof RiskFlags]

export type TriageResult = {
  reviewTier: ReviewTier
  riskFlags: RiskFlag[]
}

/**
 * Pure deterministic triage of an applicant submission.
 *
 * Rules (each pushes one flag when it fires):
 *   amount_above_threshold      amountRequested > $1000
 *   applicant_under_18          computed age < 18
 *   improbable_date_of_birth    computed age > 120 (data-entry sanity)
 *   invalid_ssn_pattern         SSN matches a never-issued or non-real pattern
 *   unknown_state_code          state not in 50 states + DC (territories,
 *                               typos, and out-of-network submissions)
 *
 * Any flag fires → tier = 'manual_review'. No flags → tier = 'standard'.
 *
 * Pure function: same input → same output, no I/O, no global clock reads.
 * The optional `now` parameter lets tests pin time without mocking globals.
 */
export function triage(input: ApplicationInput, now: Date = new Date()): TriageResult {
  const flags: RiskFlag[] = []

  if (input.amountRequested > 1000) {
    flags.push(RiskFlags.AmountAboveThreshold)
  }

  const age = computeAge(input.dateOfBirth, now)
  if (age < 18) flags.push(RiskFlags.ApplicantUnder18)
  if (age > 120) flags.push(RiskFlags.ImprobableDateOfBirth)

  if (isUnusualSsn(input.ssn)) {
    flags.push(RiskFlags.InvalidSsnPattern)
  }

  if (!VALID_STATE_CODES.has(input.state)) {
    flags.push(RiskFlags.UnknownStateCode)
  }

  return {
    reviewTier: flags.length > 0 ? 'manual_review' : 'standard',
    riskFlags: flags,
  }
}

/**
 * Whole-year age based on a YYYY-MM-DD birth date at the given reference.
 * Birthday-aware: someone born 2008-12-31 is still 17 on 2026-12-30.
 */
function computeAge(dateOfBirth: string, now: Date): number {
  const dob = new Date(dateOfBirth)
  let age = now.getFullYear() - dob.getFullYear()
  const monthDelta = now.getMonth() - dob.getMonth()
  if (monthDelta < 0 || (monthDelta === 0 && now.getDate() < dob.getDate())) {
    age -= 1
  }
  return age
}

/**
 * Returns true for SSN patterns the Social Security Administration has
 * stated it never issues, or that are obviously non-real (sequential,
 * all-same-digit, all-zero groups). Operates on the raw 9-digit form
 * after stripping dashes.
 *
 * Sources for the never-issued ranges:
 *   - SSA: area numbers 000, 666, and 900-999 are never assigned
 *   - Group number 00 is reserved
 *   - Serial number 0000 is reserved
 */
function isUnusualSsn(rawSsn: string): boolean {
  const ssn = normalizeSsn(rawSsn)
  if (ssn.length !== 9) return true

  const area = ssn.slice(0, 3)
  const group = ssn.slice(3, 5)
  const serial = ssn.slice(5, 9)

  // SSA-defined invalid patterns
  if (area === '000' || area === '666' || area.startsWith('9')) return true
  if (group === '00') return true
  if (serial === '0000') return true

  // Obviously non-real patterns
  if (/^(\d)\1{8}$/.test(ssn)) return true     // all same digit
  if (ssn === '123456789') return true          // sequential ascending
  if (ssn === '987654321') return true          // sequential descending

  return false
}
