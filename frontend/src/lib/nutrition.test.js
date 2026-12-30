import { it, expect } from 'vitest'
import { consumed, logMeal, orderedMeals } from './nutrition.js'

it('counts only logged meals once per id and supports edits and undo', () => {
  const meal = {id:'a',date:'2026-01-02',kcal:310,protein:12.1}
  const state = { meals:[meal] }
  expect(consumed(state,meal.date).count).toBe(0)
  logMeal(state,meal,true)
  logMeal(state,{...meal,kcal:300},true)
  logMeal(state,{...meal,id:'b',protein:0.2},true)
  expect(consumed(state,meal.date)).toEqual({count:2,kcal:610,protein:12.3})
  expect(consumed(state,'2026-01-03').count).toBe(0)
  logMeal(state,meal,false)
  expect(consumed(state,meal.date).count).toBe(1)
})

it('respects a custom schedule while retaining older meal names', () => {
  const slots = Array.from({length:10},(_,i) => 'Meal '+i)
  const meals = ['Breakfast','Meal 9','Meal 1'].map(slot => ({slot,kind:'meal'}))
  expect(orderedMeals(meals,slots).map(m => m.slot)).toEqual(['Meal 1','Meal 9','Breakfast'])
})
