import type { ApplicationInput } from './schema'
import type { ReviewTier, RiskFlag } from './triage'
import { normalizeSsn } from '@/lib/shared/pii'

/**
 * Decoupled handoff record — what a downstream system would receive to
 * continue processing this application.
 *
 * Deliberately a strict subset of StoredApplication. The principle is
 * least-privilege at the data layer: a queue consumer, reviewer dashboard,
 * scoring service, or partner integration doesn't need full SSN, full DOB,
 * full phone, or full email. Forwarding only what's needed bounds the blast
 * radius if any downstream component is ever compromised.
 *
 * What's IN:
 *   - applicationId, submittedAt        — identification and ordering
 *   - reviewTier, riskFlags             — routing instruction + reasoning
 *   - programName, amountRequested      — operational context
 *   - applicant: firstName, lastName,
 *     state, ssnLast4, emailDomain      — minimal identity for matching
 *
 * What's OUT (kept only in the full store):
 *   - full SSN, full email, full phone
 *   - dateOfBirth
 *   - addressLine1, addressLine2, city, zip
 */
export type HandoffRecord = {
  applicationId: string
  submittedAt: string
  reviewTier: ReviewTier
  riskFlags: RiskFlag[]
  programName: string
  amountRequested: number
  applicant: {
    firstName: string
    lastName: string
    state: string
    ssnLast4: string
    emailDomain: string
  }
}

/**
 * Metadata the route handler computes alongside (not from) the input.
 * Exported so tests and the handler share a single source of truth for
 * the parameter shape.
 */
export type HandoffMeta = {
  applicationId: string
  submittedAt: string
  reviewTier: ReviewTier
  riskFlags: RiskFlag[]
}

/**
 * Builds a handoff record from validated input + computed metadata.
 *
 * Pure function — useful both for production wiring and for the contract
 * test that asserts the PII shape never widens by accident.
 */
export function buildHandoffRecord(input: ApplicationInput, meta: HandoffMeta): HandoffRecord {
  const normalized = normalizeSsn(input.ssn)
  const ssnLast4 = normalized.length >= 4 ? normalized.slice(-4) : '****'

  const atIndex = input.email.lastIndexOf('@')
  const emailDomain = atIndex === -1 ? '<unknown>' : input.email.slice(atIndex + 1)

  return {
    applicationId: meta.applicationId,
    submittedAt: meta.submittedAt,
    reviewTier: meta.reviewTier,
    riskFlags: meta.riskFlags,
    programName: input.programName,
    amountRequested: input.amountRequested,
    applicant: {
      firstName: input.firstName,
      lastName: input.lastName,
      state: input.state,
      ssnLast4,
      emailDomain,
    },
  }
}

/**
 * Module-level Map<applicationId, HandoffRecord> — separate from the
 * application store so a downstream-system compromise can't read the full
 * applications. This is the same physical separation a real architecture
 * would express by putting the queue / consumer in a different trust zone.
 */
const handoffs = new Map<string, HandoffRecord>()

export function enqueueHandoff(record: HandoffRecord): void {
  handoffs.set(record.applicationId, record)
}

export function getHandoff(applicationId: string): HandoffRecord | undefined {
  return handoffs.get(applicationId)
}

export function listHandoffs(): HandoffRecord[] {
  return Array.from(handoffs.values())
}

export function _resetForTest(): void {
  handoffs.clear()
}
