import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlay, stepPlay } from '../dist/sim.js';
import { DEFENSE, OFFENSE, playSituation, suggestedPlays } from '../dist/playbook.js';

test('every defensive concept fields eleven players and can defend a live pass', () => {
  const signatures = new Set();
  for (const concept of DEFENSE) {
    const play = createPlay({ yard:45, playId:'drive', defenseId:concept.id, seed:781 });
    assert.equal(play.defenders.length, 11);
    const slots = new Set(play.defenders.map(player=>player.slot));
    for (const slot of [...Object.keys(concept.zones), ...concept.rush ?? []]) assert(slots.has(slot));
    signatures.add(JSON.stringify([concept.formation, concept.zones, concept.man, concept.press, concept.rush]));
    stepPlay(play,1/60,{ snap:true });
    for (let frame=0; frame<300 && !play.result; frame++) {
      stepPlay(play,1/60,{ target:frame===65 ? 1 : null, throwType:'touch' });
    }
    assert(play.result || play.passThrown, concept.name);
    assert(play.players.every(player=>Number.isFinite(player.x) && Number.isFinite(player.z)), concept.name);
  }
  assert.equal(signatures.size,DEFENSE.length);
});

test('situational play calls offer real concepts for short, long and late-game situations', () => {
  const opening = { yard:25, firstDown:35, down:1, quarter:1, clock:600, offense:'home', score:{home:0,away:0} };
  const scenarios = [
    [opening,'early'],
    [{ ...opening, yard:2, firstDown:12 },'backedUp'],
    [{ ...opening, yard:94, firstDown:100 },'goal'],
    [{ ...opening, down:3, firstDown:26 },'short'],
    [{ ...opening, down:3 },'long'],
    [{ ...opening, quarter:4, clock:20, score:{home:17,away:24} },'late'],
    [{ ...opening, conversion:true },'conversion'],
  ];
  for (const [match, expected] of scenarios) {
    assert.equal(playSituation(match),expected);
    assert(suggestedPlays(match,true).every(play=>OFFENSE.includes(play)));
    assert(suggestedPlays(match,false).every(play=>DEFENSE.includes(play)));
  }
  assert(suggestedPlays(scenarios[3][0],true).some(play=>play.run));
  assert(suggestedPlays(scenarios[5][0],true).every(play=>play.routes));
  assert(suggestedPlays(scenarios[5][0],false).some(play=>play.formation==='Dime'));
});
