import { z } from 'zod'

/**
 * Server-trusted shape of the POST /api/applications request body.
 *
 * This layer rejects malformed data — wrong types, impossible values like
 * negative amounts, missing required fields — and emits a 400 from the
 * route handler.
 *
 * Business-rule decisions ("is this SSN suspicious?", "is this state in our
 * serving area?") deliberately do NOT live here. They live in
 * lib/application/triage.ts and emit risk flags rather than rejecting at
 * the boundary. That separation lets reviewers classify edge cases for human
 * follow-up instead of giving applicants a generic 400 with no recourse.
 */
export const ApplicationInputSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().email().max(254),

  // Strip non-digits, then enforce 10-15 digit length range. Accepts
  // user-friendly formats like "(555) 123-4567" without a separate regex.
  phone: z
    .string()
    .transform(s => s.replace(/\D/g, ''))
    .pipe(z.string().min(10).max(15)),

  // YYYY-MM-DD only. The format check is a regex; the past-date check uses
  // `refine` because it's a runtime predicate, not a structural one.
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be in YYYY-MM-DD format')
    .refine(s => {
      const d = new Date(s)
      return !Number.isNaN(d.getTime()) && d.getTime() < Date.now()
    }, 'must be a valid date in the past'),

  // Format only — accepts dashed or undashed. The "is this an SSA-issued
  // pattern?" check happens in triage.
  ssn: z
    .string()
    .regex(/^\d{3}-?\d{2}-?\d{4}$/, 'must look like 123-45-6789 or 123456789'),

  addressLine1: z.string().trim().min(1).max(120),
  addressLine2: z.string().trim().max(120).optional(),
  city: z.string().trim().min(1).max(80),

  // Format only (two uppercase letters). Membership in the 50+DC list is
  // a triage rule, not a validation rule (Option A — eligibility is a
  // human-reviewable concern, not a contract violation).
  state: z.string().regex(/^[A-Z]{2}$/, 'must be a two-letter uppercase code'),

  // Either 5 digits or ZIP+4 (12345-6789).
  zip: z.string().regex(/^\d{5}(-\d{4})?$/, 'must be 12345 or 12345-6789'),

  programName: z.string().trim().min(1).max(120),

  // Positive number with a sane upper bound. The "above $1000 → manual
  // review" threshold is a triage rule, not a hard cap — large requests
  // get human review rather than rejection.
  amountRequested: z.number().positive().max(100_000),

  // Boolean checkbox — must be true to submit. Using literal(true) means
  // false or missing both yield a clear validation error rather than a
  // silently-accepted false agreement.
  agreement: z.literal(true),
})

/**
 * Inferred TypeScript type. Single source of truth — both Zod (runtime
 * validation) and the type system (compile-time checks) agree on the
 * shape of an application.
 */
export type ApplicationInput = z.infer<typeof ApplicationInputSchema>
