import { describe, expect, it } from 'vitest'
import { newYearLine, nextNewYear } from '../newYear'

const lineAt = (...date: [number, number, number, number, number, number]) => {
  const now = new Date(...date)
  return newYearLine(now, nextNewYear(now))
}

describe('the line about the New Year', () => {
  it('counts days and hours, then hours and minutes, then seconds', () => {
    expect(lineAt(2026, 11, 23, 16, 0, 0)).toBe(
      '8 days and 8 hours until the New Year'
    )
    expect(lineAt(2026, 11, 31, 22, 59, 0)).toBe(
      '1 hour and 1 minute until the New Year'
    )
    expect(lineAt(2026, 11, 31, 23, 45, 0)).toBe(
      '15 minutes until the New Year'
    )
    expect(lineAt(2026, 11, 31, 23, 59, 59)).toBe('1 second until the New Year')
  })

  it('greets until January 19', () => {
    expect(lineAt(2027, 0, 19, 12, 0, 0)).toBe('Happy New Year 2027!')
    expect(lineAt(2027, 0, 20, 12, 0, 0)).toMatch(/until the New Year$/)
  })
})
