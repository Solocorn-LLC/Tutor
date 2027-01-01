import { describe, expect, it } from 'vitest'
import { getLanguageCode } from './language-codes'
import { REGIONS } from './tutor-categories'

describe('getLanguageCode', () => {
  it('has a code for every language offered during registration', () => {
    const names = new Set(REGIONS.flatMap(r => r.countries.flatMap(c => c.languages ?? [])))
    expect(names.size).toBeGreaterThan(0)
    expect([...names].filter(name => !getLanguageCode(name))).toEqual([])
  })
})
