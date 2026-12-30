// Shared by the browser, reminders and progress reporting. ISO dates are civil
// dates. UTC arithmetic here never converts an instant to a user's time zone.
export const validDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)
  && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d
export const shift = (date,n) => new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10)
const weekday = date => new Date(date).getUTCDay()
const key = a => a.kind === 'meal' ? 'meal:'+a.slot : 'workout'

export function recurrence(date, options) {
  const {mode, until, weeks} = options || {}
  if (mode === 'once') return null
  if (!['daily','weekly','selected','weeks'].includes(mode)) throw Error('Invalid repeat option')
  const days = mode === 'daily' ? [0,1,2,3,4,5,6] : mode === 'selected' ? options.days : [weekday(date)]
  if (!Array.isArray(days) || !days.length || days.some(d => !Number.isInteger(d) || d<0 || d>6)) throw Error('Choose weekdays')
  if (mode === 'weeks' && (!Number.isInteger(weeks) || weeks<1 || weeks>52)) throw Error('Choose 1–52 weeks')
  const end = mode === 'weeks' ? shift(date,7*(weeks-1)) : until || null
  if (end && (!validDate(end) || end<date)) throw Error('End date must be on or after the start')
  if (!days.some(d => !end || shift(date,(d-weekday(date)+7)%7)<=end)) throw Error('No selected weekday in this range')
  return {mode,days:[...new Set(days)],until:end}
}

export function onDate(rows = [], date) {
  if (!validDate(date)) return []
  const match = new Map()
  for (const row of rows) {
    const rule = row.rule
    if (rule) {
      if (date<row.date || (rule.until && date>rule.until) || !rule.days.includes(weekday(date)) || row.skip?.includes(date)) continue
    } else if (row.date !== date) continue
    const k = key(row)
    const prev = match.get(k)
    if (prev && (!prev.rule || prev.done)) continue
    if (rule) {
      const {reports,skip,...item} = row
      match.set(k,{...item,series:row.id,id:row.id+'@'+date,date,done:!!reports?.includes(date)})
    } else match.set(k,row)
  }
  return [...match.values()]
}

export function occurrence(rows,id) {
  if (typeof id !== 'string') return
  const date = id.split('@')[1] || rows.find(a => a.id===id)?.date
  return onDate(rows,date).find(a => a.id===id)
}

// Split only the edited series. One-off exceptions remain independent.
export function exclude(rows, current, scope) {
  const source = rows.find(a => a.id===(current.series || current.id))
  if (!source) return
  if (!source.rule || (scope==='future' && source.date===current.date)) {
    rows.splice(rows.indexOf(source),1)
  } else if (scope==='future') {
    source.rule.until = shift(current.date,-1)
  } else (source.skip ||= []).push(current.date)
}

export function dueAssignments(rows=[], through) {
  const result = []
  const dates = new Set()
  for (const a of rows) {
    if (!a.rule) { if (a.date<=through) dates.add(a.date); continue }
    const end = a.rule.until && a.rule.until<through ? a.rule.until : through
    for (let date=a.date;date<=end;date=shift(date,1)) dates.add(date)
  }
  for (const date of dates) for (const a of onDate(rows,date)) {
    if (a.kind !== 'rest') result.push({id:a.id,date,kind:a.kind,done:a.done})
  }
  return result
}
