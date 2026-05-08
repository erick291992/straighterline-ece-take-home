/**
 * PII helpers shared across the route handler, triage layer, and handoff builder.
 *
 * All three functions are pure: same input → same output, no I/O, no side effects.
 * Centralized here so PII transformations have one audit point — adding a new
 * sensitive field means updating one file rather than hunting through callers.
 */

/**
 * Strips dashes and whitespace from an SSN, returning a digit-only string.
 * Caller is responsible for length validation; this only normalizes format.
 */
export function normalizeSsn(ssn: string): string {
  return ssn.replace(/[-\s]/g, '')
}

/**
 * Returns a display-safe SSN like "***-**-1234" with last 4 digits exposed.
 * Used by the handoff record builder so downstream systems can match an
 * applicant by partial SSN without ever receiving the full number.
 */
export function maskSsn(ssn: string): string {
  const normalized = normalizeSsn(ssn)
  if (normalized.length !== 9) {
    return '***-**-****'
  }
  return `***-**-${normalized.slice(-4)}`
}

/**
 * Shape of an application input safe to pass to console.error or any
 * structured logger. Never includes ssn, dateOfBirth, phone, address, or
 * full email — only operational fields plus the email's domain.
 */
export type RedactedApplication = {
  firstName?: string
  lastName?: string
  emailDomain?: string
  state?: string
  programName?: string
  amountRequested?: number
}

/**
 * Returns a copy of an application input safe to log: SSN, DOB, phone, and
 * address fields are dropped; email is reduced to its domain.
 *
 * Accepts `unknown` so it can be called from a try/catch where the input may
 * not have been validated yet — defensively extracts only the allowlisted
 * fields and ignores anything else.
 */
export function redactForLog(input: unknown): RedactedApplication {
  if (input === null || typeof input !== 'object') {
    return {}
  }

  const source = input as Record<string, unknown>
  const safe: RedactedApplication = {}

  if (typeof source.firstName === 'string') safe.firstName = source.firstName
  if (typeof source.lastName === 'string') safe.lastName = source.lastName
  if (typeof source.state === 'string') safe.state = source.state
  if (typeof source.programName === 'string') safe.programName = source.programName
  if (typeof source.amountRequested === 'number') safe.amountRequested = source.amountRequested

  if (typeof source.email === 'string') {
    const at = source.email.lastIndexOf('@')
    safe.emailDomain = at === -1 ? '<unknown>' : source.email.slice(at + 1)
  }

  return safe
}
