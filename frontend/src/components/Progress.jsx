import { useState, useEffect } from 'react'
import { useStore } from '../store/useStore.js'
import { todayISO, isoOf, uid } from '../lib/format.js'
import { EXIDX } from '../lib/exercises.js'
import { dimensions, metrics, convert, round, performance, targetText } from '../lib/progress.js'
import { send } from './Coaching.jsx'
import LineChart from './LineChart.jsx'
import { Button } from './ui.jsx'

async function compress(file) {
  const image = await createImageBitmap(file)
  const ratio = Math.min(1,480/Math.max(image.width,image.height))
  const canvas = document.createElement('canvas')
  canvas.width = image.width*ratio
  canvas.height = image.height*ratio
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
  image.close()
  return canvas.toDataURL('image/jpeg',0.65)
}

function CheckIn({S}) {
  const update = useStore(s => s.update)
  const [length,setLength] = useState('cm')
  const [status,setStatus] = useState('')
  const [busy,setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const form = e.currentTarget
    const f = Object.fromEntries(new FormData(form))
    const c = {id:uid(),date:f.date,created:Date.now(),unit:S.unit,energy:+f.energy,message:f.message.trim()}
    for (const key of ['height',...Object.keys(dimensions)]) if (f[key]) c[key] = +f[key]*(length === 'in' ? 2.54 : 1)
    if (f.weight) c.weight = +f.weight
    if (f.fat) c.fat = +f.fat
    setBusy(true)
    try {
      if (f.photo.size) c.photo = await compress(f.photo)
      if (c.photo && new Blob([JSON.stringify(S),JSON.stringify(c)]).size > 4000000) {
        setStatus('Photo storage full. Remove an older photo or save without a photo.')
        return
      }
      update(s => {
        (s.checkins ||= []).push(c)
        if (c.weight) {
          s.bodyweight = s.bodyweight.filter(w => w.d !== c.date)
          s.bodyweight.push({d:c.date,w:c.weight,t:c.created,unit:c.unit})
          s.bodyweight.sort((a,b) => a.d.localeCompare(b.d))
        }
      })
      form.reset()
      setStatus('Check-in saved')
    } catch { setStatus('Unable to save. Check storage or try a smaller photo.') }
    finally { setBusy(false) }
  }
  return <details className="card"><summary>Weekly check-in · Add measurements</summary>
    <form className="food-goals" onSubmit={submit}>
      <p className="small muted">Optional entries. Weight updates your daily log. Choose sharing categories in Settings → My coach.</p>
      <label>Date<input className="input" type="date" required name="date" max={todayISO()} defaultValue={todayISO()}/></label>
      <label>Length unit<select className="input" value={length} onChange={e => setLength(e.target.value)}><option>cm</option><option>in</option></select></label>
      <div className="check-grid">
        {Object.entries({weight:'Weight ('+S.unit+')',fat:'Body fat %',height:'Height',...dimensions}).map(([key,label]) =>
          <label key={key}>{label}<input className="input" type="number" step="any" min="0.01" max={key==='fat'?100:1500} name={key}/></label>)}
      </div>
      <label>Energy (1–5)<select className="input" name="energy" defaultValue="3">{[1,2,3,4,5].map(n => <option key={n}>{n}</option>)}</select></label>
      <textarea className="input" name="message" maxLength={1500} placeholder="How did this week go?"/>
      <label>Progress photo<input className="input" type="file" name="photo" accept="image/*"/></label>
      <Button variant="primary" disabled={busy}>Save check-in</Button>
      <span role="status">{status}</span>
    </form>
  </details>
}

function Trend({rows,unit}) {
  if (!rows.length) return null
  const points = rows.map(([d,y]) => ({d,y,t:Date.parse(d+'T12:00:00')})).sort((a,b) => a.t-b.t)
  const delta = round(points.at(-1).y-points[0].y)
  return <>
    <b>{points.at(-1).y} {unit} {points.length>1 && ' · Change '+(delta>0?'+':'')+delta}</b>
    {points.length>1 && <LineChart points={points} unit={unit}/>}
  </>
}

