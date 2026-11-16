import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAREER_POSITIONS, COMBINE_EVENTS, advanceCareerSeason, careerFixture, careerGoals, careerInterview,
  careerPlayer, careerUpgrades, createCareer, draftProjection, draftProspect, loadCareer,
  recordCareerGame, recordCombineEvent, saveCareer, scoreCombineRep, upgradeCareerRating,
} from '../dist/myplayer.js';

const goodQuarterback = { snaps: 17, passAttempts: 10, completions: 8, passYards: 83, passTDs: 2, interceptions: 0 };

function nextResult(career, stats = goodQuarterback, score = [21, 14]) {
  const fixture = careerFixture(career);
  const [teamScore, opponentScore] = score;
  const scoreboard = fixture.userTeam === 'home' ? { home: teamScore, away: opponentScore } : { home: opponentScore, away: teamScore };
  return { seed: fixture.seed, phase: 'final', score: scoreboard, stats: { [fixture.myPlayer.id]: stats } };
}

function completeCombine(career, performWell = true) {
  for (const event of COMBINE_EVENTS) {
    recordCombineEvent(career, event.id, Array(event.attempts).fill(performWell ? event.target : 0));
  }
}

test('Every supported build launches a full national championship with the chosen avatar and real on-field rival', () => {
  for (const [position, { archetypes }] of Object.entries(CAREER_POSITIONS)) {
    for (const { id: archetype } of archetypes) {
      const career = createCareer({ name: '  Alex   Example ', position, archetype, number: 0, programId: 'red-rock', control: 'team', seed: 1 });
      const game = careerFixture(career);
      assert.equal(game.title, 'National Championship');
      assert.equal(game.home.id, 'red-rock');
      assert.notEqual(game.away.id, game.home.id);
      assert.equal(game.away.players.find(player => player.position === position).name.length > 0, true);
      assert.equal(game.playoff, true);
      assert.equal(game.myPlayer.name, 'Alex Example');
      assert.equal(game.myPlayer.position, position);
      assert.equal(game.myPlayer.number, 0);
      assert.equal(game.myPlayer.control, 'team');
      assert.ok(careerGoals(career).length);
    }
  }
  assert.throws(() => createCareer({ name: 'A', position: '__proto__' }), /Choose a position/);
  assert.throws(() => createCareer({ name: 'A', position: 'RB', archetype: 'pocket' }), /Choose a build/);
});

test('Results advance only after a valid final, grade the player, and cannot pay XP twice', () => {
  const career = createCareer({ name: 'Alex', seed: 19 });
  const match = nextResult(career);
  assert.throws(() => recordCareerGame(career, { ...match, phase: 'live' }), /Finish the current/);
  assert.throws(() => recordCareerGame(career, { ...match, seed: match.seed + 1 }), /Finish the current/);
  assert.equal(career.stage, 'college');
  assert.equal(career.xp, 0);
  const result = recordCareerGame(career, match);
  assert.equal(career.stage, 'combine');
  assert.equal(result.grade, 'A+');
  assert.equal(result.outcome, 'Win');
  assert.equal(result.goals.every(goal => goal.complete), true);
  assert.equal(career.college.result, result);
  assert.throws(() => recordCareerGame(career, match), /Finish the current/);
  assert.equal(career.xp, result.xp);
  assert.equal(career.story[0].title, 'Champions');
  const upgrade = careerUpgrades(career).find(item => item.key === 'passing');
  assert.equal(upgrade.available, true);
  assert.equal(upgradeCareerRating(career, 'passing'), upgrade.value + 1);
  assert.equal(careerPlayer(career).ratings.passing, upgrade.value + 1);
  assert.throws(() => upgradeCareerRating(career, 'passing'), /skill points/);
});

