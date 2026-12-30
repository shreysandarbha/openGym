import { it, expect } from 'vitest'
import { metrics, performance } from './progress.js'

it('computes BMI, lean mass and ratios with consistent units', () => {
  const c = {weight:80, unit:'kg',height:200,hips:100,waist:80,fat:20}
  expect(metrics(c)).toMatchObject({BMI:20, 'Lean mass':64,'Waist / hip':0.8,'Waist / height':0.4})
  expect(metrics(c,'lb','in')).toMatchObject({BMI:20,Weight:176.37,Waist:31.5})
  expect(metrics({waist:84})).toEqual({Waist:84})
})
it('counts only completed sets and checks load as well as reps', () => {
  const entry = {target:{sets:2,reps:12,weight:40},sets:[{done:true,w:40,r:12},{done:false,w:42.5,r:12}]}
  expect(performance(entry)).toBe('Partial')
  entry.sets[1].done=true
  expect(performance(entry)).toBe('Exceeded')
  entry.sets[1].r=10
  expect(performance(entry)).toBe('Partial')
  entry.sets[1]={done:true,w:40,r:12}
  expect(performance(entry)).toBe('Achieved')
})
it('checks timed and cardio targets without requiring a load', () => {
  expect(performance({target:{sets:1,sec:60},sets:[{done:true,sec:59}]})).toBe('Partial')
  expect(performance({target:{sets:1,min:10,speed:5},sets:[{done:true,min:10,speed:5}]})).toBe('Achieved')
})
