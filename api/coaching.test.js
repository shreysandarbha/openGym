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

test('only the assigned member can share and retract completion', () => {
  const { run, join } = setup();
  join('c'); join('d');
  run('a','assign',{ memberId:'c', item:{...item, done:true} });
  const [task] = run('c').assignments;
  assert.ok(!task.done);
  const report = { id:task.id, done:true };
  for (const actor of ['a','b','d']) assert.ok(run(actor,'report',report).error);
  run('c','report',report);
  assert.equal(run('a').members[0].assignments[0].done,true);
  run('c','report',{...report, done:false});
  assert.equal(run('a').members[0].assignments[0].done,false);
});

test('a coach can plan more than six meals and store multiple portions per member', () => {
  const {run,join} = setup();
  join('c'); join('d');
  const slots = Array.from({length:9},(_,i) => 'Meal '+(i+1));
  const foods = [{food:'Rice',qty:100,unit:'g'},{food:'Paneer',qty:200,unit:'g'},{food:'Beans',qty:50,unit:'g'}];
  const plan = { ...item, slot:slots[8], foods };
  assert.ok(run('b','slots',{memberId:'c',slots}).error);
  run('a','slots',{memberId:'c',slots});
  assert.deepEqual(run('c').coachSlots,slots);
  assert.equal(run('d').coachSlots,undefined);
  run('a','assign',{memberId:'c', item:plan});
  const [meal] = run('c').assignments;
  assert.deepEqual(meal.foods,foods);
  for (const invalid of [[],[{food:'Eggs',qty:0,unit:'piece'}],[null]]) {
    assert.ok(run('a','assign',{memberId:'c',item:{...plan,foods:invalid}}).error);
  }
  run('a','assign',{memberId:'c',replace:meal.id,item:{...plan,foods:foods.slice(1)}});
  assert.equal(run('c').assignments.length,1);
  assert.equal(run('c').assignments[0].foods.length,2);
  run('c','unlink');
  assert.equal(run('c').coachSlots,undefined);
});

test('sharing is scoped, opt-in, revocable and never survives unlink', () => {
  const {users,join,run} = setup();
  join('c');
  const c = users[2], date=c.linkDate, time=c.linkedAt+100;
  const state = {
    bodyweight:[{t:time,d:date,w:70}],
    checkins:[{id:'one',date,created:time,weight:70,height:175,waist:82,fat:16,energy:4,message:'Hi',photo:'data:image/jpeg;base64,AAA'}],
    workouts:[{d:date,start:time,name:'Lift',notes:'private',assignmentId:'test',entries:[{id:'0025',target:{weight:40},sets:[{done:true,w:42.5,r:12},{done:false,w:90}]}]},
      {d:'2020-01-01',start:time,name:'Old',entries:[]},{d:date,start:time-200,name:'Earlier',entries:[]}],
    foodLog:[{loggedAt:time,date,name:'Dinner',kcal:350}]
  };
  const read = (actor=0,action='progress') => coaching(users,users[actor],{action,memberId:'c',id:'one',text:'Nice'},()=>{},()=>state);
  const share = sharing => run('c','sharing',{coachId:'a',sharing});
  assert.ok(read(1).error);
  assert.equal(read().workouts,undefined);
  assert.ok(read(0,'feedback').error);
  share({sets:true});
  const result=read();
  assert.equal(result.workouts.length,1);
  assert.equal(result.workouts[0].notes,undefined);
  assert.equal(result.workouts[0].assignmentId,undefined);
  assert.deepEqual(result.workouts[0].entries[0].sets,[{done:true,w:42.5,r:12}]);
  assert.equal(result.checkins,undefined);
  assert.equal(result.bodyweight,undefined);
  assert.equal(result.foodLog,undefined);
  share({weight:true,checkins:true});
  assert.deepEqual(read().checkins[0],{id:'one',date,weight:70,height:175,energy:4,message:'Hi'});
  assert.equal(read().workouts,undefined);
  read(0,'feedback');
  assert.equal(run('c').feedback[0].text,'Nice');
  share({photos:true,notes:true,history:true});
  assert.equal(read().workouts.length,3);
  assert.equal(read().workouts[0].entries,undefined);
  assert.deepEqual(read().checkins[0],{id:'one',date,photo:state.checkins[0].photo});
  share({sessions:true,nutrition:true});
  assert.equal(read().workouts[0].assignmentId,'test');
  assert.equal(read().foodLog[0].kcal,350);
  run('c','unlink');
  assert.ok(read().error);
  join('c');
  assert.equal(read().workouts,undefined);
  assert.deepEqual(read().feedback,[]);
});

