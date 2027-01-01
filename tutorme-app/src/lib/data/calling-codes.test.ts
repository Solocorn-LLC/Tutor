import { describe, expect, it } from 'vitest'
import { getCallingCode } from './calling-codes'
import { REGIONS } from './tutor-categories'

describe('getCallingCode', () => {
  it('has a code for every country offered during tutor registration', () => {
    const codes = REGIONS.filter(r => r.id !== 'global').flatMap(r => r.countries.map(c => c.code))
    expect(codes.length).toBeGreaterThan(0)
    expect(codes.filter(code => !/^\+\d{1,4}$/.test(getCallingCode(code)))).toEqual([])
  })
})