function Body({data,reply}) {
  const update = useStore(s => s.update)
  const [length,setLength] = useState('cm')
  const [choice,choose] = useState('')
  const unit = data.unit || 'kg'
  const rows = (data.checkins || []).map(c => ({...c,values:metrics(c,unit,length)})).sort((a,b) => b.date.localeCompare(a.date))
  const names = [...new Set(rows.flatMap(r => Object.keys(r.values)))]
  const metric = names.includes(choice) ? choice : names[0]
  return <>
    {!!data.bodyweight?.length && <div className="card"><h3>Body weight</h3>
      <Trend unit={unit} rows={data.bodyweight.map(w => [w.d,round(convert(w.w,w.unit || unit,unit))])}/>
      <details><summary>Weight history</summary>{data.bodyweight.map((w,i) => <p key={i}>{w.d} · {w.w} {w.unit || unit}</p>)}</details>
    </div>}
    {!!rows.length && <div className="card">
      <h3>Check-ins · {unit} / {length}</h3>
      <Button size="sm" onClick={() => setLength(length==='cm'?'in':'cm')}>Switch to {length==='cm'?'inches':'cm'}</Button>
      {metric && <><select aria-label="Measurement trend" className="input" value={metric} onChange={e => choose(e.target.value)}>{names.map(n => <option key={n}>{n}</option>)}</select>
        <Trend rows={rows.filter(r => metric in r.values).map(r => [r.date,r.values[metric]])} unit=""/></>}
      {rows.map(c => <details key={c.id}><summary>{c.date} · Check-in</summary>
        {Object.entries(c.values).map(([k,v]) => <div key={k} className="row between"><span>{k}</span><b>{v}</b></div>)}
        {c.energy && <p>Energy · {c.energy}/5</p>}<p>{c.message}</p>
        {c.photo && <img style={{maxWidth:'100%'}} alt="Check-in" src={c.photo}/>}
        {c.photo && !reply && <Button onClick={() => {
          if (window.confirm('Remove this progress photo from your check-in?')) update(s => {
            const entry = s.checkins.find(row => row.id === c.id)
            if (entry) delete entry.photo
          })
        }}>Remove photo</Button>}
        {data.feedback?.filter(f => f.id===c.id).map((f,i) => <p key={i}>Coach · {f.text}</p>)}
        {reply && data.sharing.checkins && <form onSubmit={async e => {
          e.preventDefault()
          const form = e.currentTarget
          if (await reply(c.id,form.elements.text.value)) form.reset()
        }}><textarea className="input" required name="text" placeholder="Feedback for this check-in" maxLength={1500}/><Button>Send feedback</Button></form>}
      </details>)}
    </div>}
  </>
}

function Sessions({data}) {
  const [selected,select] = useState('')
  const [days,range] = useState(0)
  const start = new Date()
  start.setDate(start.getDate() - days + 1)
  const workouts = [...(data.workouts || [])].sort((a,b) => b.d.localeCompare(a.d))
  const ids = [...new Set(workouts.flatMap(w => (w.entries || []).map(e => e.id)))]
  const id = ids.includes(selected) ? selected : ids[0]
  const unit = data.unit || 'kg'
  const period = workouts.filter(w => !days || w.d >= isoOf(start))
  const volume = round(period.reduce((sum,w) => sum + convert((w.entries || []).filter(e => e.id === id)
    .flatMap(e => e.sets).filter(s => s.done).reduce((v,s) => v+(s.w||0)*(s.r||0),0),w.unit || unit,unit),0))
  const series = period.flatMap(w => {
    const sets = (w.entries || []).filter(e => e.id === id).flatMap(e => e.sets.filter(s => s.done))
    return sets.length ? [[w.d,round(convert(Math.max(...sets.map(s => s.w || 0)),w.unit || unit,unit))]] : []
  })
  if (!workouts.length) return null
  return <div className="card">
    <h3>Workout history · {workouts.length}</h3>
    {ids.length>0 && <>
      <select className="input" aria-label="Exercise progression" value={id} onChange={e => select(e.target.value)}>
        {ids.map(x => <option key={x} value={x}>{EXIDX[x]?.n || x}</option>)}
      </select>
      <select aria-label="Progress period" className="input" value={days} onChange={e => range(+e.target.value)}>
        <option value="0">All time</option><option value="30">30 days</option><option value="90">90 days</option><option value="180">180 days</option><option value="365">1 year</option>
      </select>
      {!series.length && <span>No sets in this period</span>}
      {!!series.length && <><span>Starting load · {series.at(-1)[1]} {unit} · Volume {volume} {unit}</span><span>Top load · Best {Math.max(...series.map(r => r[1]))} {unit}</span><Trend rows={series} unit={unit}/></>}
    </>}
    {period.map(w => <details key={w.id}><summary>{w.d} · {w.name}</summary>
      {w.notes && <p>{w.notes}</p>}
      {w.skipped?.map((t,i) => <div key={i}>{EXIDX[t.id]?.n || t.id} · Skipped · {targetText(t,w.unit || unit)}</div>)}
      {w.entries?.map((e,i) => <div key={i} className="set-review">
        <b>{EXIDX[e.id]?.n || e.id} · {performance(e)}</b>
        {e.target && <div>Target · {targetText(e.target,w.unit || unit)}</div>}
        {e.sets.filter(s => s.done).map((s,k) => <div key={k}>Set {k+1} · {targetText({weight:s.w,reps:s.r,sec:s.sec,min:s.min,speed:s.speed},w.unit || unit)}</div>)}
      </div>)}
    </details>)}
  </div>
}

