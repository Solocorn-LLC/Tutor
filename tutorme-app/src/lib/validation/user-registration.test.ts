import { describe, expect, it } from 'vitest'
import { nationalPhoneNumberSchema, phoneCountryCodeSchema } from './user-registration'

describe('tutor phone validation', () => {
  it.each(['9123 4567', '(020) 7946-0958', '6 12 34 56 78'])('accepts %s', value => {
    expect(nationalPhoneNumberSchema.safeParse(value).success).toBe(true)
  })

  it.each(['0000000000', '12345', 'call me', '', '123456789012345'])('rejects "%s"', value => {
    expect(nationalPhoneNumberSchema.safeParse(value).success).toBe(false)
  })

  it('requires a plus sign on the country code', () => {
    expect(phoneCountryCodeSchema.safeParse('+852').success).toBe(true)
    expect(phoneCountryCodeSchema.safeParse('852').success).toBe(false)
  })
})
