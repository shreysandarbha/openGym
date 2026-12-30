import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { Button } from '../components/ui.jsx'
import { api } from '../lib/api.js'
import { todayISO, uid } from '../lib/format.js'
import { EXIDX } from '../lib/exercises.js'
import { effectiveRoutine } from '../lib/history.js'
import { buildPlanBundle } from '../lib/plan-share.js'

const slots = ['Breakfast', 'Lunch', 'Dinner', 'Snack']
function MealForm({ save, disabled, assigning, initial, cancel }) {
  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const { slot, name, kcal, protein } = Object.fromEntries(new FormData(form))
    if (await save({ kind: 'meal', slot, name: name.trim(), kcal: +kcal, protein: +protein })) form.reset()
  }
  return <form className="card" onSubmit={submit}>
    <h3>{initial ? 'Edit meal' : 'Plan a meal'}</h3>
    <select aria-label="Meal" name="slot" className="input" defaultValue={initial?.slot}>
      {slots.map(slot => <option key={slot}>{slot}</option>)}
    </select>
    <textarea className="input" aria-label="Foods and portions" required maxLength={300} name="name"
      defaultValue={initial?.name} placeholder="Foods and portions, e.g. oats 60 g, yogurt 150 g" />
    <div className="row">
      <label>Calories (kcal)<input className="input" type="number" min="0" max="100000" name="kcal" defaultValue={initial?.kcal} required /></label>
      <label>Protein (g)<input className="input" type="number" min="0" max="100000" step="0.1" name="protein" defaultValue={initial?.protein} required /></label>
    </div>
    <Button variant="primary" disabled={disabled}>{assigning ? 'Assign meal' : 'Save meal'}</Button>
    {initial && <Button type="button" onClick={cancel}>Cancel edit</Button>}
  </form>
}

export default function Planner() {
  const nav = useNavigate()
  const { user, S, update } = useStore()
  const coach = user?.role === 'coach'
  const [team, setTeam] = useState({})
  const [date, setDate] = useState(todayISO)
  const [selected, select] = useState('')
  const [code, setCode] = useState('')
  const [editing, edit] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [routineId, setRoutine] = useState('')
  const member = team.members?.find(m => m.id === selected)
  const assignments = member?.assignments || team.assignments || []
  const personal = member ? [] : S.meals || []
  const items = [...personal, ...assignments].filter(i => i.date === date)
  const meals = items.filter(i => i.kind === 'meal').sort((a,b) => slots.indexOf(a.slot) - slots.indexOf(b.slot))
  const dates = [...new Set([...personal, ...assignments].map(i => i.date))].sort()
  const routine = S.routines.find(r => r.id === routineId)

  async function request(action, fields = {}) {
    setBusy(true)
    setError('')
    try {
      const result = await api('/api/coaching', action ? {
        method: 'POST', body: JSON.stringify({ action, memberId: selected, ...fields })
      } : undefined)
      setTeam(result)
      if (action === 'unlink') select('')
      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally { setBusy(false) }
  }
  useEffect(() => { if (user) request() }, [user?.id])

  function saveMeal(meal) {
    if (!meal.name) { setError('Enter foods and portions'); return false }
    if (member) return request('assign', { item: { ...meal, date } })
    update(s => {
      s.meals = (s.meals || []).filter(m => m.id !== editing?.id)
      s.meals.push({ ...meal, date, id: editing?.id || uid() })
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
  const total = key => +meals.reduce((n,m) => n + m[key], 0).toFixed(1)
  return <div className="narrow planner">
    <div className="hdr"><h1>{coach ? 'Coach planner' : 'Meal planner'}</h1>
      <button className="chip" onClick={() => nav('/home')}>Home</button></div>
    {user && <div className="card">
      <div className="row between"><h3>{coach ? 'Members' : team.coach ? 'Coach · ' + team.coach.name : 'Connect to a coach'}</h3>
        <button className="chip" disabled={busy} onClick={() => request()}>Refresh</button></div>
      {coach ? <>
        <select className="input" aria-label="Planning for" disabled={busy} value={selected} onChange={e => { select(e.target.value); edit(null) }}>
          <option value="">My meals</option>
          {team.members?.map(m => <option key={m.id} value={m.id}>{m.name} · {m.id.slice(-6)}</option>)}
        </select>
        <Button disabled={busy} onClick={() => request('invite')}>{team.code ? 'Replace code' : 'Invite a member'}</Button>
        {team.code && <div>Share privately · single use · 24 hours
          <input className="input" readOnly aria-label="Coach code" value={team.code} onFocus={e => e.target.select()} /></div>}
      </> : !team.coach && <>
        <p className="muted small">Your coach can see your name and the plans they send you. Your personal logs stay private.</p>
        <input className="input" placeholder="Coach code" value={code} onChange={e => setCode(e.target.value)} />
        <Button disabled={busy || !code.trim()} onClick={() => request('join', { code })}>Connect</Button>
      </>}
      {(member || team.coach) && <Button disabled={busy} onClick={() => {
        if (window.confirm('Disconnect and remove shared assignments? Saved routines stay in Plan.')) request('unlink')
      }}>Disconnect</Button>}
    </div>}
    {error && <p role="alert" className="card">{error}</p>}
    <div className="card">
      <h3>{member ? 'Planning for ' + member.name : 'My day'}</h3>
      <input className="input" aria-label="Plan date" type="date" value={date} onChange={e => changeDate(e.target.value)} />
      {dates.length > 0 && <select className="input" aria-label="Planned dates" value="" onChange={e => changeDate(e.target.value)}>
        <option value="" disabled>Jump to a planned date ({dates.length})</option>
        {dates.map(d => <option key={d}>{d}</option>)}
      </select>}
      <strong style={{color:'var(--acc)'}}>{total('kcal')} kcal · {total('protein')} g protein</strong>
      {!items.length && <p className="muted small">No meals or assignments for this date.</p>}
    </div>
    {[...meals, ...items.filter(i => i.kind === 'workout')].map(i => {
      const mine = personal.includes(i)
      const scheduled = effectiveRoutine(S, date)?.assignmentId === i.id
      return <div className="card" key={i.id}>
        <div className="muted small">{i.slot || 'Workout'}{!mine && !member && ' · From ' + team.coach?.name}</div>
        <h3>{i.name}</h3>
        {i.kind === 'meal' ? <div>{i.kcal} kcal · {i.protein} g protein</div> : <>
          {i.exercises.map((e,k) => <div key={k}>{EXIDX[e.id]?.n || 'Unavailable'} · {e.sets} × {e.sec ? e.sec + ' sec' : e.min ? e.min + ' min' : e.reps + ' reps'} {e.weight ? e.weight + ' ' + i.unit : ''}</div>)}
          {!member && <Button disabled={scheduled || i.exercises.some(e => !EXIDX[e.id])} onClick={() => schedule(i)}>{scheduled ? 'Scheduled' : 'Add to calendar'}</Button>}
        </>}
        {mine && <Button onClick={() => edit(i)}>Edit</Button>}
        {(mine || member) && <Button disabled={busy} onClick={() => {
          if (member) request('remove', { id: i.id })
          else { update(s => { s.meals = s.meals.filter(m => m.id !== i.id) }); edit(null) }
        }}>Remove</Button>}
      </div>
    })}
    <MealForm key={JSON.stringify([date, selected, editing?.id])} initial={editing} cancel={() => edit(null)}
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
  </div>
}
