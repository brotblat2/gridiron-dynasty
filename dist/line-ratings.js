import { readSeasonCsv, rosterPosition } from './historical-ratings.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const nameKey = name => (name || '').normalize('NFKD').toLowerCase().trim()
  .replace(/\s+(jr|sr|ii|iii|iv|v)\.?$/, '').replace(/[^a-z0-9]/g, '');
export const needsLineRating = player => player.position === 'OL' && player.historical?.sourceId &&
  !player.historical.lineRating && player.historical.seasonFrom == null;

export function rateOffensiveLine(snapFiles, draftCsv, season) {
  const byId = new Map();
  const byName = new Map();
  const seen = new Set();
  const weights = [1, .72, .46];
  for (const csv of snapFiles.filter(Boolean)) {
    for (const row of readSeasonCsv(csv)) {
      const year = Number(row.season);
      const weight = weights[season-year];
      const id = row.pfr_player_id;
      const snaps = Number(row.offense_snaps);
      const share = Number(row.offense_pct);
      if (!weight || row.game_type !== 'REG' || !id || rosterPosition(row.position) !== 'OL' ||
          !row.game_id || !Number.isFinite(snaps) || snaps <= 0 || share < 0 || share > 1 || !Number.isFinite(share)) continue;
      const game = id + ':' + row.game_id;
      if (seen.has(game)) continue;
      seen.add(game);
      if (!byId.has(id)) byId.set(id,{snaps:0,weightedSnaps:0,weightedShare:0,starts:0,games:0,earliest:year,latest:year});
      const line = byId.get(id);
      line.snaps += snaps;
      line.weightedSnaps += snaps * weight;
      line.weightedShare += share * snaps * weight;
      line.starts += Number(share >= .7) * weight;
      line.games++;
      line.earliest = Math.min(year,line.earliest);
      line.latest = Math.max(year,line.latest);
      const key = nameKey(row.player);
      if (key) byName.set(key,byName.has(key) && byName.get(key)!==id ? null : id);
    }
  }

  const draftByGsis = new Map();
  const draftByPfr = new Map();
  if (draftCsv) for (const row of readSeasonCsv(draftCsv)) {
    if (Number(row.season) > season || rosterPosition(row.position) !== 'OL') continue;
    if (row.gsis_id) draftByGsis.set(row.gsis_id,row);
    if (row.pfr_player_id) draftByPfr.set(row.pfr_player_id,row);
  }

  return player => {
    if (player.position !== 'OL') return null;
    const draft = draftByGsis.get(player.sourceId);
    const id = player.pfrId || draft?.pfr_player_id || byName.get(nameKey(player.name));
    const line = byId.get(id);
    const record = draft || draftByPfr.get(id);
    const career = Number(record?.to) <= season ? record : null;
    const careerGames = Number(career?.games) || 0;
    const avPerGame = careerGames ? (Number(career.w_av) || 0) / careerGames : 0;
    const draftPick = Number(player.draftPick || record?.pick) || 0;
    const prospectBonus = draftPick > 0 ? 8 * Math.exp(-(draftPick-1)/65) : 0;
    const experience = line?.weightedSnaps || 0;
    if (!line && !draftPick) return null;

    const role = line ? line.weightedShare / experience : 0;
    const regular = Math.min(1,line?.starts / 13 || 0);
    const value = clamp(avPerGame / .65,0,1) * Math.min(1,careerGames/40);
    const honors = Math.min(7, (Number(career?.allpro)||0)*2 + (Number(career?.probowls)||0)*.75);
    const overall = Math.round(clamp(61 + 8*role*Math.min(1,experience/280) + 8*regular + 18*value + honors
      + prospectBonus*(1-Math.min(.85,experience/1800)),60,97));

    return {overall, seasonFrom:line?.earliest ?? null, seasonTo:line?.latest ?? null, games:line?.games ?? null,
      lineRating:{model:1,snaps:line?.snaps ?? 0,draftPick:draftPick || null}};
  };
}

export function upgradeLineRatings(franchise, ratings) {
  if (franchise.historicalRoster?.source !== 'nflverse') return 0;
  let updated = 0;
  const repairDepth = franchise.season === 1 && franchise.week === 1 &&
    ['regular','expansion-setup'].includes(franchise.phase) && !franchise.schedule.some(game=>Number.isInteger(game.homeScore));
  for (const team of franchise.teams) {
    const chart = team.depthChart.OL;
    const oldOrder = team.roster.filter(player=>player.position==='OL').map(player=>player.id);
    if (upgrade([...team.roster,...team.practiceSquad]) && repairDepth &&
        chart.length===oldOrder.length && chart.every((id,index)=>id===oldOrder[index])) {
      const players = new Map(team.roster.map(player=>[player.id,player]));
      chart.sort((a,b)=>Number(!!players.get(b).historical)-Number(!!players.get(a).historical) ||
        players.get(b).overall-players.get(a).overall);
    }
  }
  upgrade(franchise.freeAgents);
  if (updated) franchise.historicalRoster.lineRatings = (franchise.historicalRoster.lineRatings || 0) + updated;
  return updated;

  function upgrade(players) {
    let changed = false;
    for (const player of players) {
      if (!needsLineRating(player)) continue;
      const source = player.historical;
      const rating = ratings({...player,sourceId:source.sourceId});
      if (!rating) continue;
      // The old import used 68. Carry any development since then into the new baseline.
      const change = rating.overall - 68;
      player.overall = clamp(player.overall + change,45,99);
      player.potential = clamp(player.potential + change,player.overall,99);
      Object.assign(source,{seasonFrom:rating.seasonFrom,seasonTo:rating.seasonTo,games:rating.games,lineRating:rating.lineRating});
      updated++;
      changed = true;
    }
    return changed;
  }
}
