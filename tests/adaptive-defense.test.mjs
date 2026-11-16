import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlay,stepPlay} from '../dist/sim.js';
import {createMatch,selectPlay,setAudible,stepMatch} from '../dist/match.js';
import {recordDefensiveScouting,scoutDefense} from '../dist/defense-scout.js';

const dt=1/60;
const roster={overall:79};

function rep({playId='slants',target=1,release=.52,throwType='bullet',seed=0,plan=null,defenseId='cover-3'}={}) {
  const play=createPlay({yard:30,playId,seed,defenseId,defensePlan:plan});
  stepPlay(play,dt,{snap:true});
  for(let tick=0;tick<1200&&!play.result;tick++) {
    stepPlay(play,dt,play.elapsed>release&&!play.passThrown?{target,throwType}:{});
  }
  assert.ok(play.result);
  return play;
}

test('solo defense learns from completed snaps and commits to the same look through an audible',()=>{
  const match=createMatch({home:roster,away:roster,practice:true,seed:19});
  for(let snap=0;snap<3;snap++) {
    selectPlay(match,'slants');
    assert.equal(match.play.defensePlan,null);
    stepMatch(match,dt,{snap:true});
    for(let tick=0;tick<1200&&match.phase==='live';tick++) {
      stepMatch(match,dt,match.play.elapsed>.52?{target:1,throwType:'bullet'}:{});
    }
    assert.equal(match.phase,'dead');
    for(let tick=0;tick<150&&match.phase==='dead';tick++) stepMatch(match,dt);
    assert.equal(match.phase,'call');
  }
  assert.equal(match.scouting.length,3);
  selectPlay(match,'slants');
  const {defenseId,defensePlan}=match.play;
  assert.equal(defensePlan.kind,'short');
  assert.equal(defensePlan.target,1);
  assert.ok(defensePlan.primary);
  assert.ok(setAudible(match,'four-verts'));
  assert.equal(match.play.defenseId,defenseId);
  assert.equal(match.play.defensePlan,defensePlan);

  const online=createMatch({home:roster,away:roster,practice:true,seed:19,multiplayer:true});
  online.scouting=[...match.scouting];
  selectPlay(online,'slants','home');
  selectPlay(online,'two-man','away');
  assert.equal(online.play.defenseId,'two-man');
  assert.equal(online.play.defensePlan,null);
});

test('short-route help reduces repeat completions across seeded snaps',()=>{
  const history=[];
  for(let seed=0;seed<3;seed++) {
    const play=rep({seed});
    recordDefensiveScouting(history,play,play.result);
  }
  const plan=scoutDefense(history,history[0].formation,'early','pro');
  assert.equal(plan.target,1);
  assert.equal(scoutDefense(history,history[0].formation,'early','rookie'),null);
  const completions={before:0,after:0};
  for(let seed=0;seed<28;seed++) {
    completions.before+=Number(rep({seed,defenseId:['cover-3','cover-2','man'][seed%3]}).passCaught);
    completions.after+=Number(rep({seed,plan,defenseId:plan.calls[seed%plan.calls.length]}).passCaught);
  }
  assert.ok(completions.after<.85*completions.before,JSON.stringify(completions));
});

test('run lane, deep passes, crossing routes, and QB scrambles trigger different responses',()=>{
  for(const [kind,extras] of Object.entries({
    edge:{lane:11},inside:{lane:0},deep:{lane:19,depth:24,target:3},
    crossing:{lane:-1,depth:12,target:2},scramble:{lane:0},
  })) {
    const history=Array.from({length:4},()=>({formation:'Singleback Ace',kind,...extras}));
    const plan=scoutDefense(history,'Singleback Ace','early','pro');
    assert.equal(plan?.kind,kind);
  }
  const alternating=['edge','deep','scramble','crossing','inside','short'].map(kind=>({
    kind,lane:0,formation:'Singleback Ace',
  }));
  assert.equal(scoutDefense(alternating,'Singleback Ace','early','pro'),null);
});
