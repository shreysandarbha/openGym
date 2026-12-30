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
  const [weeks, repeat] = useState(1)
  const routine = routines.find(r => r.id === choice)
  const plan = choice === 'current' ? current : routine && {
    name: routine.name, unit, exercises: buildPlanBundle({ routines: [routine] }).routines[0].ex
  }
  async function submit(event) {
    event.preventDefault()
    if (busy || current?.done) return
    if (choice === 'rest') {
      if (current) await save('remove', { id: current.id })
      return
    }
    if (!plan) return
    const exercises = plan.exercises.map((e,i) => i in loads ? { ...e, weight: Number(loads[i]) } : e)
    await save('assign', {
      weeks: Number(weeks), override: current?.id,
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
        {current && <option value="rest">Rest day · remove this workout</option>}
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
    {choice !== 'rest' && <>
      <label>Repeat weekly · including this week
        <input className="input" required type="number" min="1" max="52" value={weeks} onChange={e => repeat(e.target.value)}/>
      </label>
      <span className="small muted">Existing workouts in later weeks are kept.</span>
    </>}
    <Button variant="primary" disabled={busy || !choice}>
      {choice === 'rest' ? 'Set rest day' : current ? 'Update workout' : 'Assign workout'} · {member.name}
    </Button>
  </form>
}

export default function CoachWeek({ member, request, busy }) {
  const nav = useNavigate()
  const [anchor, setAnchor] = useState(todayISO)
  const [open, setOpen] = useState(null)
  const dates = weekDates(anchor)
  const workouts = member.assignments.filter(a => a.kind === 'workout')
  function jump(day) {
    if (day) { setAnchor(day); setOpen(null) }
  }
  return <section className="coach-week">
    <div className="row between">
      <button className="iconbtn" aria-label="Previous week" disabled={busy} onClick={() => jump(weekDates(anchor,-1)[0])}><Icon name="chevronLeft"/></button>
      <strong>{fmtDate(dates[0])} – {fmtDate(dates[6])} · {dates[6].slice(0,4)}</strong>
      <button className="iconbtn" aria-label="Next week" disabled={busy} onClick={() => jump(weekDates(anchor,1)[0])}><Icon name="chevronRight"/></button>
    </div>
    <div className="row between">
      <h4 className="sec">Week schedule</h4>
      <Button size="sm" onClick={() => jump(todayISO())} disabled={busy}>This week</Button>
    </div>
    <div className="list">
      {dates.map((date,i) => {
        const current = workouts.find(a => a.date === date)
        const expanded = open === date
        return <div key={date}>
          <button className="item" aria-expanded={expanded} disabled={busy} onClick={() => setOpen(expanded ? null : date)}>
            <span className="grow"><span className="tt">{t(DAYN[(i+1)%7])}</span><span className="ss">{fmtDate(date)}</span></span>
            <span className={current ? 'tag acc' : 'tag'}>{current?.name || t('Rest')}</span>
            <Icon name="chevronRight" className="chev"/>
          </button>
          {expanded && <DayEditor key={current?.id || date} member={member} date={date} current={current} busy={busy}
            save={async (action,fields) => { if (await request(action,fields)) setOpen(null) }}/>}
        </div>
      })}
    </div>
    <div className="row">
      <input type="date" className="input" aria-label="Jump to week" disabled={busy} value={anchor} onChange={e => jump(e.target.value)}/>
      <Button size="sm" onClick={() => nav('/plan')}>Manage my routines</Button>
    </div>
    <p className="small muted">Use your routines as templates. Only {member.name} receives these assignments.</p>
  </section>
}
