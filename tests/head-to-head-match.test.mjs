import test from 'node:test';
import assert from 'node:assert/strict';
import {
  controlledPlayerId, createMatch, isCpuKick, other, selectPlay, setHotRoute, stepMatch, useTimeout,
} from '../dist/match.js';

const dt = 1 / 60;
const home = { abbr: 'HME', overall: 80 };
const away = { abbr: 'AWY', overall: 80 };
const createOnline = options => createMatch({ home, away, seed:43, multiplayer:true, ...options });

function until(match, predicate, getInput = () => ({}), limit = 6000) {
  for (let i = 0; i < limit && !predicate(match); i++) {
    stepMatch(match, dt, getInput(match));
  }
  assert.ok(predicate(match), `Expected match to progress from ${match.phase}`);
}

test('each side selects and controls its own players on an away offensive snap', () => {
  const match = createOnline({ practice:true, practiceDefense:true });
  assert.equal(match.offense, 'away');
  assert.equal(match.offenseId, null);
  assert.equal(match.defenseId, null);

  selectPlay(match, 'slants', 'away');
  assert.equal(match.phase, 'call');
  assert.equal(match.offenseId, 'slants');
  selectPlay(match, 'four-verts', 'home');
  assert.equal(match.defenseId, null);
  selectPlay(match, 'cover-2', 'home');
  assert.equal(match.phase, 'presnap');

  assert.equal(setHotRoute(match, 0, 'go', 'home'), false);
  const { play } = match;
  const initialDefender = controlledPlayerId(play, 'home');
  stepMatch(match, dt, { home:{ snap:true, switchPlayer:true } });
  assert.equal(match.phase, 'presnap');
  const defender = play.playerById[controlledPlayerId(play, 'home')];
  assert.notEqual(defender.id, initialDefender);
  assert.equal(defender.team, 'home');
  assert.equal(controlledPlayerId(play, 'away'), play.qb.id);

  stepMatch(match, dt, { away:{ snap:true }, home:{ x:0.5, z:-0.5 } });
  assert.equal(match.phase, 'live');
  const qbStartX = play.qb.x;
  const defenderStartX = defender.x;
  for (let tick = 0; tick < 12; tick++) {
    stepMatch(match, dt, { away:{ x:-0.7 }, home:{ x:0.7 } });
  }
  assert.ok(play.qb.x < qbStartX);
  assert.ok(defender.x > defenderStartX);

  stepMatch(match, dt, { home:{ target:3 }, away:{ target:0, throwType:'bullet' } });
  until(match, () => play.passThrown);
  assert.equal(play.ball.targetId, play.receivers[0].id);
  assert.equal(controlledPlayerId(play, 'away'), play.receivers[0].id);
  assert.equal(controlledPlayerId(play, 'home'), defender.id);
});

test('only the kicking team can aim or kick, and each team has control on a return', () => {
  const match = createOnline();
  const kicker = match.kick.team;
  const receiver = other(kicker);
  assert.equal(isCpuKick(match), false);
  for (let i = 0; i < 51; i++) {
    stepMatch(match, dt, { [receiver]:{ x:1, kick:true } });
  }
  assert.equal(match.kick.aim, 0);
  assert.equal(match.kick.stage, 'power');

  stepMatch(match, dt, { [kicker]:{ kick:true } });
  assert.equal(match.kick.stage, 'accuracy');
  for (let i = 0; i < 24; i++) stepMatch(match, dt);
  stepMatch(match, dt, { [kicker]:{ kick:true } });
  until(match, current => current.phase === 'live');
  assert.equal(match.returning, true);
  const { play } = match;
  assert.equal(controlledPlayerId(play, receiver), play.rb.id);
  assert.ok(play.defenders.some(player => player.id === controlledPlayerId(play, kicker)));
});

test('an unready defender cannot stall the play call or take the offense’s timeout', () => {
  const match = createOnline({ practice:true });
  match.practice = false;
  match.clockRunning = true;
  match.playClock = 12.01;
  selectPlay(match, 'inside-zone', 'home');
  assert.equal(match.phase, 'call');
  stepMatch(match, dt);
  assert.equal(match.phase, 'presnap');
  assert.ok(match.defenseId);
  assert.equal(useTimeout(match, 'away'), true);
  assert.equal(match.timeouts.home, 3);
  assert.equal(match.timeouts.away, 2);
});

test('an online game can be played from opening kickoff through a final score', () => {
  const match = createOnline({ quarterLength:18 });
  const offenses = new Set();
  const quarters = new Set();
  until(match, current => current.phase === 'final', current => {
    quarters.add(current.quarter);
    const attack = current.offense;
    const defense = other(attack);
    if (current.phase === 'kick') {
      const { team, stage, value } = current.kick;
      return { [team]:{ kick:stage === 'power' ? value > 0.66 : value > 0.48 && value < 0.58 } };
    }
    if (current.phase === 'call') {
      selectPlay(current, current.conversion ? 'extra-point' : 'inside-zone', attack);
      selectPlay(current, 'cover-3', defense);
      return {};
    }
    if (current.phase === 'live') offenses.add(attack);
    return { [attack]:{ snap:true, z:0.85, sprint:true }, [defense]:{ z:-0.75, tackle:true } };
  }, 24000);
  assert.deepEqual([...quarters].slice(0, 4), [1, 2, 3, 4]);
  assert.deepEqual([...offenses].sort(), ['away', 'home']);
  assert.ok(match.teamStats.home.plays > 0 && match.teamStats.away.plays > 0);
});
