import crypto from 'crypto'
import { describe, expect, it, vi } from 'vitest'
import { AirwallexGateway } from './airwallex'

const PAYLOAD = { rawBody: '{"name":"payment_intent.succeeded"}', timestamp: '1700000000' }

function sign(secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${PAYLOAD.timestamp}${PAYLOAD.rawBody}`)
    .digest('hex')
}

describe('AirwallexGateway.verifyWebhook', () => {
  it('returns false (not throw) for malformed hex signatures', () => {
    vi.stubEnv('AIRWALLEX_WEBHOOK_SECRET', 'test-secret')

    const gateway = new AirwallexGateway()

    // timingSafeEqual throws on length/content mismatch — verification must
    // deny gracefully instead of crashing the webhook route with a 500.
    expect(gateway.verifyWebhook(PAYLOAD, 'zz-not-hex')).toBe(false)
    expect(gateway.verifyWebhook(PAYLOAD, 'abc')).toBe(false)
    expect(gateway.verifyWebhook(PAYLOAD, '')).toBe(false)

    vi.unstubAllEnvs()
  })

  it('accepts a correctly signed payload and rejects a tampered one', () => {
    vi.stubEnv('AIRWALLEX_WEBHOOK_SECRET', 'test-secret')

    const gateway = new AirwallexGateway()
    const valid = sign('test-secret')

    expect(gateway.verifyWebhook(PAYLOAD, valid)).toBe(true)

    // Flip the first hex digit to a different value (deterministic).
    const first = valid[0]
    const flipped = (first === '0' ? '1' : '0') + valid.slice(1)
    expect(gateway.verifyWebhook(PAYLOAD, flipped)).toBe(false)

    vi.unstubAllEnvs()
  })

  it('returns false without the webhook secret', () => {
    vi.stubEnv('AIRWALLEX_WEBHOOK_SECRET', '')
    const gateway = new AirwallexGateway()
    expect(gateway.verifyWebhook(PAYLOAD, sign('test-secret'))).toBe(false)
    vi.unstubAllEnvs()
  })
})
