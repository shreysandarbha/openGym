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

export default function Planner({ dashboard = false }) {
  const nav = useNavigate()
  const { user, S, update } = useStore()
  const coach = dashboard
  const connected = user && (dashboard || user.role !== 'coach')
  const [params] = useSearchParams()
  const [team, setTeam] = useState({})
  const [date, setDate] = useState(params.get('date') || todayISO())
  const [selected, select] = useState('')
  const [code, setCode] = useState('')
  const [editing, edit] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [routineId, setRoutine] = useState('')
  const member = team.members?.find(m => m.id === selected)
  const assignments = member?.assignments || team.assignments || []
  const personal = member ? [] : S.meals || []
  const plannedIds = new Set([...personal, ...assignments].map(i => i.id))
  const orphaned = dashboard ? [] : (S.foodLog || []).filter(l => !plannedIds.has(l.id))
  const intake = consumed(S, date)
  const items = [...personal, ...assignments, ...orphaned].filter(i => i.date === date)
  const template = (member ? member.coachSlots : S.mealSlots) || team.coachSlots || defaultSlots
  const occupied = items.filter(i => i.kind === 'meal' && (member || personal.includes(i))).map(i => i.slot)
  const slots = [...new Set([...template, ...occupied])]
  const order = [...new Set([...slots, ...(team.coachSlots || [])])]
  const meals = orderedMeals(items, order)
  const dates = [...new Set([...personal, ...assignments, ...orphaned].map(i => i.date))].sort()
  const routine = S.routines.find(r => r.id === routineId)

  async function request(action, fields = {}) {
    setBusy(true)
    setError('')
    try {
      const result = await api('/api/coaching', action ? {
        method: 'POST', body: JSON.stringify({ action, memberId: selected, ...fields })
      } : undefined)
      setTeam(result)
      if (action === 'unlink') { select(''); edit(null) }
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
    update(s => {
      s.meals = (s.meals || []).filter(m => m.id !== editing?.id)
      const saved = { ...meal, date, id: editing?.id || uid() }
      s.meals.push(saved)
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
  function changeDate(value) { edit(null); setDate(value) }
  const total = key => +meals.filter(m => plannedIds.has(m.id)).reduce((n,m) => n + m[key], 0).toFixed(1)
  return <div className="narrow planner">
    <div className="hdr"><h1>{coach ? 'Coach dashboard' : 'Plan'}</h1>
      <button className="chip" onClick={() => nav('/home')}>Home</button></div>
    {!dashboard && <><PlanTabs meals /><Goals /></>}
    {connected && <div className="card">
      <div className="row between"><h3>{coach ? 'Members' : team.coach ? 'Coach · ' + team.coach.name : 'Connect to a coach'}</h3>
        <button className="chip" disabled={busy} onClick={() => request()}>Refresh</button></div>
      {coach ? <>
        <select className="input" aria-label="Planning for" disabled={busy} value={selected} onChange={e => { select(e.target.value); edit(null) }}>
          <option value="">Select a member</option>
          {team.members?.map(m => <option key={m.id} value={m.id}>{m.name} · {m.id.slice(-6)}</option>)}
        </select>
        <div className="muted small">{team.members?.length || 0} {team.members?.length === 1 ? 'member' : 'members'} · Reported progress</div>
        {team.members?.map(m => <button key={m.id} className="food-link" disabled={busy} onClick={() => { edit(null); select(m.id) }}>
          {m.name} · {m.assignments.filter(a => a.done).length} / {m.assignments.length} completed →
        </button>)}
        <Button disabled={busy} onClick={() => request('invite')}>{team.code ? 'Replace code' : 'Invite a member'}</Button>
        {team.code && <div>Share privately · single use · 24 hours
          <input className="input" readOnly aria-label="Coach code" value={team.code} onFocus={e => e.target.select()} /></div>}
      </> : !team.coach && <>
        <p className="muted small">Your coach can see your name and the plans they send you. Only completion updates you choose to share are visible. Personal logs stay private.</p>
        <input className="input" placeholder="Coach code" value={code} onChange={e => setCode(e.target.value)} />
        <Button disabled={busy || !code.trim()} onClick={() => request('join', { code })}>Connect</Button>
      </>}
      {(member || team.coach) && <Button disabled={busy} onClick={() => {
        if (window.confirm('Disconnect and remove shared assignments? Saved routines stay in Plan.')) request('unlink')
      }}>Disconnect</Button>}
    </div>}
    {error && <p role="alert" className="card">{error}</p>}
    {(!dashboard || member) && <>
    <div className="card">
      <h3>{member ? 'Planning for ' + member.name : 'My day'}</h3>
      <input className="input" aria-label="Plan date" type="date" value={date} onChange={e => changeDate(e.target.value)} />
      {dates.length > 0 && <select className="input" aria-label="Planned dates" value="" onChange={e => changeDate(e.target.value)}>
        <option value="" disabled>Jump to a planned date ({dates.length})</option>
        {dates.map(d => <option key={d}>{d}</option>)}
      </select>}
      <strong style={{color:'var(--acc)'}} >Planned · {total('kcal')} kcal · {total('protein')} g protein</strong>
      {!dashboard && <div>Eaten · {intake.kcal} kcal · {intake.protein} g protein</div>}
      {!items.length && <p className="muted small">No meals or assignments for this date.</p>}
    </div>
    <MealSchedule key={JSON.stringify([date,selected])} slots={slots} occupied={occupied} save={saveSlots} disabled={busy}/>
    {[...meals, ...items.filter(i => i.kind === 'workout')].map(i => {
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
    <MealForm slots={slots} key={JSON.stringify([date, selected, editing?.id])} initial={editing} cancel={() => edit(null)}
      save={saveMeal} assigning={!!member} disabled={busy || !date} />
    {member && <div className="card">
      <h3>Assign a workout</h3>
      <p className="muted small">Build routines in Plan using catalogue exercises. A copy of the targets will be sent to {member.name}.</p>
      <select className="input" aria-label="Routine" value={routineId} onChange={e => setRoutine(e.target.value)}>
        <option value="">Choose a routine</option>
        {S.routines.filter(r => r.ex.length).map(r => <option key={r.id} value={r.id}>{r.name} · {r.ex.length} exercises</option>)}
      </select>
      <Button variant="primary" disabled={!routine || busy || !date} onClick={() => {
        const [plan] = buildPlanBundle({ routines: [routine] }).routines
        request('assign', { item: { kind: 'workout', name: plan.name, date, exercises: plan.ex, unit: S.unit } })
      }}>Assign workout</Button>
      <Button onClick={() => nav('/plan')}>Open Plan</Button>
    </div>}
    </>}
  </div>
}
