import test from 'node:test';
import assert from 'node:assert/strict';
import {applyHistoricalRoster,parseHistoricalStats,rateHistoricalPlayers} from '../dist/historical-ratings.js';
import {createFranchise,exportFranchise,importFranchise,matchTeam} from '../dist/franchise.js';

const data = [
  'player_id,player_display_name,position,season,season_type,attempts,passing_yards,passing_tds,passing_interceptions',
  'a,"Avery, Nolan",QB,2025,REG,520,4260,34,8',
  'a,"Avery, Nolan",QB,2024,REG,500,4010,31,7',
  'b,Blake Taylor,QB,2025,REG,240,1500,7,10',
  'c,Cameron Lewis,QB,2025,REG,8,160,3,0',
  'b,Blake Taylor,QB,2025,POST,500,5000,50,0',
  'd,Devon Smith,OL,2025,REG,0,0,0,0',
].join('\r\n');

test('historical CSV ratings compare positions across seasons and dampen small samples', () => {
  const records = parseHistoricalStats(data);
  assert.equal(records.length,4);
  const [best] = rateHistoricalPlayers(records);
  assert.equal(best.name,'Avery, Nolan');
  assert.equal(best.seasonFrom,2024);
  assert.equal(best.seasonTo,2025);
  assert.equal(rateHistoricalPlayers(records,{startSeason:2025})[0].seasonFrom,2025);
  assert.throws(() => parseHistoricalStats('foo,bar\n1,2'), /season/);
});

test('weekly JSON merges and deduplicates events, with season totals taking precedence', () => {
  const row = {player_id:'qb',player_display_name:'Eli Jones',position:'QB',season:2023,week:1,attempts:30,passing_yards:250};
  const other = {...row,week:2};
  const input = parseHistoricalStats(JSON.stringify([row, other, row]));
  assert.equal(rateHistoricalPlayers(input)[0].games,2);
  const withTotal = parseHistoricalStats(JSON.stringify([row,other,{...row,week:null,games:17,attempts:400}]));
  assert.equal(rateHistoricalPlayers(withTotal)[0].games,17);
});

test('imported ratings reach actual franchise starters, survive reload, and preserve roster slots', () => {
  const franchise = createFranchise({seed:'historical import'});
  const ratings = rateHistoricalPlayers(parseHistoricalStats(data));
  const result = applyHistoricalRoster(franchise,ratings);
  assert.equal(result.count,3);
  const loaded = importFranchise(exportFranchise(franchise));
  assert(loaded.teams.every(team=>team.roster.length===53));
  const starters = loaded.teams.flatMap(team=>matchTeam(team).players.filter(player=>player.historical));
  assert.equal(starters.length,3);
  assert.equal(starters.find(player=>player.name==='Avery, Nolan').overall,ratings[0].overall);
  assert.throws(()=>applyHistoricalRoster(loaded,ratings), /once/);
});
