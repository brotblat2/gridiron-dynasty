import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceMyPlayerSideline, createMatch, isCpuKick, isMyPlayerOnSideline, selectPlay, setMyPlayerControl, stepMatch } from '../dist/match.js';
import { createPlay, createReturnPlay, stepPlay } from '../dist/sim.js';

const dt = 1 / 60;
const home = { abbr: 'HME', overall: 79 };
const away = { abbr: 'AWY', overall: 78 };
const avatar = (position, control = 'player') => ({
  id: 'career-avatar', name: 'Taylor Test', number: 17, position, control,
  overall: 76, ratings: { speed: 88, catching: 86, tackling: 85 },
});

function until(match, predicate, drive = () => ({}), limit = 4000) {
  for (let frame = 0; frame < limit && !predicate(match); frame++) stepMatch(match, dt, drive(match));
  assert.ok(predicate(match), `Expected match to progress from ${match.phase}`);
}

test('each MyPlayer position has a single stable starting slot, ratings, and roster identity', () => {
  for (const [position, slot] of Object.entries({ QB: 'qb', RB: 'rb', WR: 'x', LB: 'mike', CB: 'lcb' })) {
    const defense = ['LB', 'CB'].includes(position);
    const options = { userTeam: 'away', offense: defense ? 'home' : 'away', defenseId: 'two-man-dime' };
    const profile = avatar(position);
    const play = createPlay({ ...options, myPlayer: profile });
    assert.equal(play.avatarId, 'away-' + slot);
    assert.equal(play.controlledId, play.avatarId);
    assert.equal(play.players.filter(player => player.isAvatar).length, 1);
    const player = play.playerById[play.avatarId];
    assert.equal(player.rosterId, profile.id);
    assert.equal(player.name, profile.name);
    assert.equal(player.number, profile.number);
    assert.equal(player.ratings.catching, profile.ratings.catching);
    stepPlay(play, dt, { snap: true, switchPlayer: true });
    assert.equal(play.controlledId, player.id);
    assert.deepEqual(play.stats[profile.id], { snaps: 1 });
    const sideline = createPlay({ ...options, offense: defense ? 'away' : 'home', myPlayer: profile });
    assert.equal(sideline.avatarId, null);
    assert.equal(sideline.controlledId, null);
  }
});

test('a locked receiver controls their route, requests a pass from AI QB, and gets credited for the catch', () => {
  const profile = avatar('WR');
  const play = createPlay({ yard: 32, playId: 'slants', defenseId: 'cover-2', seed: 2, myPlayer: profile });
  const receiver = play.playerById[play.avatarId];
  const start = receiver.z;
  stepPlay(play, dt, { snap: true, target: 3 });
  assert.equal(play.passWindup, undefined);
  for (let frame = 0; frame < 65 && !play.passThrown; frame++) {
    stepPlay(play, dt, { z: 1, sprint: true, callForPass: frame === 28, switchPlayer: frame === 29 });
  }
  assert.ok(receiver.z > start + 2);
  assert.equal(play.ball.targetId, receiver.id);
  for (let frame = 0; frame < 420 && !play.result; frame++) stepPlay(play, dt, { z: 1, sprint: true });
  assert.equal(play.controlledId, receiver.id);
  assert.equal(play.result.stats[profile.id].targets, 1);
  assert.equal(play.result.stats[profile.id].receptions, 1);
  assert.ok(play.result.stats[profile.id].recYards >= 10);
});

test('team control transfers to a receiver while preserving avatar stats and can switch back during the snap', () => {
  const profile = avatar('QB', 'team');
  const match = createMatch({ home, away, practice: true, seed: 21, myPlayer: profile });
  selectPlay(match, 'four-verts');
  stepMatch(match, dt, { snap: true });
  until(match, current => current.play.elapsed > 1);
  stepMatch(match, dt, { target: 0, throwType: 'bullet' });
  until(match, current => current.play.passThrown);
  assert.equal(match.play.controlledId, match.play.receivers[0].id);
  assert.equal(match.play.avatarId, match.play.qb.id);
  assert.ok(setMyPlayerControl(match, 'player'));
  assert.equal(match.play.controlledId, match.play.qb.id);
  stepMatch(match, dt, { switchPlayer: true });
  assert.equal(match.play.controlledId, match.play.qb.id);
  assert.equal(setMyPlayerControl(match, 'team'), true);
  assert.equal(match.play.controlledId, match.play.receivers[0].id);
  until(match, current => current.phase === 'dead', () => ({ sprint: true, z: 1 }));
  assert.equal(match.stats[profile.id].snaps, 1);
  assert.equal(match.stats[profile.id].passAttempts, 1);
});

test('a locked corner can intercept a pass and keep control on the return', () => {
  const profile = avatar('CB');
  profile.ratings.coverage = 99;
  const play = createPlay({ offense: 'away', yard: 31, playId: 'slants', seed: 2, myPlayer: profile });
  const corner = play.playerById[play.avatarId];
  stepPlay(play, dt, { snap: true });
  for (let frame = 0; frame < 180 && !play.ball.flight; frame++) stepPlay(play, dt);
  const flight = play.ball.flight;
  assert.equal(flight?.kind, 'pass');
  for (let frame = 0; frame < 160 && play.ball.flight; frame++) {
    Object.assign(corner, { x: play.ball.x, z: play.ball.z, vx: 0, vz: 0 });
    stepPlay(play, dt, { intercept: flight.elapsed >= flight.duration * 0.55 });
  }
  assert.equal(play.possession, 'home');
  assert.equal(play.ball.carrierId, corner.id);
  assert.equal(play.controlledId, corner.id);
  assert.equal(play.stats[profile.id].defensiveInterceptions, 1);
});

