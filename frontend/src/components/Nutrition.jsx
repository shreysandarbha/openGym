import { useEffect, useState } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { api } from '../lib/api.js'
import { todayISO, isoOf } from '../lib/format.js'
import { consumed, totals, orderedMeals } from '../lib/nutrition.js'
import { Button, Segmented } from './ui.jsx'

export function PlanTabs({ meals = false }) {
  const [params] = useSearchParams()
  const nav = useNavigate()
  return <div style={{marginBottom:16}}><Segmented value={meals ? '/plan/meals' : '/plan'} onChange={v => nav(v + (params.has('member') ? '?member=' + encodeURIComponent(params.get('member')) : ''))}
    options={[{value:'/plan',label:'Workout plan'}, {value:'/plan/meals',label:'Meal plan'}]} /></div>
}

function Meter({ label, value, target }) {
  return <div className="food-meter">
    <div className="row between"><span>{label}</span><strong>{value}{target ? ' / ' + target : ''}</strong></div>
    {target > 0 && <progress aria-label={label} max={target} value={value} />}
  </div>
}

export function Goals() {
  const { S, update } = useStore()
  const [open, setOpen] = useState(false)
  const goals = S.foodGoals
  return <div className="card">
    <div className="row between"><h3>Daily targets</h3><Button size="sm" onClick={() => setOpen(!open)}>{open ? 'Cancel' : goals ? 'Edit targets' : 'Set targets'}</Button></div>
    {goals && !open && <span>{goals.kcal} kcal · {goals.protein} g protein</span>}
    {open && <form className="food-goals" onSubmit={e => {
      e.preventDefault()
      const values = new FormData(e.currentTarget)
      update(s => { s.foodGoals = { kcal: +values.get('energy'), protein: +values.get('grams') } })
      setOpen(false)
    }}>
      <div className="row">
        <label>Calories (kcal)<input className="input" name="energy" type="number" min="1" max="100000" required defaultValue={goals?.kcal}/></label>
        <label>Protein (g)<input className="input" name="grams" type="number" min="1" max="10000" required defaultValue={goals?.protein}/></label>
      </div>
      <Button variant="primary">Save targets</Button>
    </form>}
  </div>
}

export function TodayFood() {
  const { S, user } = useStore()
  const nav = useNavigate()
  const [team, setTeam] = useState(null)
  const date = todayISO()
  const eaten = consumed(S, date)
  useEffect(() => {
    if (!user || user.role === 'coach') return
    let active = true
    api('/api/coaching').then(data => { if (active) setTeam(data) }).catch(() => { if (active) setTeam({offline:true}) })
    return () => { active = false }
  }, [user?.id, user?.role])
  const assigned = team?.assignments || []
  const meals = orderedMeals([...(S.meals || []), ...assigned].filter(i => i.date === date), S.mealSlots || team?.coachSlots)
  const planned = totals(meals)
  const updates = assigned.filter(i => i.date >= date && !i.done).sort((a,b) => a.date.localeCompare(b.date))
  return <div className="card food-summary">
    <div className="row between"><h2>Today's nutrition</h2><Button size="sm" onClick={() => nav('/plan/meals')}>Meal plan</Button></div>
    <div className="muted small">{eaten.count} eaten · {planned.count} planned ({planned.kcal} kcal)</div>
    <Meter label="Calories (kcal)" value={eaten.kcal} target={S.foodGoals?.kcal}/>
    <Meter label="Protein (g)" value={eaten.protein} target={S.foodGoals?.protein}/>
    {!S.foodGoals && <button className="food-link" onClick={() => nav('/plan/meals')}>Set daily targets →</button>}
    {meals.map(m => <div key={m.id} className="small">{S.foodLog?.some(l => l.id === m.id) ? '✓ ' : ''}<b>{m.slot}</b> · {m.name}</div>)}
    {team?.offline && <div className="muted small">Coach updates unavailable</div>}
    {team?.coach && <button className="food-link" onClick={() => nav((updates[0]?.kind === 'workout' ? '/plan?date=' : '/plan/meals?date=') + (updates[0]?.date || date))}>
      {team.coach.name} · {updates.length ? 'Next · ' + updates[0].name : 'View assignments'} →</button>}
  </div>
}

export function FoodStats() {
  const S = useStore(s => s.S)
  const days = Array.from({length:7}, (_,i) => {
    const d = new Date()
    d.setDate(d.getDate() - 6 + i)
    return { day:d.toLocaleDateString(undefined,{weekday:'short'}), ...consumed(S,isoOf(d)) }
  })
  const logged = days.filter(d => d.count)
  const avg = key => Math.round(logged.reduce((sum,d) => sum + d[key],0) / logged.length)
  return <div className="card food-summary">
    <h2>Nutrition · last 7 days</h2>
    {!logged.length ? <p className="muted small">Mark meals eaten in Plan to see your daily intake.</p> : <>
      <div>Average across {logged.length} logged {logged.length === 1 ? 'day' : 'days'} · {avg('kcal')} kcal · {avg('protein')} g protein</div>
      {days.map(d => <div className="food-day small" key={d.day}><span>{d.day}</span>
        <progress aria-label={d.day + ' calories'} value={d.kcal} max={Math.max(1,S.foodGoals?.kcal || 0,...days.map(x => x.kcal))}/>
        <span>{d.count ? d.kcal + ' kcal · ' + d.protein + ' g' : '—'}</span></div>)}
      <span className="muted small">Calories and grams of protein</span>
    </>}
  </div>
}
