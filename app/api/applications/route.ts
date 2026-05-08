import { requireApiKey } from '@/lib/shared/auth'
import { newApplicationId } from '@/lib/shared/id'
import { redactForLog } from '@/lib/shared/pii'
import { ApplicationInputSchema, type ApplicationInput } from '@/lib/application/schema'
import { triage } from '@/lib/application/triage'
import { saveApplication, type StoredApplication } from '@/lib/application/store'
import { buildHandoffRecord, enqueueHandoff } from '@/lib/application/handoff'

/**
 * POST /api/applications — accepts a stipend application submission.
 *
 * Pipeline (linear, audit-able):
 *   1. requireApiKey — 401 on missing/wrong X-API-Key header
 *   2. parse JSON     — 400 invalid_json on parse failure
 *   3. Zod validate   — 400 invalid_input on schema failure
 *   4. assign IDs + run triage rules
 *   5. persist full record (lib/application/store)
 *   6. emit minimal handoff record (lib/application/handoff)
 *   7. respond 201 with the operational result only
 *
 * Hard rule: the response body is a fixed-key whitelist. Input fields
 * (especially SSN, DOB, phone, full address, full email) are never echoed.
 * On error paths we use redactForLog so accidental console.error logging
 * cannot leak PII either.
 */
export async function POST(req: Request): Promise<Response> {
  const denied = requireApiKey(req)
  if (denied) return denied

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 })
  }

  const parsed = ApplicationInputSchema.safeParse(body)
  if (!parsed.success) {
    // Surface Zod's structured issue list (path + code) but NOT the
    // submitted values — Zod's `issues` array is path-and-code only,
    // so it doesn't echo PII even if the input contained sensitive data.
    return Response.json(
      {
        error: 'invalid_input',
        issues: parsed.error.issues.map(i => ({ path: i.path, code: i.code, message: i.message })),
      },
      { status: 400 },
    )
  }

  const input: ApplicationInput = parsed.data

  try {
    const applicationId = newApplicationId()
    const submittedAt = new Date().toISOString()
    const { reviewTier, riskFlags } = triage(input)

    const stored: StoredApplication = {
      ...input,
      applicationId,
      submittedAt,
      reviewTier,
      riskFlags,
    }
    saveApplication(stored)

    enqueueHandoff(
      buildHandoffRecord(input, { applicationId, submittedAt, reviewTier, riskFlags }),
    )

    // Hard-coded whitelist response — input fields are NEVER spread here.
    return Response.json(
      { applicationId, reviewTier, riskFlags },
      { status: 201 },
    )
  } catch (err) {
    // Never log raw input. redactForLog drops SSN/DOB/phone/address and
    // narrows email to its domain. The error itself is logged with no PII.
    console.error('application_submit_failed', {
      reason: err instanceof Error ? err.message : 'unknown',
      input: redactForLog(input),
    })
    return Response.json({ error: 'internal_error' }, { status: 500 })
  }
}
