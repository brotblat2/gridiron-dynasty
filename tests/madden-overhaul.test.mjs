import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlay, sendMotion, stepPreSnapMotion, setPassProtection, setDefenseAdjustment, stepPlay } from '../dist/sim.js';
import { createMatch, selectPlay, triggerMotion, adjustPassProtection, adjustDefensePreSnap, stepMatch } from '../dist/match.js';
import { createFranchise, matchTeam } from '../dist/franchise.js';
import { createRenderer } from '../dist/render.js';
import { playPulses } from '../dist/controls.js';

function sampleTeams() {
  const franchise = createFranchise({ seed: 'madden-overhaul-test' });
  return [matchTeam(franchise.teams[0]), matchTeam(franchise.teams[1])];
}

test('pre-snap motion moves an eligible receiver across and man defender tracks across formation', () => {
  const [home, away] = sampleTeams();
  const play = createPlay({
    yard: 35, offense: 'home', userTeam: 'home', playId: 'slants', defenseId: 'man',
    seed: 101, offenseRatings: home, defenseRatings: away,
  });
  assert.equal(sendMotion(play, 'home'), true);
  assert.ok(play.motion, 'motion state should be initialized');
  const mover = play.playerById[play.motion.playerId];
  const startX = mover.x;
  const manDefender = play.defenders.find(d => d.manTarget === mover.id);
  const defStartX = manDefender?.x;

  for (let i = 0; i < 65; i++) stepPreSnapMotion(play, 1 / 60);

  assert.ok(Math.abs(mover.x - startX) > 4, 'motion receiver should shift across formation');
  assert.equal(play.motion.active, false, 'motion should complete smoothly');
  if (manDefender) {
    assert.ok(Math.abs(manDefender.x - defStartX) > 2.5, 'man-coverage defender should trail motion receiver');
  }
});

test('pass protection adjustments configure slide protection and max-protect RB blocking', () => {
  const [home, away] = sampleTeams();
  const match = createMatch({ home, away, userTeam: 'home', seed: 202, practice: true });
  selectPlay(match, 'slants', 'home');
  assert.equal(match.phase, 'presnap');

  assert.equal(adjustPassProtection(match, 'slide-left', 'home'), true);
  assert.equal(match.play.passPro, 'slide-left');

  assert.equal(adjustPassProtection(match, 'max-protect', 'home'), true);
  assert.equal(match.play.passPro, 'max-protect');

  // Snap and step slightly to ensure play runs cleanly under max-protect
  stepMatch(match, 1 / 60, { snap: true });
  for (let i = 0; i < 40; i++) stepMatch(match, 1 / 60, {});
  assert.equal(match.phase, 'live');
});

test('defensive pre-snap adjustments reposition front, coverage depth, and assign QB spy', () => {
  const [home, away] = sampleTeams();
  const play = createPlay({
    yard: 40, offense: 'away', userTeam: 'home', playId: 'slants', defenseId: 'man',
    seed: 303, offenseRatings: away, defenseRatings: home,
  });

  const dl = play.defenders.filter(d => ['DE', 'DT'].includes(d.role));
  const avgAbsBefore = dl.reduce((s, d) => s + Math.abs(d.x), 0) / dl.length;
  assert.equal(setDefenseAdjustment(play, 'pinch-dl', 'home'), true);
  const avgAbsPinch = dl.reduce((s, d) => s + Math.abs(d.x), 0) / dl.length;
  assert.ok(avgAbsPinch < avgAbsBefore, 'pinch-dl should tighten defensive line');

  assert.equal(setDefenseAdjustment(play, 'spread-dl', 'home'), true);
  const avgAbsSpread = dl.reduce((s, d) => s + Math.abs(d.x), 0) / dl.length;
  assert.ok(avgAbsSpread > avgAbsPinch, 'spread-dl should widen defensive line');

  const cb = play.defenders.find(d => d.role === 'CB');
  const cbZBefore = cb.z;
  assert.equal(setDefenseAdjustment(play, 'press', 'home'), true);
  assert.ok(cb.z <= cbZBefore, 'press should pull corner closer to line of scrimmage');
  assert.equal(setDefenseAdjustment(play, 'cushion', 'home'), true);
  assert.ok(cb.z > cbZBefore, 'cushion should back corner off the line');

  assert.equal(setDefenseAdjustment(play, 'qb-spy', 'home'), true);
  assert.ok(play.qbSpy, 'qb-spy should designate a spy defender');
});

test('QB pump fake triggers fake event without releasing the pass', () => {
  const [home, away] = sampleTeams();
  const play = createPlay({
    yard: 35, offense: 'home', userTeam: 'home', playId: 'slants', defenseId: 'cover-2',
    seed: 404, offenseRatings: home, defenseRatings: away,
  });
  stepPlay(play, 1 / 60, { snap: true });
  for (let i = 0; i < 20; i++) stepPlay(play, 1 / 60, {});
  stepPlay(play, 1 / 60, { pumpFake: true });

  assert.equal(play.passThrown, false, 'pump fake should keep the ball in the QB hands');
  assert.ok(play.pumpFake, 'pumpFake state should be set');
  assert.equal(play.lastEvent, 'Pump fake!');
});

test('controls expose new Madden pulses and weather propagates through match and renderer', () => {
  for (const pulse of ['pumpFake', 'hitStick', 'possessionCatch', 'racCatch']) {
    assert.ok(playPulses.includes(pulse), `playPulses should include ${pulse}`);
  }

  const [home, away] = sampleTeams();
  for (const weather of ['clear', 'rain', 'snow', 'night']) {
    const match = createMatch({ home, away, userTeam: 'home', seed: 505, practice: true, weather });
    assert.equal(match.weather, weather);
    selectPlay(match, 'slants', 'home');
    assert.equal(match.play.weather, weather);
    assert.equal(triggerMotion(match, 'home'), true);
    assert.equal(adjustDefensePreSnap(match, 'show-blitz', 'away'), false, 'user cannot adjust CPU defense in solo mode');
  }
});

test('renderer draws all weather modes and live 3D jumbotron scoreboard cleanly in Canvas fallback', () => {
  const [home, away] = sampleTeams();
  const drawCalls = [];
  const ctx = new Proxy({
    fillStyle: '', strokeStyle: '', lineWidth: 1,
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
  }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => { if (prop === 'fill' || prop === 'fillRect') drawCalls.push(prop); };
    }
  });
  const canvas = {
    width: 960, height: 540, clientWidth: 960, clientHeight: 540,
    getContext(kind) { return kind === '2d' ? ctx : null; },
    getBoundingClientRect() { return { width: 960, height: 540 }; },
  };
  const renderer = createRenderer(canvas);
  for (const weather of ['clear', 'rain', 'snow', 'night']) {
    const play = createPlay({
      yard: 50, offense: 'home', userTeam: 'home', playId: 'slants', defenseId: 'cover-2',
      seed: 606, offenseRatings: home, defenseRatings: away, weather,
    });
    renderer.render(play, {
      camera: 'madden', home, away, score: { home: 21, away: 14 }, weather, firstDown: 60, quality: 'high', showRoutes: true,
    });
  }
  assert.ok(drawCalls.length > 50, 'Canvas fallback should execute geometry draws across all weather modes');
  renderer.destroy();
});
