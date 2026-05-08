import type { ApplicationInput } from './schema'
import type { ReviewTier, RiskFlag } from './triage'

/**
 * Full application record kept in the in-memory store.
 *
 * Includes the raw applicant input (full SSN, full DOB, full phone, full
 * address) plus operational metadata. This is the most sensitive object in
 * the system — it lives ONLY inside this module's Map. The handoff record
 * carries a strict subset (ssnLast4, emailDomain, name, state) and lives
 * in lib/application/handoff.ts.
 */
export type StoredApplication = ApplicationInput & {
  applicationId: string
  submittedAt: string // ISO-8601
  reviewTier: ReviewTier
  riskFlags: RiskFlag[]
}

/**
 * Module-level singleton. Survives across requests within a single Node
 * process; a `npm run dev` reload starts fresh. Per spec the persistence
 * is intentionally in-memory — production would swap this implementation
 * for a Postgres repository without changing any caller.
 *
 * Repository-pattern API (save/get/list) hides the Map. Callers depend on
 * the function signatures; the underlying data structure can change without
 * a ripple.
 */
const applications = new Map<string, StoredApplication>()

export function saveApplication(app: StoredApplication): void {
  applications.set(app.applicationId, app)
}

export function getApplication(applicationId: string): StoredApplication | undefined {
  return applications.get(applicationId)
}

export function listApplications(): StoredApplication[] {
  return Array.from(applications.values())
}

/**
 * Test-only utility. Resets the in-memory store so order-of-execution between
 * tests can't bleed state. Underscore-prefixed by convention to signal
 * "internal" — there's no enforcement at the type level, but the name makes
 * intent clear and is easy to grep for in code review.
 */
export function _resetForTest(): void {
  applications.clear()
}