test('weekly assignments keep future overrides and target settings isolated', () => {
  const {run,join}=setup();
  join('c'); join('d');
  run('a','targets',{memberId:'c',unit:'kg',weight:70,kcal:2000,protein:100});
  assert.equal(run('c').targets.weight,70);
  assert.equal(run('d').targets,undefined);
  run('a','assign',{memberId:'c',item:{...item,name:'Override',date:'2026-09-08'}});
  run('a','assign',{memberId:'c',weeks:3,item});
  const rows=run('c').assignments;
  assert.equal(rows.length,3);
  assert.equal(rows.find(r=>r.date==='2026-09-08').name,'Override');
  assert.equal(rows.find(r=>r.date==='2026-09-15').name,'Rice');
  assert.equal(new Set(rows.map(r=>r.id)).size,3);
});

import {onDate, shift, dueAssignments} from './schedule.js';

test('weekly rules are compact, isolate reports, preserve past weeks and allow rest exceptions', () => {
  const {run,join} = setup();
  join('c');
  const workout = {kind:'workout',date:'2026-12-28',unit:'kg',name:'Push',exercises:[{id:'0025',sets:3,reps:10,weight:40}]};
  const assign = (item,opts={}) => run('a','schedule',{memberId:'c',repeat:{mode:'weekly'},item,...opts});
  const rows = () => run('c').assignments;
  const day = n => onDate(rows(),shift(workout.date,n))[0];
  assign(workout);
  assert.equal(rows().length,1);
  assert.equal(day(7*105).name,'Push');
  assert.equal(day(1),undefined);
  run('c','report',{id:day(0).id,done:true});
  assert.equal(day(0).done,true);
  assert.equal(day(7).done,false);
  assign({kind:'rest',name:'Rest day',date:day(7).date},{id:day(7).id,scope:'once'});
  assert.equal(day(7).kind,'rest');
  assert.equal(day(14).name,'Push');
  assign({...workout,name:'Pull',date:day(21).date},{id:day(21).id,scope:'future'});
  assert.equal(day(14).name,'Push');
  assert.equal(day(28).name,'Pull');
  assert.equal(day(0).done,true);
  assert.equal(dueAssignments(rows(),day(28).date).length,4);
  assert.ok(run('b','schedule',{memberId:'c',item:workout,repeat:{mode:'daily'}}).error);
});

test('a full meal day can be repeated on selected weekdays with an inclusive end date', () => {
  const {run,join}=setup();
  join('c');
  const memberId='c';
  for (const slot of ['Lunch','Dinner']) run('a','schedule',{memberId,item:{...item,slot},repeat:{mode:'once'}});
  const ids=run('c').assignments.map(a=>a.id);
  const result=run('a','repeatDay',{memberId,date:item.date,ids,repeat:{mode:'selected',days:[2,4],until:'2026-09-08'}});
  assert.ok(!result.error);
  const meals=run('c').assignments;
  assert.equal(onDate(meals,'2026-09-02').length,0);
  assert.equal(onDate(meals,'2026-09-03').length,2);
  assert.equal(onDate(meals,'2026-09-08').length,2);
  assert.equal(onDate(meals,'2026-09-10').length,0);
});

test('fixed repeats respect legacy dates and invalid edits leave plans unchanged', () => {
  const {run,join}=setup();
  join('c');
  const memberId='c';
  run('a','assign',{memberId,item:{...item,date:'2026-09-08',name:'Original'}});
  run('a','schedule',{memberId,item,repeat:{mode:'weeks',weeks:3}});
  const rows=run('c').assignments;
  assert.equal(onDate(rows,'2026-09-08')[0].name,'Original');
  assert.equal(onDate(rows,'2026-09-15')[0].name,'Rice');
  assert.equal(onDate(rows,'2026-09-22').length,0);
  const id=onDate(rows,item.date)[0].id;
  assert.ok(run('a','schedule',{memberId,item,id,scope:'future',repeat:{mode:'selected',days:[]}}).error);
  assert.equal(onDate(rows,item.date)[0].id,id);
});
