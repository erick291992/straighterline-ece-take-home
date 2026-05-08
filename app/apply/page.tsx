'use client'

import { useState, type SubmitEvent } from 'react'
import { US_STATES } from '@/lib/application/states'

/**
 * Local-state shape for the form. amountRequested is captured as a string
 * (the <input> always returns a string regardless of type="number"); we
 * convert to a number at submit time so the API receives the schema's
 * expected type.
 */
type FormFields = {
  firstName: string
  lastName: string
  email: string
  phone: string
  dateOfBirth: string
  ssn: string
  addressLine1: string
  addressLine2: string
  city: string
  state: string
  zip: string
  programName: string
  amountRequested: string
  agreement: boolean
}

const INITIAL: FormFields = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  dateOfBirth: '',
  ssn: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  zip: '',
  programName: '',
  amountRequested: '',
  agreement: false,
}

type SuccessResult = {
  applicationId: string
  reviewTier: 'standard' | 'manual_review'
  riskFlags: string[]
}

type ErrorPayload = { error: string }

export default function ApplyPage() {
  const [fields, setFields] = useState<FormFields>(INITIAL)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<SuccessResult | null>(null)
  const [error, setError] = useState<ErrorPayload | null>(null)

  // Generic update — a single function updates any field by key, fully
  // type-safe via a generic constraint. Avoids 14 separate setX functions.
  function update<K extends keyof FormFields>(key: K, value: FormFields[K]) {
    setFields(prev => ({ ...prev, [key]: value }))
  }

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    setResult(null)

    try {
      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': process.env.NEXT_PUBLIC_API_KEY ?? '',
        },
        body: JSON.stringify({
          ...fields,
          // Convert the string-typed amount into a number for the API.
          amountRequested: Number(fields.amountRequested),
          // addressLine2 is optional — drop empty string so Zod sees `undefined`.
          addressLine2: fields.addressLine2.trim() === '' ? undefined : fields.addressLine2,
        }),
      })

      const json = await res.json()
      if (!res.ok) {
        setError(json as ErrorPayload)
      } else {
        setResult(json as SuccessResult)
      }
    } catch {
      // Network failure or unparseable response. We don't reveal details
      // to the user — they only need to know retry is appropriate.
      setError({ error: 'network_error' })
    } finally {
      setSubmitting(false)
    }
  }

  // After a successful submit we DO NOT re-render the input values — the
  // result panel intentionally does not echo SSN, DOB, etc. The form
  // unmounts and a fresh one is offered if the user wants to apply again.
  if (result) {
    return (
      <main>
        <h1>Application received</h1>
        <div className="result">
          <p>
            <strong>Application ID:</strong> <code>{result.applicationId}</code>
          </p>
          <p>
            <strong>Status:</strong>{' '}
            {result.reviewTier === 'standard'
              ? "Standard processing — we'll process your application within 2 business days."
              : "Under manual review — a reviewer will look at your application within 5 business days."}
          </p>
        </div>
        <p style={{ marginTop: '1.5rem' }}>
          <button
            type="button"
            onClick={() => {
              setResult(null)
              setFields(INITIAL)
            }}
          >
            Submit another application
          </button>
        </p>
      </main>
    )
  }

  return (
    <main>
      <h1>Stipend Application</h1>

      {error && (
        <p className="error">
          {error.error === 'invalid_input' && 'Please double-check the form and try again.'}
          {error.error === 'invalid_json' && 'Could not parse the submission. Please try again.'}
          {error.error === 'unauthorized' && 'Authentication failed. Please contact support.'}
          {error.error === 'network_error' && "Couldn't reach the server. Please retry."}
          {error.error === 'internal_error' && 'Something went wrong on our end. Please retry.'}
        </p>
      )}

      <form onSubmit={handleSubmit}>
        <label>
          First name
          <input
            type="text"
            value={fields.firstName}
            onChange={e => update('firstName', e.target.value)}
            autoComplete="given-name"
            required
          />
        </label>

        <label>
          Last name
          <input
            type="text"
            value={fields.lastName}
            onChange={e => update('lastName', e.target.value)}
            autoComplete="family-name"
            required
          />
        </label>

        <label>
          Email
          <input
            type="email"
            value={fields.email}
            onChange={e => update('email', e.target.value)}
            autoComplete="email"
            required
          />
        </label>

        <label>
          Phone
          <input
            type="tel"
            value={fields.phone}
            onChange={e => update('phone', e.target.value)}
            autoComplete="tel"
            placeholder="(555) 123-4567"
            required
          />
        </label>

        <label>
          Date of birth
          <input
            type="date"
            value={fields.dateOfBirth}
            onChange={e => update('dateOfBirth', e.target.value)}
            autoComplete="bday"
            required
          />
        </label>

        <label>
          Social Security Number
          {/*
            type="password" hides the digits from over-the-shoulder viewing
            and screen recordings. autoComplete="off" prevents browser
            autofill from remembering this value.
          */}
          <input
            type="password"
            value={fields.ssn}
            onChange={e => update('ssn', e.target.value)}
            autoComplete="off"
            placeholder="123-45-6789"
            required
          />
        </label>

        <label>
          Address line 1
          <input
            type="text"
            value={fields.addressLine1}
            onChange={e => update('addressLine1', e.target.value)}
            autoComplete="address-line1"
            required
          />
        </label>

        <label>
          Address line 2 <span style={{ color: 'var(--color-muted)' }}>(optional)</span>
          <input
            type="text"
            value={fields.addressLine2}
            onChange={e => update('addressLine2', e.target.value)}
            autoComplete="address-line2"
          />
        </label>

        <label>
          City
          <input
            type="text"
            value={fields.city}
            onChange={e => update('city', e.target.value)}
            autoComplete="address-level2"
            required
          />
        </label>

        <label>
          State
          <select
            value={fields.state}
            onChange={e => update('state', e.target.value)}
            required
          >
            <option value="">— Select —</option>
            {US_STATES.map(s => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </label>

        <label>
          ZIP code
          <input
            type="text"
            value={fields.zip}
            onChange={e => update('zip', e.target.value)}
            autoComplete="postal-code"
            placeholder="12345 or 12345-6789"
            required
          />
        </label>

        <label>
          Program name
          <input
            type="text"
            value={fields.programName}
            onChange={e => update('programName', e.target.value)}
            required
          />
        </label>

        <label>
          Amount requested (USD)
          <input
            type="number"
            min="1"
            step="1"
            value={fields.amountRequested}
            onChange={e => update('amountRequested', e.target.value)}
            required
          />
        </label>

        <label className="inline">
          <input
            type="checkbox"
            checked={fields.agreement}
            onChange={e => update('agreement', e.target.checked)}
            required
          />
          I confirm the information above is accurate.
        </label>

        <button type="submit" disabled={submitting}>
          {submitting ? 'Submitting…' : 'Submit application'}
        </button>
      </form>
    </main>
  )
}
