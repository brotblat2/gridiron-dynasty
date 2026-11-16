const WEEKS = 18;
const GAMES_PER_TEAM = 17;
const DIVISION_SIZES = {
  32: '4,4,4,4',
  34: '4,4,4,5',
  36: '2,4,4,4,4',
  40: '4,4,4,4,4',
};

function groupLeague(teams) {
  if (!Array.isArray(teams) || !Object.hasOwn(DIVISION_SIZES, teams.length)) {
    throw new Error('A schedule requires 32, 34, 36, or 40 teams.');
  }
  const conferences = new Map();
  const divisions = new Map();
  const teamById = new Map();
  for (const team of teams) {
    if (typeof team?.id !== 'string' || !team.id || teamById.has(team.id)) {
      throw new Error('Each team must have a distinct, nonempty string ID.');
    }
    if (typeof team.conference !== 'string' || !team.conference ||
        typeof team.division !== 'string' || !team.division) {
      throw new Error(`Team ${team.id} requires a conference and a division.`);
    }
    teamById.set(team.id, team);
    if (!conferences.has(team.conference)) conferences.set(team.conference, new Map());
    const conference = conferences.get(team.conference);
    if (!conference.has(team.division)) conference.set(team.division, []);
    const division = conference.get(team.division);
    divisions.set(team.id, division);
    division.push(team.id);
  }

  const expectedSizes = DIVISION_SIZES[teams.length];
  if (conferences.size !== 2 || [...conferences.values()].some(conference =>
    [...conference.values()].map(division => division.length).sort().join() !== expectedSizes)) {
    throw new Error(`Each conference must have division sizes ${expectedSizes}.`);
  }
  const conferenceIds = [...conferences.keys()].sort();
  const divisionGroups = conferenceIds.map(id => {
    const conference = conferences.get(id);
    return [...conference.keys()].sort().map(division => conference.get(division).sort());
  });
  return { teamById, divisions, divisionGroups };
}

