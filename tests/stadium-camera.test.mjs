import assert from 'node:assert/strict';
import test from 'node:test';
import { createRenderer } from '../dist/render.js';
import { createMatch, stepMatch } from '../dist/match.js';
import { createPlay } from '../dist/sim.js';
import { cameraSubjects, canvasSightlines, cutBobovRoof, intersectsSightline } from '../dist/stadium-camera.js';
import { crowdMotion, crowdResponse } from '../dist/bobov-crowd.js';

const home = { id: 'bobov', abbr: 'BOB', overall: 82 };
const away = { id: 'chicago', abbr: 'CHI', overall: 81 };
const cameras = ['madden', 'broadcast', 'all22', 'action', 'player'];
const sizes = [[1360, 760], [390, 700], [844, 390]];

function projectionRenderer(width, height) {
  return createRenderer({ getContext: () => null, getBoundingClientRect: () => ({ width, height }) });
}

function assertFramed(renderer, play, width, height, message) {
  for (const subject of cameraSubjects(play)) {
    const { x, y, visible } = renderer.project(...subject);
    assert.ok(visible && x > 0 && x < width && y > 0 && y < height,
      `${message}: ${subject} projects to ${x.toFixed(1)}, ${y.toFixed(1)} on ${width}×${height}`);
  }
}

test('each camera frames the ball and controls through sideline throws, goal-line plays, and replay', t => {
  let now = 50;
  t.mock.method(performance, 'now', () => now);
  for (const [width, height] of sizes) {
    for (const camera of cameras) {
      const renderer = projectionRenderer(width, height);
      const play = createPlay({ yard: 92, seed: 2 });
      const defender = play.defenders.find(player => player.slot === 'lcb');
      const settings = { home, away, camera };
      play.avatarId = defender.id;
      renderer.render(play, settings);
      assertFramed(renderer, play, width, height, camera + ' pre-snap');
      play.phase = 'live';
      play.ball.carrierId = null;
      play.ball.flight = { kind: 'pass' };
      const frames = [];
      for (let i = 0; i <= 60; i++) {
        const progress = i / 60;
        Object.assign(play.ball, {
          x: -25.5 * progress, y: 1.5 + 40 * progress * (1 - progress), z: 88 + 20 * progress,
        });
        defender.x = 24 + 2 * progress;
        defender.z = 102 + 6 * progress;
        play.elapsed = progress;
        now += 1000 / 60;
        if (i % 10 === 0) frames.push({ ...play, ball: { ...play.ball }, players: play.players.map(player => ({ ...player })) });
        renderer.render(play, settings);
        assertFramed(renderer, play, width, height, camera + ' pass');
      }
      for (const frame of frames) {
        now += 500 / 21;
        renderer.render(frame, { ...settings, camera: 'broadcast', replay: true });
        assertFramed(renderer, frame, width, height, camera + ' replay');
      }
      renderer.render(play, settings);
      assertFramed(renderer, play, width, height, camera + ' after replay');
    }
  }
});

test('all team cameras frame live kickoff and field-goal trajectories at mobile and desktop sizes', t => {
  let now = 50;
  t.mock.method(performance, 'now', () => now);
  for (const [width, height] of sizes) {
    for (const camera of cameras) {
      for (const practice of ['practiceKick', 'practiceFieldGoal']) {
        const renderer = projectionRenderer(width, height);
        const match = createMatch({ home, away, seed: 13, [practice]: true });
        const settings = { home, away, camera };
        let flightFrames = 0;
        for (let i = 0; i < 350 && match.phase === 'kick'; i++) {
          renderer.render(match.play, settings);
          if (match.kick.stage === 'flight') flightFrames++;
          assertFramed(renderer, match.play, width, height, camera + ' ' + match.kick.kind + ' ' + match.kick.stage);
          const stage = match.kick.stage;
          stepMatch(match, 1 / 60, { kick: stage === 'power' && match.kick.value > .91 ||
            stage === 'accuracy' && match.kick.value > .37, kickAim: .30 });
          now += 1000 / 60;
        }
        assert.ok(flightFrames > 20, 'kick reached flight');
      }
    }
  }
});

test('Breslov and Hilltop stadiums frame live players and the ball on every camera and screen size', () => {
  const communityHomes = [
    { id: 'breslov', abbr: 'BRV', overall: 82 },
    { id: 'hilltop-youth', abbr: 'HTY', overall: 82 },
  ];
  for (const [width, height] of sizes) {
    for (const camera of cameras) {
      for (const team of communityHomes) {
        for (const practice of ['practiceKick', 'practiceFieldGoal']) {
          const renderer = projectionRenderer(width, height);
          const match = createMatch({ home: team, away, seed: 31, [practice]: true });
          const settings = { home: team, away, camera };
          renderer.render(match.play, settings);
          assertFramed(renderer, match.play, width, height, `${team.id} ${camera} ${practice}`);
          renderer.render(match.play, { ...settings, replay: true });
          assertFramed(renderer, match.play, width, height, `${team.id} ${camera} ${practice} replay`);
        }
      }
    }
  }
});

test('the stadium cutaway removes foreground blockers and keeps stands beyond play', () => {
  const eye = [-48, 30, 48];
  const ball = [1, 10, 55];
  const blocksView = canvasSightlines(eye, [ball]);
  assert.ok(blocksView([-46, 20, 35], [-44, 31, 61]), 'near roof and framing');
  assert.ok(blocksView([-40, 23, 48], [-36, 28, 54]), 'near fans and rails');
  assert.ok(!blocksView([35, 0, 15], [51, 15, 100]), 'far bleachers');
  assert.ok(intersectsSightline(eye, ball, [-20, 15, 50], [-13, 22, 55]));
  assert.ok(!intersectsSightline(eye, ball, [8, 1, 55], [16, 12, 60]));
  assert.ok(cutBobovRoof(eye, [ball]));
  assert.ok(!cutBobovRoof([0, 17, 20], [ball]));
  assert.ok(cutBobovRoof([0, 17, 20], [[0, 25, 90]]), 'high ball above the ceiling beams');
});

test('crowd gestures share a beat and cheering responds to touchdowns', () => {
  assert.ok(crowdMotion(0, 0, 0, 0).inward > .24);
  assert.ok(crowdMotion(.25, 0, 0, 0).inward < .01);
  assert.ok(crowdMotion(.25, 0, 1, 0).sway > .15);
  assert.ok(crowdMotion(.25, 0, 2, 0).bounce > .19);
  assert.ok(crowdMotion(.25, 0, 3, 1).reach > .70);
  assert.equal(crowdResponse({ result: { type: 'touchdown' } }), 1);
  assert.equal(crowdResponse({ result: { returnTouchdown: true } }), 1);
});

test('the Bobov home default puts the controlled player closer on desktop and mobile', () => {
  for (const [width, height] of sizes) {
    const play = createPlay({ yard: 44, seed: 7 });
    const point = [play.qb.x, 1.25, play.qb.z];
    const bobov = projectionRenderer(width, height);
    const standard = projectionRenderer(width, height);
    bobov.render(play, { home, away });
    standard.render(play, { home: away, away: home });
    assertFramed(bobov, play, width, height, 'closer Bobov view');
    assert.ok(bobov.project(...point).depth < standard.project(...point).depth * .94);
    if (width < height) {
      for (const slot of ['x', 'z']) {
        const receiver = play.playerById['home-' + slot];
        const projected = bobov.project(receiver.x, 2.52, receiver.z);
        assert.ok(projected.visible && projected.x > 0 && projected.x < width);
      }
    }
  }
});
