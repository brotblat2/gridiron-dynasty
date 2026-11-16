import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch, flipPlay, selectPlay, setAudible, setHotRoute, stepMatch, OFFENSE} from '../dist/match.js';
import {createPlay, createReturnPlay, stepPlay} from '../dist/sim.js';
import {controlMode, joystickVector, passGesture, primaryCommand} from '../dist/controls.js';

const home={abbr:'NY',overall:82};
const away={abbr:'CHI',overall:81};
const dt=1/60;

function until(match,predicate,drive=()=>({}),limit=2700) {
  for (let frame=0;frame<limit;frame++) {
    if (predicate(match)) return;
    stepMatch(match,dt,drive(match,frame));
  }
  assert.fail('Match did not reach expected state. Phase: '+match.phase);
}

test('each concept fields 22 players and resolves a manually started snap',()=>{
  for (const concept of OFFENSE) {
    const m=createMatch({home,away,seed:92,practice:true});
    selectPlay(m,concept.id);
    assert.equal(m.play.players.length,22);
    assert.equal(new Set(m.play.players.map(p=>p.id)).size,22);
    stepMatch(m,dt,{snap:true});
    assert.equal(m.phase,'live');
    until(m,current=>current.phase==='dead',(_,frame)=>({
      x: concept.type==='Run' ? .12 : 0,
      z:concept.type==='Run' ? 1 : 0,
      sprint:concept.type==='Run',
      target:concept.type!=='Run'&&frame===95?1:null,
      throwType:'touch',
    }));
    assert.ok(m.play.result);
  }
});

test('all three pass types launch visible, finite ball trajectories',()=>{
  for (const type of ['bullet','touch','lob']) {
    const p=createPlay({yard:35,offense:'home',userTeam:'home',playId:'four-verts',seed:21});
    stepPlay(p,dt,{snap:true});
    for (let i=0;i<65;i++) stepPlay(p,dt,{});
    stepPlay(p,dt,{target:0,throwType:type});
    for (let i=0;i<12&&!p.ball.flight;i++) stepPlay(p,dt,{});
    assert.equal(p.ball.flight?.throwType,type);
    for (let i=0;i<350&&!p.result;i++) {
      stepPlay(p,dt,{});
      assert.ok(Number.isFinite(p.ball.y));
    }
    assert.ok(p.result);
  }
});

test('defensive practice can switch to another defender and complete repeated plays',()=>{
  const m=createMatch({home,away,seed:2,practice:true,practiceDefense:true});
  assert.equal(m.offense,'away');
  selectPlay(m,'cover-3');
  until(m,current=>current.phase==='live');
  const controlled=m.play.controlledId;
  stepMatch(m,dt,{switchPlayer:true});
  assert.notEqual(m.play.controlledId,controlled);
  until(m,current=>current.phase==='dead',()=>({x:.25,z:-.8,tackle:true}));
  until(m,current=>current.phase==='call');
  assert.equal(m.offense,'away');
});

test('manual rules progress from opening kickoff to final score',()=>{
  const m=createMatch({home,away,seed:721,quarterLength:14});
  assert.equal(m.phase,'kick');
  let settled=0;
  until(m,current=>current.phase==='final',(current,frame)=>{
    if (current.phase==='call') {
      if (current.conversion) {
        selectPlay(current,'extra-point');
      } else {
        const isOffense=current.offense===current.userTeam;
        selectPlay(current,isOffense?(current.down===4?'punt':'slants'):'man');
      }
    }
    if (current.phase==='kick' && current.kick.team===current.userTeam && current.kick.stage!=='flight') {
      return {kick:current.kick.stage==='power'?current.kick.elapsed>.98:current.kick.elapsed>.53};
    }
    if (current.phase==='presnap') return {snap:current.offense===current.userTeam};
    if (current.phase==='live' && current.offense===current.userTeam && current.play.elapsed>1 && !current.play.passThrown) {
      return {target:frame%5,throwType:'touch',sprint:true,z:1};
    }
    if (current.phase==='dead') settled++;
    return {z:.7,sprint:true};
  },26000);
  assert.ok(settled>0);
  assert.ok(Number.isInteger(m.score.home)&&Number.isInteger(m.score.away));
  assert.ok(m.quarter>=4);
  assert.ok(m.playCount>3);
});

test('Key Moments starts on a playable fourth-quarter comeback drive',()=>{
  const m=createMatch({home,away,seed:22,keyMoments:true});
  assert.equal(m.quarter,4);
  assert.equal(m.phase,'call');
  assert.equal(m.offense,m.userTeam);
  assert.ok(m.score[m.userTeam]<m.score.away);
});

