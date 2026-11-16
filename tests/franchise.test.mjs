import test from 'node:test';
import assert from 'node:assert/strict';
import { getStadium } from '../dist/stadiums.js';
import {
  advanceSeason, advanceFreeAgency, FREE_AGENCY_ROUNDS, BASE_TEAMS, CAP_LIMIT, CITIES, COMMUNITY_TEAMS, EXPANSION_TEAMS, bobovMatchTeam, communityMatchTeams, createFranchise, draftExpansionPlayer, draftPlayer,
  getIncomingTradeOffers, acceptIncomingTradeOffer, declineIncomingTradeOffer, startFantasyDraft, draftFantasyPlayer, fantasyDraftBoard, finishFantasyDraft,
  exportFranchise, extendContract, finishDraft, finishExpansionDraft, franchiseTag, getDraftProspects, getExpansionPool, getNextGame,
  freeAgentSigningOptions, getRivalry, getUserTeam, importFranchise, loadFranchise, matchTeam, moveToPracticeSquad, promotePlayer,
  recordGame, releasePlayer, saveFranchise, scoutProspect, setStarter, signFreeAgent, simulateSeason,
  simulateUserGame, simulateWeek, standings, teamPayroll, tradePlayers, updateStadium, startExpansionProtection, startExpansionRookieDraft, startProtectedExpansionDraft, setExpansionProtection, WAVE_PROTECTED_ROSTER_LIMIT, pickOnClock, toggleDraftWatch, tradeCapPreview, getCapSheet,
} from '../dist/franchise.js';

const meetsRival = (game, franchise) => [game.homeId, game.awayId].includes(franchise.userTeamId)
  && [game.homeId, game.awayId].includes(franchise.rivalId);

test('puts the Gothams with Philadelphia and Brooklyn with Boston, including after a legacy season', () => {
  const franchise = createFranchise({ userTeamId: 'new-york', seed: 'division realignment' });
  const [gothams, brooklyn] = ['new-york', 'brooklyn'].map(id => franchise.teams.find(team => team.id === id));
  assert.equal(gothams.division, 'B1');
  assert.equal(brooklyn.division, 'A1');
  simulateSeason(franchise);
  Object.assign(gothams, { conference: 'A', division: 'A1' });
  Object.assign(brooklyn, { conference: 'B', division: 'B1' });
  franchise.rivalId = 'boston';
  advanceSeason(franchise);
  assert.equal(gothams.division, 'B1');
  assert.equal(brooklyn.division, 'A1');
  assert.equal(franchise.rivalId, 'philadelphia');
  assert.equal(franchise.schedule.filter(game => meetsRival(game, franchise)).length, 2);
});

function finishFreeAgency(franchise) {
  for (let round=1;round<=FREE_AGENCY_ROUNDS;round++) {
    assert.equal(franchise.phase,'free-agency');
    assert.equal(franchise.freeAgency.round,round);
    assert.equal(franchise.draft.cursor,0);
    advanceFreeAgency(franchise);
  }
  assert.equal(franchise.phase,'offseason');
}

function checkSeason(franchise, teamCount) {
  assert.equal(franchise.teams.length, teamCount);
  assert.equal(franchise.schedule.length, teamCount * 17 / 2);
  assert(franchise.teams.every((team) => team.roster.length === 53 && team.practiceSquad.length > 0 && teamPayroll(team) <= CAP_LIMIT));
  for (const team of franchise.teams) {
    const games = franchise.schedule.filter((game) => [game.homeId, game.awayId].includes(team.id));
    assert.equal(games.length, 17);
    assert.equal(new Set(games.map((game) => game.week)).size, 17);
  }
  const meetings = franchise.schedule.filter((game) => meetsRival(game, franchise));
  assert.equal(meetings.length, 2);
  assert(meetings.some((game) => game.homeId === franchise.userTeamId));
  assert(meetings.some((game) => game.awayId === franchise.userTeamId));
}

