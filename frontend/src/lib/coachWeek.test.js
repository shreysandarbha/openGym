import {expect,it} from 'vitest'
import {weekDates} from './coachWeek.js'

it('keeps Sunday in the week starting on the preceding Monday across years', () => {
  expect(weekDates('2027-01-03')).toEqual([
    '2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03'
  ])
})
it('navigates forward and backward across clock changes', () => {
  expect(weekDates('2026-03-08',1)[0]).toBe('2026-03-09')
  expect(weekDates('2026-11-02',-1)[6]).toBe('2026-11-01')
})
