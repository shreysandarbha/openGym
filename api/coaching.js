import { recurrence, occurrence, exclude } from './schedule.js';
import { permissions, sharedProgress } from './progress.js';
import { randomBytes, randomUUID } from 'node:crypto';

const validText = (v, max) => typeof v === 'string' && v.trim() && v.length <= max;
const publicProfile = ({ id, name }) => ({ id, name });
const amount = n => Number.isFinite(n) && n >= 0 && n <= 100000;

function assignment(body) {
  const { date, kind, name, slot, kcal, protein, exercises, unit } = body;
  if (!validText(name, 300) || typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)
      || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return;
  const item = { id: randomUUID(), date, kind, name: name.trim() };
  if (kind === 'rest') return item;
  if (kind === 'meal' && validText(slot,80) && amount(kcal) && amount(protein)) {
    const meal = { ...item, slot:slot.trim(), kcal, protein };
    if (body.foods !== undefined) {
      if (!Array.isArray(body.foods) || !body.foods.length || !body.foods.every(r =>
        validText(r?.food,120) && validText(r.unit,32) && Number.isFinite(r.qty) && r.qty > 0)) return;
      meal.foods = body.foods.map(r => ({ food:r.food.trim(), qty:r.qty, unit:r.unit.trim() }));
    }
    return meal;
  }
  if (kind !== 'workout' || !['kg','lb','lbs'].includes(unit) || !Array.isArray(exercises)
      || !exercises.length || exercises.length > 100) return;
  const ex = [];
  for (const e of exercises) {
    if (!e || typeof e.id !== 'string' || !/^\d+$/.test(e.id)
        || !Number.isInteger(e.sets) || e.sets < 1 || e.sets > 100) return;
    const row = { id: e.id, sets: e.sets };
    for (const key of ['weight','reps','sec','min','speed']) {
      if (e[key] == null) continue;
      if (!amount(e[key])) return;
      row[key] = e[key];
    }
    if (e.mode === 'time') row.mode = 'time';
    if (typeof e.bodyweight === 'boolean') row.bodyweight = e.bodyweight;
    if (e.side === true) row.side = true;
    ex.push(row);
  }
  return { ...item, exercises: ex, unit };
}