function finishAndCheckPlayoffs(franchise) {
  simulateSeason(franchise);
  assert.equal(franchise.phase, 'offseason');
  assert.equal(franchise.playoffs.fixtures.length, 13);
  const allSeeds = Object.values(franchise.playoffs.seeds).flat();
  assert.equal(new Set(allSeeds).size, 14);
  for (const [conference, seeds] of Object.entries(franchise.playoffs.seeds)) {
    const team = (id) => franchise.teams.find((entry) => entry.id === id);
    assert(seeds.every((id) => team(id).conference === conference));
    const divisions = franchise.teams.length >= 36 ? 5 : 4;
    assert.equal(new Set(seeds.slice(0, divisions).map((id) => team(id).division)).size, divisions);
    assert(!franchise.playoffs.fixtures.some((game) => game.stage === 'Wild Card' && [game.homeId, game.awayId].includes(seeds[0])));
  }
  assert(franchise.playoffs.fixtures.every((game) => game.homeScore !== game.awayScore));
  assert(standings(franchise).every(({ wins, losses, ties }) => wins + losses + ties === 17));
  assert(allSeeds.includes(franchise.playoffs.championId));
}

for (const cityId of [null, 'jerusalem', 'bobov']) {
  test(`plays two full ${cityId ?? 'standard'} seasons and reloads around the draft`, () => {
    const leagueOptions = cityId === 'jerusalem' ? { teamName: 'Citadels', primary: '#345678' } : {};
    let franchise = createFranchise({ cityId, seed: 'season replay', userTeamId: cityId ? undefined : 'chicago', ...leagueOptions });
    const rivalId = franchise.rivalId;
    if (cityId) {
      if (cityId === 'jerusalem') {
        assert.equal(getUserTeam(franchise).name, 'Citadels');
        assert.equal(getUserTeam(franchise).primary, '#345678');
      } else {
        const team = getUserTeam(franchise);
        assert.equal(`${team.city} ${team.name}`, 'Bobov Ballerz');
        assert.equal(getStadium(team).name, 'Boro Park Grounds');
        assert.equal(getStadium(team).id, 'bobov');
        const teamsInBothWaves = franchise.teams.filter(({ division }) => division.endsWith('5')).map(({ id }) => id)
          .concat(franchise.expansion.pending);
        assert.equal(new Set(teamsInBothWaves).size, 8);
        assert(teamsInBothWaves.every(id => EXPANSION_TEAMS.some(team => team.id === id)));
      }
      assert(franchise.teams.filter(({ conference }) => conference === 'A').length === 18);
      assert(franchise.teams.filter(({ conference }) => conference === 'B').length === 18);
      assert(BASE_TEAMS.every(({ id, division }) => franchise.teams.some(team => team.id === id && team.division === division)));
      assert(franchise.teams.some(({ id, division }) => id === rivalId && division === 'A5'));
      assert(BASE_TEAMS.every(({ id }) => franchise.teams.some((team) => team.id === id)));
      assert.equal(franchise.phase,'expansion-setup');
      assert.equal(getExpansionPool(franchise).length,0);
      const rookie=getDraftProspects(franchise)[0];
      toggleDraftWatch(franchise,rookie.id);
      scoutProspect(franchise,rookie.id);
      assert.throws(()=>startExpansionRookieDraft(franchise),/veteran/);
      assert.throws(()=>draftPlayer(franchise,rookie.id),/clock/);
      startExpansionProtection(franchise);
      assert(franchise.draft.watchlist.includes(rookie.id));
      const origin=franchise.teams.find(team=>team.id==='miami');
      const saved=origin.roster.filter(player=>franchise.expansion.protectedIds.includes(player.id)).map(player=>player.id);
      assert.equal(saved.length,WAVE_PROTECTED_ROSTER_LIMIT);
      assert.throws(()=>setExpansionProtection(franchise,origin.id,origin.roster.slice(0,43).map(player=>player.id)),/42/);
      setExpansionProtection(franchise,origin.id,saved.slice(1));
      franchise=importFranchise(exportFranchise(franchise));
      startProtectedExpansionDraft(franchise);
      assert(getExpansionPool(franchise).some(player=>player.id===saved[0]));
      assert(!getExpansionPool(franchise).some(player=>player.id===saved[1]));
      assert(!getExpansionPool(franchise).some(player=>player.id===rookie.id));
      const candidate = getExpansionPool(franchise)[0];
      draftExpansionPlayer(franchise, candidate.id);
      assert(getUserTeam(franchise).roster.some(({ id }) => id === candidate.id));
      assert(!getExpansionPool(franchise).some(({ id }) => id === candidate.id));
      assert.equal(franchise.expansion.cpuPicks.length, 1);
      assert(Object.values(franchise.expansion.otherPicks).every(picks => picks.length === 1));
      franchise = importFranchise(exportFranchise(franchise));
      finishExpansionDraft(franchise);
      assert.equal(franchise.expansion.userPicks.length, franchise.expansion.maxPicks);
      assert(Object.values(franchise.expansion.otherPicks).every(picks => picks.length === franchise.expansion.maxPicks));
      for (const source of BASE_TEAMS) {
        const selected = [...franchise.expansion.userPicks, ...franchise.expansion.cpuPicks, ...Object.values(franchise.expansion.otherPicks).flat()].filter(({ teamId }) => teamId === source.id);
        assert(selected.length <= franchise.expansion.sourceLimit);
      }
      assert.equal(franchise.phase,'expansion-rookie-ready');
      if (cityId === 'bobov') {
        const roster = getUserTeam(franchise).roster;
        assert.ok(roster.some(player => player.name === 'Mendy Gottlieb'));
        assert.ok(roster.every(player => player.bobovName));
        assert.equal(new Set(roster.map(player => player.name)).size, roster.length);
      }
      franchise=importFranchise(exportFranchise(franchise));
      assert(getDraftProspects(franchise).find(player=>player.id===rookie.id).scouted);
      startExpansionRookieDraft(franchise);
      assert.equal(pickOnClock(franchise).teamId,franchise.userTeamId);
      draftPlayer(franchise,rookie.id);
      assert(!franchise.draft.watchlist.includes(rookie.id));
      finishDraft(franchise);
      assert.equal(franchise.draft.picks.length,252);
      if (cityId === 'bobov') {
        const team = getUserTeam(franchise);
        assert.ok([...team.roster, ...team.practiceSquad].every(player => player.bobovName));
        assert.ok(matchTeam(team).players.every(player => player.bobovName));
      }
    }
    checkSeason(franchise, cityId ? 36 : 32);
    const firstSeasonSchedule = franchise.schedule.map(({ homeId, awayId }) => `${homeId}/${awayId}`);
    finishAndCheckPlayoffs(franchise);
    const recordedChampion = franchise.playoffs.championId;
    assert(franchise.history[0].playerStats.length > 20);
    franchise = importFranchise(exportFranchise(franchise));
    advanceSeason(franchise);
    assert.equal(franchise.season, 2);
    assert.equal(franchise.rivalId, rivalId);
    assert.equal(franchise.history[0].championId, recordedChampion);
    assert.equal(franchise.draft.prospects.length + franchise.draft.picks.length, cityId ? 320 : 280);
    const prospect = getDraftProspects(franchise)[0];
    const reports = franchise.draft.scoutingPoints;
    scoutProspect(franchise, prospect.id);
    assert.equal(prospect.scouting.grade, prospect.overall);
    assert.equal(franchise.draft.scoutingPoints, reports - 1);
    assert.throws(()=>draftPlayer(franchise,prospect.id),/clock/);
    franchise = importFranchise(exportFranchise(franchise));
    finishFreeAgency(franchise);
    const available = getDraftProspects(franchise)[0];
    draftPlayer(franchise, available.id);
    assert(franchise.draft.picks.some(({ playerId, teamId }) => playerId === available.id && teamId === franchise.userTeamId));
    franchise = importFranchise(exportFranchise(franchise));
    finishDraft(franchise);
    checkSeason(franchise, cityId ? 36 : 32);
    assert.equal(franchise.draft.picks.length, franchise.teams.length * 7);
    assert.notDeepEqual(franchise.schedule.map(({ homeId, awayId }) => `${homeId}/${awayId}`), firstSeasonSchedule);
    finishAndCheckPlayoffs(franchise);
    assert.equal(franchise.history.length, 2);
    assert(getRivalry(franchise).games.length >= 4);
    assert.deepEqual(getRivalry(importFranchise(exportFranchise(franchise))).games, getRivalry(franchise).games);
    advanceSeason(franchise);
    assert.equal(franchise.season, 3);
    if (cityId) {
      assert.equal(franchise.teams.length,40);
      assert.equal(franchise.expansion.wave,2);
      assert.equal(franchise.phase,'expansion-protection');
      assert.equal(franchise.rivalId,rivalId);
      assert.equal(franchise.history.length,2);
      const newcomers=Object.keys(franchise.expansion.otherPicks);
      assert.deepEqual(franchise.draft.order.slice(0,4),newcomers);
      franchise=importFranchise(exportFranchise(franchise));
      startProtectedExpansionDraft(franchise);
      assert(getExpansionPool(franchise).some(player=>player.teamId===franchise.userTeamId));
      assert.throws(()=>draftExpansionPlayer(franchise,getExpansionPool(franchise)[0].id),/no remaining/);
      finishExpansionDraft(franchise);
      assert(Object.values(franchise.expansion.otherPicks).every(picks=>picks.length===28));
      finishFreeAgency(franchise);
      assert.equal(pickOnClock(franchise).teamId,franchise.userTeamId);
      finishDraft(franchise);
      checkSeason(franchise,40);
      assert.doesNotThrow(()=>importFranchise(exportFranchise(franchise)));
    }
  });
}

