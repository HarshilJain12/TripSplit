import { describe, expect, it } from 'vitest'
import type { ParticipationWindow } from './eligibility'
import { expenseEligibility, needingOverride } from './expenseEligibility'
import { fromDateTimeInputs } from './timing'

const TZ = 'Asia/Kolkata'
const at = (local: string) => fromDateTimeInputs(local.slice(0, 10), local.slice(11, 16), TZ).iso!
const trip = { startDate: '2027-01-10', endDate: '2027-01-15', tz: TZ }

// Rajasthan: Aman, Riya from the start; Karan leaves 13 Jan 10:00; Neha joins Day 4 (13 Jan 10:00).
const aman: ParticipationWindow = { id: 'aman', from: at('2027-01-10T00:00'), until: null }
const riya: ParticipationWindow = { id: 'riya', from: at('2027-01-10T00:00'), until: null }
const karan: ParticipationWindow = { id: 'karan', from: at('2027-01-10T00:00'), until: at('2027-01-13T10:00') }
const neha: ParticipationWindow = { id: 'neha', from: at('2027-01-13T10:00'), until: null }
const members = [aman, riya, karan, neha]

const regular = (local: string, context: { mode: 'all' | 'selected'; ids: string[] } | null = null) =>
  expenseEligibility({ members, classification: 'regular', occurredAt: at(local), serviceAt: null, trip, context })

describe('expense eligibility (mirrors migration 0008)', () => {
  it('case 8 — late joiner: a Day 2 dinner excludes Neha (not joined yet)', () => {
    const e = regular('2027-01-11T20:00')
    expect(e.suggested).toEqual(['aman', 'riya', 'karan'])
    expect(e.rows.find((r) => r.memberId === 'neha')).toMatchObject({ allowed: false, reason: 'not_joined' })
  })

  it('case 9 — early leaver at the exact cutoff: Karan is out at 10:00, in at 09:59; Neha in at 10:00', () => {
    expect(regular('2027-01-13T09:59').suggested).toEqual(['aman', 'riya', 'karan'])
    const e = regular('2027-01-13T10:00')
    expect(e.suggested).toEqual(['aman', 'riya', 'neha'])
    expect(e.rows.find((r) => r.memberId === 'karan')).toMatchObject({ allowed: false, reason: 'left' })
  })

  it('case 10 — contextual partial: a stop with selected participants narrows the suggestion only', () => {
    const e = regular('2027-01-11T11:00', { mode: 'selected', ids: ['aman', 'karan'] })
    expect(e.suggested).toEqual(['aman', 'karan'])
    // Riya is still ALLOWED (time-eligible) — the user may add her; she is just not suggested.
    expect(e.rows.find((r) => r.memberId === 'riya')).toMatchObject({ allowed: true, inContext: false, suggested: false })
  })

  it('case 11 — selecting an ineligible member is flagged as needing an admin override', () => {
    const e = regular('2027-01-11T20:00')
    expect(needingOverride(['aman', 'neha'], e)).toEqual(['neha'])
    expect(needingOverride(['aman', 'riya'], e)).toEqual([])
  })

  it('case 12 — advance: paid weeks before; eligibility uses the service moment, not the payment date', () => {
    const paidEarly = at('2026-12-20T12:00')
    const service = expenseEligibility({ members, classification: 'fixed_advance', occurredAt: paidEarly, serviceAt: at('2027-01-10T14:00'), trip })
    expect(service.basis).toBe('service_at')
    expect(service.suggested).toEqual(['aman', 'riya', 'karan'])
    // As a REGULAR expense on the payment date, nobody would be travelling.
    const asRegular = expenseEligibility({ members, classification: 'regular', occurredAt: paidEarly, serviceAt: null, trip })
    expect(asRegular.suggested).toEqual([])
  })

  it('advance without a service date: anyone travelling on the trip is allowed, nobody is pre-selected', () => {
    const outsider: ParticipationWindow = { id: 'old', from: at('2027-01-01T00:00'), until: at('2027-01-05T00:00') }
    const e = expenseEligibility({
      members: [...members, outsider],
      classification: 'fixed_advance',
      occurredAt: at('2026-12-20T12:00'),
      serviceAt: null,
      trip,
    })
    expect(e.basis).toBe('trip_dates')
    expect(e.suggested).toEqual([])
    expect(e.rows.filter((r) => r.allowed).map((r) => r.memberId)).toEqual(['aman', 'riya', 'karan', 'neha'])
    expect(e.rows.find((r) => r.memberId === 'old')).toMatchObject({ allowed: false, reason: 'outside_trip' })
  })

  it('changing the date changes the suggestion deterministically', () => {
    expect(regular('2027-01-11T20:00').suggested).not.toEqual(regular('2027-01-14T20:00').suggested)
    expect(regular('2027-01-14T20:00').suggested).toEqual(['aman', 'riya', 'neha'])
  })
})
