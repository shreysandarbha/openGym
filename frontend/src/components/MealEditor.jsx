import { useState } from 'react'
import { Button } from './ui.jsx'

const training = ['Pre-workout', 'Post-workout', 'Breakfast', 'Lunch', 'Evening', 'Dinner']

export function MealSchedule({ slots, save, disabled, occupied }) {
  const [draft, setDraft] = useState(null)
  const names = draft?.map(s => s.trim())
  const valid = names && names.every(Boolean) && new Set(names.map(s => s.toLowerCase())).size === names.length
  const missing = names && occupied.some(s => !names.includes(s))
  function resize(n) {
    if (n < 1) return
    setDraft(Array.from({length:n}, (_,i) => draft[i] ?? 'Meal ' + (i+1)))
  }
  return <div className="card">
    <div className="row between"><h3>{slots.length} {slots.length === 1 ? 'meal' : 'meals'} per day</h3>
      <Button size="sm" onClick={() => setDraft(draft ? null : slots)}>{draft ? 'Cancel' : 'Customize'}</Button></div>
    {!draft ? <div className="muted small">{slots.join(' · ')}</div> : <>
      <div className="row between"><Button size="sm" aria-label="Fewer meals" disabled={draft.length === 1} onClick={() => resize(draft.length-1)}>−</Button>
        <b>{draft.length} meals</b><Button size="sm" aria-label="More meals" onClick={() => resize(draft.length+1)}>+</Button></div>
      <Button onClick={() => setDraft(training)}>Use workout day preset</Button>
      {draft.map((name,i) => <div className="row" key={i}>
        <span>{i+1}</span>
        <input className="input" aria-label={'Meal name '+(i+1)} maxLength={80} required value={name}
          onChange={e => setDraft(draft.map((s,k) => k === i ? e.target.value : s))}/>
        <button aria-label={'Remove meal '+(i+1)} className="chip" disabled={draft.length===1} onClick={() => setDraft(draft.filter((_,k) => k !== i))}>×</button>
      </div>)}
      <Button onClick={() => resize(draft.length+1)}>+ Add meal</Button>
      {!valid && <p>Give every meal a unique name.</p>}
      {missing && <p>Keep names with saved meals, or move their food before removing them.</p>}
      <Button variant="primary" disabled={disabled || !valid || missing} onClick={async () => {
        if (await save(names)) setDraft(null)
      }}>Save daily schedule</Button>
    </>}
  </div>
}

const empty = () => ({food:'', qty:'', unit:'g'})
export function MealForm({ children, slots, save, disabled, assigning, initial, cancel }) {
  const [rows, setRows] = useState(initial?.foods || [empty()])
  function change(i,field,value) {
    setRows(rows.map((r,k) => k === i ? {...r,[field]:value} : r))
  }
  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const { slot, kcal, protein } = Object.fromEntries(new FormData(form))
    const foods = rows.map(r => ({food:r.food.trim(), qty:+r.qty, unit:r.unit.trim()}))
    const name = foods.map(r => r.food).join(', ').slice(0,300)
    if (await save({ kind:'meal', slot, name, foods, kcal:+kcal, protein:+protein })) {
      form.reset()
      setRows([empty()])
    }
  }
  return <form className="card" onSubmit={submit}>
    <h3>{initial ? 'Edit meal' : 'Plan a meal'}</h3>
    <select aria-label="Meal" name="slot" className="input" defaultValue={initial?.slot}>
      {slots.map(slot => <option key={slot}>{slot}</option>)}
    </select>
    {initial && !initial.foods && <p>Previous entry: {initial.name}. Enter the foods and quantities below.</p>}
    <datalist id="units">{['g','kg','ml','L','piece','scoop','cup','tbsp','tsp','serving'].map(u => <option key={u} value={u}/>)}</datalist>
    {rows.map((r,i) => <div key={i} className="food-row">
      <div className="row between"><b>Item {i+1}</b>
        {rows.length>1 && <button type="button" className="food-link" onClick={() => setRows(rows.filter((_,k) => k!==i))}>Remove item</button>}</div>
      <input className="input" aria-label={'Food '+(i+1)} required pattern=".*\S.*" maxLength={120} placeholder="Food name" value={r.food} onChange={e => change(i,'food',e.target.value)}/>
      <div className="row">
        <label>Quantity<input type="number" className="input" required min="0.000001" step="any" placeholder="100" value={r.qty} onChange={e => change(i,'qty',e.target.value)}/></label>
        <label>Unit<input list="units" className="input" required pattern=".*\S.*" maxLength={32} value={r.unit} onChange={e => change(i,'unit',e.target.value)}/></label>
      </div>
    </div>)}
    <Button type="button" onClick={() => setRows([...rows,empty()])}>+ Add food</Button>
    <b>Meal totals</b>
    <div className="row">
      <label>Calories (kcal)<input className="input" type="number" min="0" max="100000" name="kcal" defaultValue={initial?.kcal} required /></label>
      <label>Protein (g)<input className="input" type="number" min="0" max="100000" step="0.1" name="protein" defaultValue={initial?.protein} required /></label>
    </div>
    {children}
    <Button variant="primary" disabled={disabled}>{assigning ? 'Assign meal' : 'Save meal'}</Button>
    {initial && <Button type="button" onClick={cancel}>Cancel edit</Button>}
  </form>
}