test('Bobov fields a complete exhibition team of distinctly named fictional players', () => {
  assert.equal(EXPANSION_TEAMS.length, CITIES.length + COMMUNITY_TEAMS.length);
  assert.ok(EXPANSION_TEAMS.some(team => team.id === 'bobov'));
  const team = bobovMatchTeam('exhibition-test');
  assert.equal(team.id, 'bobov');
  assert.equal(team.abbr, 'BOB');
  assert.equal(team.players.length, 53);
  assert.equal(team.players.filter(player => player.position === 'QB').length, 3);
  assert.ok(team.players.some(player => player.name === 'Mendy Gottlieb'));
  assert.ok(team.players.every(player => player.bobovName));
  assert.equal(new Set(team.players.map(player => player.name)).size, 53);
  const venue = getStadium(team);
  assert.equal(venue.location, 'Borough Park, Brooklyn');
  assert.equal(venue.roof, 'dome');
  assert.deepEqual(team, bobovMatchTeam('exhibition-test'));
  assert.notDeepEqual(team.players.map(player => player.name), bobovMatchTeam('other lineup').players.map(player => player.name));
});

test('Breslov and Hilltop Youth are playable, stadium-specific community teams', () => {
  assert.deepEqual(COMMUNITY_TEAMS.map(team => team.id), ['bobov', 'breslov', 'hilltop-youth']);
  const teams = communityMatchTeams('community-test');
  assert.deepEqual(teams.map(team => team.id), COMMUNITY_TEAMS.map(team => team.id));
  assert(teams.every(team => team.players.length === 53));
  for (const [id, venueId, venueName] of [
    ['breslov', 'breslov', 'Uman Celebration Grounds'],
    ['hilltop-youth', 'hilltop-youth', 'Judean Ridge Field'],
  ]) {
    const franchise = createFranchise({ cityId: id, seed: 'community expansion test' });
    const club = getUserTeam(franchise);
    assert.equal(club.id, id);
    assert.equal(franchise.phase, 'expansion-setup');
    assert.equal(getStadium(club).id, venueId);
    assert.equal(getStadium(club).name, venueName);
  }
});

