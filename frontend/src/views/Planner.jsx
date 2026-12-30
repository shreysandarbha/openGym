import { useTeam, receivePlan } from '../store/coachPlan.js'
import { WeekNav, MealRepeat, defaults, Repeat } from '../components/Repeat.jsx'
import { onDate, exclude, recurrence, validDate } from '../../../api/schedule.js'
import { Targets } from '../components/Coaching.jsx'
import { useEffect, useState } from 'react'
import { Goals, PlanTabs } from '../components/Nutrition.jsx'
import { consumed, logMeal, defaultSlots, orderedMeals } from '../lib/nutrition.js'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { Button } from '../components/ui.jsx'
import { api } from '../lib/api.js'
import { todayISO, uid } from '../lib/format.js'
import CoachWeek from '../components/CoachWeek.jsx'

import { MealForm, MealSchedule } from '../components/MealEditor.jsx'

export default function Planner({ selected = "", workouts = false }) {
  const nav = useNavigate()
  const { user, S, update } = useStore()
  const dashboard = !!selected
  const connected = user && (dashboard || user.role !== 'coach')
  const [params] = useSearchParams()
  const [response, setTeam] = useState({})
  const shared = useTeam()
  const team = dashboard ? response : shared || response
  const [date, setDate] = useState(validDate(params.get('date')) ? params.get('date') : todayISO())
  const [batch,setBatch] = useState(null)

  const [editing, edit] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const member = team.members?.find(m => m.id === selected)
  const assignments = onDate(member?.assignments || team.assignments,date)
  const personal = member ? [] : onDate(S.meals,date)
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


  async function request(action, fields = {}) {
    setBusy(true)
    setError('')
    try {
      const result = await api('/api/coaching', action ? {
        method: 'POST', body: JSON.stringify({ action, memberId: selected, ...fields })
      } : undefined)
      if (dashboard) setTeam(result)
      else receivePlan(user.id,result)

      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally { setBusy(false) }
  }
  useEffect(() => { if (dashboard) request() }, [user?.id])

  function saveSlots(names) {
    if (member) return request('slots', { slots:names })
    update(s => { s.mealSlots = names })
    return true
  }
  async function apply(meal,repeat,current=editing) {
    const item = meal && {...meal,date}
    if (meal && editable.some(m=>m.slot===meal.slot && m.id!==current?.id)) {
      setError('This meal is already planned. Edit the existing meal or choose another slot.')
      return false
    }
    if (member) return request('schedule',{item,id:current?.id,scope:repeat.scope,repeat,remove:!meal})
    try {
      const rule = !meal || (current && repeat.scope==='once') ? null : recurrence(date,repeat)
      update(s => {
        const rows = s.meals ||= []
        if (current) exclude(rows,current,repeat.scope)
        if (item) {
          const saved = {...item,id:uid(),rule}
          rows.push(saved)
          if (current && s.foodLog?.some(l=>l.id===current.id)) {
            const replacement = onDate(rows,date).find(m => m.id===saved.id || m.series===saved.id)
            if (replacement) {
              logMeal(s,current,false)
              logMeal(s,replacement,true)
            }
          }
        }
      })
      setError('')
      return true
    } catch (e) { setError(e.message); return false }
  }
  async function saveMeal(meal,repeat) {
    const ok = await apply(meal,repeat)
    if (ok) edit(null)
    return ok
  }
  function changeDate(value) { edit(null); setBatch(null); setDate(value) }
  const editable = member ? meals.filter(m=>!m.done) : personal
  async function repeatDay() {
    if (!window.confirm('Apply the selected repeat settings to these meals from '+date+' onward?')) return
    if (member) {
      if (!await request('repeatDay',{date,ids:editable.map(m=>m.id),repeat:batch})) return
    } else {
      for (const m of editable) if (!await apply(m,batch,m)) return
    }
    setBatch(null)
  }
  const total = key => +meals.filter(m => plannedIds.has(m.id)).reduce((n,m) => n + m[key], 0).toFixed(1)
  if (embedded && team.offline && !team.coach) return <p role="status">Coach schedule unavailable. Showing personal routines.</p>
  if (embedded) return team.coach ? <div className="narrow planner">
    {error && <p role="alert">{error}</p>}
    {team.offline && <p role="status">Offline · Last loaded schedule</p>}
    <CoachWeek viewing member={{...team.coach,assignments:team.assignments}} request={request} busy={busy}/>
  </div> : null
  return <div className="narrow planner">

    <div className="hdr"><h1>Plan</h1>
      {connected && <Button size="sm" onClick={() => request()}>Refresh</Button>}</div>
    <PlanTabs meals={!workouts}/>
    {!dashboard && !workouts && <Goals />}
    {!embedded && team.targets && <div className="card"><b>Coach targets</b>
      {team.targets.weight} {team.targets.unit} · {team.targets.kcal} kcal · {team.targets.protein} g protein
      <Button onClick={() => update(s => {
        const {weight,unit,kcal,protein} = team.targets
        s.foodGoals = {kcal,protein}
        s.targetW = unit === s.unit ? weight : +(weight * (s.unit === 'kg' ? 1/2.20462 : 2.20462)).toFixed(1)
      })}>Use these targets</Button></div>}
    {connected && !dashboard && !embedded && <Button onClick={() => nav('/settings')}>{team.coach ? 'Sharing with '+team.coach.name : 'Connect to a coach'} · Settings</Button>}
    {team.offline && <p role="status">Offline · Coach updates unavailable</p>}
    {error && <p role="alert" className="card">{error}</p>}
    {member && workouts && <CoachWeek member={member} request={request} busy={busy}/>}
    {!workouts && (!dashboard || member) && <>
    <div className="card">
      <h3>{member ? 'Planning for ' + member.name : 'My day'}</h3>
      <WeekNav date={date} change={changeDate} busy={busy} strip/>
      <button className="food-link" onClick={() => changeDate(todayISO())}>Today</button>
      {!workouts && <strong style={{color:'var(--acc)'}} >Planned · {total('kcal')} kcal · {total('protein')} g protein</strong>}
      {!dashboard && !workouts && <div>Eaten · {intake.kcal} kcal · {intake.protein} g protein</div>}
      {!items.length && <p className="muted small">No meals or assignments for this date.</p>}
    </div>
    {!workouts && <MealSchedule key={JSON.stringify([date,selected])} slots={slots} occupied={occupied} save={saveSlots} disabled={busy}/>}
    {editable.length>0 && <div className="card">
      <Button onClick={() => setBatch(batch ? null : {...defaults(date),mode:'daily'})}>{batch ? 'Cancel' : 'Repeat this day’s meals'}</Button>
      {batch && <>
        <Repeat date={date} value={batch} set={setBatch}/>
        <Button variant="primary" disabled={busy} onClick={repeatDay}>Apply to {editable.length} meals</Button>
      </>}
    </div>}
    {meals.map(i => {
      const mine = personal.includes(i)
      const logged = S.foodLog?.some(l => l.id === i.id)
      const assigned = assignments.includes(i)

      return <div className="card" key={i.id}>
        <div className="muted small">{i.slot || 'Workout'}{!plannedIds.has(i.id) && ' · Logged'}{assigned && !member && ' · From ' + team.coach?.name}</div>
        {i.foods ? i.foods.map((food,k) => <div key={k} className="row between"><b>{food.food}</b><span>{food.qty} {food.unit}</span></div>) : <h3>{i.name}</h3>}
        <div>{i.kcal} kcal · {i.protein} g protein</div>
        {i.rule && <span className="small muted">{i.rule.mode==='daily' ? 'Daily' : 'Weekly'} · {i.rule.until ? 'through '+i.rule.until : 'until changed'}</span>}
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
        {(mine || member) && !i.done && <>
          <Button disabled={busy} onClick={async () => { if (await apply(null,{scope:'once'},i)) edit(null) }}>Remove this occurrence</Button>
          {i.rule && <Button disabled={busy} onClick={async () => {
            if (window.confirm('End this meal series from '+date+'?') && await apply(null,{scope:'future'},i)) edit(null)
          }}>End from this date</Button>}
        </>}
      </div>
    })}
    <MealRepeat key={JSON.stringify([date, selected, editing?.id])} date={date} current={editing} save={saveMeal}>
      {(save,controls) => <MealForm slots={slots} initial={editing} cancel={() => edit(null)}
        save={save} assigning={!!member} disabled={busy || !date}>{controls}</MealForm>}
    </MealRepeat>
    </>}
    {member && <Targets member={member} save={request} busy={busy}/>}
  </div>
}