// Only the member owns the link. Assignments live outside device-synced state.
export function coaching(users, user, body, save, read = () => null) {
  const coach = user.role === 'coach';
  const members = coach ? users.filter(u => u.coachId === user.id && !u.disabled) : [];
  const member = members.find(u => u.id === body?.memberId);
  const action = body?.action;
  if (action === 'invite' && coach) {
    user.link = { code: randomBytes(8).toString('hex'), expires: Date.now() + 86400000 };
  } else if (action === 'join' && !coach && !user.coachId) {
    const owner = users.find(u => !u.disabled && u.role === 'coach' && u.link?.expires > Date.now()
      && u.link.code === String(body.code).trim().toLowerCase());
    if (!owner) return { error: 'Invalid or expired coach code' };
    user.coachId = owner.id;
    user.linkedAt = Date.now();
    user.linkDate = /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : new Date().toISOString().slice(0,10);
    user.sharing = {};

    delete owner.link;
  } else if (action === 'unlink' && (member || (!coach && user.coachId))) {
    const target = member || user;
    delete target.coachId;
    delete target.assignments;
    delete target.coachSlots;
    for (const k of ['sharing','linkedAt','linkDate','feedback','targets']) delete target[k];
  } else if (action === 'sharing' && !coach && user.coachId && body.coachId === user.coachId) {
    user.linkedAt ||= Date.now();
    user.sharing = permissions(body.sharing);
  } else if (action === 'progress' && member) {
    return sharedProgress(member, read(member.id), Date.now(), body.through);
  } else if (action === 'feedback' && member && member.sharing?.checkins && validText(body.text,1500)) {
    const check = sharedProgress(member, read(member.id)).checkins?.find(c => c.id === body.id);
    if (!check) return {error:'Check-in no longer shared'};
    (member.feedback ||= []).push({id:check.id,text:body.text.trim(),date:check.date});
  } else if (action === 'targets' && member) {
    const {weight,kcal,protein,unit} = body;
    if (![weight,kcal,protein].every(n => amount(n) && n > 0) || !['kg','lb'].includes(unit)) return {error:'Check target values'};
    member.targets = {weight,kcal,protein,unit};
  } else if (action === 'report' && !coach && user.coachId && typeof body.done === 'boolean') {
    const item = occurrence(user.assignments || [],body.id);
    if (!item || item.kind==='rest') return { error:'Assignment unavailable' };
    if (item.series) {
      const source = user.assignments.find(a => a.id===item.series);
      const reports = new Set(source.reports);
      if (body.done) reports.add(item.date);
      else reports.delete(item.date);
      source.reports = [...reports];
    } else item.done = body.done;
  } else if (action === 'repeatDay' && member) {
    const rows = member.assignments || [];
    if (!Array.isArray(body.ids) || !body.ids.length) return {error:'Select meals'};
    const meals = [...new Set(body.ids)].map(id => occurrence(rows,id));
    if (meals.some(m => !m || m.kind!=='meal' || m.done || m.date!==body.date)) return {error:'Refresh the meal plan'};
    let rule;
    try { rule = recurrence(body.date,body.repeat); }
    catch(e) { return {error:e.message}; }
    for (const m of meals) {
      exclude(rows,m,'future');
      rows.push({...assignment(m),rule:rule && {...rule}});
    }
  } else if (action === 'schedule' && member) {
    const list = member.assignments ||= [];
    const current = occurrence(list,body.id);
    if (body.id && (!current || current.done)) return {error:'Refresh the plan before editing this assignment'};
    const item = body.remove ? null : assignment(body.item || {});
    if (!item && !(body.remove && current)) return {error:'Check the plan and use catalogue exercises only'};
    const scope = body.scope === 'future' ? 'future' : 'once';
    if (item) {
      if (current && (current.date!==item.date || (current.kind==='meal')!==(item.kind==='meal')))
        return {error:'Choose the original assignment date'};
      if (item.date<'1970-01-01' || item.date>'9900-01-01') return {error:'Invalid start date'};
      try { item.rule = current && scope==='once' ? null : recurrence(item.date,body.repeat); }
      catch(e) { return {error:e.message}; }
      if (!item.rule && list.some(a => !a.rule && a.date===item.date && a.id!==current?.id &&
        (item.kind==='meal' ? a.kind==='meal' && a.slot===item.slot : a.kind!=='meal')))
        return {error:'Edit the existing assignment for this date'};
    }
    if (current) exclude(list,current,scope);
    if (item) list.push(item);
  } else if (action === 'slots' && member) {
    if (!Array.isArray(body.slots) || !body.slots.length || !body.slots.every(s => validText(s,80)))
      return { error: 'Enter meal names' };
    const slots = body.slots.map(s => s.trim());
    if (new Set(slots.map(s => s.toLowerCase())).size !== slots.length) return { error: 'Duplicate meals' };
    member.coachSlots = slots;
  } else if (action === 'assign' && member) {
    const item = assignment(body.item || {});
    if (!item) return { error: 'Check the date, meal details or routine. Use catalogue exercises only.' };
    const list = member.assignments ||= [];
    const previous = list.find(a => a.id === body.replace);
    if (body.replace && (!previous || previous.done || previous.kind !== 'meal' || item.kind !== 'meal'))
      return { error: 'Cannot edit this assignment. Refresh the dashboard.' };
    if (previous) list[list.indexOf(previous)] = { ...item, id:previous.id };
    else {
      const weeks = body.weeks ?? 1;
      if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) return {error:'Choose 1 to 52 weeks'};
      for (let i=0; i<weeks; i++) {
        const date = new Date(Date.parse(item.date)+i*604800000).toISOString().slice(0,10);
        const existing = list.find(a => a.date === date && a.kind === item.kind && a.slot === item.slot);
        if (!existing) list.push({...item,date,id:randomUUID()});
        else if (i === 0 && !existing.done && body.override === existing.id)
          list[list.indexOf(existing)] = {...item,date};
        else if (i === 0) return {error:'Already assigned. Edit or remove this date first.'};
      }
    }
  } else if (action === 'remove' && member) {
    member.assignments = (member.assignments || []).filter(i => i.id !== body.id);
  } else if (action !== undefined) return { error: 'Action unavailable for this account or member' };
  if (action) save();
  if (coach) return {
    code: user.link?.expires > Date.now() ? user.link.code : null,
    members: members.filter(m => m.coachId === user.id).map(m => ({
      ...publicProfile(m), sharing:permissions(m.sharing), targets:m.targets, coachSlots:m.coachSlots, assignments: m.assignments || []
    }))
  };
  const owner = users.find(u => u.id === user.coachId);
  return { sharing:permissions(user.sharing), targets:user.targets, feedback:user.feedback || [], coachSlots:user.coachSlots, coach: owner && publicProfile(owner), assignments: user.assignments || [] };
}
