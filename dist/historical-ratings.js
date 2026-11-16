import { jerseyNumber } from './jerseys.js';
import { ROSTER_LIMIT, STARTERS, priceImportedContracts } from './franchise.js';

// nflverse regular-season player statistics, or JSON rows with the same columns.
const aliases = Object.freeze({
  QB:'QB', RB:'RB', HB:'RB', FB:'RB', WR:'WR', TE:'TE',
  DE:'DL', DT:'DL', DL:'DL', NT:'DL', LB:'LB', OLB:'LB', ILB:'LB', MLB:'LB',
  CB:'CB', DB:'CB', S:'S', SS:'S', FS:'S', K:'K', P:'P',
  OL:'OL', C:'OL', G:'OL', OG:'OL', LG:'OL', RG:'OL', T:'OL', OT:'OL', LT:'OL', RT:'OL',
});

export function rosterPosition(value) {
  const code = String(value ?? '').trim().toUpperCase();
  return Object.hasOwn(aliases, code) ? aliases[code] : null;
}

const seasonStats = [
  'attempts','completions','passing_yards','passing_tds','passing_interceptions','interceptions','passing_epa',
  'carries','rushing_yards','rushing_tds','rushing_fumbles_lost','rushing_epa',
  'targets','receptions','receiving_yards','receiving_tds','receiving_epa',
  'def_tackles_solo','def_tackle_assists','def_sacks','def_qb_hits','def_tackles_for_loss',
  'def_interceptions','def_pass_defended','def_fumbles_forced','fg_att','fg_made','fg_made_50_59','fg_made_60_',
  'pat_att','pat_made','punt_attempts','punt_yards','punt_inside_20',
];

export function readSeasonCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], value = '', quoted = false;
  function endField() {
    row.push(value.trim());
    value = '';
  }
  function endRow() {
    endField();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (character === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; }
      else if (quoted || !value) quoted = !quoted;
      else value += character;
    } else if (!quoted && character === ',') endField();
    else if (!quoted && (character === '\n' || character === '\r')) {
      endRow();
      if (character === '\r' && text[i + 1] === '\n') i++;
    } else value += character;
  }
  if (quoted) throw new Error('A quoted field in the CSV is missing its closing quote.');
  if (value || row.length) endRow();
  const headers = rows.shift()?.map(key => key.toLowerCase()) || [];
  if (!headers.includes('season') || new Set(headers).size !== headers.length) throw new Error('Choose a CSV with a season column and unique column names.');
  if (rows.some(fields => fields.length !== headers.length)) throw new Error('One or more CSV rows have the wrong number of columns.');
  return rows.map(fields => Object.fromEntries(headers.map((key,index) => [key,fields[index]])));
}

function numeric(value) {
  if (value == null || value === '' || typeof value === 'boolean') return undefined;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= 100000 ? number : undefined;
}

function normalize(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  if (row.season_type && !['REG','REGULAR','REGULAR SEASON'].includes(String(row.season_type).toUpperCase())) return null;
  const season = numeric(row.season);
  const week = numeric(row.week);
  const sourceId = String(row.player_id ?? row.gsis_id ?? row.sourceId ?? '').trim();
  const name = String(row.player_display_name || row.name || row.player_name || '').trim();
  const position = rosterPosition(row.position);
  if (!Number.isInteger(season) || season < 1920 || season > 2100 || !position || position === 'OL' || !sourceId || sourceId.length > 100 || !name || name.length > 100 || /[\p{Cc}]/u.test(name)) return null;
  const stats = Object.fromEntries(seasonStats.map(key => [key,numeric(row[key])]).filter(([, value]) => value !== undefined));
  const number = jerseyNumber(row.jersey_number ?? row.jerseyNumber ?? row.number);
  return { season, week, sourceId, name, position, ...(number === undefined ? {} : {number}), age: numeric(row.age), games: numeric(row.games ?? row.games_played), stats };
}

