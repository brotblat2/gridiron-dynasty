import assert from 'node:assert/strict';
import test from 'node:test';
import { createMatch, selectPlay, setMatchDifficulty, stepMatch } from '../dist/match.js';
import { createPlay } from '../dist/sim.js';
import { scoutDefense } from '../dist/defense-scout.js';
import { readOnlineSnapshot, onlineSnapshot } from '../dist/online-game.js';
import { layoutPlayerLabels, playerIdentity } from '../dist/player-labels.js';

const team={abbr:'BOB',overall:80};
const away={abbr:'CHI',overall:80};

test('Legend improves opposing athletes, CPU QB decisions, kicking, and scouting beyond All-Pro',()=>{
  const allPro=createPlay({difficulty:'all-pro',seed:32});
  const legend=createPlay({difficulty:'legend',seed:32});
  assert.equal(legend.qb.speed,allPro.qb.speed);
  assert.ok(legend.defenders[0].speed>allPro.defenders[0].speed);
  assert.ok(legend.difficulty.reaction<allPro.difficulty.reaction);
  assert.ok(legend.difficulty.tackle>allPro.difficulty.tackle);
  const cpu=createPlay({difficulty:'legend',offense:'away',seed:32});
  const allProCpu=createPlay({difficulty:'all-pro',offense:'away',seed:32});
  assert.ok(cpu.cpuThrowTime<allProCpu.cpuThrowTime);
  assert.ok(cpu.difficulty.cpuRead<allProCpu.difficulty.cpuRead);
  const tendency=Array.from({length:2},()=>({kind:'short',formation:'Gun Trips',target:1,lane:2,depth:8}));
  assert.equal(scoutDefense(tendency,'Gun Trips','early','all-pro'),null);
  assert.equal(scoutDefense(tendency,'Gun Trips','early','legend').target,1);
  const proKick=createMatch({home:team,away,practiceKick:true,difficulty:'all-pro'});
  const legendKick=createMatch({home:team,away,practiceKick:true,difficulty:'legend'});
  stepMatch(proKick,.6);
  stepMatch(legendKick,.6);
  assert.ok(legendKick.kick.value>proKick.kick.value);
});

test('difficulty changes take effect when setting up a new play and Head to Head uses Pro',()=>{
  const solo=createMatch({home:team,away,practice:true,seed:10});
  selectPlay(solo,'slants');
  const original=solo.play;
  assert.ok(setMatchDifficulty(solo,'legend'));
  assert.equal(solo.play,original);
  assert.equal(solo.play.difficulty.id,'pro');
  selectPlay(solo,'slants');
  assert.equal(solo.play.difficulty.id,'legend');
  assert.equal(setMatchDifficulty(solo,'unknown'),false);
  const online=createMatch({home:team,away,multiplayer:true,difficulty:'legend'});
  assert.equal(online.play.difficulty.id,'pro');
  assert.equal(setMatchDifficulty(online,'legend'),false);
});

test('jerseys preserve assigned numbers, resolve collisions, and follow players across setups',()=>{
  const home={...team,players:[
    {id:'wr1',name:'Jacob Green Jr.',position:'WR',overall:82,number:'1'},
    {id:'wr2',name:'David Brown',position:'WR',overall:78,number:1},
    {id:'cb1',name:'Sam Blue',position:'CB',overall:80,jerseyNumber:'24'},
    {id:'k',name:'Ezra Pine',position:'K',overall:82,number:5},
  ]};
  const match=createMatch({home,away,practice:true,seed:51});
  selectPlay(match,'slants');
  const {players}=match.play;
  const userPlayers=players.filter(p=>p.team==='home');
  assert.equal(new Set(userPlayers.map(p=>p.number)).size,11);
  assert.equal(userPlayers.find(p=>p.rosterId==='wr1').number,1);
  const previous=userPlayers.find(p=>p.rosterId==='wr2').number;
  selectPlay(match,'four-verts');
  assert.equal(match.play.players.find(p=>p.rosterId==='wr2').number,previous);
  const career=createPlay({offenseRatings:home,myPlayer:{id:'avatar',name:'Mendy Green',position:'QB',number:1,control:'player'}});
  assert.equal(career.qb.number,1);
  assert.equal(new Set(career.attackers.map(p=>p.number)).size,11);
  const practice=createMatch({home,away,practiceKick:true});
  assert.equal(practice.kick.kicker.name,'Ezra Pine');
  assert.equal(practice.kick.kicker.number,5);
  assert.equal(new Set(practice.play.attackers.map(p=>p.number)).size,11);
  const online=createMatch({home,away,multiplayer:true,practiceKick:true});
  const guest=readOnlineSnapshot(onlineSnapshot(online),online.teams);
  assert.ok(guest.play.players.some(({name,number})=>name==='Ezra Pine'&&number===5));
});

test('stacked on-field labels still identify players and prioritize the controlled player',()=>{
  const players=[{number:9,name:'Sam Blue',role:'QB',x:185,y:170,depth:22,priority:2},
    ...[10,11,12,13,14,15].map(number=>({number,name:'Ezra Pine',role:'WR',x:185,y:170,depth:25,priority:0}))];
  const labels=layoutPlayerLabels(players,390,600);
  assert.equal(labels[0].text,'#9 Blue');
  assert.equal(playerIdentity(players[0]),'#9 Sam Blue · QB');
  assert.equal(new Set(labels.map(label=>label.y)).size,players.length);
  assert.deepEqual(labels.map(label=>label.number),players.map(player=>player.number));
});