export function PersonalProgress() {
  const {S,user} = useStore()
  const [feedback,set] = useState([])
  useEffect(() => { if (user) send().then(t => set(t.feedback || [])).catch(() => {}) },[user?.id])
  return <div className="planner"><CheckIn S={S}/><Body data={{...S,bodyweight:[],feedback}}/>
    <details className="card"><summary>Workout targets and actual sets</summary><Sessions data={S}/></details></div>
}

export function MemberStats({member}) {
  const [data,set] = useState(null)
  const [error,fail] = useState('')
  async function load() {
    try { set(await send('progress',{memberId:member.id,through:todayISO()})); fail('') }
    catch(e) { set(null); fail(e.message) }
  }
  useEffect(() => { load() },[member.id])
  async function reply(id,text) {
    try { await send('feedback',{memberId:member.id,id,text}); await load(); return true }
    catch(e) { fail(e.message); return false }
  }
  const due = (data?.assignments || member.assignments).filter(a => a.date <= todayISO())
  return <div className="narrow planner">
    <div className="hdr"><h1>Stats</h1><Button size="sm" onClick={load}>Refresh</Button></div>
    {error && <p role="alert">{error}</p>}
    {data && <>
      <div className="card"><h3>{member.name} · Assignment progress</h3>
        {['meal','workout'].map(kind => {
          const list = due.filter(a => a.kind===kind)
          const count = list.filter(a => a.done || (kind==='meal' ? data.foodLog?.some(m => m.id===a.id) : data.sharing.sessions && data.workouts?.some(w => w.assignmentId===a.id && w.d===a.date))).length
          return <div key={kind}>{kind==='meal'?'Meals':'Workouts'} · {count} / {list.length} reported {list.length ? '· '+Math.round(count/list.length*100)+'%' : ''}</div>
        })}
        {data.targets && <div>Weight target · {data.targets.weight} {data.targets.unit}</div>}
        <span className="small muted">Due through today. Only shared activity is shown.</span>
      </div>
      <Body data={data} reply={reply}/>
      <Sessions data={data}/>
      {data.foodLog && <div className="card"><h3>Nutrition</h3>
        {data.targets && <div>Target · {data.targets.kcal} kcal · {data.targets.protein} g</div>}
        <Trend unit=" kcal" rows={[...new Set(data.foodLog.map(m=>m.date))].map(d => [d,data.foodLog.filter(m=>m.date===d).reduce((s,m)=>s+m.kcal,0)])}/>
        {[...new Set(data.foodLog.map(m => m.date))].sort().reverse().map(date => {
          const meals = data.foodLog.filter(m => m.date===date)
          return <details key={date}><summary>{date} · {meals.reduce((sum,m)=>sum+m.kcal,0)} kcal · {round(meals.reduce((sum,m)=>sum+m.protein,0))} g protein</summary>
            {meals.map(m => <p key={m.id}>{m.slot} · {m.name}</p>)}</details>
        })}
      </div>}
    </>}
  </div>
}
