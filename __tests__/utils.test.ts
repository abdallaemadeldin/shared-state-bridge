import { describe, it, expect, vi } from 'vitest'
import { shallowEqual, isFunction, throttle } from '../src/core/utils'

describe('shallowEqual', () => {
  it('returns true for identical references', () => {
    const obj = { a: 1 }
    expect(shallowEqual(obj, obj)).toBe(true)
  })

  it('returns true for structurally equal plain objects', () => {
    expect(shallowEqual({ a: 1, b: 'x' }, { a: 1, b: 'x' })).toBe(true)
  })

  it('returns false for different values', () => {
    expect(shallowEqual({ a: 1 }, { a: 2 })).toBe(false)
  })

  it('returns false for different key counts', () => {
    expect(shallowEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false)
  })

  it('returns false for missing keys', () => {
    expect(shallowEqual({ a: 1, b: 2 }, { a: 1, c: 2 })).toBe(false)
  })

  it('returns true for two empty objects', () => {
    expect(shallowEqual({}, {})).toBe(true)
  })

  it('handles null', () => {
    expect(shallowEqual(null, null)).toBe(true)
    expect(shallowEqual(null, { a: 1 })).toBe(false)
    expect(shallowEqual({ a: 1 }, null)).toBe(false)
  })

  it('handles primitives', () => {
    expect(shallowEqual(1, 1)).toBe(true)
    expect(shallowEqual(1, 2)).toBe(false)
    expect(shallowEqual('a', 'a')).toBe(true)
  })

  it('uses Object.is semantics (NaN, -0)', () => {
    expect(shallowEqual(NaN, NaN)).toBe(true)
    expect(shallowEqual({ a: NaN }, { a: NaN })).toBe(true)
    expect(shallowEqual(0, -0)).toBe(false)
  })

  it('does not deep-compare nested objects', () => {
    const inner = { x: 1 }
    expect(shallowEqual({ a: inner }, { a: inner })).toBe(true)
    expect(shallowEqual({ a: { x: 1 } }, { a: { x: 1 } })).toBe(false)
  })
})

describe('isFunction', () => {
  it('returns true for functions', () => {
    expect(isFunction(() => {})).toBe(true)
    expect(isFunction(function named() {})).toBe(true)
  })

  it('returns false for non-functions', () => {
    expect(isFunction(42)).toBe(false)
    expect(isFunction('str')).toBe(false)
    expect(isFunction(null)).toBe(false)
    expect(isFunction({})).toBe(false)
  })
})

describe('throttle', () => {
  it('executes immediately on first call', () => {
    const fn = vi.fn()
    const throttled = throttle(fn, 100)
    throttled()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('throttles subsequent calls', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    const throttled = throttle(fn, 100)

    throttled()
    throttled()
    throttled()

    expect(fn).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(100)
    expect(fn).toHaveBeenCalledTimes(2) // trailing call fires

    vi.useRealTimers()
  })

  it('fires trailing call with latest args', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    const throttled = throttle(fn, 100)

    throttled('first')
    throttled('second')
    throttled('third')

    expect(fn).toHaveBeenCalledWith('first')

    vi.advanceTimersByTime(100)
    expect(fn).toHaveBeenLastCalledWith('third')

    vi.useRealTimers()
  })

  it('allows execution after interval passes', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    const throttled = throttle(fn, 100)

    throttled()
    vi.advanceTimersByTime(100)
    throttled()

    expect(fn).toHaveBeenCalledTimes(2)

    vi.useRealTimers()
  })
})
