import { randomBytes, randomUUID } from 'node:crypto';

const validText = (v, max) => typeof v === 'string' && v.trim() && v.length <= max;
const publicProfile = ({ id, name }) => ({ id, name });
const amount = n => Number.isFinite(n) && n >= 0 && n <= 100000;

function assignment(body) {
  const { date, kind, name, slot, kcal, protein, exercises, unit } = body;
  if (!validText(name, 300) || typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)
      || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return;
  const item = { id: randomUUID(), date, kind, name: name.trim() };
  if (kind === 'meal' && ['Breakfast','Lunch','Dinner','Snack'].includes(slot)
      && amount(kcal) && amount(protein)) return { ...item, slot, kcal, protein };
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
export function coaching(users, user, body, save) {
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
    delete owner.link;
  } else if (action === 'unlink' && (member || (!coach && user.coachId))) {
    const target = member || user;
    delete target.coachId;
    delete target.assignments;
  } else if (action === 'assign' && member) {
    const item = assignment(body.item || {});
    if (!item) return { error: 'Check the date, meal details or routine. Use catalogue exercises only.' };
    (member.assignments ||= []).push(item);
  } else if (action === 'remove' && member) {
    member.assignments = (member.assignments || []).filter(i => i.id !== body.id);
  } else if (action !== undefined) return { error: 'Action unavailable for this account or member' };
  if (action) save();
  if (coach) return {
    code: user.link?.expires > Date.now() ? user.link.code : null,
    members: members.filter(m => m.coachId === user.id).map(m => ({
      ...publicProfile(m), assignments: m.assignments || []
    }))
  };
  const owner = users.find(u => u.id === user.coachId);
  return { coach: owner && publicProfile(owner), assignments: user.assignments || [] };
}
