export function totals(meals) {
  const sum = field => +meals.reduce((n, m) => n + m[field], 0).toFixed(1)
  return { kcal: sum('kcal'), protein: sum('protein'), count: meals.length }
}

export function consumed(state, date) {
  return totals((state.foodLog || []).filter(m => m.date === date))
}

// Keep a snapshot so removing an assignment cannot erase a member's history.
export function logMeal(state, meal, eaten) {
  state.foodLog = (state.foodLog || []).filter(m => m.id !== meal.id)
  if (eaten) {
    const { id, name, date, slot, foods, kcal, protein } = meal
    state.foodLog.push({ loggedAt:Date.now(), id, name, date, slot, foods, kcal, protein, kind: 'meal' })
  }
}

export const defaultSlots = ['Breakfast', 'Lunch', 'Dinner', 'Snack']

export function orderedMeals(items, slots = defaultSlots) {
  const order = new Map(slots.map((slot,index) => [slot,index]))
  return items.filter(i => i.kind === 'meal').sort((a,b) =>
    (order.get(a.slot) ?? slots.length) - (order.get(b.slot) ?? slots.length))
}