test('the seeded rival excludes the user city and is drawn from all seven remaining locations', () => {
  for (const city of CITIES) {
    const observed = new Set();
    for (let seed = 0; seed < 75; seed++) observed.add(createFranchise({ cityId: city.id, seed }).rivalId);
    assert.deepEqual(observed, new Set(CITIES.filter(({ id }) => id !== city.id).map(({ id }) => id)));
    assert.equal(createFranchise({ cityId: city.id, seed: 'stable' }).rivalId, createFranchise({ cityId: city.id, seed: 'stable' }).rivalId);
  }
});

test('manual and solo simulated games update the same schedule without replaying scores', () => {
  const franchise = createFranchise({ seed: 'manual-result', userTeamId: 'chicago' });
  const team = getUserTeam(franchise);
  const player = matchTeam(team).players.find(({ position }) => position === 'QB');
  const first = getNextGame(franchise);
  while (franchise.week < first.week) simulateWeek(franchise);
  recordGame(franchise, first.id, 17, 17, { [player.id]: { passAttempts: 21, passYards: 237 } });
  assert.equal(first.homeScore, 17);
  assert.equal(first.awayScore, 17);
  assert.equal(franchise.week, first.week + 1);
  assert.equal(standings(franchise).find(({ teamId }) => teamId === team.id).ties, 1);
  assert.equal(team.roster.find(({ id }) => id === player.id).stats.passYards, 237);
  assert.throws(() => recordGame(franchise, first.id, 3, 0), /current league week/);
  const next = getNextGame(franchise);
  while (franchise.week < next.week) simulateWeek(franchise);
  simulateUserGame(franchise, next.id);
  const recorded = [next.homeScore, next.awayScore];
  assert.equal(franchise.week, next.week);
  simulateWeek(franchise);
  assert.deepEqual([next.homeScore, next.awayScore], recorded);
});