test('kickoff transitions to a controllable return and then first down',()=>{
  const m=createMatch({home,away,seed:42,quarterLength:30});
  // Force an in-bounds CPU kickoff short of the end zone.
  m.kick.stage='flight';
  m.kick.from=35;
  m.kick.distance=58;
  until(m,current=>current.phase==='live');
  assert.equal(m.returning,true);
  assert.equal(m.play.ball.carrierId,m.play.controlledId);
  until(m,current=>current.phase==='dead',()=>({x:.15,z:1,sprint:true}));
  assert.equal(m.down,1);
  assert.equal(m.offense,m.userTeam);
  assert.ok(m.yard>7);
  assert.equal(m.teamStats[m.userTeam].plays,0);
  assert.equal(m.teamStats[m.userTeam].yards,0);
});

test('changing alignment and flipping a play affect the authoritative formation',()=>{
  const offense=createMatch({home,away,seed:91,practice:true});
  selectPlay(offense,'rollout');
  const original=offense.play.routes[0].points.map(p=>p.x);
  flipPlay(offense);
  assert.deepEqual(offense.play.routes[0].points.map(p=>p.x),original.map(x=>-x));
  const defense=createMatch({home,away,seed:91,practice:true,practiceDefense:true});
  selectPlay(defense,'cover-4');
  const controlled=defense.play.playerById[defense.play.controlledId];
  const x=controlled.x;
  stepMatch(defense,dt,{x:1,z:0});
  assert.ok(controlled.x>x);
});

test('play action sells the handoff, keeps possession with the QB, and releases the pass',()=>{
  const p=createPlay({yard:43,offense:'home',userTeam:'home',playId:'rollout',defenseId:'cover-3',seed:211});
  stepPlay(p,dt,{snap:true});
  for (let i=0;i<20;i++) stepPlay(p,dt,{target:2,throwType:'touch'});
  assert.equal(p.qb.action,'fake');
  assert.equal(p.rb.action,'mesh');
  assert.equal(p.ball.carrierId,p.qb.id);
  assert.equal(p.passThrown,false);
  for (let i=0;i<38&&!p.passThrown;i++) stepPlay(p,dt,{target:2,throwType:'touch'});
  assert.equal(p.passThrown,true);
});

test('a user kickoff animates the run-up and spots a deep touchback on the 35',()=>{
  const m=createMatch({home,away,practice:true,practiceKick:true,seed:4});
  assert.equal(m.kick.team,m.userTeam);
  for (let i=0;i<70;i++) stepMatch(m,dt);
  stepMatch(m,dt,{kick:true});
  assert.equal(m.kick.stage,'accuracy');
  for (let i=0;i<24;i++) stepMatch(m,dt);
  stepMatch(m,dt,{kick:true});
  assert.equal(m.kick.stage,'approach');
  const initial=m.kick.kicker.z;
  for (let i=0;i<32;i++) stepMatch(m,dt);
  assert(m.kick.kicker.z>initial);
  assert.equal(m.kick.kicker.action,'kick');
  until(m,current=>current.phase==='dead');
  assert.equal(m.yard,35);
  assert.match(m.message,/touchback/i);
});

test('touch movement and pass gestures distinguish small adjustments from deliberate swipes',()=>{
  assert.deepEqual(joystickVector(1,1,40),{x:0,y:0});
  const diagonal=joystickVector(60,60,40);
  assert(Math.abs(Math.hypot(diagonal.x,diagonal.y)-1)<1e-9);
  assert.equal(passGesture(2,8,'touch'),'touch');
  assert.equal(passGesture(7,-28,'touch'),'lob');
  assert.equal(passGesture(-7,28,'touch'),'bullet');
  assert.equal(primaryCommand(controlMode({phase:'live',liveOffense:true,passReady:true})),undefined);
  assert.equal(primaryCommand(controlMode({phase:'live',liveOffense:true,passInFlight:true})),'intercept');
});

test('defense can line up before ready, and kick aim can be recentered',()=>{
  const defense=createMatch({home,away,practice:true,practiceDefense:true,seed:4});
  selectPlay(defense,'cover-3');
  for (let index=0;index<100;index++) stepMatch(defense,dt);
  assert.equal(defense.phase,'presnap');
  stepMatch(defense,dt,{snap:true});
  assert.equal(defense.phase,'live');
  const kicker=createMatch({home,away,practice:true,practiceKick:true,seed:4});
  for (let index=0;index<20;index++) stepMatch(kicker,dt,{x:1});
  assert(kicker.kick.aim>.3);
  stepMatch(kicker,dt,{centerAim:true});
  assert.equal(kicker.kick.aim,0);
});

