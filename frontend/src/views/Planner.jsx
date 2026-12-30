import { Targets } from '../components/Coaching.jsx'
import { useEffect, useState } from 'react'
import { Goals, PlanTabs } from '../components/Nutrition.jsx'
import { consumed, logMeal, defaultSlots, orderedMeals } from '../lib/nutrition.js'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { Button } from '../components/ui.jsx'
import { api } from '../lib/api.js'
import { todayISO, uid } from '../lib/format.js'
import { EXIDX } from '../lib/exercises.js'
import { effectiveRoutine } from '../lib/history.js'
import { buildPlanBundle } from '../lib/plan-share.js'

import { MealForm, MealSchedule } from '../components/MealEditor.jsx'

export default function Planner({ selected = "", workouts = false }) {
  const nav = useNavigate()
  const { user, S, update } = useStore()
  const dashboard = !!selected
  const connected = user && (dashboard || user.role !== 'coach')
  const [params] = useSearchParams()
  const [team, setTeam] = useState({})
  const [date, setDate] = useState(params.get('date') || todayISO())
  const [weeks,setWeeks] = useState(1)

  const [editing, edit] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loads,setLoads] = useState({})
  const [routineId, setRoutine] = useState('')
  const member = team.members?.find(m => m.id === selected)
  const assignments = member?.assignments || team.assignments || []
  const personal = member ? [] : S.meals || []
  const plannedIds = new Set([...personal, ...assignments].map(i => i.id))
  const orphaned = dashboard ? [] : (S.foodLog || []).filter(l => !plannedIds.has(l.id))
  const intake = consumed(S, date)
  const embedded = workouts && !dashboard
  const items = [...personal, ...assignments, ...orphaned].filter(i => i.date === date && (i.kind === 'workout') === workouts)
  const template = (member ? member.coachSlots : S.mealSlots) || team.coachSlots || defaultSlots
  const occupied = items.filter(i => i.kind === 'meal' && (member || personal.includes(i))).map(i => i.slot)
  const slots = [...new Set([...template, ...occupied])]
  const order = [...new Set([...slots, ...(team.coachSlots || [])])]
  const meals = orderedMeals(items, order)
  const dates = [...new Set([...personal, ...assignments, ...orphaned].filter(i => (i.kind === 'workout') === workouts).map(i => i.date))].sort()
  const routine = S.routines.find(r => r.id === routineId)

  async function request(action, fields = {}) {
    setBusy(true)
    setError('')
    try {
      const result = await api('/api/coaching', action ? {
        method: 'POST', body: JSON.stringify({ action, memberId: selected, weeks:editing ? 1 : weeks, ...fields })
      } : undefined)
      setTeam(result)

      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally { setBusy(false) }
  }
  useEffect(() => { if (connected) request() }, [user?.id])

  function saveSlots(names) {
    if (member) return request('slots', { slots:names })
    update(s => { s.mealSlots = names })
    return true
  }
  async function saveMeal(meal) {
    if (!meal.name) { setError('Enter foods and portions'); return false }
    if (member) {
      const ok = await request('assign', { item:{ ...meal, date }, replace:editing?.id })
      if (ok) edit(null)
      return ok
    }
    if (!editing && (!Number.isInteger(weeks) || weeks < 1 || weeks > 52)) {
      setError('Choose 1 to 52 weeks')
      return false
    }
    update(s => {
      s.meals = (s.meals || []).filter(m => m.id !== editing?.id)
      const saved = { ...meal, date, id: editing?.id || uid() }
      s.meals.push(saved)
      if (!editing) for (let n=1;n<weeks;n++) {
        const next = new Date(Date.parse(date)+604800000*n).toISOString().slice(0,10)
        if (!s.meals.some(m => m.date===next && m.slot===meal.slot)) s.meals.push({...saved,id:uid(),date:next})
      }
      if (s.foodLog?.some(l => l.id === saved.id)) logMeal(s, saved, true)
    })
    edit(null)
    setError('')
    return true
  }
  function schedule(item) {
    if (effectiveRoutine(S, date) && !window.confirm('Replace the workout scheduled for ' + date + '? Your routine will stay in Plan.')) return
    update(s => {
      let routine = s.routines.find(r => r.assignmentId === item.id)
      if (!routine) {
        const ex = item.exercises.map(e => {
          if (!e.weight || S.unit === item.unit) return e
          return { ...e, weight: Math.round(e.weight * (S.unit === 'kg' ? 1 / 2.20462 : 2.20462) * 10) / 10 }
        })
        routine = { id: uid(), assignmentId: item.id, name: item.name, emoji: '💪', ex }
        s.routines.push(routine)
      }
      s.dayPlan[date] = routine.id
    })
  }
  function changeDate(value) { edit(null); setDate(value); setWeeks(1) }
  const total = key => +meals.filter(m => plannedIds.has(m.id)).reduce((n,m) => n + m[key], 0).toFixed(1)
  if (embedded && !team.coach && !error) return null
  return <div className="narrow planner">
    {embedded ? <h4 className="sec">Coach workouts</h4> : <>
    <div className="hdr"><h1>Plan</h1>
      {connected && <Button size="sm" onClick={() => request()}>Refresh</Button>}</div>
    <PlanTabs meals={!workouts}/></>}
    {!dashboard && !workouts && <Goals />}
    {member && <Targets member={member} save={request} busy={busy}/>}
    {!embedded && team.targets && <div className="card"><b>Coach targets</b>
      {team.targets.weight} {team.targets.unit} · {team.targets.kcal} kcal · {team.targets.protein} g protein
      <Button onClick={() => update(s => {
        const {weight,unit,kcal,protein} = team.targets
        s.foodGoals = {kcal,protein}
        s.targetW = unit === s.unit ? weight : +(weight * (s.unit === 'kg' ? 1/2.20462 : 2.20462)).toFixed(1)
      })}>Use these targets</Button></div>}
    {connected && !dashboard && !embedded && <Button onClick={() => nav('/settings')}>{team.coach ? 'Sharing with '+team.coach.name : 'Connect to a coach'} · Settings</Button>}
    {error && <p role="alert" className="card">{error}</p>}
    {(!dashboard || member) && <>
    <div className="card">
      <h3>{member ? 'Planning for ' + member.name : 'My day'}</h3>
      <input className="input" aria-label="Plan date" type="date" value={date} onChange={e => changeDate(e.target.value)} />
      {dates.length > 0 && <select className="input" aria-label="Planned dates" value="" onChange={e => changeDate(e.target.value)}>
        <option value="" disabled>Jump to a planned date ({dates.length})</option>
        {dates.map(d => <option key={d}>{d}</option>)}
      </select>}
      {(member || !workouts) && !editing && <label>Repeat weekly · including this week
        <input className="input" type="number" min="1" max="52" value={weeks || ''} onChange={e => setWeeks(+e.target.value)}/>
        <span className="small muted">1–52 weeks. Existing future assignments are kept. Edit or remove individual dates to override.</span>
      </label>}
      {!workouts && <strong style={{color:'var(--acc)'}} >Planned · {total('kcal')} kcal · {total('protein')} g protein</strong>}
      {!dashboard && !workouts && <div>Eaten · {intake.kcal} kcal · {intake.protein} g protein</div>}
      {!items.length && <p className="muted small">No meals or assignments for this date.</p>}
    </div>
    {!workouts && <MealSchedule key={JSON.stringify([date,selected])} slots={slots} occupied={occupied} save={saveSlots} disabled={busy}/>}
    {(workouts ? items.filter(i => i.kind === 'workout') : meals).map(i => {
      const mine = personal.includes(i)
      const logged = S.foodLog?.some(l => l.id === i.id)
      const assigned = assignments.includes(i)
      const scheduled = effectiveRoutine(S, date)?.assignmentId === i.id
      return <div className="card" key={i.id}>
        <div className="muted small">{i.slot || 'Workout'}{!plannedIds.has(i.id) && ' · Logged'}{assigned && !member && ' · From ' + team.coach?.name}</div>
        {i.foods ? i.foods.map((food,k) => <div key={k} className="row between"><b>{food.food}</b><span>{food.qty} {food.unit}</span></div>) : <h3>{i.name}</h3>}
        {i.kind === 'meal' ? <div>{i.kcal} kcal · {i.protein} g protein</div> : <>
          {i.exercises.map((e,k) => <div key={k}>{EXIDX[e.id]?.n || 'Unavailable'} · {e.sets} × {e.sec ? e.sec + ' sec' : e.min ? e.min + ' min' : e.reps + ' reps'} {e.weight ? e.weight + ' ' + i.unit : ''}</div>)}
          {!member && <Button disabled={scheduled || i.exercises.some(e => !EXIDX[e.id])} onClick={() => schedule(i)}>{scheduled ? 'Scheduled' : 'Add to calendar'}</Button>}
        </>}
        {!member && i.kind === 'meal' && date <= todayISO() &&
          <Button onClick={() => update(s => logMeal(s, i, !logged))}>{logged ? '✓ Eaten · Undo' : 'Mark eaten'}</Button>}
        {member && <span className="muted small">{i.done ? '✓ Completed' : 'Awaiting update'}</span>}
        {assigned && !member && date <= todayISO() &&
          <Button disabled={busy} onClick={() => request('report', { id: i.id, done: !i.done })}>
            {i.done ? 'Undo shared completion' : 'Report completion to coach'}
          </Button>}
         {((mine || member) && i.kind === 'meal' && !i.done) && <Button onClick={() => {
          edit(i)
          requestAnimationFrame(() => document.querySelector('.planner form.card')?.scrollIntoView({block:'start'}))
        }}>Edit</Button>}
        {(mine || member) && <Button disabled={busy} onClick={() => {
          if (member) { edit(null); request('remove', { id: i.id }) }
          else { update(s => { s.meals = s.meals.filter(m => m.id !== i.id); logMeal(s, i, false) }); edit(null) }
        }}>Remove</Button>}
      </div>
    })}
    {!workouts && <MealForm slots={slots} key={JSON.stringify([date, selected, editing?.id])} initial={editing} cancel={() => edit(null)}
      save={saveMeal} assigning={!!member} disabled={busy || !date} />}
    {member && workouts && <div className="card">
      <h3>Assign a workout</h3>
      <p className="muted small">Build routines in Plan using catalogue exercises. A copy of the targets will be sent to {member.name}.</p>
      <select className="input" aria-label="Routine" value={routineId} onChange={e => {setRoutine(e.target.value);setLoads({})}}>
        <option value="">Choose a routine</option>
        {S.routines.filter(r => r.ex.length).map(r => <option key={r.id} value={r.id}>{r.name} · {r.ex.length} exercises</option>)}
      </select>
      {routine?.ex.map((e,i) => e.min ? null : <label key={i}>{EXIDX[e.id]?.n} · target ({S.unit})
        <input className="input" type="number" min="0" step="any" value={loads[i] ?? e.weight ?? ''} onChange={ev => setLoads({...loads,[i]:ev.target.value})}/>
      </label>)}
      <Button variant="primary" disabled={!routine || busy || !date} onClick={() => {
        const [plan] = buildPlanBundle({ routines: [routine] }).routines
        plan.ex.forEach((e,i) => { if (i in loads) e.weight = +loads[i] })
        const existing = items.find(i => i.kind === 'workout')
        if (existing && !window.confirm('Replace this date’s workout?')) return
        request('assign', { override:existing?.id, item: { kind: 'workout', name: plan.name, date, exercises: plan.ex, unit: S.unit } })
      }}>Assign workout</Button>
      <Button onClick={() => nav('/plan')}>Manage my routine templates</Button>
    </div>}
    </>}
  </div>
}
