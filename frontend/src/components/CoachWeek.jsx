import { defaults, Repeat, WeekNav } from './Repeat.jsx'
import { onDate,validDate } from '../../../api/schedule.js'
import { effectiveRoutine } from '../lib/history.js'
import { useSearchParams } from 'react-router-dom'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { DAYN, fmtDate, todayISO } from '../lib/format.js'
import { weekDates } from '../lib/coachWeek.js'
import { t } from '../lib/i18n.js'
import { buildPlanBundle } from '../lib/plan-share.js'
import { EXIDX } from '../lib/exercises.js'
import { targetText } from '../lib/progress.js'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'

function DayEditor({ member, date, current, save, busy }) {
  const { routines, unit } = useStore(s => s.S)
  const [choice, choose] = useState(current ? 'current' : '')
  const [loads, setLoads] = useState({})
  const [repeat,setRepeat] = useState(() => defaults(date,current))
  const routine = routines.find(r => r.id === choice)
  const plan = choice === 'current' && current?.kind==='workout' ? current : routine && {
    name: routine.name, unit, exercises: buildPlanBundle({ routines: [routine] }).routines[0].ex
  }
  async function submit(event) {
    event.preventDefault()
    if (busy || current?.done) return
    if (choice === 'rest' || (choice==='current' && current?.kind==='rest')) {
      await save('schedule', {id:current?.id,scope:repeat.scope,repeat,item:{kind:'rest',date,name:'Rest day'}})
      return
    }
    if (!plan) return
    const exercises = plan.exercises.map((e,i) => i in loads ? { ...e, weight: Number(loads[i]) } : e)
    await save('schedule', {
      repeat,scope:repeat.scope,id:current?.id,
      item: { kind:'workout', date, name:plan.name, unit:plan.unit, exercises }
    })
  }
  if (current?.done) return <div className="day-editor">Completed · {current.name}
    {current.exercises.map((e,i) => <div key={i}>{EXIDX[e.id]?.n} · {targetText(e,current.unit)}</div>)}
  </div>
  return <form className="day-editor" onSubmit={submit}>
    <label>Routine
      <select aria-label="Routine" className="input" value={choice} onChange={e => { choose(e.target.value); setLoads({}) }}>
        <option value="" disabled>Choose a routine</option>
        {current && <option value="current">{current.name} · assigned</option>}
        <option value="rest">Coach rest day</option>
        {routines.filter(r => r.ex.length).map(r => <option key={r.id} value={r.id}>{r.name} · {r.ex.length} exercises</option>)}
      </select>
    </label>
    {plan?.exercises.map((e,i) => <div key={i}>
      <div>{EXIDX[e.id]?.n || 'Unavailable'} · {targetText({...e,weight:0},plan.unit)}</div>
      {!e.min && <label>Target weight ({plan.unit})
        <input type="number" min="0" step="any" className="input" placeholder="Optional"
          value={loads[i] ?? e.weight ?? ''} onChange={ev => setLoads({...loads,[i]:ev.target.value})}/>
      </label>}
    </div>)}
    <Repeat date={date} current={current} value={repeat} set={setRepeat}/>
    {current && <Button type="button" disabled={busy} onClick={() => save('schedule',{remove:true,id:current.id,scope:repeat.scope})}>
      {repeat.scope==='once' ? 'Remove this occurrence' : 'End assignment from this date'}
    </Button>}
    <Button variant="primary" disabled={busy || !choice}>
      {choice === 'rest' ? 'Set rest day' : current ? 'Update workout' : 'Assign workout'} · {member.name}
    </Button>
  </form>
}

export default function CoachWeek({ member, request, busy, viewing=false }) {
  const [params] = useSearchParams()
  const state = useStore(s => s.S)
  const nav = useNavigate()
  const [anchor, setAnchor] = useState(() => validDate(params.get('date')) ? params.get('date') : todayISO())
  const [open, setOpen] = useState(null)
  const dates = weekDates(anchor)
  const workouts = member.assignments.filter(a => a.kind !== 'meal')
  function jump(day) {
    if (day) { setAnchor(day); setOpen(null) }
  }
  return <section className="coach-week">
    <WeekNav date={anchor} change={jump} busy={busy}/>
    <div className="row between">
      <h4 className="sec">{viewing ? 'Coach · '+member.name : 'Week schedule'}</h4>
      <Button size="sm" onClick={() => jump(todayISO())} disabled={busy}>This week</Button>
    </div>
    <div className="list">
      {dates.map((date,i) => {
        const current = onDate(workouts,date)[0]
        const fallback = viewing && !current ? effectiveRoutine(state,date) : null
        const expanded = open === date
        return <div key={date}>
          <button className="item" aria-expanded={expanded} disabled={busy} onClick={() => setOpen(expanded ? null : date)}>
            <span className="grow"><span className="tt">{t(DAYN[(i+1)%7])}</span><span className="ss">{fmtDate(date)}</span></span>
            <span className={current?.kind==='workout' ? 'tag acc' : 'tag'}>{current?.name || fallback?.name || (viewing ? t('Rest') : 'Unassigned')}</span>
            <Icon name="chevronRight" className="chev"/>
          </button>
          {expanded && viewing && <div className="day-editor">
            <b>{current ? current.rule ? 'Recurring assignment' : 'One-time assignment' : 'Personal plan'}</b>
            {(current?.exercises || fallback?.ex)?.map((e,k) => <div key={k}>{EXIDX[e.id]?.n} · {targetText(e,current?.unit || state.unit)}</div>)}
            {current?.kind==='workout' && date<=todayISO() && <Button disabled={busy} onClick={() => request('report',{id:current.id,done:!current.done})}>
              {current.done ? 'Undo shared completion' : 'Report completion to coach'}
            </Button>}
          </div>}
          {expanded && !viewing && <DayEditor key={current?.id || date} member={member} date={date} current={current} busy={busy}
            save={async (action,fields) => { if (await request(action,fields)) setOpen(null) }}/>}
        </div>
      })}
    </div>
    {!viewing && <><div className="row">
      <input type="date" className="input" aria-label="Jump to week" disabled={busy} value={anchor} onChange={e => jump(e.target.value)}/>
      <Button size="sm" onClick={() => nav('/plan')}>Manage my routines</Button>
    </div>
    <p className="small muted">Use your routines as templates. Only {member.name} receives these assignments.</p></>}
  </section>
}
