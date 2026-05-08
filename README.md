# Stipend Application Flow

Next.js + TypeScript implementation of a stipend application intake. Form at `/apply` submits to `POST /api/applications`, which authenticates via `X-API-Key`, validates with Zod, runs deterministic triage, persists in memory, and emits a PII-minimized handoff record to a separate in-memory queue.

## Getting Started

```bash
npm install
cp .env.local.example .env.local
npm run dev          # http://localhost:3000/apply
npm test             # Run Jest suite (48 tests across 4 files)
npx tsc --noEmit     # Type-check
npm run build        # Production build
```

Requires Node ≥ 20.9.

## Architecture

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript 5 · Zod · Jest with `next/jest`.

**Patterns:** Repository (functional form) for the in-memory stores · pure functions for the triage layer · feature folders for domain isolation.

```
app/                              # URLs / screens
├── layout.tsx                    # Root layout (App Router)
├── page.tsx                      # Landing → /apply
├── globals.css                   # CSS variables + form layout
├── apply/page.tsx                # The form (Client Component)
└── api/applications/route.ts     # POST handler

lib/                              # Internal modules
├── application/                  # Stipend-application DOMAIN
│   ├── schema.ts                 # Zod ApplicationInput
│   ├── states.ts                 # 50 states + DC (single source of truth)
│   ├── triage.ts                 # Pure deterministic rules
│   ├── store.ts                  # Full-application repository (in-memory)
│   └── handoff.ts                # PII-minimized handoff repository
└── shared/                       # CROSS-CUTTING helpers
    ├── auth.ts                   # X-API-Key check (timing-safe)
    ├── id.ts                     # UUID wrapper
    └── pii.ts                    # normalizeSsn, maskSsn, redactForLog

__tests__/                        # Tests mirror source layout
├── api/applications.test.ts      # POST integration (auth, validation, PII)
├── application/
│   ├── triage.test.ts            # Each rule + multi-flag cases
│   └── handoff.test.ts           # PII contract assertions
└── shared/auth.test.ts           # X-API-Key timing-safe compare
```

## PII Handling

The form collects sensitive fields: full SSN, full email, phone, full address, date of birth, full name. Each leak surface is closed by a structural choice:

| Surface | Mitigation |
|---|---|
| API responses | Hard-coded whitelist `{ applicationId, reviewTier, riskFlags }`. Integration test asserts no PII keys leak. |
| Server logs | One intentional `console.error` (route handler catch block) wrapped in `redactForLog`. No other logging exists in the codebase. |
| UI | SSN as `type="password"`, `autoComplete="off"`. Form unmounts after submit; result panel never re-renders inputs. |
| Downstream systems | Handoff record carries `ssnLast4` + `emailDomain` only. |

A successful submission returns exactly three keys:

```json
{
  "applicationId": "8406f35a-75bb-45a7-936b-1a0b68ac992b",
  "reviewTier": "standard",
  "riskFlags": []
}
```

The full SSN exists in **exactly one place** — `lib/application/store.ts`. Because the store hides its implementation behind `save`/`get` functions, adding field-level encryption later (encrypt SSN before `set()`, decrypt on `get()`) would change only that file. Callers never see ciphertext.

## Business Rules and Handoff

### Triage

After auth and validation, `lib/application/triage.ts` runs deterministic rules. Each rule pushes a flag if it fires; any flag → `manual_review` tier.

| Condition | Flag |
|---|---|
| Amount requested > $1000 | `amount_above_threshold` |
| Computed age < 18 | `applicant_under_18` |
| Computed age > 120 | `improbable_date_of_birth` |
| Unusual SSN pattern (SSA never-issued ranges, all-same-digit, sequential) | `invalid_ssn_pattern` |
| State ∉ 50 states + DC | `unknown_state_code` |
| All pass | (no flags → `standard` tier) |

Output: `{ reviewTier, riskFlags }`. Decision and reasoning stored together, forwarded together in the handoff, returned together in the response.

### Handoff record

A separate in-memory `Map` (`lib/application/handoff.ts`) holds a PII-minimized record:

```ts
{
  applicationId, submittedAt, reviewTier, riskFlags,
  programName, amountRequested,
  applicant: { firstName, lastName, state, ssnLast4, emailDomain }
}
```

**Excluded by design:** full SSN, full email, full phone, dateOfBirth, full address. These never leave the application store. Tested in `__tests__/application/handoff.test.ts`.

## AI Tool Usage

I used AI for:

- **Scaffolding** — initial Next.js project setup (configs, layout, env template).
- **Tests** — table-driven cases for triage rules, auth, handoff PII contract, and route-handler integration. I decided what to assert; AI expanded each into cases.
- **Library and API lookup** — got up to speed on libraries and their documentation by asking AI for usage patterns and tradeoffs.
- **Project structure** — planned a `lib/` folder; organized it into `lib/application/` (domain logic for the `/api/applications` route) and `lib/shared/` (cross-cutting helpers) for separation of concerns and to leave room for new domains later.
- **CSS edits** — form layout, focus states, error/result panels.
- **Documentation drafting** — this README, plus inline comments where the WHY isn't obvious.

Architectural decisions were mine; AI output was validated with the test suite, type-check, build, and `curl` smoke tests.

## Tradeoffs

| Decision | Why |
|---|---|
| Zod validates state format; triage flags unusual states | Unusual states (territories, typos) reach human review instead of a 400 error. |
| `as const` RiskFlags object instead of TS `enum` | In case we need to iterate over the flags in the future, `Object.values` gives us that ability. Also avoids `enum` runtime overhead. |
| API key compare — hash both sides, then `timingSafeEqual` | Avoids timing-attack and length-leak risks of naive `===` comparison. |
| Feature folders under `lib/` (`application/`, `shared/`) | If we need to add another domain later (e.g., `lib/review/`), it's a new sibling folder — no restructuring required. |

## Production / Next Steps

| Area | Approach |
|---|---|
| API key | BFF / proxy holds key server-side; remove `NEXT_PUBLIC_API_KEY` |
| Persistence | Postgres via repository pattern (one-file change) |
| SSN encryption | KMS envelope encryption per record; per-decrypt audit log |
| Rate limiting | In-memory bucket per IP, or Redis for multi-instance |
