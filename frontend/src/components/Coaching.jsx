import { useState, useEffect } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { api } from '../lib/api.js'
import { todayISO } from '../lib/format.js'
import { Button } from './ui.jsx'
import Planner from '../views/Planner.jsx'
import { MemberStats } from './Progress.jsx'

export const labels = {
  weight:'Weight, height and BMI', measurements:'Body measurements and height', fat:'Body fat',
  sessions:'Workout completion and timing', sets:'Exercises, targets, weights, sets and reps',
  notes:'Workout notes', nutrition:'Meals eaten, calories and protein',
  checkins:'Weekly feedback and energy', photos:'Progress photos',
  history:'Include records from before connecting'
}
export function send(action, fields = {}) {
  return api('/api/coaching', action ? {method:'POST',body:JSON.stringify({action,...fields})} : undefined)
}

export function Scope({children, stats=false, meals=false}) {
  const coach = useStore(s => s.user?.role === 'coach')
  const [params,setParams] = useSearchParams()
  const id = params.get('member') || ''
  const [team,setTeam] = useState(null)
  useEffect(() => {
    if (coach) send().then(setTeam).catch(() => setTeam({error:true}))
  },[coach])
  if (!coach) return children
  const member = team?.members?.find(m => m.id === id)
  return <>
    <label className="profile-select">{stats ? 'Viewing progress for' : 'Planning for'}
      <select className="input" value={id} onChange={e => setParams(e.target.value ? {member:e.target.value} : {})}>
        <option value="">Myself</option>
        {team?.members?.map(m => <option key={m.id} value={m.id}>{m.name} · {m.id.slice(-6)}</option>)}
      </select>
    </label>
    {team?.error && <div role="alert">Members unavailable. Reload to retry.</div>}
    {!id ? children : !member ? <p>{team ? 'Member unavailable' : 'Loading…'}</p>
      : stats ? <MemberStats key={id} member={member}/> : <Planner key={id} selected={id} workouts={!meals}/>}
  </>
}

export function Connections({dashboard=false}) {
  const [team,setTeam] = useState({})
  const [query,search] = useState('')
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const nav = useNavigate()
  async function run(action,fields) {
    setBusy(true)
    setError('')
    try { setTeam(await send(action,fields)) }
    catch(e) { setError(e.message) }
    finally { setBusy(false) }
  }
  useEffect(() => { run() },[])
  function disconnect(m) {
    if (window.confirm('Disconnect from '+m.name+'? Shared plans, access and coach feedback will be removed.')) run('unlink',{memberId:m.id})
  }
  return <div className="narrow planner">
    {dashboard && <div className="hdr"><h1>Coach dashboard</h1><Button size="sm" onClick={() => nav('/home')}>Home</Button></div>}
    <div className="card">
      <div className="row between"><h3>{dashboard ? 'Members · '+(team.members?.length || 0) : 'My coach'}</h3>
        <Button size="sm" disabled={busy} onClick={() => run()}>Refresh</Button></div>
      {error && <p role="alert">{error}</p>}
      {dashboard ? <>
        <Button variant="primary" disabled={busy} onClick={() => run('invite')}>{team.code ? 'Replace code' : 'Invite a member'}</Button>
        {team.code && <label>One use · expires in 24 hours<input className="input" readOnly aria-label="Coach code" value={team.code} onFocus={e => e.target.select()}/></label>}
        <input className="input" placeholder="Search members" value={query} onChange={e => search(e.target.value)}/>
        {team.members?.filter(m => m.name.toLowerCase().includes(query.toLowerCase())).map(m => <details key={m.id}>
          <summary>{m.name} · {m.id.slice(-6)}</summary>
          <p className="small">Sharing · {Object.keys(labels).filter(k => m.sharing[k]).map(k => labels[k]).join(', ') || 'Off'}</p>
          <Button disabled={busy} onClick={() => disconnect(m)}>Disconnect</Button>
        </details>)}
      </> : team.coach ? <>
        <b>{team.coach.name}</b>
        <p className="muted small">Selected categories sync automatically. Workout details and notes include the workout name and date. Turn off access at any time.</p>
        {Object.entries(labels).map(([key,label]) => <label className="row between" key={key}>{label}
          <input type="checkbox" disabled={busy} checked={!!team.sharing[key]} onChange={e => run('sharing',{coachId:team.coach.id,sharing:{...team.sharing,[key]:e.target.checked}})}/></label>)}
        <Button disabled={busy} onClick={() => disconnect(team.coach)}>Disconnect</Button>
      </> : <>
        <p className="muted small">Connect with a code. Your progress stays private until you choose what to share.</p>
        <input className="input" placeholder="Coach code" value={query} onChange={e => search(e.target.value)}/>
        <Button disabled={busy || !query.trim()} onClick={() => run('join',{code:query,date:todayISO()})}>Connect</Button>
      </>}
    </div>
  </div>
}

export function Targets({member,save,busy}) {
  const [unit,setUnit] = useState(member.targets?.unit || 'kg')
  return <details className="card"><summary>Set member targets</summary>
    <form className="food-goals" onSubmit={e => {
      e.preventDefault()
      const values = Object.fromEntries(new FormData(e.currentTarget))
      save('targets',{unit,weight:+values.weight,kcal:+values.kcal,protein:+values.protein})
    }}>
      <select aria-label="Weight unit" className="input" value={unit} onChange={e => setUnit(e.target.value)}><option>kg</option><option>lb</option></select>
      {Object.entries({weight:'Goal weight',kcal:'Daily calories',protein:'Daily protein (g)'}).map(([k,label]) =>
        <label key={k}>{label}<input className="input" name={k} type="number" required min="0.1" step="any" defaultValue={member.targets?.[k]}/></label>)}
      <Button disabled={busy}>Send targets</Button>
      {member.targets && <span>Current · {member.targets.weight} {member.targets.unit} · {member.targets.kcal} kcal · {member.targets.protein} g</span>}
    </form>
  </details>
}