test('the defensive playbook applies distinct pressure and zone assignments',()=>{
  const pressure=createPlay({playId:'stick',defenseId:'edge-fire',yard:35});
  const zone=createPlay({playId:'stick',defenseId:'tampa-2',yard:35});
  assert.deepEqual(pressure.defense.rush,['sam']);
  assert.equal(zone.defense.zones.mike[1],18);
  assert.notEqual(pressure.defenders.find(p=>p.slot==='sam').z,zone.defenders.find(p=>p.slot==='sam').z);
});

test('audibles keep personnel and defensive alignment, and hot routes drive the receiver after the snap',()=>{
  const m=createMatch({home,away,seed:42,practice:true});
  selectPlay(m,'slants');
  const original = m.play;
  const formation = m.play.players.map(({id,x,z})=>({id,x,z}));
  const defense = m.defenseId;
  assert.equal(setAudible(m,'stick'),false);
  assert.equal(setAudible(m,'four-verts'),true);
  assert.equal(m.play,original);
  assert.equal(m.defenseId,defense);
  assert.deepEqual(m.play.players.map(({id,x,z})=>({id,x,z})),formation);
  assert.equal(setHotRoute(m,5,'drag'),false);
  assert.equal(setHotRoute(m,0,'unknown'),false);
  assert.equal(setHotRoute(m,0,'drag'),true);
  assert.equal(m.hotRoutes[0],'drag');
  const path=m.play.receivers[0].route;
  assert.deepEqual(path,m.play.routes[0].points.slice(1));
  flipPlay(m);
  assert.equal(m.hotRoutes[0],'drag');
  assert.deepEqual(m.play.receivers[0].route,path.map(({x,z})=>({x:-x,z})));
  const initial=m.play.receivers[0].x;
  stepMatch(m,dt,{snap:true});
  for (let i=0;i<52;i++) stepMatch(m,dt,{});
  assert.ok(m.play.receivers[0].x<initial-1);
  assert.equal(setHotRoute(m,0,'go'),false);
  assert.equal(setAudible(m,'slants'),false);
});

test('field goal practice shows the long snap and hold before scoring the kick through the uprights',()=>{
  const m=createMatch({home,away,seed:15,practiceFieldGoal:true});
  assert.equal(m.kick.holder.action,'hold');
  assert.equal(m.kick.snapper.specialRole,'snapper');
  assert.equal(m.play.ball.z,m.yard);
  until(m,current=>current.kick.stage==='accuracy',current=>({kick:current.kick.elapsed>1.17}));
  until(m,current=>current.kick.stage==='approach',current=>({kick:current.kick.elapsed>.39}));
  stepMatch(m,dt);
  assert.ok(m.play.ball.z<m.yard);
  assert.ok(m.play.ball.z>m.kick.holdZ);
  assert.equal(m.kick.snapper.action,'long-snap');
  until(m,current=>current.play.ball.held);
  assert.equal(m.play.ball.z,m.kick.holdZ);
  assert.equal(m.play.ball.flight,null);
  until(m,current=>current.kick.stage==='flight');
  assert.equal(m.play.ball.held,false);
  until(m,current=>current.phase==='dead');
  assert.equal(m.score.home,3);
  assert.match(m.message,/45-yard field goal is good/);
  until(m,current=>current.phase==='kick');
  assert.equal(m.kick.kind,'field-goal');
  assert.equal(m.yard,72);
});

test('kick coverage can shed a block instantly and avoid immediate re-engagement',()=>{
  const play=createReturnPlay({yard:4,userTeam:'away',returnType:'kickoff',seed:21});
  const defender=play.playerById[play.controlledId];
  const blocker=play.attackers.find(player=>player.role==='LG');
  defender.x=0;
  defender.z=15;
  blocker.x=0;
  blocker.z=14;
  stepPlay(play,dt,{});
  assert.ok(defender.contact>0);
  stepPlay(play,dt,{shed:true,x:1,z:-1});
  assert.equal(defender.contact,0);
  assert.equal(defender.action,'shed');
  assert.equal(play.lastEvent,'Block shed');
  for (let i=0;i<15;i++) stepPlay(play,dt,{x:1,z:-1});
  assert.equal(defender.contact,0);
  assert.ok(defender.x>.7);
});
