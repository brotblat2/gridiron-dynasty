import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,stepMatch} from '../dist/match.js';
import {createPlay,stepPlay,playerRunSpeed} from '../dist/sim.js';

const dt=1/60;
function holdSprint(play, direction) {
  for (let tick=0;play.phase!=='dead' && tick<1200;tick++) {
    const runner=play.playerById[play.ball.carrierId];
    const x=tick<150 && Math.abs(runner?.x||0)<21 ? .8*direction : 0;
    stepPlay(play,dt,{x,z:1,sprint:true});
  }
  assert.equal(play.phase,'dead');
  return play.result;
}

test('sprint stays a small burst and ordinary handoffs can still break for useful yards',()=>{
  const runner={speed:8,stamina:1};
  assert.ok(playerRunSpeed(runner,true,false)/playerRunSpeed(runner,false,false)<1.11);
  assert.ok(playerRunSpeed(runner,true,true)<playerRunSpeed(runner,true,false));
  const yard=25;
  const results=[];
  for (const playId of ['inside-zone','power','sweep']) {
    for (let seed=0;seed<18;seed++) {
      const play=createPlay({yard,seed,playId,defenseId:'cover-3'});
      stepPlay(play,dt,{snap:true});
      results.push(holdSprint(play,[0,1,-1][seed%3]));
    }
  }
  assert.ok(results.every(result=>result.type!=='touchdown'));
  assert.ok(results.some(result=>result.yard>=yard+8));
});

test('normal kickoff coverage stops straightforward sprint returns across seeded games',()=>{
  const team={overall:79};
  const results=[];
  for (let seed=0;seed<24;seed++) {
    const match=createMatch({home:team,away:team,seed});
    for (let tick=0;match.phase==='kick' && tick<720;tick++) stepMatch(match,dt);
    if (match.returning) results.push(holdSprint(match.play,[0,1,-1][seed%3]));
  }
  assert.ok(results.length>=8);
  assert.ok(results.every(result=>result.type!=='touchdown'));
});
