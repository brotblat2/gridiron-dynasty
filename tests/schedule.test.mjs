import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateSchedule, validateSchedule } from '../dist/schedule.js';

function makeLeague(teamCount, seed = 0) {
  const divisionCount = teamCount >= 36 ? 5 : 4;
  const teams = ['A', 'B'].flatMap((conference, conferenceIndex) =>
    Array.from({ length: divisionCount }, (_, divisionIndex) => {
      const division = `${conference}${divisionIndex + 1}`;
      const size = teamCount === 36 && divisionIndex === 4 ? 2 : teamCount === 34 && divisionIndex === (seed + conferenceIndex) % 4 ? 5 : 4;
      return Array.from({ length: size }, (_, index) => ({
        id: `${division}-${index + 1}`, conference, division,
      }));
    }).flat());
  if (teamCount !== 32) {
    const division = teamCount >= 36 ? 'A5' : `A${seed % 4 + 1}`;
    teams.find(team => team.division === division).id = 'expansion-user';
    teams.findLast(team => team.division === division).id = 'expansion-rival';
  }
  return teams;
}

function verifySchedule(teams, fixtures) {
  const teamCount = teams.length;
  assert.equal(fixtures.length, teamCount * 17 / 2);
  assert.deepEqual(validateSchedule(teams, fixtures), []);
  const teamsById = new Map(teams.map(team => [team.id, team]));
  const gameIds = new Set();
  const weeks = new Set();
  for (const { id, week, homeId, awayId } of fixtures) {
    assert.ok(Number.isInteger(week) && week >= 1 && week <= 18);
    assert.ok(teamsById.has(homeId) && teamsById.has(awayId));
    assert.notEqual(homeId, awayId);
    assert.ok(!gameIds.has(id));
    gameIds.add(id);
    weeks.add(week);
  }
  assert.equal(weeks.size, 18);

  for (const team of teams) {
    const games = fixtures.filter(game => game.homeId === team.id || game.awayId === team.id);
    const gameWeeks = games.map(game => game.week);
    const homeGames = games.filter(game => game.homeId === team.id);
    const awayGames = games.filter(game => game.awayId === team.id);
    assert.equal(games.length, 17);
    assert.equal(new Set(gameWeeks).size, 17);
    assert.equal(Math.abs(homeGames.length - awayGames.length), 1);
    const byeWeek = Array.from({ length: 18 }, (_, index) => index + 1).find(week => !gameWeeks.includes(week));
    assert.ok(byeWeek >= 7 && byeWeek <= (teamCount === 36 ? 15 : 14));

    const opponents = games.map(game => teamsById.get(game.homeId === team.id ? game.awayId : game.homeId));
    for (const opponent of teams.filter(other => other.id !== team.id)) {
      if (team.division === opponent.division) {
        assert.equal(homeGames.filter(game => game.awayId === opponent.id).length, 1);
        assert.equal(awayGames.filter(game => game.homeId === opponent.id).length, 1);
      } else {
        assert.ok(opponents.filter(other => other.id === opponent.id).length <= 1);
      }
    }
    const outsideConference = opponents.filter(other => other.conference !== team.conference).length;
    const insideConference = opponents.filter(other =>
      other.conference === team.conference && other.division !== team.division).length;
    if (teamCount === 34) {
      assert.ok(outsideConference >= 4 && outsideConference <= 9);
      assert.ok(insideConference >= 1 && insideConference <= 7);
    } else if (teamCount === 36) {
      const international = team.division.endsWith('5');
      assert.ok(international ? outsideConference === 9 && insideConference === 6 :
        [5,6].includes(outsideConference) && [5,6].includes(insideConference));
    } else {
      assert.equal(outsideConference, 5);
      assert.equal(insideConference, 6);
    }
    if (teamCount === 40) {
      assert.equal(new Set(opponents.filter(other => other.conference === team.conference).map(other => other.division)).size, 5);
      assert.equal(new Set(opponents.filter(other => other.conference !== team.conference).map(other => other.division)).size, 5);
      assert.ok(byeWeek <= 11);
    }
  }

  if (teamCount !== 32) {
    const rivalry = fixtures.filter(({ homeId, awayId }) =>
      new Set([homeId, awayId]).has('expansion-user') && new Set([homeId, awayId]).has('expansion-rival'));
    assert.equal(rivalry.length, 2);
    assert.deepEqual(new Set(rivalry.map(game => game.homeId)), new Set(['expansion-user', 'expansion-rival']));
  }
  if (teamCount === 40) {
    for (let week = 1; week <= 18; week++) {
      assert.equal(fixtures.filter(game => game.week === week).length, week >= 7 && week <= 11 ? 16 : 20);
    }
  }
}

for (const teamCount of [32, 34, 36, 40]) {
  test(`generates 100 valid ${teamCount}-team schedules`, () => {
    for (let seed = 0; seed < 100; seed++) {
      const teams = makeLeague(teamCount, seed);
      const leagueOrder = [...teams.slice(seed % teams.length), ...teams.slice(0, seed % teams.length)].reverse();
      verifySchedule(teams, generateSchedule(leagueOrder, seed, seed % 5 + 1));
    }
  });
}

for (const teamCount of [34, 40]) {
  test(`keeps ${teamCount}-team schedules stable across team order and rotates opponents across seasons and seeds`, () => {
    const teams = makeLeague(teamCount);
    const teamById = new Map(teams.map(team => [team.id, team]));
    const opponentPairs = fixtures => fixtures.filter(({ homeId, awayId }) =>
      teamById.get(homeId).division !== teamById.get(awayId).division)
      .map(({ homeId, awayId }) => [homeId, awayId].sort().join('/')).sort();
    const first = generateSchedule(teams, 'jerusalem', 1);
    assert.deepEqual(first, generateSchedule([...teams].reverse(), 'jerusalem', 1));
    assert.notDeepEqual(opponentPairs(first), opponentPairs(generateSchedule(teams, 'jerusalem', 2)));
    assert.notDeepEqual(opponentPairs(first), opponentPairs(generateSchedule(teams, 'madrid', 1)));
    assert.ok(first.every(game => game.id.startsWith('s1-')));
  });
}

test('rejects malformed league and fixture data', () => {
  const teams = makeLeague(32);
  const fixtures = generateSchedule(teams, 9);
  const altered = fixtures.map(game => ({ ...game }));
  altered[1].id = altered[0].id;
  altered[2].week = 19;
  altered[3].awayId = altered[3].homeId;
  altered[4].awayId = 'unknown';
  const errors = validateSchedule(teams, altered);
  assert.ok(errors.some(error => /duplicate fixture ID/.test(error)));
  assert.ok(errors.some(error => /invalid week/.test(error)));
  assert.equal(errors.filter(error => /invalid teams/.test(error)).length, 2);
  assert.throws(() => generateSchedule(teams.slice(1), 0), /32, 34, 36, or 40 teams/);
  assert.throws(() => generateSchedule([...teams.slice(1), teams[1]], 0), /distinct/);
  assert.throws(() => generateSchedule(teams, 0, 1.5), /positive integer/);
  const international = makeLeague(40);
  international[0].division = 'A5';
  assert.throws(() => generateSchedule(international, 0), /division sizes/);
});