function randomFromSeed(seed, season) {
  let state = 2166136261;
  for (const char of `${seed}|${season}`) {
    state = Math.imul(state ^ char.codePointAt(0), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function roundRobin(teamIds) {
  const order = [...teamIds];
  if (order.length % 2) order.push(null);
  return Array.from({ length: order.length - 1 }, (_, round) => {
    const games = [];
    let bye;
    for (let index = 0; index < order.length / 2; index++) {
      const first = order[index];
      const second = order[order.length - index - 1];
      if (first === null || second === null) bye = first ?? second;
      else games.push((round + index) % 2 ? [second, first] : [first, second]);
    }
    order.splice(1, 0, order.pop());
    return { games, bye };
  });
}

function standardConferenceRounds(groups, random) {
  const divisions = shuffle(groups, random).map(division => shuffle(division, random));
  // Pair the four divisions in three rounds. Two cyclic offsets against each
  // opposing division give every team six distinct opponents.
  const rounds = roundRobin([0, 1, 2, 3]).flatMap(({ games }) => {
    const firstOffset = Math.floor(random() * 4);
    const secondOffset = (firstOffset + 1 + Math.floor(random() * 3)) % 4;
    return [firstOffset, secondOffset].map(offset => games.flatMap(([first, second]) => {
      return divisions[first].map((id, index) => [id, divisions[second][(index + offset) % 4]]);
    }));
  });
  return shuffle(rounds, random);
}

function internationalConferenceRounds(groups, random) {
  const divisions = shuffle(groups, random).map(division => shuffle(division, random));
  const shifts = shuffle([1, 2, 3, 4], random);
  // For each shift, match the first half of every division to the second
  // half of another. Four shifts visit every division, and swapping the two
  // counterparts on two repeated shifts adds distinct opponents.
  const gamesForShift = (shift, swap) => divisions.flatMap(([first, second], index) => {
    const opponent = divisions[(index + shift) % divisions.length];
    return [[first, opponent[2 + swap]], [second, opponent[3 - swap]]];
  });
  const rounds = shifts.map(shift => gamesForShift(shift, 0));
  rounds.push(...shifts.slice(0, 2).map(shift => gamesForShift(shift, 1)));
  return shuffle(rounds, random);
}

function scheduleInternationalLeague(divisionGroups, random, addGames) {
  const rounds = divisionGroups.map(groups => internationalConferenceRounds(groups, random));
  const conferenceWeeks = [3, 4, 6, 12, 13, 14];
  for (const [index, week] of conferenceWeeks.entries()) {
    addGames(week, rounds.flatMap(conference => conference[index]));
  }

  const [first, second] = divisionGroups.map(groups =>
    shuffle(groups, random).map(division => shuffle(division, random)));
  const byeRounds = shuffle([0, 1, 2, 3, 4], random);
  for (const [index, round] of byeRounds.entries()) {
    for (const [group, teams] of first.entries()) {
      const opponent = second[(group + round) % second.length];
      const pairs = teams.map((id, position) => [id, opponent[position]]);
      // Moving group r in round r gives byes to right-side group 2r mod 5.
      // Both index sequences visit every group once, so the moved fixtures
      // form a complete week without giving anyone a second game or bye.
      addGames(group === round ? 16 : 7 + index, pairs);
    }
  }
}

// A graph on n teams with minimum degree n/2 has a perfect matching. First
// build a maximal matching. The sum of any two unmatched teams' degrees is at
// least n, so an existing pair must link them by an augmenting path.
function matchTeams(teamIds, canPlay, prefer) {
  const available = new Set(teamIds);
  const unmatched = [];
  const pairs = [];
  for (const first of teamIds) {
    if (!available.delete(first)) continue;
    const candidates = [...available].filter(second => canPlay(first, second));
    const second = (prefer && candidates.find(candidate => prefer(first, candidate))) ?? candidates[0];
    if (second === undefined) unmatched.push(first);
    else {
      available.delete(second);
      pairs.push([first, second]);
    }
  }

  while (unmatched.length) {
    const first = unmatched.pop();
    const second = unmatched.pop();
    const index = pairs.findIndex(([a, b]) =>
      (canPlay(first, a) && canPlay(second, b)) || (canPlay(first, b) && canPlay(second, a)));
    if (index === -1) throw new Error('Unable to match the available teams.');
    const [a, b] = pairs[index];
    if (canPlay(first, a) && canPlay(second, b)) {
      pairs[index] = [first, a];
      pairs.push([second, b]);
    } else {
      pairs[index] = [first, b];
      pairs.push([second, a]);
    }
  }
  return pairs;
}

// Augmenting paths for the balanced interconference graph. Hall's condition
// holds whenever every team can play at least half the opposite conference.
function matchConferences(first, second, canPlay) {
  const opponents = new Map();
  function findOpponent(teamId, visited) {
    for (const other of second) {
      if (visited.has(other) || !canPlay(teamId, other)) continue;
      visited.add(other);
      if (!opponents.has(other) || findOpponent(opponents.get(other), visited)) {
        opponents.set(other, teamId);
        return true;
      }
    }
    return false;
  }
  for (const teamId of first) {
    if (!findOpponent(teamId, new Set())) throw new Error('Unable to match the conferences.');
  }
  return [...opponents].map(([rightId, leftId]) => [leftId, rightId]);
}

// Reciprocal division games already balance. Connect each team to a virtual
// vertex so every remaining degree is even, then direct the edges along Euler
// tours. Removing the virtual edges leaves each team within one home game of
// its away-game count.
function assignVenues(teamIds, fixtures) {
  const virtual = Symbol('venue balance');
  const edges = new Map([...teamIds, virtual].map(id => [id, []]));
  for (const fixture of fixtures) {
    const edge = { from: fixture.homeId, to: fixture.awayId, fixture, used: false };
    edges.get(edge.from).push(edge);
    edges.get(edge.to).push(edge);
  }
  for (const id of teamIds) {
    const edge = { from: id, to: virtual, used: false };
    edges.get(id).push(edge);
    edges.get(virtual).push(edge);
  }
  const path = [virtual];
  while (path.length) {
    const id = path.at(-1);
    const edge = edges.get(id).pop();
    if (!edge) path.pop();
    else if (!edge.used) {
      const other = edge.from === id ? edge.to : edge.from;
      edge.used = true;
      if (edge.fixture) {
        edge.fixture.homeId = id;
        edge.fixture.awayId = other;
      }
      path.push(other);
    }
  }
}

export function generateSchedule(teams, seed, season = 1) {
  if (!Number.isSafeInteger(season) || season < 1) throw new Error('Season must be a positive integer.');
  const { teamById, divisions, divisionGroups } = groupLeague(teams);
  const random = randomFromSeed(seed, season);
  const expanded = teams.length === 34;
  const allTeams = shuffle([...teamById.keys()].sort(), random);
  const conferenceTeams = divisionGroups.map(groups => shuffle(groups.flat(), random));
  const fixtures = [];
  const crossDivisionFixtures = [];
  const played = new Map(allTeams.map(id => [id, new Set()]));
  const sameConference = (first, second) => teamById.get(first).conference === teamById.get(second).conference;
  const canPlay = (first, second) => divisions.get(first) !== divisions.get(second) && !played.get(first).has(second);

  function addGames(week, pairs, divisionGames = false) {
    for (const [homeId, awayId] of pairs) {
      const fixture = { week, homeId, awayId };
      fixtures.push(fixture);
      if (!divisionGames) {
        crossDivisionFixtures.push(fixture);
        played.get(homeId).add(awayId);
        played.get(awayId).add(homeId);
      }
    }
  }

  function addDivisionalRounds(rounds, weeks) {
    const halfway = rounds.length;
    for (let round = 0; round < halfway; round++) {
      addGames(weeks[round], rounds[round].games, true);
      addGames(weeks[round + halfway], rounds[round].games.map(([home, away]) => [away, home]), true);
    }
  }

  const smallDivisionWeeks = expanded ? [1, 3, 5, 6, 16, 18] : [1, 2, 5, 15, 17, 18];
  for (const groups of divisionGroups) {
    for (const division of groups.filter(group => group.length === 4)) {
      addDivisionalRounds(roundRobin(shuffle(division, random)), smallDivisionWeeks);
    }
  }

  if (expanded) {
    const bigDivisionWeeks = [1, 3, 5, 6, 7, 8, 9, 10, 16, 18];
    const [first, second] = divisionGroups.map(groups => roundRobin(shuffle(groups.find(group => group.length === 5), random)));
    addDivisionalRounds(first, bigDivisionWeeks);
    const shift = 1 + Math.floor(random() * (second.length - 1));
    const shifted = second.map((_, index) => second[(index + shift) % second.length]);
    for (let round = 0; round < second.length; round++) {
      addGames(bigDivisionWeeks[round], second[round].games, true);
      addGames(bigDivisionWeeks[round + second.length], shifted[round].games.map(([home, away]) => [away, home]), true);
      // The idle team in each five-team round plays the other idle team. A
      // nonzero rotation in the second half gives every team a new opponent.
      addGames(bigDivisionWeeks[round], [[first[round].bye, second[round].bye]]);
      addGames(bigDivisionWeeks[round + second.length], [[first[round].bye, shifted[round].bye]]);
    }

    const smallTeams = divisionGroups.map(groups => shuffle(groups.filter(group => group.length === 4).flat(), random));
    const earlyByes = new Set();
    const interconferenceWeeks = new Set(shuffle([7, 8, 9, 10], random).slice(0, 2));
    for (let offset = 0; offset < 4; offset++) {
      const week = offset + 7;
      for (const conference of smallTeams) {
        earlyByes.add(conference[offset * 2]);
        earlyByes.add(conference[offset * 2 + 1]);
      }
      const pools = smallTeams.map(conference => shuffle(conference.filter(id =>
        id !== conference[offset * 2] && id !== conference[offset * 2 + 1]), random));
      // Each pool has ten teams. Even in the second intraconference round
      // each team has at least 10 - 4 - 1 = 5 choices.
      const pairs = interconferenceWeeks.has(week)
        ? matchConferences(...pools, canPlay)
        : pools.flatMap(pool => matchTeams(pool, canPlay));
      addGames(week, pairs);
    }

    // With 17 teams per conference, use one bridge game in each otherwise
    // intraconference round. Distinct bridge teams guarantee an intraconference
    // opponent for everyone. The 16-team pools have at least eight choices.
    const usedBridgeTeams = new Set();
    for (const week of [4, 15]) {
      const [poolA, poolB] = conferenceTeams.map(conference => shuffle(conference, random));
      const firstId = poolA.find(id => !usedBridgeTeams.has(id));
      const secondId = poolB.find(id => !usedBridgeTeams.has(id) && canPlay(firstId, id));
      usedBridgeTeams.add(firstId);
      usedBridgeTeams.add(secondId);
      addGames(week, [[firstId, secondId]]);
      addGames(week, matchTeams(poolA.filter(id => id !== firstId), canPlay));
      addGames(week, matchTeams(poolB.filter(id => id !== secondId), canPlay));
    }

    const lateByes = conferenceTeams.map(conference => shuffle(conference.filter(id => !earlyByes.has(id)), random));
    for (let offset = 0; offset < 3; offset++) {
      const byeTeams = new Set(lateByes.flatMap(conference => conference.slice(offset * 3, offset * 3 + 3)));
      // Each 28-team pool allows at least 28 - 5 - 4 - 2 - 2 = 15 opponents.
      const pool = shuffle(allTeams.filter(id => !byeTeams.has(id)), random);
      addGames(11 + offset, matchTeams(pool, canPlay, sameConference));
    }
    // Prior rounds can use at most six interconference opponents per team.
    // The third matching still has at least 17 - 6 - 2 = 9 choices per team.
    for (const week of [2, 14, 17]) {
      const pools = conferenceTeams.map(conference => shuffle(conference, random));
      addGames(week, matchConferences(...pools, canPlay));
    }
  } else if (teams.length === 36) {
    const pairs = divisionGroups.map(groups => shuffle(groups.find(group => group.length === 2),random));
    addDivisionalRounds(roundRobin(pairs[0]),[1,18]);
    addDivisionalRounds(roundRobin(pairs[1]),[1,18]);
    for (const [index,week] of [2,5].entries()) {
      addGames(week,pairs[0].map((id,slot)=>[id,pairs[1][slot ^ index]]));
    }
    // Week 15 is the international bye. In week 17 each pair meets two
    // domestic clubs; the displaced domestic games move to week 16.
    const displaced = pairs.map((international,index)=>{
      const game = fixtures.find(fixture=>fixture.week===17 && divisionGroups[index].some(group=>group.includes(fixture.homeId)));
      game.week=16;
      addGames(17,[[international[0],game.homeId],[international[1],game.awayId]]);
      return new Set([game.homeId,game.awayId]);
    });
    for (const week of [3,4,6,11,12]) {
      addGames(week,conferenceTeams.flatMap(teams=>matchTeams(shuffle(teams,random),canPlay)));
    }
    const domestic = conferenceTeams.map((teams,index)=>teams.filter(id=>!pairs[index].includes(id)));
    for (const [index,week] of [7,8,9,10].entries()) {
      const pools = conferenceTeams.map((teams,side)=>shuffle(teams.filter(id=>!domestic[side].slice(index*4,index*4+4).includes(id)),random));
      addGames(week,matchConferences(...pools,canPlay));
    }
    addGames(16,matchConferences(...conferenceTeams.map((teams,index)=>shuffle(teams.filter(id=>!displaced[index].has(id)),random)),canPlay));
    for (const week of [13,14]) {
      addGames(week,matchConferences(...conferenceTeams.map(teams=>shuffle(teams,random)),canPlay));
    }
  } else if (teams.length === 40) {
    scheduleInternationalLeague(divisionGroups, random, addGames);
  } else {
    const rounds = divisionGroups.map(groups => standardConferenceRounds(groups, random));
    const conferenceWeeks = [4, 6, 8, 10, 12, 14];
    for (let index = 0; index < conferenceWeeks.length; index++) {
      addGames(conferenceWeeks[index], rounds.flatMap(conference => conference[index]));
    }

    const [first, second] = conferenceTeams;
    const byeRounds = shuffle([0, 1, 2, 3], random);
    const byeWeeks = [7, 9, 11, 13];
    // Each team faces all four opposite-conference groups. The chosen bye
    // groups (0,2,3,1) and their XOR opponents (0,3,1,2) both occur once.
    // Move those games to week 16 to give every team one bye.
    const byeGroups = [0, 2, 3, 1];
    for (let index = 0; index < byeRounds.length; index++) {
      const round = byeRounds[index];
      for (let group = 0; group < 4; group++) {
        const otherGroup = group ^ round;
        const offset = Math.floor(random() * 4);
        const pairs = first.slice(group * 4, group * 4 + 4).map((id, position) => [
          id, second[otherGroup * 4 + (position + offset) % 4],
        ]);
        addGames(group === byeGroups[round] ? 16 : byeWeeks[index], pairs);
      }
    }
    // Only four interconference opponents are used before the last matchup.
    addGames(3, matchConferences(first, second, canPlay));
  }

  assignVenues(allTeams, crossDivisionFixtures);
  fixtures.sort((first, second) => first.week - second.week ||
    Number(first.homeId > second.homeId) - Number(first.homeId < second.homeId));
  let week = 0;
  let game = 0;
  for (const fixture of fixtures) {
    if (fixture.week !== week) {
      week = fixture.week;
      game = 0;
    }
    fixture.id = `s${season}-w${week}-g${++game}`;
  }
  const errors = validateSchedule(teams, fixtures);
  if (errors.length) throw new Error(`Invalid generated schedule. ${errors.join(' ')}`);
  return fixtures;
}

export function validateSchedule(teams, fixtures) {
  let league;
  try {
    league = groupLeague(teams);
  } catch (error) {
    return [error.message];
  }
  if (!Array.isArray(fixtures)) return ['Schedule fixtures must be an array.'];

  const errors = [];
  const { teamById, divisions } = league;
  const teamRecords = new Map([...teamById.keys()].map(id => [id, {
    home: 0, away: 0, weeks: new Set(), opponents: new Map(),
  }]));
  const fixtureIds = new Set();
  const activeWeeks = new Set();
  const expectedGames = teams.length * GAMES_PER_TEAM / 2;
  if (fixtures.length !== expectedGames) errors.push(`Expected ${expectedGames} fixtures, found ${fixtures.length}.`);

  for (const fixture of fixtures) {
    const { id, week, homeId, awayId } = fixture ?? {};
    if (typeof id !== 'string' || !id || fixtureIds.has(id)) errors.push(`Missing or duplicate fixture ID ${id}.`);
    fixtureIds.add(id);
    const validWeek = Number.isInteger(week) && week >= 1 && week <= WEEKS;
    if (!validWeek) errors.push(`Fixture ${id} has invalid week ${week}.`);
    else activeWeeks.add(week);
    if (homeId === awayId || !teamRecords.has(homeId) || !teamRecords.has(awayId)) {
      errors.push(`Fixture ${id} has invalid teams ${homeId} and ${awayId}.`);
      continue;
    }
    for (const [teamId, opponent, venue] of [[homeId, awayId, 'home'], [awayId, homeId, 'away']]) {
      const record = teamRecords.get(teamId);
      if (validWeek) {
        if (record.weeks.has(week)) errors.push(`${teamId} has multiple games in week ${week}.`);
        record.weeks.add(week);
      }
      record[venue]++;
      if (!record.opponents.has(opponent)) record.opponents.set(opponent, { home: 0, away: 0 });
      record.opponents.get(opponent)[venue]++;
    }
  }

  if (activeWeeks.size !== WEEKS) errors.push(`Expected fixtures in ${WEEKS} weeks, found ${activeWeeks.size}.`);
  for (const [id, record] of teamRecords) {
    if (record.home + record.away !== GAMES_PER_TEAM) errors.push(`${id} must play ${GAMES_PER_TEAM} games.`);
    if (record.weeks.size !== WEEKS - 1) errors.push(`${id} must have exactly one bye.`);
    if (Math.abs(record.home - record.away) !== 1) errors.push(`${id} has an invalid home/away balance.`);
    for (const opponent of divisions.get(id)) {
      if (opponent === id) continue;
      const counts = record.opponents.get(opponent);
      if (counts?.home !== 1 || counts?.away !== 1) errors.push(`${id} must host and visit division opponent ${opponent}.`);
    }
    for (const [opponent, counts] of record.opponents) {
      if (divisions.get(opponent) !== divisions.get(id) && counts.home + counts.away !== 1) {
        errors.push(`${id} repeats nondivisional opponent ${opponent}.`);
      }
    }
  }
  return errors;
}