test('Timing reps and an interview change combine marks and deterministic draft position', () => {
  const strong = createCareer({ name: 'Alex', seed: 81 });
  const weak = createCareer({ name: 'Alex', seed: 81 });
  recordCareerGame(strong, nextResult(strong));
  recordCareerGame(weak, nextResult(weak, { snaps: 12, interceptions: 3 }, [0, 17]));
  assert.throws(() => draftProspect(strong), /Complete all combine/);
  const dash = COMBINE_EVENTS[0];
  assert.equal(scoreCombineRep(dash.id, dash.target), 100);
  assert.equal(scoreCombineRep(dash.id, 0), 0);
  assert.throws(() => scoreCombineRep(dash.id, NaN), /drill lane/);
  assert.throws(() => recordCombineEvent(strong, dash.id, []), /Finish every rep/);
  const before = draftProjection(strong).score;
  assert.equal(careerInterview(strong, 'compete').stock, 4);
  assert.equal(draftProjection(strong).score, before + 4);
  assert.throws(() => careerInterview(strong, 'team'), /unavailable/);
  completeCombine(strong);
  completeCombine(weak, false);
  assert.throws(() => recordCombineEvent(strong, dash.id, [0, 0, 0]), /unavailable/);
  assert.ok(strong.combine.forty.result < weak.combine.forty.result);
  assert.ok(strong.combine.bench.result > weak.combine.bench.result);
  assert.equal(strong.stage, 'draft');
  const goodDraft = draftProspect(strong);
  const lateDraft = draftProspect(weak);
  assert.ok(goodDraft.overall < lateDraft.overall);
  assert.equal(goodDraft.overall, (goodDraft.round - 1) * 32 + goodDraft.pick);
  assert.deepEqual(lateDraft.board.map(pick => pick.overall), [lateDraft.overall - 3, lateDraft.overall - 2, lateDraft.overall - 1]);
  assert.equal(lateDraft.board.every(pick => pick.team.id === pick.teamId), true);
  assert.throws(() => draftProspect(strong), /Complete all combine/);
});

test('Pro career records only the avatar, schedules seventeen games per year, and preserves career totals', () => {
  const career = createCareer({ name: 'Alex', position: 'LB', seed: 5 });
  const stats = { snaps: 18, tackles: 5, sacks: 2, passBreakups: 1 };
  recordCareerGame(career, nextResult(career, stats));
  completeCombine(career);
  const draft = draftProspect(career);
  assert.equal(career.schedule.length, 17);
  assert.equal(new Set(career.schedule.map(game => game.week)).size, 17);
  assert.ok(career.schedule.some(game => [game.homeId, game.awayId].includes(draft.rivalTeamId)));
  for (let weekIndex = 0; weekIndex < 17; weekIndex++) {
    const match = nextResult(career, stats);
    match.stats.teammate = { tackles: 100 };
    recordCareerGame(career, match);
    assert.throws(() => recordCareerGame(career, match), /Finish the current/);
  }
  assert.equal(career.stage, 'offseason');
  assert.equal(careerFixture(career), null);
  assert.equal(career.seasonSummaries[0].wins, 17);
  assert.equal(career.seasonStats.tackles, 85);
  assert.equal(career.careerStats.tackles, 85);
  assert.ok(career.story.some(item => item.title === 'Another scouting report'));
  advanceCareerSeason(career);
  assert.equal(career.season, 2);
  assert.equal(career.schedule.length, 17);
  assert.equal(career.seasonStats.tackles, undefined);
  assert.equal(career.careerStats.tackles, 85);
});

test('Career save restores controls, story, and progress, and ignores damaged saves', () => {
  const saved = new Map();
  const storage = { setItem: (key, value) => saved.set(key, value), getItem: key => saved.get(key) };
  assert.equal(loadCareer(storage), null);
  const career = createCareer({ name: 'Alex', seed: 18, control: 'team' });
  recordCareerGame(career, nextResult(career));
  careerInterview(career, 'film');
  const event = COMBINE_EVENTS[0];
  recordCombineEvent(career, event.id, Array(event.attempts).fill(event.target));
  assert.equal(saveCareer(career, storage), true);
  assert.deepEqual(loadCareer(storage), career);
  saved.set([...saved.keys()][0], '{broken');
  assert.equal(loadCareer(storage), null);
});
