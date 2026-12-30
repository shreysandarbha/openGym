import test from 'node:test';
import assert from 'node:assert/strict';
import { coaching } from './coaching.js';

function setup() {
  const users = ['a','b','c','d'].map((id,i) => ({ id, name: id, role: i < 2 ? 'coach' : 'member' }));
  delete users[3].role; // existing profile
  const run = (id, action, fields) => coaching(users, users.find(u => u.id === id), { action, ...fields }, () => {});
  const join = id => run(id, 'join', { code: run('a','invite').code });
  return { users, run, join };
}
const item = { kind: 'meal', slot: 'Lunch', name: 'Rice', kcal: 200, protein: 4, date: '2026-09-01' };

test('codes expire and can only be redeemed by one member', () => {
  const { users, run } = setup();
  const { code } = run('a','invite');
  assert.ok(run('b','join',{ code }).error);
  assert.equal(run('c','join',{ code }).coach.id,'a');
  assert.ok(run('d','join',{ code }).error);
  const next = run('a','invite');
  users[0].link.expires = 1;
  assert.ok(run('d','join',next).error);
});

test('multiple members including legacy profiles receive only their own assignments', () => {
  const { run, join } = setup();
  join('c'); join('d');
  assert.equal(run('a').members.length,2);
  for (const actor of ['b','c','d']) assert.ok(run(actor,'assign',{ memberId:'c', item }).error);
  run('a','assign',{ memberId:'c', item });
  assert.equal(run('c').assignments[0].name,'Rice');
  assert.deepEqual(run('d').assignments,[]);
  assert.deepEqual(run('b').members,[]);
});

test('workout assignment, removal and revocation from either side', () => {
  const { run, join } = setup();
  join('c'); join('d');
  const workout = { kind:'workout', unit:'kg', name:'Core', date:item.date, exercises:[{id:'0001',sets:3,reps:10}] };
  run('a','assign',{ memberId:'c', item:workout });
  const [saved] = run('c').assignments;
  assert.deepEqual(saved.exercises,workout.exercises);
  run('a','remove',{memberId:'c',id:saved.id});
  assert.deepEqual(run('c').assignments,[]);
  run('a','assign',{memberId:'c',item});
  run('c','unlink');
  assert.deepEqual(run('c').assignments,[]);
  assert.ok(run('a','assign',{memberId:'c',item}).error);
  run('a','unlink',{memberId:'d'});
  assert.deepEqual(run('a').members,[]);
});

test('rejects malformed plans', () => {
  const { run, join } = setup();
  join('c');
  for (const changes of [{kcal:-1},{date:'2026-02-30'},{kind:'workout',exercises:[]},{name:' '}]) {
    assert.ok(run('a','assign',{memberId:'c',item:{...item,...changes}}).error);
  }
  assert.deepEqual(run('c').assignments,[]);
});