test('lineup moves, a player trade, and free agency affect the persisted roster', () => {
  const franchise = createFranchise({ seed: 'transactions', userTeamId: 'boston' });
  const team = getUserTeam(franchise);
  const reserve = team.roster.filter(({ position }) => position === 'QB').at(-1);
  setStarter(franchise, reserve.id);
  assert.equal(matchTeam(team).players.find(({ position }) => position === 'QB').id, reserve.id);
  moveToPracticeSquad(franchise, reserve.id);
  assert(team.practiceSquad.some(({ id }) => id === reserve.id));
  promotePlayer(franchise, reserve.id);
  releasePlayer(franchise, reserve.id);
  assert(franchise.freeAgents.some(({ id }) => id === reserve.id));
  signFreeAgent(franchise, reserve.id);
  const partner = franchise.teams.find(({ id }) => id === 'miami');
  const send = team.roster.filter(({ position }) => position === 'QB').sort((a, b) => b.overall - a.overall)[1];
  const receive = partner.roster.filter(({ position }) => position === 'QB').sort((a, b) => a.overall - b.overall)[0];
  assert.throws(() => tradePlayers(franchise, { teamId: partner.id, sendIds: [send.id, send.id], receiveIds: [receive.id] }), /once/);
  tradePlayers(franchise, { teamId: partner.id, sendIds: [send.id], receiveIds: [receive.id] });
  const saved = importFranchise(exportFranchise(franchise));
  assert(getUserTeam(saved).roster.some(({ id }) => id === receive.id));
  assert(saved.teams.find(({ id }) => id === partner.id).roster.some(({ id }) => id === send.id));
});

test('free-agent signings can make a practice squad move or a cut in the same transaction', () => {
  const franchise = createFranchise({ seed:'free-agent-options' });
  const team = getUserTeam(franchise);
  const freeAgent = franchise.freeAgents.find(player => player.position === 'QB');
  const original = exportFranchise(franchise);
  const options = freeAgentSigningOptions(franchise, freeAgent.id);
  assert.equal(options.canSign, false);
  const move = options.moves.find(option => option.action === 'practice');
  assert.throws(() => signFreeAgent(franchise, freeAgent.id, { action:'practice', playerId:'missing' }), /no longer available/);
  assert.equal(exportFranchise(franchise), original);
  signFreeAgent(franchise, freeAgent.id, { action:move.action, playerId:move.player.id });
  assert(team.practiceSquad.includes(move.player));
  assert(team.roster.includes(freeAgent));
  assert.equal(team.roster.length, 53);
  assert.equal(Math.round((CAP_LIMIT-teamPayroll(team))*100)/100, move.capSpace);

  const next = franchise.freeAgents[0];
  const outgoing = team.roster.find(player => player.position === 'WR');
  outgoing.bonusPerYear = 0.25;
  const release = freeAgentSigningOptions(franchise, next.id).moves.find(option => option.action === 'release' && option.player === outgoing);
  signFreeAgent(franchise, next.id, { action:release.action, playerId:outgoing.id });
  assert(team.roster.includes(next));
  assert(franchise.freeAgents.includes(outgoing));
  assert.equal(team.deadCap, release.deadCap);
  assert.equal(Math.round((CAP_LIMIT-teamPayroll(team))*100)/100, release.capSpace);
});

