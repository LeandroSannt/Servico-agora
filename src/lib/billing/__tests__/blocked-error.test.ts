import { describe, it, expect } from 'vitest'
import { isSubscriptionBlockedError } from '../blocked-error'

describe('isSubscriptionBlockedError', () => {
  it('reconhece 402 com o código', () => {
    expect(isSubscriptionBlockedError({ response: { status: 402, data: { code: 'SUBSCRIPTION_BLOCKED' } } })).toBe(true)
  })
  it('ignora outros erros', () => {
    expect(isSubscriptionBlockedError({ response: { status: 402, data: {} } })).toBe(false)
    expect(isSubscriptionBlockedError({ response: { status: 403, data: { code: 'SUBSCRIPTION_BLOCKED' } } })).toBe(false)
    expect(isSubscriptionBlockedError(new Error('x'))).toBe(false)
    expect(isSubscriptionBlockedError(null)).toBe(false)
  })
})
