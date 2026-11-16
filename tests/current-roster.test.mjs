import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCurrentRoster,fetchCurrentRoster} from '../dist/current-roster.js';
import {applyHistoricalRoster,parseHistoricalStats} from '../dist/historical-ratings.js';
import {createFranchise,exportFranchise,importFranchise} from '../dist/franchise.js';

const year = 2026;
const roster = season => [
  'season,team,status,gsis_id,full_name,position,depth_chart_position,birth_date',
  season + ',NE,ACT,00-1,Josh Example,QB,QB,1998-05-13',
  season + ',SEA,INA,00-2,Sam Example,T,LT,1999-06-15',
  season + ',SEA,ACT,00-3,Rookie Example,WR,WR,2004-02-15',
  season + ',SEA,RES,00-4,Reserve Example,WR,WR,1999-01-01',
  season + ',SEA,DEV,00-5,Practice Example,WR,WR,1999-01-01',
].join('\n');
const stats = season => [
  'season,player_id,player_display_name,position,attempts,passing_yards,passing_tds,passing_interceptions',
  season + ',00-1,Josh Example,QB,420,3550,30,7',
  season + ',00-8,Former Example,QB,350,2800,20,14',
].join('\n');

test('current NFL players join fictional rosters, with a baseline for players without matching stats', () => {
  const {players, metadata} = buildCurrentRoster(roster(year), parseHistoricalStats(stats(year - 1)), year);
  assert.equal(players.length, 3);
  assert.equal(players[0].name, 'Josh Example');
  assert.equal(players[0].seasonFrom, year - 1);
  assert.equal(players.find(player => player.sourceId === '00-2').position, 'OL');
  assert.equal(players.find(player => player.sourceId === '00-3').overall, 68);
  const franchise = createFranchise({seed:42});
  const imported = applyHistoricalRoster(franchise, players, metadata);
  assert.equal(imported.rated, 1);
  assert.equal(imported.count, 3);
  assert.equal(imported.source, 'nflverse');
  const saved = importFranchise(exportFranchise(franchise));
  assert.deepEqual(saved.historicalRoster, imported);
  assert.throws(() => applyHistoricalRoster(franchise, players, metadata), /once/);
});

test('one-tap importer loads the latest published roster and excludes mismatched season data', async () => {
  const calls = [];
  const fetcher = async path => {
    const query = new URL(path, 'https://example.test').searchParams;
    const season = Number(query.get('season'));
    const type = query.get('type');
    calls.push([type, season]);
    if (type === 'roster') return season === year ? new Response(null, {status:404}) : new Response(roster(season));
    return new Response(stats(season));
  };
  const result = await fetchCurrentRoster({fetcher, now:new Date('2026-11-13T14:00:00Z')});
  assert.equal(result.metadata.season, year - 1);
  assert.equal(result.players[0].seasonTo, year - 1);
  assert(calls.some(([type, season]) => type === 'stats' && season === 2023));
});

test('expansion setup imports active players onto their matching incumbent clubs before the rookie draft',()=>{
  const franchise=createFranchise({cityId:'lagos',seed:16});
  const {players,metadata}=buildCurrentRoster(roster(year),parseHistoricalStats(stats(year-1)),year);
  applyHistoricalRoster(franchise,players,metadata);
  assert(franchise.teams.find(team=>team.id==='boston').roster.some(player=>player.name==='Josh Example'));
  assert(franchise.teams.find(team=>team.id==='seattle').roster.some(player=>player.name==='Sam Example'));
  assert.equal(franchise.teams.find(team=>team.id==='lagos').roster.length,0);
});

test('the shared snapshot retains positional depth on the correct team in each mode', () => {
  const seed = 'shared-roster';
  const { players, metadata } = buildCurrentRoster(roster(year), parseHistoricalStats(stats(year-1)), year);
  players.push(...Array.from({ length:8 }, (_, index) => ({
    sourceId:`sea-${index}`, name:`Seattle Receiver ${index}`, position:'WR', teamId:'seattle', sourceTeam:'SEA', overall:68,
  })), { sourceId:'unknown', name:'Unassigned Example', position:'WR', overall:90 });
  const standard = createFranchise({ seed:1, rosterSeed:seed });
  const expansion = createFranchise({ cityId:'accra', seed:2, rosterSeed:seed });
  for (const franchise of [standard, expansion]) {
    applyHistoricalRoster(franchise, players, metadata, seed);
    const seattle = franchise.teams.find(team => team.id === 'seattle');
    assert.equal(seattle.roster.filter(player => player.historical?.sourceTeam === 'SEA' && player.position === 'WR').length, 9);
    assert.equal(seattle.roster.length, 53);
    assert(!franchise.teams.some(team => team.roster.some(player => player.name === 'Unassigned Example')));
    assert.doesNotThrow(() => importFranchise(exportFranchise(franchise)));
  }
  assert.deepEqual(expansion.teams.slice(0,32), standard.teams);
});

test('line estimates distinguish regular starters and reserves and upgrade an old save only once', async () => {
  const {rateOffensiveLine,upgradeLineRatings} = await import('../dist/line-ratings.js');
  const lines = ['game_id,season,game_type,player,pfr_player_id,position,offense_snaps,offense_pct',
    ...Array.from({length:17},(_,week)=>`g${week},2025,REG,Joe Starter Jr.,StartJo00,T,65,1`),
    'g1,2025,REG,Joe Reserve,ReserJo00,G,3,0.05',
    'g2,2025,POST,Joe Reserve,ReserJo00,G,68,1'].join('\n');
  const draft = ['season,gsis_id,pfr_player_id,position,pick,to,w_av,games,allpro,probowls',
    '2021,00-5,StartJo00,T,10,2025,40,64,1,1'].join('\n');
  const rate = rateOffensiveLine([lines,lines],draft,2026);
  const starter = {position:'OL',name:'Joe Starter',sourceId:'00-5'};
  const reserve = {position:'OL',name:'Joe Reserve',sourceId:'00-6'};
  assert(rate(starter).overall > rate(reserve).overall);
  assert.equal(rate(starter).lineRating.snaps,17*65);
  assert.equal(rate(reserve).lineRating.snaps,3);

  const franchise = createFranchise({seed:5});
  const club = franchise.teams.find(team=>team.id==='new-york');
  const linemen = club.roster.filter(player=>player.position==='OL');
  const [first,second] = linemen;
  Object.assign(first,{name:reserve.name,overall:68,potential:75,historical:{sourceId:reserve.sourceId}});
  Object.assign(second,{name:starter.name,overall:68,potential:80,historical:{sourceId:starter.sourceId}});
  club.depthChart.OL = linemen.map(player=>player.id);
  const originalSalary = second.salary;
  franchise.historicalRoster = {source:'nflverse',season:2026};
  assert.equal(upgradeLineRatings(franchise,rate),2);
  assert.equal(club.depthChart.OL[0],second.id);
  assert.equal(second.salary,originalSalary);
  assert.equal(upgradeLineRatings(importFranchise(exportFranchise(franchise)),rate),0);
});