test('local storage saves round-trip and malformed imported schedules are rejected', () => {
  const previous = globalThis.localStorage;
  const items = new Map();
  globalThis.localStorage = { setItem: (key, value) => items.set(key, value), getItem: (key) => items.get(key) };
  try {
    const franchise = createFranchise({ cityId: 'tokyo', seed: 54 });
    assert.equal(loadFranchise(), null);
    assert.equal(saveFranchise(franchise), true);
    assert.deepEqual(loadFranchise(), franchise);
    const corrupted = JSON.parse(exportFranchise(franchise));
    corrupted.schedule[0].homeId = corrupted.schedule[0].awayId;
    assert.throws(() => importFranchise(JSON.stringify(corrupted)), /incomplete/);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});


test('legacy 32-team saves migrate without replacing league or player IDs', () => {
  const source = createFranchise({ seed: 'old-standard', userTeamId: 'denver' });
  const legacy = JSON.parse(exportFranchise(source));
  legacy.version = 1;
  delete legacy.pickAssets;
  delete legacy.expansion;
  delete legacy.rivalId;
  for (const team of legacy.teams) {
    delete team.deadCap;
    delete team.taggedSeason;
    for (const player of [...team.roster, ...team.practiceSquad]) delete player.careerStats;
  }
  const migrated = importFranchise(JSON.stringify(legacy));
  assert.equal(migrated.version, 2);
  assert.equal(migrated.rivalId, source.rivalId);
  assert.deepEqual(migrated.schedule, source.schedule);
  assert.deepEqual(migrated.teams, source.teams);
  assert.equal(migrated.pickAssets.length, 32 * 7 * 2);
});

test('traded picks control draft selection and offseason extensions and tags carry forward', () => {
  let franchise = createFranchise({ seed: 'draft-assets', userTeamId: 'boston' });
  const partnerId = 'miami';
  const owned = (teamId) => franchise.pickAssets.find((asset) => asset.originalTeamId === teamId && asset.season === 2 && asset.round === 1);
  tradePlayers(franchise, { teamId: partnerId, sendPickIds: [owned('boston').id], receivePickIds: [owned(partnerId).id] });
  assert.equal(owned('boston').teamId, partnerId);
  assert.equal(owned(partnerId).teamId, 'boston');
  simulateSeason(franchise);
  const team = getUserTeam(franchise);
  const expiring = team.roster.filter((player) => player.years === 1 && player.age < 32);
  const extended = extendContract(franchise, expiring[0].id, 3);
  const tagged = franchiseTag(franchise, expiring[1].id);
  assert(extended.guaranteed > 0 && tagged.guaranteed > 0);
  assert.throws(() => franchiseTag(franchise, expiring[2].id), /already been used/);
  franchise = importFranchise(exportFranchise(franchise));
  advanceSeason(franchise);
  assert.equal(getUserTeam(franchise).roster.find(({ id }) => id === extended.id).years, 3);
  assert.equal(getUserTeam(franchise).roster.find(({ id }) => id === tagged.id).years, 1);
  finishFreeAgency(franchise);
  finishDraft(franchise);
  assert.equal(franchise.draft.picks.find(({ originalTeamId, round }) => originalTeamId === 'boston' && round === 1).teamId, partnerId);
  assert.equal(franchise.draft.picks.find(({ originalTeamId, round }) => originalTeamId === partnerId && round === 1).teamId, 'boston');
});

test('free agency records user and CPU signings before the draft', () => {
  let franchise=createFranchise({seed:'summer market'});
  simulateSeason(franchise);
  advanceSeason(franchise);
  const player=franchise.freeAgents.find(candidate=>freeAgentSigningOptions(franchise,candidate.id).canSign);
  assert(player);
  signFreeAgent(franchise,player.id);
  assert(franchise.freeAgency.signings.some(signing=>signing.playerId===player.id && signing.teamId===franchise.userTeamId));
  finishFreeAgency(franchise);
  franchise=importFranchise(exportFranchise(franchise));
  assert(franchise.freeAgency.complete);
  assert(franchise.freeAgency.signings.some(signing=>signing.teamId!==franchise.userTeamId));
  assert(franchise.teams.every(team=>teamPayroll(team)<=CAP_LIMIT));
});

test('incoming offers survive reload, resolve once, and expire when the inbox window changes', () => {
  let franchise=createFranchise({seed:'trade inbox'});
  const [first,second] = getIncomingTradeOffers(franchise);
  assert(first && second);
  declineIncomingTradeOffer(franchise,first.id);
  franchise=importFranchise(exportFranchise(franchise));
  assert.throws(()=>acceptIncomingTradeOffer(franchise,first.id),/no longer available/);
  const offer=getIncomingTradeOffers(franchise).find(candidate=>candidate.id===second.id);
  assert(offer);
  acceptIncomingTradeOffer(franchise,offer.id);
  assert(getUserTeam(franchise).roster.some(player=>player.id===offer.receiveIds[0]));
  assert.throws(()=>acceptIncomingTradeOffer(franchise,offer.id),/no longer available/);
  franchise.week=5;
  assert(getIncomingTradeOffers(franchise).every(candidate=>!candidate.id.startsWith('1-season-0/')));
});

test('African venues are distinct and league-wide stadium edits persist', () => {
  const franchise = Array.from({length:8},(_,seed)=>createFranchise({cityId:'lagos',seed}))
    .find(save=>save.teams.some(({id})=>id==='accra'));
  assert(franchise);
  assert.equal(getStadium(getUserTeam(franchise)).turf, 'teal');
  assert.equal(getStadium(franchise.teams.find(({ id }) => id === 'accra')).turf, 'charcoal');
  updateStadium(franchise, { teamId: 'accra', name: 'Coast Bowl', turf: 'red', roof: 'dome' });
  const loaded = importFranchise(exportFranchise(franchise));
  const venue = getStadium(loaded.teams.find(({ id }) => id === 'accra'));
  assert.equal(venue.name, 'Coast Bowl');
  assert.equal(venue.turf, 'red');
  assert.equal(venue.roof, 'dome');
  assert.throws(() => updateStadium(franchise, { turf: 'invalid' }), /listed turf/);
});

test('trade cap projections move base salary and leave remaining bonus with the original club', () => {
  const franchise=createFranchise({seed:11});
  const user=getUserTeam(franchise);
  const partner=franchise.teams.find(team=>team.id==='chicago');
  const send=user.roster.filter(player=>player.position==='WR').sort((a,b)=>b.overall-a.overall)[0];
  const receive=partner.roster.filter(player=>player.position==='WR').sort((a,b)=>a.overall-b.overall)[0];
  Object.assign(send,{salary:7,bonusPerYear:1,years:3,guaranteed:3});
  Object.assign(receive,{salary:6,bonusPerYear:.5,years:2,guaranteed:1});
  const preview=tradeCapPreview(user,partner,[send],[receive]);
  const pick=franchise.pickAssets.find(item=>item.teamId===user.id&&item.round===1);
  tradePlayers(franchise,{teamId:partner.id,sendIds:[send.id],receiveIds:[receive.id],sendPickIds:[pick.id]});
  assert.equal(user.deadCap,3);
  assert.equal(partner.deadCap,1);
  const acquired=user.roster.find(player=>player.id===receive.id);
  assert.equal(acquired.salary,5.5);
  assert.equal(acquired.years,2);
  assert.equal(getCapSheet(user)[0].capSpace,preview.user.capSpace);
  assert.equal(getCapSheet(user)[1].dead,0);
});

test('trade finder filters all requested attributes and asks for executable packages', async () => {
  const {findTradeOffers} = await import('../dist/franchise.js');
  const franchise=createFranchise({seed:'trade finder'});
  const roster=getUserTeam(franchise).roster;
  const options=findTradeOffers(franchise,{position:'RB',minOverall:75,minYears:2,maxAge:27});
  assert(options.length>0);
  const matched=franchise.teams.filter(team=>team.id!==franchise.userTeamId)
    .flatMap(team=>team.roster.filter(player=>player.position==='RB'&&player.overall>=75&&player.years>=2&&player.age<=27));
  assert.deepEqual(new Set(options.map(({player})=>player.id)),new Set(matched.map(player=>player.id)));
  for (const {teamId,player,proposal} of options.filter(offer=>offer.proposal)) {
    const copy=structuredClone(franchise);
    tradePlayers(copy,{...proposal,teamId,receiveIds:[player.id]});
    assert(getUserTeam(copy).roster.some(candidate=>candidate.id===player.id));
  }
  assert.equal(getUserTeam(franchise).roster,roster);
});

test('depth slots and full-roster practice squad swaps persist', async () => {
  const {moveDepthPlayer,swapPracticePlayer,optimizeDepthChart} = await import('../dist/franchise.js');
  const franchise=createFranchise({seed:17});
  const team=getUserTeam(franchise);
  const first=team.depthChart.OL[0];
  moveDepthPlayer(franchise,first,3);
  assert.equal(team.depthChart.OL[3],first);
  const incoming=team.practiceSquad[0];
  const outgoing=team.roster.find(player=>player.position===incoming.position);
  swapPracticePlayer(franchise,incoming.id,outgoing.id);
  assert.equal(team.roster.length,53);
  assert(team.practiceSquad.includes(outgoing));
  optimizeDepthChart(franchise,incoming.position);
  assert.deepEqual(importFranchise(exportFranchise(franchise)).teams.find(club=>club.id===team.id).depthChart,team.depthChart);
});

test('legacy contracts reprice an elite tight end and cheap late picks cannot buy him', async () => {
  const {marketSalary,freeAgentDemand} = await import('../dist/economy.js');
  const {findTradeOffers} = await import('../dist/franchise.js');
  const legacy=createFranchise({seed:'economy-demo'});
  delete legacy.economyVersion;
  const seller=legacy.teams.find(team=>team.id==='buffalo');
  const target=seller.roster.find(player=>player.position==='TE');
  Object.assign(target,{overall:94,potential:98,age:22,years:5,salary:6.1});
  const reserve=legacy.freeAgents.find(player=>player.position==='TE');
  Object.assign(reserve,{overall:94,potential:97,age:25,years:1,salary:6.1});
  const franchise=importFranchise(exportFranchise(legacy));
  const team=getUserTeam(franchise);
  const migrated=franchise.teams.find(club=>club.id===seller.id).roster.find(player=>player.id===target.id);
  assert.equal(migrated.salary,18.5);
  assert.equal(migrated.years,5);
  assert.equal(franchise.freeAgents.find(player=>player.id===reserve.id).salary,18.5);
  assert.equal(freeAgentDemand(reserve).years,4);
  assert(marketSalary({position:'QB',overall:94})>migrated.salary);
  assert(franchise.teams.every(club=>teamPayroll(club)<=CAP_LIMIT));
  assert.deepEqual(importFranchise(exportFranchise(franchise)),franchise);

  const lineman=team.roster.find(player=>player.position==='OL');
  Object.assign(lineman,{overall:80,potential:82,age:27,years:3,salary:8});
  const late=franchise.pickAssets.filter(pick=>pick.teamId===team.id&&pick.season===3&&pick.round>=5);
  const proposal={teamId:seller.id,sendIds:[lineman.id],sendPickIds:late.map(pick=>pick.id),receiveIds:[target.id]};
  // Allow enough room for the cap calculation so the rejection is about value.
  for (const player of team.roster.filter(player=>player!==lineman&&player.overall<90)) player.salary=.89;
  assert.throws(()=>tradePlayers(franchise,proposal),/young star/);
  const offer=findTradeOffers(franchise,{position:'TE',minOverall:94}).find(item=>item.player.id===target.id);
  assert(offer.proposal);
  assert(offer.proposal.sendPickIds.some(id=>franchise.pickAssets.find(pick=>pick.id===id).round===1) ||
    offer.proposal.sendIds.some(id=>team.roster.find(player=>player.id===id).overall>=89));
  tradePlayers(franchise,{...offer.proposal,teamId:seller.id,receiveIds:[target.id]});
});

test('Bobov can keep its Quick Play roster while the other expansion clubs draft veterans',()=>{
  const franchise=createFranchise({cityId:'bobov',keepBobovRoster:true,seed:31});
  const expected=bobovMatchTeam().players.map(player=>player.id).sort();
  assert.deepEqual(getUserTeam(franchise).roster.map(player=>player.id).sort(),expected);
  startExpansionProtection(franchise);
  startProtectedExpansionDraft(franchise);
  assert.throws(()=>draftExpansionPlayer(franchise,getExpansionPool(franchise)[0].id),/no remaining/);
  finishExpansionDraft(franchise);
  assert.equal(franchise.expansion.cpuPicks.length,franchise.expansion.maxPicks);
  assert.equal(franchise.expansion.userPicks.length,0);
  startExpansionRookieDraft(franchise);
  finishDraft(franchise);
  assert.deepEqual(getUserTeam(franchise).roster.map(player=>player.id).sort(),expected);
  assert.equal(createFranchise({cityId:'bobov',seed:31}).teams.find(team=>team.id==='bobov').roster.length,0);
});

test('the fantasy draft resumes in snake order and fills all rosters without Bobov players',()=>{
  const franchise=createFranchise({userTeamId:'chicago',seed:31});
  franchise.teams[0].roster[0].bobovName=true;
  const excluded=franchise.teams[0].roster[0].id;
  startFantasyDraft(franchise);
  const first=fantasyDraftBoard(franchise);
  assert.equal(first.round,1);
  assert.equal(first.teamId,'chicago');
  assert.ok(!first.players.some(player=>player.id===excluded));
  const player=first.players[0];
  draftFantasyPlayer(franchise,player.id);
  const restored=importFranchise(exportFranchise(franchise));
  const second=fantasyDraftBoard(restored);
  assert.equal(second.round,2);
  assert.equal(second.pick,65-first.pick);
  finishFantasyDraft(restored);
  assert.equal(restored.phase,'regular');
  assert.ok(getUserTeam(restored).roster.some(pick=>pick.id===player.id));
  assert.ok(restored.teams.every(team=>team.roster.length===53 && !team.roster.some(pick=>pick.bobovName)));
  assert.ok(restored.teams.every(team=>teamPayroll(team)<=CAP_LIMIT));
});