test('player lock leaves kicker and nonparticipating positions to AI', () => {
  const profile = avatar('QB');
  const match = createMatch({ home, away, seed: 42, myPlayer: profile });
  assert.equal(match.play.avatarId, null);
  assert.equal(match.play.controlledId, null);
  assert.equal(isCpuKick(match), true);
  stepMatch(match, dt, { kick: true, x: 1 });
  assert.equal(match.kick.stage, 'power');
  assert.equal(match.kick.aim, 0);
  const offensiveReturn = position => createReturnPlay({ yard: 19, myPlayer: avatar(position) });
  const coverageReturn = position => createReturnPlay({ yard: 19, offense: 'away', myPlayer: avatar(position) });
  assert.equal(offensiveReturn('QB').controlledId, null);
  assert.equal(offensiveReturn('WR').controlledId, null);
  assert.equal(offensiveReturn('RB').controlledId, 'home-rb');
  assert.equal(coverageReturn('LB').controlledId, 'home-mike');
  assert.equal(coverageReturn('CB').controlledId, 'home-lcb');
  const sideline = createMatch({ home, away, seed: 4, practice: true, practiceDefense: true, myPlayer: profile });
  selectPlay(sideline, 'man');
  assert.equal(sideline.phase, 'call');
  until(sideline, current => current.phase === 'live');
  assert.equal(sideline.play.controlledId, null);
  assert.ok(setMyPlayerControl(sideline, 'team'));
  assert.ok(sideline.play.controlledId?.startsWith('home-'));
});

test('a player-locked defensive career can complete all four quarters with auto-driven offense and special teams', () => {
  const profile = avatar('LB');
  const match = createMatch({ home, away, seed: 721, quarterLength: 12, myPlayer: profile });
  const quarters = new Set();
  until(match, current => current.phase === 'final', current => {
    quarters.add(current.quarter);
    if (current.phase === 'call' && current.play.avatarId) selectPlay(current, 'cover-3');
    return { x: 0.17, z: -0.5, sprint: true, tackle: true, switchPlayer: true };
  }, 26000);
  assert.deepEqual([...quarters].slice(0, 4), [1, 2, 3, 4]);
  assert.ok(match.stats[profile.id].snaps > 1);
  assert.ok(match.teamStats.home.plays && match.teamStats.away.plays);
});

test('fast-forwarding Player Lock preserves both teams’ full game outcomes', () => {
  function playGame(position, userTeam, fastForward) {
    const match = createMatch({
      home, away, seed: 721, quarterLength: 24, userTeam, myPlayer: avatar(position),
    });
    const sidelinePlays = { home: 0, away: 0 };
    for (let tick = 0; tick < 50000 && match.phase !== 'final'; tick++) {
      if (isMyPlayerOnSideline(match)) {
        const homePlays = match.teamStats.home.plays;
        const awayPlays = match.teamStats.away.plays;
        if (fastForward) advanceMyPlayerSideline(match);
        else stepMatch(match, dt);
        sidelinePlays.home += match.teamStats.home.plays - homePlays;
        sidelinePlays.away += match.teamStats.away.plays - awayPlays;
        continue;
      }
      if (match.phase === 'call') selectPlay(match, match.offense === userTeam ? 'inside-zone' : 'cover-3');
      stepMatch(match, dt, { snap: true, z: 0.4, sprint: true, tackle: true });
    }
    assert.equal(match.phase, 'final');
    const { score, stats, teamStats, clock, quarter, log } = match;
    return { score, stats, teamStats, clock, quarter, log, sidelinePlays };
  }
  const offensive = playGame('QB', 'home', true);
  assert.ok(offensive.sidelinePlays.away > 0);
  assert.equal(offensive.sidelinePlays.home, 0);
  assert.deepEqual(offensive, playGame('QB', 'home', false));
  const defensive = playGame('CB', 'away', true);
  assert.ok(defensive.sidelinePlays.away > 0);
  assert.equal(defensive.sidelinePlays.home, 0);
  assert.deepEqual(defensive, playGame('CB', 'away', false));
});

test('fast-forward stops before a playable kickoff return and never runs in Full Team', () => {
  const match = createMatch({ home, away, seed: 42, myPlayer: avatar('RB') });
  assert.equal(advanceMyPlayerSideline(match, 1), 1);
  assert.equal(match.phase, 'kick');
  assert.ok(advanceMyPlayerSideline(match, 1200) > 0);
  assert.equal(match.phase, 'live');
  assert.equal(match.returning, true);
  assert.equal(match.play.controlledId, match.play.avatarId);
  assert.equal(match.play.elapsed, 0);
  assert.equal(advanceMyPlayerSideline(match), 0);

  const fullTeam = createMatch({ home, away, seed: 42, myPlayer: avatar('QB', 'team') });
  assert.equal(advanceMyPlayerSideline(fullTeam), 0);
  assert.equal(fullTeam.kick.elapsed, 0);
});
