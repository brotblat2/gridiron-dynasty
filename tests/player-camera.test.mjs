import assert from 'node:assert/strict';
import test from 'node:test';
import { createRenderer } from '../dist/render.js';
import { createPlay } from '../dist/sim.js';

function render(play, camera, width = 390, height = 700) {
  const canvas = { getContext: () => null, getBoundingClientRect: () => ({ width, height }) };
  const renderer = createRenderer(canvas);
  renderer.render(play, { camera });
  return renderer;
}

function projectPlayer(renderer, player) {
  return renderer.project(player.x, 2.52, player.z);
}

test('MyPlayer pocket framing keeps both wide receivers in view on a phone', () => {
  const play = createPlay({ yard: 42 });
  play.avatarId = play.qb.id;
  const renderer = render(play, 'player');

  for (const slot of ['x', 'z']) {
    const receiver = play.playerById[`home-${slot}`];
    const point = projectPlayer(renderer, receiver);
    assert.ok(point.visible, `${slot} is within the camera frame`);
    assert.ok(point.x > 0 && point.x < 390);
  }
  assert.ok(renderer.screenMovement(0, 1).z > .95);
});

test('MyPlayer camera anchors to a receiver while the team controls the quarterback', () => {
  const play = createPlay({ yard: 36 });
  const receiver = play.playerById['home-x'];
  play.avatarId = receiver.id;
  play.phase = 'live';
  Object.assign(play.ball, { x: 21, z: 70, y: 8, flight: { kind: 'pass' } });

  const follow = render(play, 'player');
  const team = render(play, 'madden');
  const avatar = projectPlayer(follow, receiver);
  assert.ok(avatar.visible && avatar.x > 60 && avatar.x < 330);
  assert.notDeepEqual(avatar, projectPlayer(team, receiver));
});

test('player follow looks back toward the line for linebackers and cornerbacks', () => {
  for (const slot of ['mike', 'lcb']) {
    const play = createPlay({ yard: 50, offense: 'away' });
    const defender = play.playerById[`home-${slot}`];
    play.avatarId = defender.id;

    const renderer = render(play, 'player');
    assert.ok(projectPlayer(renderer, defender).visible);
    assert.ok(renderer.screenMovement(0, 1).z < -.95);
  }
});

test('MyPlayer uses spectator framing off field and preserves the field-goal view', () => {
  const play = createPlay({ yard: 70 });
  assert.deepEqual(projectPlayer(render(play, 'player'), play.qb), projectPlayer(render(play, 'broadcast'), play.qb));

  play.specialTeams = 'field-goal';
  assert.deepEqual(projectPlayer(render(play, 'player'), play.qb), projectPlayer(render(play, 'madden'), play.qb));
});