export function parseHistoricalStats(text) {
  const input = String(text).replace(/^\uFEFF/, '').trim();
  if (!input) throw new Error('Choose a nonempty statistics file.');
  let rows;
  if (input.startsWith('[') || input.startsWith('{')) {
    try { rows = JSON.parse(input); }
    catch { throw new Error('Choose a valid JSON array of player-stat rows.'); }
    if (!Array.isArray(rows)) throw new Error('Choose a JSON array of player-stat rows.');
  } else rows = readSeasonCsv(input);
  const result = rows.map(normalize).filter(Boolean);
  if (!result.length) throw new Error('No supported regular-season rows found. Include player_id, player_display_name, position, season, and statistics.');
  return result;
}

function combineSeasons(records) {
  const groups = new Map();
  for (const record of records) {
    const key = JSON.stringify([record.sourceId, record.season]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  return [...groups.values()].map(group => {
    // Prefer season totals if both formats are present. Deduplicate weekly
    // records so overlapping files do not double-count production.
    const weekly = group.every(row => row.week != null);
    if (!weekly) return group.find(row => row.week == null);
    const rows = [...new Map(group.map(row => [row.week,row])).values()];
    const stats = {};
    for (const row of rows) {
      for (const [key,value] of Object.entries(row.stats)) stats[key] = (stats[key] ?? 0) + value;
    }
    return { ...rows.at(-1), games: rows.length, stats };
  });
}

function performance(row) {
  const {stats:s,position} = row;
  const sum = (...fields) => fields.reduce((total,key) => total + (s[key] || 0), 0);
  const ratio = (numerator, denominator) => denominator > 0 ? numerator / denominator : 0;
  switch (position) {
    case 'QB': {
      const attempts = sum('attempts');
      const efficiency = ratio(sum('passing_yards') + 18 * sum('passing_tds') - 40 * (s.passing_interceptions ?? s.interceptions ?? 0), attempts);
      return [attempts, efficiency + (s.passing_epa == null ? 0 : 2 * ratio(s.passing_epa, attempts)), 100];
    }
    case 'RB': {
      const carries = sum('carries');
      const targets = sum('targets');
      return [carries + targets, ratio(sum('rushing_yards','receiving_yards') + 16 * sum('rushing_tds','receiving_tds') - 28 * sum('rushing_fumbles_lost'), carries + targets), 60];
    }
    case 'WR': case 'TE': {
      const targets = sum('targets');
      return [targets, ratio(sum('receiving_yards') + 14 * sum('receiving_tds') + 2 * sum('receptions'), targets), 36];
    }
    case 'DL': case 'LB': case 'CB': case 'S': {
      const events = sum('def_tackles_solo','def_tackle_assists','def_sacks','def_pass_defended','def_interceptions','def_qb_hits','def_fumbles_forced');
      const impact = (position === 'DL' ? 9 : 6) * sum('def_sacks') + 2 * sum('def_tackles_for_loss') + 1.5 * sum('def_qb_hits')
        + (position === 'CB' || position === 'S' ? 6 : 4) * sum('def_interceptions')
        + 2.3 * sum('def_pass_defended') + 3.5 * sum('def_fumbles_forced') + sum('def_tackles_solo') + .35 * sum('def_tackle_assists');
      return [events, impact / 17, 24];
    }
    case 'K': {
      const attempts = sum('fg_att');
      return [attempts, ratio(sum('fg_made') + .2 * sum('fg_made_50_59','fg_made_60_'), attempts), 12];
    }
    case 'P': {
      const attempts = sum('punt_attempts');
      return [attempts, ratio(sum('punt_yards') + 5 * sum('punt_inside_20'), attempts), 20];
    }
    default: return [0, 0, 1];
  }
}

function percentile(sorted, value) {
  if (sorted.length < 2) return .5;
  function bound(afterEqual) {
    let low = 0, high = sorted.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (sorted[middle] < value || (afterEqual && sorted[middle] === value)) low = middle + 1;
      else high = middle;
    }
    return low;
  }
  return (bound(false) + bound(true) - 1) / (2 * (sorted.length - 1));
}

export function rateHistoricalPlayers(records, { startSeason, endSeason } = {}) {
  if (!Array.isArray(records) || !records.length) return [];
  const latest = endSeason ?? records.reduce((year,row) => Math.max(year,row.season),1920);
  const first = startSeason ?? Math.max(1920,latest - 2);
  if (!Number.isInteger(latest) || !Number.isInteger(first) || first < 1920 || latest > 2100 || first > latest) throw new Error('Choose a valid first and last season.');
  const groups = new Map();
  for (const row of combineSeasons(records.filter(row => row.season >= first && row.season <= latest))) {
    const [volume, efficiency, prior] = performance(row);
    if (volume <= 0) continue;
    if (!groups.has(row.sourceId)) groups.set(row.sourceId, []);
    groups.get(row.sourceId).push({ ...row, volume, efficiency, prior });
  }
  const candidates = [...groups.values()].map(rows => {
    rows.sort((a,b) => b.season - a.season);
    const recent = rows[0];
    const matching = rows.filter(row => row.position === recent.position);
    const weight = row => .72 ** (latest - row.season);
    const totalWeight = matching.reduce((total,row) => total + weight(row),0);
    const volume = matching.reduce((total,row) => total + weight(row) * row.volume,0);
    const efficiency = matching.reduce((total,row) => total + weight(row) * row.volume * row.efficiency,0) / volume;
    return {
      sourceId: recent.sourceId, name: recent.name, position: recent.position, age: recent.age,
      ...(recent.number === undefined ? {} : { number:recent.number }),
      seasonFrom: matching.at(-1).season, seasonTo: recent.season,
      games: matching.every(row => Number.isInteger(row.games) && row.games > 0) ? matching.reduce((total,row) => total + row.games,0) : null,
      volume, seasonVolume: volume / totalWeight, efficiency, prior: recent.prior,
    };
  });
  const cohorts = new Map();
  for (const candidate of candidates) {
    if (!cohorts.has(candidate.position)) cohorts.set(candidate.position, { efficiencies: [], volumes: [] });
    const { efficiencies, volumes } = cohorts.get(candidate.position);
    efficiencies.push(candidate.efficiency);
    volumes.push(candidate.seasonVolume);
  }
  for (const {efficiencies,volumes} of cohorts.values()) {
    efficiencies.sort((a,b)=>a-b);
    volumes.sort((a,b)=>a-b);
  }
  return candidates.map(({ volume, seasonVolume, efficiency, prior, ...candidate }) => {
    const cohort = cohorts.get(candidate.position);
    const reliability = volume / (volume + prior);
    const production = percentile(cohort.volumes, seasonVolume);
    const rate = .5 + (percentile(cohort.efficiencies, efficiency) - .5) * reliability;
    const overall = Math.round(59 + 40 * (.55 * production + .45 * rate));
    return { ...candidate, overall };
  }).sort((a,b) => b.overall - a.overall || a.name.localeCompare(b.name) || a.sourceId.localeCompare(b.sourceId));
}

export function canImportRoster(franchise) {
  return ['regular','expansion-setup'].includes(franchise.phase) && franchise.season === 1 && franchise.week === 1 &&
    !franchise.historicalRoster && !franchise.fantasyDraftComplete && !franchise.schedule.some(game => Number.isInteger(game.homeScore));
}

function clubRosterPlan(team, players) {
  const slots = [...team.roster];
  const starters = [];
  const reserve = [];
  for (const [position, minimum] of Object.entries(STARTERS)) {
    const group = players.filter(player => player.position === position);
    if (position === 'OL') group.sort((a,b)=>b.overall-a.overall);
    for (let index = 0; index < minimum; index++) starters.push({ position, player: group[index] });
    reserve.push(...group.slice(minimum));
  }
  const order = new Map(players.map((player, index) => [player, index]));
  const depth = reserve.sort((a, b) => order.get(a) - order.get(b)).map(player => ({ position: player.position, player }));
  const lineup = [...starters, ...depth].slice(0, Math.min(ROSTER_LIMIT, slots.length));
  const matches = lineup.map(entry => {
    const index = slots.findIndex(slot => slot.position === entry.position);
    return { ...entry, target: index < 0 ? null : slots.splice(index, 1)[0] };
  });
  const changes = matches.map(entry => ({ ...entry, target: entry.target ?? slots.shift() }));
  return { team, changes, slots };
}

export function applyHistoricalRoster(franchise, ratings, currentRoster, rosterSeed = franchise.seed) {
  if (!canImportRoster(franchise)) {
    throw new Error('Historical rosters can be added once, before the first result of Season 1.');
  }
  const teams = franchise.teams.filter(team=>team.roster.length && !(franchise.expansion?.keepUserRoster && team.id===franchise.userTeamId)).sort((a,b) => a.id.localeCompare(b.id));
  const rotation = [...String(rosterSeed)].reduce((value,char) => (value * 31 + char.codePointAt(0)) >>> 0,0) % teams.length;
  teams.push(...teams.splice(0,rotation));
  const sourceIds = new Set();
  const changes = [];
  function addPlayer(target, player) {
    if (!target) return;
    if (sourceIds.has(player.sourceId)) throw new Error('The roster contains a duplicate player ID.');
    sourceIds.add(player.sourceId);
    changes.push({target,player});
  }
  let plans = [];
  if (currentRoster) {
    const byClub = new Map();
    for (const player of ratings) {
      if (!byClub.has(player.teamId)) byClub.set(player.teamId, []);
      byClub.get(player.teamId).push(player);
    }
    plans = teams.filter(team => byClub.has(team.id)).map(team => clubRosterPlan(team, byClub.get(team.id)));
    for (const plan of plans) {
      for (const { target, player } of plan.changes) if (player) addPlayer(target, player);
    }
  } else {
    const playersById = new Map(teams.flatMap(team=>team.roster).map(player=>[player.id,player]));
    for (const position of new Set(ratings.map(player => player.position))) {
      const players = ratings.filter(player=>player.position===position);
      const slots = teams.map(team => ({ players: team.depthChart[position]?.map(id=>playersById.get(id)) ?? [] }));
      let index = 0;
      for (let depth = 0; depth < Math.max(...slots.map(slot => slot.players.length)) && index < players.length; depth++) {
        const order = depth % 2 ? [...slots].reverse() : slots;
        for (const slot of order) {
          const target = slot.players[depth];
          if (!target || index >= players.length) continue;
          addPlayer(target,players[index++]);
        }
      }
    }
  }
  if (!changes.length) throw new Error('No historical players matched available roster positions.');
  const rated = changes.filter(({player}) => Number.isInteger(player.seasonFrom));
  const earliest = rated.length ? Math.min(...rated.map(({player}) => player.seasonFrom)) : null;
  const latest = rated.length ? Math.max(...rated.map(({player}) => player.seasonTo)) : null;
  for (const { target, player } of changes) {
    target.name = player.name;
    const number = jerseyNumber(player.number ?? player.jerseyNumber);
    if (number !== undefined) target.number = number;
    target.overall = player.overall;
    target.potential = Math.max(player.overall, target.potential);
    if (Number.isInteger(player.age) && player.age >= 18 && player.age <= 50) target.age = player.age;
    target.historical = { sourceId: player.sourceId, seasonFrom: player.seasonFrom, seasonTo: player.seasonTo, games: player.games,
      ...(player.lineRating ? { lineRating:player.lineRating } : {}),
      ...(player.sourceTeam ? { sourceTeam: player.sourceTeam } : {}) };
  }
  for (const { team, changes: lineup, slots } of plans) {
    for (const { target, position } of lineup) target.position = position;
    team.roster = [...lineup.map(({ target }) => target), ...slots];
    team.depthChart = Object.fromEntries(Object.keys(STARTERS).map(position => [position,
      team.roster.filter(player => player.position === position).map(player => player.id)]));
  }
  priceImportedContracts(franchise);
  franchise.historicalRoster = { count: changes.length, earliest, latest };
  const message = currentRoster
    ? `${changes.length} players from the ${currentRoster.season} NFL roster joined the league.`
    : `${changes.length} historical players joined the league with ratings based on ${earliest}–${latest} regular-season statistics.`;
  if (currentRoster) Object.assign(franchise.historicalRoster, { ...currentRoster, rated: rated.length, clubs: plans.length,
    ...(changes.some(({player})=>player.lineRating) ? { lineRatings:changes.filter(({player})=>player.lineRating).length } : {}) });
  franchise.news.unshift({ season: 1, week: 1, text: message });
  return franchise.historicalRoster;
}
