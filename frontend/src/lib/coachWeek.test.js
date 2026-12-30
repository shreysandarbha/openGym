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

import {effectiveRoutine} from './history.js'
it('resolves dated rest, recurring workouts and personal fallback without a calendar copy', () => {
  const state = {unit:'lb',week:{1:'own',2:'own'},dayPlan:{},routines:[{id:'own'}],
    coachAssignments:[
      {id:'a',kind:'workout',unit:'kg',name:'Chest',date:'2026-12-28',rule:{days:[1]},exercises:[{weight:40}]},
      {id:'b',kind:'rest',date:'2027-01-04'}
    ]}
  expect(effectiveRoutine(state,'2026-12-28').ex[0].weight).toBe(88.2)
  expect(effectiveRoutine(state,'2027-01-04')).toBeNull()
  expect(effectiveRoutine(state,'2027-01-05').id).toBe('own')
  expect(effectiveRoutine(state,'2027-01-11').assignmentId).toBe('a@2027-01-11')
  expect(state.routines.length).toBe(1)
})
