import { useState } from 'react'
import { weekDates } from '../lib/coachWeek.js'
import { DAYS, fmtDate, todayISO } from '../lib/format.js'
import { shift } from '../../../api/schedule.js'

export function WeekNav({date, change, busy, strip=false}) {
  const dates = weekDates(date)
  return <>
    <div className="row between">
      <button type="button" className="iconbtn" aria-label="Previous week" disabled={busy} onClick={() => change(shift(date,-7))}>‹</button>
      <button type="button" className="week-title" disabled={busy} onClick={() => change(todayISO())}>
        {fmtDate(dates[0])} – {fmtDate(dates[6])} · {dates[6].slice(0,4)}
      </button>
      <button type="button" className="iconbtn" aria-label="Next week" disabled={busy} onClick={() => change(shift(date,7))}>›</button>
    </div>
    {strip && <div className="meal-week">{dates.map((day,i) =>
      <button type="button" key={day} aria-pressed={day===date} disabled={busy} onClick={() => change(day)}>
        {DAYS[(i+1)%7]}<b>{Number(day.slice(-2))}</b>
      </button>)}</div>}
  </>
}

export function defaults(date,current) {
  const rule = current?.rule
  return {
    mode:rule?.mode || 'weekly', scope:current && !rule ? 'once' : 'future',
    days:rule?.days || [new Date(date).getUTCDay()],
    weeks:rule?.mode==='weeks' ? 1 + Math.floor((Date.parse(rule.until)-Date.parse(date))/604800000) : 4,
    until:rule?.mode==='weeks' ? '' : rule?.until || ''
  }
}

export function Repeat({date,current,value,set}) {
  const update = change => set({...value,...change})
  return <>
    {current && <label>Apply changes
      <select className="input" value={value.scope} onChange={e => update({scope:e.target.value})}>
        <option value="once">Only this occurrence</option>
        <option value="future">This and all future occurrences</option>
      </select>
    </label>}
    {(!current || value.scope==='future') && <>
      <label>Repeat
        <select aria-label="Repeat" className="input" value={value.mode} onChange={e => update({mode:e.target.value})}>
          <option value="weekly">Every week</option>
          <option value="daily">Every day</option>
          <option value="selected">Selected weekdays</option>
          <option value="weeks">Fixed number of weeks</option>
          <option value="once">One time only</option>
        </select>
      </label>
      {value.mode==='selected' && <div className="meal-week">{[1,2,3,4,5,6,0].map(d =>
        <button type="button" key={d} aria-pressed={value.days.includes(d)}
          onClick={() => update({days:value.days.includes(d) ? value.days.filter(x=>x!==d) : [...value.days,d]})}>{DAYS[d]}</button>)}</div>}
      {value.mode==='weeks' ? <label>Weeks including this week
        <input className="input" type="number" min="1" max="52" required value={value.weeks} onChange={e => update({weeks:+e.target.value || ''})}/>
      </label> : value.mode!=='once' && <label>End date · leave blank to repeat until changed
        <input className="input" type="date" min={date} value={value.until} onChange={e => update({until:e.target.value})}/>
      </label>}
    </>}
    <span className="small muted">Starts {fmtDate(date,true)} · Dated exceptions take priority.</span>
  </>
}

export function MealRepeat({date,current,save,children}) {
  const [repeat,set] = useState(() => defaults(date,current))
  return children(meal => save(meal,repeat),<Repeat date={date} current={current} value={repeat} set={set}/>)
}
