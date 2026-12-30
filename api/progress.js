const fields = ['weight','measurements','fat','sessions','sets','notes','nutrition','checkins','photos','history']
export const permissions = input => Object.fromEntries(fields.map(k => [k,input?.[k] === true]))
const pick = (record, keys) => Object.fromEntries(keys.filter(k => ['number','string','boolean'].includes(typeof record?.[k])).map(k => [k,record[k]]))
const dimensions = ['neck','shoulders','chest','waist','abdomen','hips','bicepsL','bicepsR','forearmL','forearmR','thighL','thighR','calfL','calfR']
const prescription = ['id','sets','reps','weight','min','speed','sec','mode','bodyweight','side']

// Build a fresh, category-specific response on each read. Never expose raw profile state.
export function sharedProgress(member, state, now = Date.now()) {
  const p = permissions(member.sharing)
  const data = { assignments:(member.assignments || []).map(a => pick(a,['id','kind','date','done'])), sharing:p, feedback:member.feedback || [], targets:member.targets }
  const since = member.linkedAt || now
  const visible = (rows,time,date) => (Array.isArray(rows) ? rows : []).filter(row => row && (p.history ||
    (row[time] >= since && row[date] >= (member.linkDate || new Date(since).toISOString().slice(0,10)))))
  const s = state || {}
  if (p.weight || p.sets) data.unit = s.unit === 'lb' ? 'lb' : 'kg'
  if (p.weight) data.bodyweight = visible(s.bodyweight,'t','d').map(w => pick(w,['d','w','unit']))
  if (p.sessions || p.sets || p.notes) {
    data.workouts = visible(s.workouts,'start','d').map(w => ({
      ...pick(w,['d','name','id',...(p.sessions ? ['assignmentId','start','end'] : []),...(p.notes ? ['notes'] : [])]),
      ...(p.sets ? {unit:w.unit || data.unit, skipped:(w.skipped || []).map(t => pick(t,prescription)), entries:(w.entries || []).map(e => ({
        id:e.id, target:pick(e.target,prescription),
        sets:(e.sets || []).filter(x => x.done).map(x => pick(x,['r','w','min','speed','sec','done']))
      }))} : {})
    }))
  }
  if (p.nutrition) data.foodLog = visible(s.foodLog,'loggedAt','date').map(m => pick(m,['id','date','slot','name','kcal','protein']))
  if (p.checkins || p.photos || p.weight || p.fat || p.measurements) {
    data.checkins = visible(s.checkins,'created','date').map(c => ({
      ...pick(c,['id','date',...(p.weight ? ['weight','unit','height'] : []),...(p.fat ? ['fat'] : []),
        ...(p.measurements ? [...dimensions,'height'] : []),...(p.checkins ? ['energy','message'] : [])]),
      ...(p.photos && typeof c.photo === 'string' && c.photo.startsWith('data:image/jpeg;base64,') ? {photo:c.photo} : {})
    })).filter(c => Object.keys(c).length > 2)
  }
  return data
}
