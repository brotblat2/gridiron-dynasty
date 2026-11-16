import { ACTIVE_MINIMUM, ECONOMY_VERSION, marketSalary, freeAgentDemand, playerTradeValue, pickTradeValue, tradeAsk, hasPremiumAsset, rookieContractTerms } from './economy.js';
import { generateSchedule, validateSchedule } from './schedule.js';
import { normalizeStadiumSettings } from './stadiums.js';

export const CAP_LIMIT = 301.2;
export const ROSTER_LIMIT = 53;
export const PRACTICE_SQUAD_LIMIT = 16;
export const POSITIONS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S', 'K', 'P'];

const VERSION = 2;
const SAVE_KEY = 'gridiron-dynasty-franchise-v2';
const PREVIOUS_SAVE_KEY = 'gridiron-dynasty-franchise-v1';
const REGULAR_WEEKS = 18;
const ROSTER_COUNTS = { QB: 3, RB: 4, WR: 6, TE: 3, OL: 10, DL: 9, LB: 7, CB: 5, S: 4, K: 1, P: 1 };
export const STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, DL: 4, LB: 3, CB: 2, S: 2, K: 1, P: 1 };
const STAGES = ['Wild Card', 'Divisional', 'Conference Championship', 'Championship'];
const EXPANSION_PICKS = 20;
const WAVE_EXPANSION_PICKS = 28;
export const SECOND_EXPANSION_SEASON = 3;
export const PROTECTED_ROSTER_LIMIT = 36;
export const WAVE_PROTECTED_ROSTER_LIMIT = 42;
const LEGACY_EXPANSION_SOURCE_LIMIT = 2;
const EXPANSION_SOURCE_LIMIT = 5;
const DRAFT_ROUNDS = 7;
export const FREE_AGENCY_ROUNDS = 3;
const REPLACEMENT_SALARY = ACTIVE_MINIMUM;
const FIRST_NAMES = ['Aaron', 'Adrian', 'Andre', 'Antonio', 'Austin', 'Blake', 'Brandon', 'Cameron', 'Carson', 'Cedric', 'Chase', 'Christian', 'Cole', 'Connor', 'Corey', 'Darius', 'Derek', 'Devin', 'Donovan', 'Drew', 'Elias', 'Evan', 'Gabriel', 'Grant', 'Isaac', 'Isaiah', 'Jalen', 'James', 'Jared', 'Jason', 'Jayden', 'Jonah', 'Jordan', 'Joshua', 'Kai', 'Kendrick', 'Kenny', 'Landon', 'Leo', 'Malcolm', 'Marcus', 'Mason', 'Miles', 'Nathan', 'Noah', 'Omar', 'Quentin', 'Reed', 'Roman', 'Sean', 'Shane', 'Tanner', 'Tristan', 'Tyler', 'Victor', 'Wesley', 'Xavier', 'Zachary'];
const LAST_NAMES = ['Adams', 'Alexander', 'Allen', 'Anderson', 'Baker', 'Banks', 'Bennett', 'Brooks', 'Bryant', 'Campbell', 'Carter', 'Coleman', 'Collins', 'Cook', 'Cooper', 'Cruz', 'Daniels', 'Davis', 'Edwards', 'Ellis', 'Evans', 'Fisher', 'Foster', 'Garcia', 'Gibson', 'Gordon', 'Grant', 'Green', 'Hall', 'Harris', 'Henderson', 'Hill', 'Howard', 'Hughes', 'Jackson', 'James', 'Jenkins', 'Johnson', 'Jones', 'Kelly', 'King', 'Lewis', 'Marshall', 'Martin', 'Miller', 'Mitchell', 'Moore', 'Morgan', 'Morris', 'Nelson', 'Parker', 'Perry', 'Reed', 'Robinson', 'Ross', 'Russell', 'Sanders', 'Scott', 'Smith', 'Stewart', 'Taylor', 'Thomas', 'Thompson', 'Walker', 'Washington', 'White', 'Williams', 'Wilson', 'Young'];

const BOBOV_FIRST_NAMES = [
  'Aharon', 'Avraham', 'Benzion', 'Chaim', 'Dovid', 'Eliyahu', 'Hershel', 'Leibel', 'Meir', 'Mendy',
  'Moshe', 'Naftali', 'Nochum', 'Pinchos', 'Shimon', 'Shlomo', 'Shmuel', 'Tzvi', 'Yaakov', 'Yechiel',
  'Yehuda', 'Yisroel', 'Yitzchok', 'Yoel', 'Yosef', 'Yossi', 'Zalman', 'Zev',
];
const BOBOV_LAST_NAMES = [
  'Adler', 'Berger', 'Blum', 'Braun', 'Deutsch', 'Feldman', 'Fried', 'Friedman', 'Gluck', 'Goldberger',
  'Gottlieb', 'Greenfeld', 'Gross', 'Grunwald', 'Hershkowitz', 'Katz', 'Klein', 'Krausz', 'Landau',
  'Lefkowitz', 'Rosenbaum', 'Roth', 'Rubin', 'Schwartz', 'Steinmetz', 'Taub', 'Weiss', 'Wieder',
];

const cityRecord = ([id, city, name, abbr, primary, secondary, stadium, market = 'Large']) => (
  { id, city, name, abbr, primary, secondary, stadium, market }
);

export const CITIES = [
  ['madrid', 'Madrid', 'Toros', 'MAD', '#a82435', '#eab83d', 'Castellana Stadium'],
  ['london', 'London', 'Sentinels', 'LON', '#223966', '#dfb46a', 'Thames Stadium'],
  ['jerusalem', 'Jerusalem', 'Lions', 'JER', '#3458a5', '#e8bb65', 'Judea Stadium'],
  ['paris', 'Paris', 'Royals', 'PAR', '#392b70', '#f1c35e', 'Seine Stadium'],
  ['beijing', 'Beijing', 'Dragons', 'BEI', '#a71830', '#f1c443', 'Imperial Stadium'],
  ['tokyo', 'Tokyo', 'Thunder', 'TOK', '#342c8b', '#ef6a59', 'Tokyo Bay Stadium'],
  ['lagos', 'Lagos', 'Breakers', 'LOS', '#176563', '#fac97b', 'Lagos Lagoon Stadium'],
  ['accra', 'Accra', 'Goldwings', 'ACC', '#503f20', '#f5cb5b', 'Golden Coast Stadium'],
].map((row) => cityRecord([...row, 'International']));

export const BOBOV_BALLERZ = cityRecord([
  'bobov', 'Bobov', 'Ballerz', 'BOB', '#222c43', '#e8dbbd', 'Boro Park Grounds', 'Brooklyn',
]);
export const BRESLOV_TEAM = cityRecord([
  'breslov', 'Uman', 'Breslov', 'BRV', '#1769df', '#f4c543', 'Uman Celebration Grounds', 'Community',
]);
export const HILLTOP_YOUTH = cityRecord([
  'hilltop-youth', 'Hilltop', 'Youth', 'HTY', '#5b7040', '#c9874d', 'Judean Ridge Field', 'Community',
]);
export const COMMUNITY_TEAMS = [BOBOV_BALLERZ, BRESLOV_TEAM, HILLTOP_YOUTH];
export const EXPANSION_TEAMS = [...CITIES, ...COMMUNITY_TEAMS];
const expansionChoices = selectedId => COMMUNITY_TEAMS.some(team => team.id === selectedId) ? EXPANSION_TEAMS : CITIES;

export const BASE_TEAMS = [
  ['new-york', 'New York', 'Gothams', 'NYG', '#223979', '#db3d42', 'Hudson Field'],
  ['boston', 'Boston', 'Minutemen', 'BOS', '#203151', '#e33e48', 'Commonwealth Field'],
  ['buffalo', 'Buffalo', 'Stampede', 'BUF', '#2454a2', '#d84753', 'Niagara Field', 'Mid-size'],
  ['miami', 'Miami', 'Waves', 'MIA', '#087d87', '#ff8c4a', 'Biscayne Stadium'],
  ['pittsburgh', 'Pittsburgh', 'Forgers', 'PIT', '#262735', '#f6be3d', 'Three Rivers Field'],
  ['baltimore', 'Baltimore', 'Nightwings', 'BAL', '#47308d', '#c6a44b', 'Harbor Bowl'],
  ['cleveland', 'Cleveland', 'Hammers', 'CLE', '#653629', '#f4853b', 'Lake Erie Field', 'Mid-size'],
  ['cincinnati', 'Cincinnati', 'Rivercats', 'CIN', '#bc4221', '#28262d', 'Queen City Stadium', 'Mid-size'],
  ['houston', 'Houston', 'Apollos', 'HOU', '#214665', '#d94b57', 'Launchpad Field'],
  ['indianapolis', 'Indianapolis', 'Racers', 'IND', '#20568d', '#bce0ed', 'Speedway Stadium', 'Mid-size'],
  ['jacksonville', 'Jacksonville', 'Corsairs', 'JAX', '#176b65', '#d9a546', 'Riverport Stadium', 'Mid-size'],
  ['nashville', 'Nashville', 'Copperheads', 'NSH', '#773e39', '#e09248', 'Cumberland Field', 'Mid-size'],
  ['kansas-city', 'Kansas City', 'Cyclones', 'KC', '#ad2845', '#f4bb47', 'Prairie Bowl', 'Mid-size'],
  ['denver', 'Denver', 'Summit', 'DEN', '#225580', '#ee7440', 'Mile High Summit'],
  ['las-vegas', 'Las Vegas', 'Vipers', 'LV', '#333746', '#8cdc7a', 'Silver Strip Stadium'],
  ['san-diego', 'San Diego', 'Surge', 'SD', '#246d9f', '#f5c85e', 'Pacific Bowl'],
  ['philadelphia', 'Philadelphia', 'Liberty', 'PHI', '#176350', '#cad7d0', 'Independence Field'],
  ['brooklyn', 'Brooklyn', 'Bridges', 'BRK', '#584788', '#f0b550', 'East River Stadium'],
  ['dallas', 'Dallas', 'Wranglers', 'DAL', '#263d68', '#abb7c9', 'Lone Star Stadium'],
  ['washington', 'Washington', 'Guard', 'WAS', '#813948', '#e5b753', 'Potomac Stadium'],
  ['chicago', 'Chicago', 'Bruins', 'CHI', '#253c69', '#ef7749', 'Lakefront Field'],
  ['detroit', 'Detroit', 'Motorheads', 'DET', '#245d7a', '#c1cbd4', 'Motor City Field'],
  ['minneapolis', 'Minneapolis', 'Frost', 'MIN', '#55418d', '#edc65b', 'North Star Stadium'],
  ['milwaukee', 'Milwaukee', 'Lumberjacks', 'MIL', '#236a4b', '#f8c952', 'Timber Field', 'Mid-size'],
  ['atlanta', 'Atlanta', 'Phoenix', 'ATL', '#9f2e46', '#b4bdce', 'Peachtree Stadium'],
  ['charlotte', 'Charlotte', 'Cougars', 'CLT', '#236b96', '#8ed6de', 'Piedmont Field', 'Mid-size'],
  ['new-orleans', 'New Orleans', 'Brass', 'NO', '#33333b', '#d4aa60', 'Crescent Dome', 'Mid-size'],
  ['tampa-bay', 'Tampa Bay', 'Privateers', 'TB', '#a12d3e', '#f19258', 'Gulf Coast Bowl'],
  ['los-angeles', 'Los Angeles', 'Stars', 'LA', '#304f9d', '#f0c855', 'Sunset Stadium'],
  ['san-francisco', 'San Francisco', 'Goldrush', 'SF', '#ae3048', '#e2ba74', 'Golden Gate Field'],
  ['seattle', 'Seattle', 'Orcas', 'SEA', '#224c67', '#95cf57', 'Puget Sound Stadium'],
  ['phoenix', 'Phoenix', 'Firebirds', 'PHX', '#932c49', '#e88257', 'Sonoran Stadium'],
].map((row, index) => {
  const conference = row[0] === 'new-york' || (index >= 16 && row[0] !== 'brooklyn') ? 'B' : 'A';
  return { ...cityRecord(row), conference, division: `${conference}${Math.floor(index % 16 / 4) + 1}` };
});

function random(...values) {
  let state = 2166136261;
  for (const char of values.join('|')) {
    state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function integer(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function pick(rng, values) {
  return values[Math.floor(rng() * values.length)];
}

function money(amount) {
  return Math.round(amount * 100) / 100;
}

function playerFor(rng, id, position, overall, rookie = false) {
  const age = rookie ? integer(rng, 21, 23) : integer(rng, 22, position === 'K' || position === 'P' ? 38 : 34);
  const potential = clamp(overall + integer(rng, 0, rookie ? 15 : Math.max(2, 33 - age)), overall, 99);
  return {
    id,
    name: `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`,
    position, overall, potential, age, salary:marketSalary({position,overall}),
    years: rookie ? 4 : integer(rng, 1, 5),
    experience: rookie ? 0 : Math.max(0, age - 22 + integer(rng, -1, 0)),
    stats: {},
    careerStats: {},
  };
}

function nameBobovPlayer(team, player, seed) {
  if (team.id !== BOBOV_BALLERZ.id || player.historical || player.bobovName) return;
  const members = [...team.roster, ...team.practiceSquad];
  const used = new Set(members.filter(member => member !== player).map(member => member.name));
  const firstName = 'Mendy Gottlieb';
  if (!members.some(member => member.bobovName) && !used.has(firstName)) {
    player.name = firstName;
  } else {
    // Choose a fictional name without consuming the roster or gameplay random stream.
    const combinations = BOBOV_FIRST_NAMES.length * BOBOV_LAST_NAMES.length;
    let index = Math.floor(random(seed, player.id, 'Bobov name')() * combinations);
    for (let attempts = 0; attempts < combinations; attempts++) {
      const given = BOBOV_FIRST_NAMES[Math.floor(index / BOBOV_LAST_NAMES.length)];
      const family = BOBOV_LAST_NAMES[index % BOBOV_LAST_NAMES.length];
      const candidate = `${given} ${family}`;
      if (!used.has(candidate)) {
        player.name = candidate;
        break;
      }
      index = (index + 1) % combinations;
    }
  }
  player.bobovName = true;
}

function rebuildDepthChart(team) {
  const previous = team.depthChart || {};
  team.depthChart = Object.fromEntries(POSITIONS.map((position) => {
    const players = team.roster.filter((player) => player.position === position).sort((a, b) => b.overall - a.overall);
    const ids = players.map((player) => player.id);
    const ordered = (previous[position] || []).filter((id) => ids.includes(id));
    return [position, [...ordered, ...ids.filter((id) => !ordered.includes(id))]];
  }));
}

function buildTeam(identity, seed, expansion = false) {
  const rng = random(seed, identity.id, 'initial roster');
  const roster = [];
  const practiceSquad = [];
  const strength = integer(rng, -4, 6);
  if (!expansion) {
    for (const [position, count] of Object.entries(ROSTER_COUNTS)) {
      for (let slot = 0; slot < count; slot++) {
        const firstLine = slot < STARTERS[position];
        const overall = clamp(integer(rng, firstLine ? 72 : 62, firstLine ? 91 : 79) + strength, 59, 98);
        roster.push(playerFor(rng, `${identity.id}-${position.toLowerCase()}-${slot + 1}`, position, overall));
      }
    }
    for (let slot = 0; slot < 10; slot++) {
      const position = pick(rng, POSITIONS);
      const player = playerFor(rng, `${identity.id}-ps-${slot + 1}`, position, integer(rng, 57, 67), true);
      player.salary = 0.25;
      player.years = 1;
      practiceSquad.push(player);
    }
  }
  const team = { ...identity, roster, practiceSquad, depthChart: {}, deadCap: 0, taggedSeason: null };
  if (team.id === BOBOV_BALLERZ.id) {
    for (const player of [...roster, ...practiceSquad]) nameBobovPlayer(team, player, seed);
  }
  priceStartingContracts(team, roster);
  rebuildDepthChart(team);
  return team;
}

function priceStartingContracts(team, players) {
  for (const player of players) player.salary = marketSalary(player);
  const budget = CAP_LIMIT - 15;
  for (const tier of [players.filter(player=>player.overall<90),players.filter(player=>player.overall>=90)]) {
    const excess = teamPayroll(team)-budget;
    if (excess<=0) break;
    const room = tier.reduce((sum,player)=>sum+Math.max(0,player.salary-ACTIVE_MINIMUM),0);
    if (!room) continue;
    const retained = Math.max(0,1-excess/room);
    for (const player of tier) player.salary = Math.floor((ACTIVE_MINIMUM+(player.salary-ACTIVE_MINIMUM)*retained)*100+1e-7)/100;
  }
}

export function priceImportedContracts(franchise) {
  for (const team of franchise.teams) priceStartingContracts(team,team.roster);
}

function putOnMarket(franchise, player) {
  const {salary,years} = freeAgentDemand(player);
  setContract(player,salary,years,0);
  franchise.freeAgents.push(player);
}

function upgradeEconomy(franchise) {
  if (franchise.economyVersion === ECONOMY_VERSION) return;
  for (const team of franchise.teams) {
    const generatedDeals = team.roster.filter(player=>(/-(qb|rb|wr|te|ol|dl|lb|cb|s|k|p)-\d+$/.test(player.id) ||
      player.id.startsWith('fa-')) && !player.bonusPerYear && !player.guaranteed);
    priceStartingContracts(team,generatedDeals);
  }
  for (const player of franchise.freeAgents) {
    const {salary,years}=freeAgentDemand(player);
    setContract(player,salary,years,0);
  }
  franchise.economyVersion = ECONOMY_VERSION;
}

function createFreeAgents(franchise, count, label) {
  const rng = random(franchise.seed, franchise.season, label);
  return Array.from({ length: count }, (_, index) => {
    const position = POSITIONS[index % POSITIONS.length];
    const player = playerFor(rng, `fa-${franchise.season}-${label}-${index + 1}`, position, integer(rng, 60, 84));
    return Object.assign(player,freeAgentDemand(player));
  });
}

function news(franchise, text) {
  franchise.news.unshift({ season: franchise.season, week: franchise.week, text });
  if (franchise.news.length > 120) franchise.news.length = 120;
}

function byId(franchise, teamId) {
  return franchise.teams.find((team) => team.id === teamId);
}

export function getUserTeam(franchise) {
  return byId(franchise, franchise.userTeamId);
}

export function updateStadium(franchise, { teamId = franchise.userTeamId, ...settings } = {}) {
  const team = byId(franchise, teamId);
  if (!team) throw new Error('Choose a stadium from this league.');
  const { name, ...venue } = normalizeStadiumSettings(settings);
  if (name !== undefined) team.stadium = name;
  if (Object.keys(venue).length) team.venue = { ...team.venue, ...venue };
  return team;
}

export function createFranchise({ cityId = null, seed = Date.now(), rosterSeed = seed, userTeamId, teamName, primary, secondary, stadiumName, turf, roof, keepBobovRoster=false } = {}) {
  const selected = EXPANSION_TEAMS.find((team) => team.id === cityId);
  if (cityId !== null && !selected) throw new Error('Choose a listed expansion club.');
  if (!selected && userTeamId && !BASE_TEAMS.some((team) => team.id === userTeamId)) {
    throw new Error('Choose a franchise from the original league.');
  }
  if (typeof seed !== 'string' && (typeof seed !== 'number' || !Number.isFinite(seed))) throw new Error('The franchise seed must be a number or text.');
  const teams = BASE_TEAMS.map((identity) => buildTeam(identity, rosterSeed));
  const user = selected ? null : teams.find((team) => team.id === (userTeamId || 'new-york'));
  const franchise = {
    version: VERSION, economyVersion: ECONOMY_VERSION, seed, season: 1, week: 1, phase: selected ? 'expansion-setup' : 'regular',
    teams, userTeamId: selected?.id || user.id, rivalId: null,
    schedule: [], playoffs: null, history: [], news: [], freeAgents: [], expansion: null, draft: null, pickAssets: [],
  };
  if (selected) {
    const rng = random(seed, 'expansion cities');
    const available = expansionChoices(selected.id).filter((city) => city.id !== selected.id);
    const drawCity = () => available.splice(integer(rng, 0, available.length - 1), 1)[0];
    const rival = drawCity();
    const cities = [selected, rival, drawCity(), drawCity()];
    const pending = [];
    // Eight expansion slots are drawn from the selected team's expansion pool across both waves.
    while (pending.length < 4) pending.push(drawCity().id);
    for (const [index, city] of cities.entries()) {
      const conference = index < 2 ? 'A' : 'B';
      const keepRoster=city.id===BOBOV_BALLERZ.id && keepBobovRoster;
      teams.push(buildTeam({ ...city, conference, division: `${conference}5` },keepRoster?'shared-roster':seed,!keepRoster));
    }
    franchise.rivalId = rival.id;
    franchise.expansion = {
      userPicks: [], cpuPicks: [], otherPicks: Object.fromEntries(cities.slice(2).map(({ id }) => [id, []])),
      maxPicks: WAVE_EXPANSION_PICKS, sourceLimit: EXPANSION_SOURCE_LIMIT, protectedIds: [], wave:1, pending, veteranFirst:true, keepUserRoster:selected.id===BOBOV_BALLERZ.id && keepBobovRoster,
    };
    news(franchise, `Four clubs join the league. ${selected.city} and ${rival.city} open a rivalry in Conference A's expansion division.`);
  } else {
    franchise.rivalId = teams.find((team) => team.division === user.division && team.id !== user.id).id;
    news(franchise, `${user.city} opens a new franchise era.`);
  }
  const userTeam = getUserTeam(franchise);
  if (typeof teamName === 'string' && teamName.trim()) userTeam.name = teamName.trim().slice(0, 28);
  for (const [key, color] of Object.entries({ primary, secondary })) {
    if (typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color)) userTeam[key] = color;
  }
  updateStadium(franchise, Object.fromEntries(Object.entries({ name: stadiumName, turf, roof }).filter(([, value]) => value !== undefined)));
  franchise.freeAgents = createFreeAgents(franchise, 88, 'veterans');
  allocatePickAssets(franchise, franchise.season + 1);
  allocatePickAssets(franchise, franchise.season + 2);
  if (selected) prepareInauguralDraft(franchise);
  franchise.schedule = generateSchedule(teams, seed, franchise.season);
  return franchise;
}

function expansionEntrants(franchise) {
  const { wave, otherPicks } = franchise.expansion;
  return [...(wave === 2 ? [] : [franchise.userTeamId,franchise.rivalId]),...Object.keys(otherPicks || {})];
}

function prepareInauguralDraft(franchise) {
  const newcomers = expansionEntrants(franchise);
  const existing = expansionProtectedTeams(franchise).sort((a,b) => teamRatings(a).overall-teamRatings(b).overall || a.id.localeCompare(b.id));
  allocatePickAssets(franchise, 1);
  franchise.draft ??= makeRookieDraft(franchise, []);
  franchise.draft.order = [...newcomers, ...existing.map(team => team.id)];
}

export function startExpansionProtection(franchise) {
  if (franchise.phase !== 'expansion-setup') throw new Error('The protection lists are already open.');
  franchise.expansion.veteranFirst = true;
  prepareInauguralDraft(franchise);
  franchise.expansion.protectedIds = expansionProtectedTeams(franchise).flatMap(team=>recommendedProtections(franchise,team));
  franchise.phase = 'expansion-protection';
}

export function startExpansionRookieDraft(franchise) {
  if (franchise.phase !== 'expansion-rookie-ready') throw new Error('Complete the veteran expansion draft before making rookie picks.');
  franchise.phase = 'expansion-rookie';
  news(franchise, 'The expansion clubs pick first in the rookie draft.');
  runCpuDraft(franchise);
  return franchise;
}

export function expansionProtectedTeams(franchise) {
  if (!franchise.expansion) return [];
  const entrants = new Set(expansionEntrants(franchise));
  return franchise.teams.filter(team => !entrants.has(team.id));
}

export function usesNflExpansionPool(franchise) {
  return franchise.season === 1 && franchise.historicalRoster?.source === 'nflverse' && franchise.historicalRoster.clubs === BASE_TEAMS.length;
}

export function expansionProtectablePlayers(franchise, team) {
  const rookies = new Set(franchise.draft?.picks.map(pick => pick.playerId) ?? []);
  return team.roster.filter(player => !rookies.has(player.id) &&
    (!usesNflExpansionPool(franchise) || player.historical?.sourceTeam));
}

export function protectionLimit(franchise, team) {
  if (!franchise.expansion.wave) return PROTECTED_ROSTER_LIMIT;
  return Math.min(WAVE_PROTECTED_ROSTER_LIMIT, Math.max(0,expansionProtectablePlayers(franchise,team).length-10));
}

export function recommendedProtections(franchise, team, limit = protectionLimit(franchise,team)) {
  const starters = new Set(POSITIONS.flatMap(position => team.depthChart[position].slice(0, STARTERS[position])));
  return expansionProtectablePlayers(franchise, team).sort((a,b) => Number(Boolean(b.historical?.sourceTeam))-Number(Boolean(a.historical?.sourceTeam)) ||
    Number(starters.has(b.id))-Number(starters.has(a.id)) ||
    b.overall-a.overall || b.potential-a.potential || a.id.localeCompare(b.id))
    .slice(0,Math.min(limit,protectionLimit(franchise,team))).map(player => player.id);
}

export function setExpansionProtection(franchise, teamId, playerIds) {
  if (franchise.phase !== 'expansion-protection') throw new Error('Protection lists can be edited before the expansion draft.');
  const team = expansionProtectedTeams(franchise).find(club => club.id === teamId);
  const allowed = new Set(team ? expansionProtectablePlayers(franchise, team).map(player => player.id) : []);
  const limit = team ? protectionLimit(franchise,team) : 0;
  if (!team || !Array.isArray(playerIds) || playerIds.length > limit ||
      new Set(playerIds).size !== playerIds.length || playerIds.some(id => !allowed.has(id))) {
    throw new Error(`Protect up to ${limit} eligible players from this team.`);
  }
  franchise.expansion.protectedIds = [
    ...franchise.expansion.protectedIds.filter(id => !allowed.has(id)), ...playerIds,
  ];
  return franchise;
}

export function startProtectedExpansionDraft(franchise) {
  if (franchise.phase !== 'expansion-protection') throw new Error('Review protection lists before opening the expansion draft.');
  franchise.phase = 'expansion';
  news(franchise, 'Protection lists are locked. The expansion draft opens.');
  return franchise;
}

export function teamPayroll(team) {
  return money([...team.roster, ...team.practiceSquad].reduce((total, player) => total + player.salary, team.deadCap || 0));
}

function availableExpansionPlayers(franchise, sourceLimit) {
  const expansion = franchise.expansion;
  const protectedIds = new Set(expansion.protectedIds);
  const rookies = new Set(franchise.draft?.picks.map(pick=>pick.playerId) ?? []);
  const requireImported=usesNflExpansionPool(franchise);
  const sourcePicks = new Map();
  const otherPicks = expansion.otherPicks || {};
  for (const picks of [expansion.userPicks, expansion.cpuPicks, ...Object.values(otherPicks)]) {
    for (const pick of picks) sourcePicks.set(pick.teamId, (sourcePicks.get(pick.teamId) || 0) + 1);
  }
  return expansionProtectedTeams(franchise).flatMap((team) => {
    if ((sourcePicks.get(team.id) || 0) >= sourceLimit) return [];
    return team.roster.filter(player=>!protectedIds.has(player.id)&&!rookies.has(player.id)&&(!requireImported||player.historical?.sourceTeam))
      .map(player => ({ ...player, teamId: team.id }));
  }).sort((a, b) => b.overall - a.overall || a.salary - b.salary);
}

export function getExpansionPool(franchise) {
  if (franchise.phase !== 'expansion') return [];
  return availableExpansionPlayers(franchise, franchise.expansion.sourceLimit);
}

function chooseExpansionPlayer(franchise, destination, picks, candidate) {
  const origin = byId(franchise, candidate.teamId);
  const player = origin.roster.find(({ id }) => id === candidate.id);
  const required = teamPayroll(destination) + player.salary + (ROSTER_LIMIT - destination.roster.length - 1) * REPLACEMENT_SALARY;
  if (required > CAP_LIMIT) throw new Error('This pick would leave too little cap space to fill the roster.');
  origin.roster = origin.roster.filter(({ id }) => id !== player.id);
  nameBobovPlayer(destination, player, franchise.seed);
  destination.roster.push(player);
  rebuildDepthChart(origin);
  rebuildDepthChart(destination);
  picks.push({ playerId: player.id, teamId: origin.id, name: player.name, position: player.position });
  return player;
}

function chooseCpuExpansionPlayer(franchise, team, picks) {
  const remainingCap = CAP_LIMIT - teamPayroll(team) - (ROSTER_LIMIT - team.roster.length - 1) * REPLACEMENT_SALARY;
  const pool = getExpansionPool(franchise).filter((player) => player.salary <= remainingCap);
  const candidate = pool.find((player) => team.roster.filter(({ position }) => position === player.position).length < STARTERS[player.position]);
  return (candidate || pool[0]) && chooseExpansionPlayer(franchise, team, picks, candidate || pool[0]);
}

function draftCpuExpansionRound(franchise) {
  const expansion = franchise.expansion;
  const cpuTeams = [[franchise.rivalId, expansion.cpuPicks], ...Object.entries(expansion.otherPicks || {})];
  const offset = (expansion.userPicks.length - 1) % cpuTeams.length;
  for (const [id, picks] of [...cpuTeams.slice(offset), ...cpuTeams.slice(0, offset)]) {
    if (picks.length < expansion.userPicks.length) chooseCpuExpansionPlayer(franchise, byId(franchise, id), picks);
  }
}

export function keepsExpansionRoster(franchise) {
  return Boolean(franchise.expansion?.wave===1 && franchise.expansion.keepUserRoster);
}

export function draftExpansionPlayer(franchise, playerId) {
  const expansion = franchise.expansion;
  if (franchise.phase !== 'expansion' || expansion.wave === 2 || keepsExpansionRoster(franchise) || expansion.userPicks.length >= expansion.maxPicks) throw new Error('Your club has no remaining expansion picks.');
  const candidate = getExpansionPool(franchise).find(({ id }) => id === playerId);
  if (!candidate) throw new Error('This player is no longer available in the expansion draft.');
  const result = chooseExpansionPlayer(franchise, getUserTeam(franchise), expansion.userPicks, candidate);
  draftCpuExpansionRound(franchise);
  return result;
}

function fillRoster(franchise, team, label, minRating = 60, maxRating = 73) {
  const rng = random(franchise.seed, franchise.season, team.id, label);
  const rosterCounts = Object.fromEntries(POSITIONS.map((position) => [position, team.roster.filter((player) => player.position === position).length]));
  const projectedPayroll = () => teamPayroll(team) + (ROSTER_LIMIT - team.roster.length) * REPLACEMENT_SALARY;
  const remove = (player) => {
    team.roster = team.roster.filter(({ id }) => id !== player.id);
    rosterCounts[player.position]--;
    team.deadCap = money((team.deadCap||0)+remainingBonus(player));
    putOnMarket(franchise,player);
  };
  const addReplacement = (position, slot) => {
    const player = playerFor(rng, `${team.id}-${franchise.season}-${label}-${position}-${slot}`, position, integer(rng, minRating, maxRating), true);
    player.salary = REPLACEMENT_SALARY;
    player.years = 2;
    nameBobovPlayer(team, player, franchise.seed);
    team.roster.push(player);
    rosterCounts[position]++;
  };
  while (money(projectedPayroll()) > CAP_LIMIT) {
    const affordable = team.roster.filter(player=>player.salary-remainingBonus(player)>REPLACEMENT_SALARY);
    const reserves = affordable.filter((player) => rosterCounts[player.position] > STARTERS[player.position]);
    const cut = (reserves.length ? reserves : affordable).sort((a, b) => b.salary - a.salary)[0];
    if (cut) remove(cut);
    else if (team.practiceSquad.length) putOnMarket(franchise,team.practiceSquad.pop());
    else throw new Error(`${team.city} cannot fund an active roster under the salary cap.`);
  }
  for (const position of POSITIONS) {
    while (rosterCounts[position] < STARTERS[position]) {
      if (team.roster.length === ROSTER_LIMIT) {
        const surplus = team.roster.filter((player) => rosterCounts[player.position] > STARTERS[player.position]);
        remove(surplus.sort((a, b) => a.overall - b.overall)[0]);
      }
      addReplacement(position, rosterCounts[position] + 1);
    }
  }
  for (const position of POSITIONS) {
    while (rosterCounts[position] < ROSTER_COUNTS[position] && team.roster.length < ROSTER_LIMIT) {
      addReplacement(position, rosterCounts[position] + 1);
    }
  }
  while (team.practiceSquad.length < 10 && money(teamPayroll(team) + 0.25) <= CAP_LIMIT) {
    const position = pick(rng, POSITIONS);
    const player = playerFor(rng, `${team.id}-${franchise.season}-${label}-ps-${team.practiceSquad.length + 1}`, position, integer(rng, 54, 66), true);
    player.salary = 0.25;
    player.years = 1;
    nameBobovPlayer(team, player, franchise.seed);
    team.practiceSquad.push(player);
  }
  rebuildDepthChart(team);
}

export function finishExpansionDraft(franchise) {
  if (franchise.phase !== 'expansion') throw new Error('There is no expansion draft in progress.');
  const expansion = franchise.expansion;
  if (expansion.wave === 2 || keepsExpansionRoster(franchise)) {
    const cpuTeams=Object.entries(expansion.otherPicks);
    if (expansion.wave===1) cpuTeams.unshift([franchise.rivalId,expansion.cpuPicks]);
    for (let round=0;round<expansion.maxPicks;round++) {
      for (const [id,picks] of cpuTeams) chooseCpuExpansionPlayer(franchise,byId(franchise,id),picks);
    }
  } else {
    const user = getUserTeam(franchise);
    while (expansion.userPicks.length < expansion.maxPicks) {
      if (!chooseCpuExpansionPlayer(franchise, user, expansion.userPicks)) break;
      draftCpuExpansionRound(franchise);
    }
  }
  if (expansion.veteranFirst) {
    if (expansion.wave===2) {
      openFreeAgency(franchise);
      return franchise;
    }
    franchise.phase = 'expansion-rookie-ready';
    news(franchise,'The veteran expansion draft is complete. Review your roster and rookie board before making college picks.');
    return franchise;
  }
  franchise.teams.forEach((team) => fillRoster(franchise, team, 'expansion'));
  franchise.phase = 'regular';
  news(franchise, 'The expansion clubs completed the draft and filled their active rosters.');
  return franchise;
}

function assertRosterPhase(franchise) {
  if (franchise.phase.startsWith('expansion') || franchise.phase==='fantasy-draft') throw new Error('Finish the opening draft to make roster transactions.');
}

function totalFor(team, additions = [], removals = []) {
  return money(teamPayroll(team) + additions.reduce((total, player) => total + player.salary, 0)
    - removals.reduce((total, player) => total + player.salary, 0));
}

function canReshapeRoster(franchise) {
  return franchise.phase === 'offseason' || franchise.phase === 'free-agency';
}

export function freeAgentSigningOptions(franchise, playerId) {
  assertRosterPhase(franchise);
  const team = getUserTeam(franchise);
  const player = franchise.freeAgents.find(({ id }) => id === playerId);
  if (!player) throw new Error('That free agent is unavailable.');
  const open = team.roster.length < ROSTER_LIMIT;
  const payroll = totalFor(team, [player]);
  const activeAtPosition = Object.fromEntries(POSITIONS.map(position => [position, team.depthChart[position].length]));
  const active = new Set(team.roster.map(candidate => candidate.id));
  const candidates = [...team.roster, ...(open ? team.practiceSquad : [])]
    .filter(candidate => canReshapeRoster(franchise) || !active.has(candidate.id) ||
      activeAtPosition[candidate.position] + Number(candidate.position === player.position) > STARTERS[candidate.position])
    .sort((a, b) => a.overall - b.overall || a.potential - b.potential || b.salary - a.salary);
  const moves = candidates.flatMap(candidate => {
    const options = [];
    const deadCap = remainingBonus(candidate);
    const afterRelease = money(payroll - candidate.salary + deadCap);
    if (!open && payroll <= CAP_LIMIT && team.practiceSquad.length < PRACTICE_SQUAD_LIMIT) {
      options.push({ player:candidate, action:'practice', capSpace:money(CAP_LIMIT - payroll), deadCap:0 });
    }
    if (afterRelease <= CAP_LIMIT) options.push({ player:candidate, action:'release', capSpace:money(CAP_LIMIT - afterRelease), deadCap });
    return options;
  });
  return { player, open, capSpace:money(CAP_LIMIT - payroll), canSign:open && payroll <= CAP_LIMIT, moves };
}

export function signFreeAgent(franchise, playerId, rosterMove) {
  const { player, open, canSign, moves } = freeAgentSigningOptions(franchise, playerId);
  const team = getUserTeam(franchise);
  const move = rosterMove && moves.find(item => item.player.id === rosterMove.playerId && item.action === rosterMove.action);
  if (rosterMove && !move) throw new Error('That roster move is no longer available.');
  if (!move && !canSign) throw new Error(open ? 'This signing would exceed the salary cap.' : 'Open an active roster spot before signing a player.');
  franchise.freeAgents = franchise.freeAgents.filter(({ id }) => id !== playerId);
  setContract(player,player.salary,player.years,player.overall >= 80 ? .10 : 0);
  if (move) {
    const outgoing = move.player;
    team.roster = team.roster.filter(({ id }) => id !== outgoing.id);
    if (move.action === 'practice') {
      team.practiceSquad.push(outgoing);
      news(franchise, `${team.city} moved ${outgoing.name} to the practice squad.`);
    } else {
      team.practiceSquad = team.practiceSquad.filter(({ id }) => id !== outgoing.id);
      team.deadCap = money((team.deadCap || 0) + move.deadCap);
      delete outgoing.bonusPerYear;
      delete outgoing.guaranteed;
      putOnMarket(franchise,outgoing);
      news(franchise, `${team.city} released ${outgoing.position} ${outgoing.name}.`);
    }
  }
  nameBobovPlayer(team, player, franchise.seed);
  team.roster.push(player);
  rebuildDepthChart(team);
  recordFreeAgencySigning(franchise, team, player);
  news(franchise, `${team.city} signed ${player.position} ${player.name}.`);
  return player;
}

export function releasePlayer(franchise, playerId) {
  assertRosterPhase(franchise);
  const team = getUserTeam(franchise);
  const active = team.roster.find(({ id }) => id === playerId);
  const player = active || team.practiceSquad.find(({ id }) => id === playerId);
  if (!player) throw new Error('That player is outside your organization.');
  if (active && team.roster.filter(({ position }) => position === player.position).length <= STARTERS[player.position] && !canReshapeRoster(franchise)) {
    throw new Error(`Keep ${STARTERS[player.position]} active at ${player.position} to field a lineup.`);
  }
  team.roster = team.roster.filter(({ id }) => id !== playerId);
  team.practiceSquad = team.practiceSquad.filter(({ id }) => id !== playerId);
  team.deadCap = money((team.deadCap || 0) + remainingBonus(player));
  delete player.bonusPerYear;
  delete player.guaranteed;
  putOnMarket(franchise,player);
  rebuildDepthChart(team);
  news(franchise, `${team.city} released ${player.position} ${player.name}.`);
  return player;
}

export function moveToPracticeSquad(franchise, playerId) {
  assertRosterPhase(franchise);
  const team = getUserTeam(franchise);
  const player = team.roster.find(({ id }) => id === playerId);
  if (!player) throw new Error('Select a player on your active roster.');
  if (team.practiceSquad.length >= PRACTICE_SQUAD_LIMIT) throw new Error('Open a practice squad spot first.');
  if (team.roster.filter(({ position }) => position === player.position).length <= STARTERS[player.position] && !canReshapeRoster(franchise)) {
    throw new Error(`Keep ${STARTERS[player.position]} active at ${player.position} to field a lineup.`);
  }
  team.roster = team.roster.filter(({ id }) => id !== playerId);
  team.practiceSquad.push(player);
  rebuildDepthChart(team);
  return player;
}

export function promotePlayer(franchise, playerId) {
  assertRosterPhase(franchise);
  const team = getUserTeam(franchise);
  const player = team.practiceSquad.find(({ id }) => id === playerId);
  if (!player) throw new Error('Select a player on your practice squad.');
  if (team.roster.length >= ROSTER_LIMIT) throw new Error('Open an active roster spot before promoting a player.');
  team.practiceSquad = team.practiceSquad.filter(({ id }) => id !== playerId);
  team.roster.push(player);
  rebuildDepthChart(team);
  return player;
}

export function swapPracticePlayer(franchise, playerId, activeId) {
  assertRosterPhase(franchise);
  const team = getUserTeam(franchise);
  const incoming = team.practiceSquad.find(player => player.id === playerId);
  const outgoing = team.roster.find(player => player.id === activeId);
  if (!incoming || !outgoing) throw new Error('Select one active player and one practice squad player.');
  if (incoming.position !== outgoing.position && !canReshapeRoster(franchise) &&
      team.depthChart[outgoing.position].length <= STARTERS[outgoing.position]) {
    throw new Error(`Keep ${STARTERS[outgoing.position]} active at ${outgoing.position} to field a lineup.`);
  }
  team.roster = team.roster.map(player => player === outgoing ? incoming : player);
  team.practiceSquad = team.practiceSquad.map(player => player === incoming ? outgoing : player);
  rebuildDepthChart(team);
  return incoming;
}

export function moveDepthPlayer(franchise, playerId, rank) {
  assertRosterPhase(franchise);
  const team = getUserTeam(franchise);
  const player = team.roster.find(candidate => candidate.id === playerId);
  if (!player) throw new Error('Select a player on your active roster.');
  const order = team.depthChart[player.position];
  if (!Number.isInteger(rank) || rank < 0 || rank >= order.length) throw new Error('Choose an available depth slot.');
  const reordered = order.filter(id => id !== playerId);
  reordered.splice(rank, 0, playerId);
  team.depthChart[player.position] = reordered;
  return player;
}

export function setStarter(franchise, playerId) {
  return moveDepthPlayer(franchise, playerId, 0);
}

export function optimizeDepthChart(franchise, position = '') {
  assertRosterPhase(franchise);
  if (position && !POSITIONS.includes(position)) throw new Error('Choose a valid position.');
  const team = getUserTeam(franchise);
  const players = new Map(team.roster.map(player => [player.id, player]));
  for (const group of position ? [position] : POSITIONS) {
    team.depthChart[group].sort((a,b) => players.get(b).overall - players.get(a).overall);
  }
}

function setContract(player, salary, years, bonusRate) {
  player.salary = money(salary);
  player.years = years;
  player.bonusPerYear = money(player.salary * bonusRate);
  player.guaranteed = money(player.bonusPerYear * years);
}

function contractCandidate(franchise, playerId) {
  if (franchise.phase !== 'offseason' || franchise.draft) throw new Error('Negotiate expiring contracts after the championship and before advancing the season.');
  const team = getUserTeam(franchise);
  const player = [...team.roster, ...team.practiceSquad].find(({ id }) => id === playerId);
  if (!player || player.years !== 1) throw new Error('Select a player whose contract expires this offseason.');
  return { team, player };
}

export function extendContract(franchise, playerId, years = 3) {
  const { team, player } = contractCandidate(franchise, playerId);
  if (!Number.isInteger(years) || years < 2 || years > 5) throw new Error('Choose a contract length of two to five years.');
  const salary = Math.max(freeAgentDemand(player).salary, money(player.salary*1.03));
  if (money(teamPayroll(team) - player.salary + salary) > CAP_LIMIT) throw new Error('This extension would exceed the salary cap.');
  setContract(player, salary, years + 1, 0.12);
  news(franchise, `${team.city} extended ${player.name} for ${years} seasons.`);
  return player;
}

export function franchiseTag(franchise, playerId) {
  const { team, player } = contractCandidate(franchise, playerId);
  if (team.taggedSeason === franchise.season) throw new Error('Your franchise tag has already been used this offseason.');
  const salaries = franchise.teams.flatMap((club) => club.roster.filter((candidate) => candidate.position === player.position).map((candidate) => candidate.salary));
  const topFive = salaries.sort((a, b) => b - a).slice(0, 5);
  const salary = Math.max(marketSalary(player), player.salary * 1.2, topFive.reduce((sum, value) => sum + value, 0) / topFive.length);
  if (money(teamPayroll(team) - player.salary + salary) > CAP_LIMIT) throw new Error('This franchise tag would exceed the salary cap.');
  setContract(player, salary, 2, 0);
  player.guaranteed = money(salary);
  team.taggedSeason = franchise.season;
  news(franchise, `${team.city} used the franchise tag on ${player.name}.`);
  return player;
}

function allocatePickAssets(franchise, season, teams = franchise.teams) {
  const allocated = new Set(franchise.pickAssets.filter(asset=>asset.season===season).map(asset=>asset.originalTeamId));
  for (const team of teams.filter(team=>!allocated.has(team.id))) {
    for (let round = 1; round <= DRAFT_ROUNDS; round++) {
      franchise.pickAssets.push({ id: `pick-${season}-${team.id}-${round}`, originalTeamId: team.id, teamId: team.id, season, round });
    }
  }
}

function projectedPickSlots(franchise) {
  const order = draftingRookies(franchise) || franchise.phase === 'free-agency' ? franchise.draft?.order : null;
  if (order) return new Map(order.map((id,index)=>[id,index/(order.length-1)]));
  const played = franchise.schedule.filter(fixtureComplete).length;
  if (played < franchise.teams.length*2) return undefined;
  const ranked = standings(franchise).reverse();
  return new Map(ranked.map(({teamId},index)=>[teamId,index/(ranked.length-1)]));
}

function tradeValue(players, picks, season, slots) {
  return players.reduce((value,player)=>value+playerTradeValue(player),0) +
    picks.reduce((value,pick)=>value+pickTradeValue(pick,season,slots),0);
}

function tradeRosterIssue(franchise, team, roster) {
  if (roster.length > ROSTER_LIMIT) return `${team.city} would exceed the active roster limit.`;
  if (!canReshapeRoster(franchise) && POSITIONS.some((position) => roster.filter((player) => player.position === position).length < STARTERS[position])) {
    return `${team.city} would lack enough players to field a lineup.`;
  }
  return '';
}

function remainingBonus(player) {
  return money((player.bonusPerYear || 0) * player.years);
}

function outgoingCapHit(players) {
  return money(players.reduce((total, player) => total + remainingBonus(player), 0));
}

function transferContract(player) {
  const bonus = player.bonusPerYear || 0;
  const { bonusPerYear, ...contract } = player;
  return { ...contract, salary: money(player.salary - bonus),
    guaranteed: money(Math.max(0, (player.guaranteed || 0) - remainingBonus(player))) };
}

export function tradeCapPreview(user, partner, sending, receiving) {
  const projection = (team, outgoing, incoming) => {
    const dead = outgoingCapHit(outgoing);
    const payroll = money(totalFor(team,incoming.map(transferContract),outgoing) + dead);
    return { payroll, dead, capSpace: money(CAP_LIMIT-payroll) };
  };
  return { user: projection(user,sending,receiving), partner: projection(partner,receiving,sending) };
}

export function findTradeOffers(franchise, {position, minOverall, minYears, maxAge} = {}) {
  assertRosterPhase(franchise);
  const user = getUserTeam(franchise);
  const slots = projectedPickSlots(franchise);
  const picks = franchise.pickAssets.filter(asset=>asset.teamId===user.id).sort((a,b)=>a.season-b.season);
  const byCount = [new Map([[0,[]]]),new Map(),new Map(),new Map()];
  for (const pick of picks) {
    const value = Math.round(pickTradeValue(pick,franchise.season,slots)*100);
    for (let count=3;count>0;count--) {
      for (const [previous,assets] of byCount[count-1]) {
        const key = previous+value;
        const existing = byCount[count].get(key);
        if (!existing || pick.round===1 && !existing.some(asset=>asset.round===1)) byCount[count].set(key,[...assets,pick]);
      }
    }
  }
  const packages = byCount.flatMap(group=>[...group.values()].map(assets=>({assets,value:tradeValue([],assets,franchise.season,slots)})))
    .sort((a,b)=>a.value-b.value || a.assets.length-b.assets.length);
  const outgoing = [null,...user.roster].map(player=>({player,value:player ? playerTradeValue(player) : 0}));
  const offers = [];
  for (const partner of franchise.teams) {
    if (partner.id===user.id) continue;
    for (const target of partner.roster) {
      if ((position && target.position!==position) || (minOverall != null && target.overall<minOverall) ||
        (minYears != null && target.years<minYears) || (maxAge != null && target.age>maxAge)) continue;
      const ask = tradeAsk([target],[],franchise.season,slots);
      const receiving = [target];
      const remaining = partner.roster.filter(player=>player!==target);
      let best;
      for (const {player,value} of outgoing) {
        if (value > (best?.cost ?? Infinity)) continue;
        const sending = player ? [player] : [];
        if (tradeRosterIssue(franchise,user,[...user.roster.filter(candidate=>candidate!==player),target]) ||
          tradeRosterIssue(franchise,partner,[...remaining,...sending])) continue;
        const cap = tradeCapPreview(user,partner,sending,receiving);
        if (cap.user.capSpace<0 || cap.partner.capSpace<0) continue;
        const packageFit = packages.find(({assets,value:pickValue})=>(player||assets.length) && value+pickValue>=ask.opening &&
          (!ask.cornerstone || hasPremiumAsset(sending,assets)));
        if (!packageFit) continue;
        const cost = value+packageFit.value;
        if (!best || cost<best.cost || (cost===best.cost && player===null)) {
          best = {sendIds:player?[player.id]:[],sendPickIds:packageFit.assets.map(asset=>asset.id),cost,cap};
        }
      }
      offers.push({teamId:partner.id,player:target,proposal:best});
    }
  }
  return offers.sort((a,b)=>Number(!a.proposal)-Number(!b.proposal) || b.player.overall-a.player.overall || a.player.age-b.player.age);
}

export function tradePlayers(franchise, { teamId, sendIds = [], receiveIds = [], sendPickIds = [], receivePickIds = [] }) {
  return completeTrade(franchise, { teamId, sendIds, receiveIds, sendPickIds, receivePickIds }, true);
}

function completeTrade(franchise, offer, evaluateCounter) {
  const { teamId, sendIds, receiveIds, sendPickIds, receivePickIds } = offer;
  assertRosterPhase(franchise);
  const user = getUserTeam(franchise);
  const partner = byId(franchise, teamId);
  if (!partner || partner.id === user.id) throw new Error('Choose another team as the trade partner.');
  const groups = [sendIds, receiveIds, sendPickIds, receivePickIds];
  if (groups.some((group) => !Array.isArray(group)) || !(sendIds.length + sendPickIds.length) || !(receiveIds.length + receivePickIds.length)) {
    throw new Error('Add at least one trade asset from each team.');
  }
  if (groups.some((group) => new Set(group).size !== group.length)) throw new Error('Select each asset once.');
  const sending = sendIds.map((id) => user.roster.find((player) => player.id === id));
  const receiving = receiveIds.map((id) => partner.roster.find((player) => player.id === id));
  const sendingPicks = sendPickIds.map((id) => franchise.pickAssets.find((pick) => pick.id === id && pick.teamId === user.id));
  const receivingPicks = receivePickIds.map((id) => franchise.pickAssets.find((pick) => pick.id === id && pick.teamId === partner.id));
  if ([...sending, ...receiving, ...sendingPicks, ...receivingPicks].some((asset) => !asset)) throw new Error('One of the selected assets is unavailable.');
  const cap = tradeCapPreview(user,partner,sending,receiving);
  if (cap.user.capSpace < 0 || cap.partner.capSpace < 0) throw new Error('The trade would put a team over the salary cap after dead money.');
  const incoming = receiving.map(transferContract);
  const userRoster = [...user.roster.filter(({ id }) => !sendIds.includes(id)), ...incoming];
  const partnerRoster = [...partner.roster.filter(({ id }) => !receiveIds.includes(id)), ...sending.map(transferContract)];
  const issue = tradeRosterIssue(franchise,user,userRoster) || tradeRosterIssue(franchise,partner,partnerRoster);
  if (issue) throw new Error(issue);
  const slots = projectedPickSlots(franchise);
  const ask = tradeAsk(receiving,receivingPicks,franchise.season,slots);
  if (evaluateCounter && ask.cornerstone && !hasPremiumAsset(sending,sendingPicks)) {
    throw new Error(`${partner.city} declined. A young star requires a first-round pick or a comparably valuable player.`);
  }
  if (evaluateCounter && tradeValue(sending,sendingPicks,franchise.season,slots)<ask.minimum) {
    throw new Error(`${partner.city} declined. Add more player or draft value to your offer.`);
  }
  user.roster = userRoster;
  for (const player of incoming) nameBobovPlayer(user, player, franchise.seed);
  partner.roster = partnerRoster;
  user.deadCap = money((user.deadCap || 0)+cap.user.dead);
  partner.deadCap = money((partner.deadCap || 0)+cap.partner.dead);
  for (const pick of sendingPicks) pick.teamId = partner.id;
  for (const pick of receivingPicks) pick.teamId = user.id;
  rebuildDepthChart(user);
  rebuildDepthChart(partner);
  news(franchise, `${user.city} traded with ${partner.city} and acquired ${[...incoming.map((player) => player.name), ...receivingPicks.map((pick) => `a season ${pick.season} round ${pick.round} pick`)].join(', ')}.`);
  if (franchise.phase === 'offseason' && franchise.draft) runCpuDraft(franchise);
  return franchise;
}

function tradeInboxWindow(franchise) {
  if (franchise.phase === 'regular') return `${franchise.season}-season-${Math.floor((franchise.week-1)/4)}`;
  if (franchise.phase === 'free-agency') return `${franchise.season}-market-${franchise.freeAgency.round}`;
  if (franchise.phase === 'offseason') return `${franchise.season}-${franchise.draft?'draft':'retention'}`;
  return null;
}

export function getIncomingTradeOffers(franchise) {
  const window = tradeInboxWindow(franchise);
  if (!window) return [];
  const user = getUserTeam(franchise);
  const closed = new Set(franchise.tradeInbox?.window === window ? franchise.tradeInbox.closed : []);
  const rng = random(franchise.seed, user.id, window, 'incoming trades');
  const slots = projectedPickSlots(franchise);
  const clubs = franchise.teams.filter(team=>team.id!==user.id)
    .map(team=>({team,priority:rng()})).sort((a,b)=>a.priority-b.priority);
  const result = [];
  for (const {team} of clubs) {
    if (closed.has(team.id)) continue;
    const offerRandom = random(franchise.seed, user.id, window, team.id);
    const cpuPicks = franchise.pickAssets.filter(pick=>pick.teamId===team.id)
      .map(pick=>({pick,value:pickTradeValue(pick,franchise.season,slots)})).sort((a,b)=>a.value-b.value);
    let candidate;
    for (const position of POSITIONS) {
      const own = user.roster.filter(player=>player.position===position);
      const theirs = team.roster.filter(player=>player.position===position);
      if (!own.length || !theirs.length) continue;
      const depth = [...theirs].sort((a,b)=>b.overall-a.overall);
      const needs = depth[STARTERS[position]-1]?.overall ?? 60;
      for (const target of own) {
        if (target.overall<74 || target.overall<needs+2 || target.overall>=92) continue;
        const value = playerTradeValue(target);
        const minimum = value*.88;
        const maximum = Math.max(value+3,value*1.24);
        const replacement = theirs.filter(player=>player.overall<target.overall && target.overall-player.overall<=11)
          .sort((a,b)=>b.overall-a.overall).slice(0,4);
        for (const outgoing of replacement) {
          const baseValue = playerTradeValue(outgoing);
          const pick = cpuPicks.find(asset=>{
            const price = baseValue+asset.value;
            return price>=minimum && price<=maximum;
          })?.pick;
          if (baseValue>maximum || (baseValue<minimum&&!pick)) continue;
          const cap = tradeCapPreview(user,team,[target],[outgoing]);
          if (cap.user.capSpace<0 || cap.partner.capSpace<0) continue;
          const score = (target.overall-needs)*.4+target.overall*.1+offerRandom();
          if (candidate && candidate.score>=score) continue;
          const receivePickIds = baseValue<minimum&&pick ? [pick.id] : [];
          candidate = {score,offer:{
            id:[window,team.id,target.id,outgoing.id,...receivePickIds].join('/'),
            teamId:team.id,sendIds:[target.id],receiveIds:[outgoing.id],sendPickIds:[],receivePickIds,
          }};
        }
      }
    }
    if (candidate) result.push(candidate.offer);
    if (result.length+closed.size>=3) break;
  }
  return result;
}

function closeTradeOffer(franchise, teamId, window) {
  if (franchise.tradeInbox?.window!==window) franchise.tradeInbox={window,closed:[]};
  franchise.tradeInbox.closed.push(teamId);
}

export function acceptIncomingTradeOffer(franchise, id) {
  const window = tradeInboxWindow(franchise);
  const offer = getIncomingTradeOffers(franchise).find(item=>item.id===id);
  if (!offer) throw new Error('That trade offer is no longer available.');
  completeTrade(franchise,offer,false);
  closeTradeOffer(franchise,offer.teamId,window);
  return franchise;
}

export function declineIncomingTradeOffer(franchise, id) {
  const offer = getIncomingTradeOffers(franchise).find(item=>item.id===id);
  if (!offer) throw new Error('That trade offer is no longer available.');
  closeTradeOffer(franchise,offer.teamId,tradeInboxWindow(franchise));
  return franchise;
}

function fixtureComplete(fixture) {
  return Number.isInteger(fixture.homeScore) && Number.isInteger(fixture.awayScore);
}

function gameRecord(wins, ties, games) {
  return games ? (wins + ties / 2) / games : 0;
}

export function standings(franchise) {
  const rows = new Map(franchise.teams.map((team) => [team.id, {
    team, teamId: team.id, wins: 0, losses: 0, ties: 0, pct: 0, pf: 0, pa: 0,
    conferenceWins: 0, conferenceTies: 0, conferenceGames: 0, divisionWins: 0, divisionTies: 0, divisionGames: 0,
  }]));
  for (const game of franchise.schedule.filter(fixtureComplete)) {
    const home = rows.get(game.homeId);
    const away = rows.get(game.awayId);
    const sameDivision = home.team.division === away.team.division;
    const sameConference = home.team.conference === away.team.conference;
    const results = [[home, game.homeScore, game.awayScore], [away, game.awayScore, game.homeScore]];
    for (const [row, scored, conceded] of results) {
      row.pf += scored;
      row.pa += conceded;
      if (scored > conceded) row.wins++;
      if (scored < conceded) row.losses++;
      if (scored === conceded) row.ties++;
      if (sameDivision) {
        row.divisionGames++;
        if (scored > conceded) row.divisionWins++;
        if (scored === conceded) row.divisionTies++;
      }
      if (sameConference) {
        row.conferenceGames++;
        if (scored > conceded) row.conferenceWins++;
        if (scored === conceded) row.conferenceTies++;
      }
    }
  }
  for (const row of rows.values()) {
    row.pct = gameRecord(row.wins, row.ties, row.wins + row.losses + row.ties);
  }
  return rankRows(franchise, [...rows.values()], false);
}

function rankRows(franchise, rows, divisionFirst) {
  const ordered = rows.slice().sort((a, b) => b.pct - a.pct);
  const groups = new Map();
  for (const row of ordered) {
    const group = groups.get(row.pct) || [];
    group.push(row);
    groups.set(row.pct, group);
  }
  return [...groups.values()].flatMap((group) => {
    const headToHead = headToHeadRecords(franchise, group);
    return group.sort((a, b) => {
      const divisionPct = gameRecord(b.divisionWins, b.divisionTies, b.divisionGames) - gameRecord(a.divisionWins, a.divisionTies, a.divisionGames);
      const conferencePct = gameRecord(b.conferenceWins, b.conferenceTies, b.conferenceGames) - gameRecord(a.conferenceWins, a.conferenceTies, a.conferenceGames);
      return (headToHead.get(b.teamId) || 0) - (headToHead.get(a.teamId) || 0)
        || (divisionFirst ? divisionPct || conferencePct : conferencePct || divisionPct)
        || (b.pf - b.pa) - (a.pf - a.pa) || b.pf - a.pf || a.teamId.localeCompare(b.teamId);
    });
  });
}

function headToHeadRecords(franchise, group) {
  const ids = new Set(group.map((row) => row.teamId));
  if (ids.size < 2) return new Map();
  const records = new Map([...ids].map((id) => [id, { won: 0, tied: 0, played: 0, opponents: new Set() }]));
  for (const game of franchise.schedule) {
    if (!fixtureComplete(game) || !ids.has(game.homeId) || !ids.has(game.awayId)) continue;
    const home = records.get(game.homeId);
    const away = records.get(game.awayId);
    home.played++;
    away.played++;
    home.opponents.add(game.awayId);
    away.opponents.add(game.homeId);
    if (game.homeScore > game.awayScore) home.won++;
    else if (game.homeScore < game.awayScore) away.won++;
    else {
      home.tied++;
      away.tied++;
    }
  }
  if ([...records.values()].some((record) => record.opponents.size !== ids.size - 1)) return new Map();
  return new Map([...records].map(([id, record]) => [id, gameRecord(record.won, record.tied, record.played)]));
}

function playoffSeeds(franchise) {
  const rows = standings(franchise);
  return Object.fromEntries(['A', 'B'].map((conference) => {
    const conferenceRows = rows.filter((row) => row.team.conference === conference);
    const divisions = [...new Set(conferenceRows.map((row) => row.team.division))];
    const leaders = divisions.map((division) => rankRows(franchise, conferenceRows.filter((row) => row.team.division === division), true)[0]);
    const rankedLeaders = rankRows(franchise, leaders, false);
    const wildcards = rankRows(franchise, conferenceRows.filter((row) => !leaders.includes(row)), false).slice(0, 7 - leaders.length);
    return [conference, [...rankedLeaders, ...wildcards].map((row) => row.teamId)];
  }));
}

function addPlayoffFixture(franchise, round, conference, homeId, awayId) {
  const id = `s${franchise.season}-p${round + 1}-${homeId}-${awayId}`;
  const week = REGULAR_WEEKS + round + 1;
  const stage = STAGES[round];
  franchise.playoffs.fixtures.push({ id, week, stage, conference, homeId, awayId });
}

function startPlayoffs(franchise) {
  const seeds = playoffSeeds(franchise);
  franchise.phase = 'playoffs';
  franchise.week = REGULAR_WEEKS + 1;
  franchise.playoffs = { fixtures: [], seeds, round: STAGES[0], championId: null };
  for (const [conference, teams] of Object.entries(seeds)) {
    addPlayoffFixture(franchise, 0, conference, teams[1], teams[6]);
    addPlayoffFixture(franchise, 0, conference, teams[2], teams[5]);
    addPlayoffFixture(franchise, 0, conference, teams[3], teams[4]);
  }
  news(franchise, franchise.teams.length >= 36
    ? 'Five division winners and two wild cards from each conference qualify for the playoffs.'
    : 'Four division winners and three wild cards from each conference qualify for the playoffs.');
}

function winnerOf(game) {
  return game.homeScore > game.awayScore ? game.homeId : game.awayId;
}

function advancePlayoffs(franchise, games) {
  const current = STAGES.indexOf(franchise.playoffs.round);
  if (current === STAGES.length - 1) {
    const championId = winnerOf(games[0]);
    const runnerUpId = championId === games[0].homeId ? games[0].awayId : games[0].homeId;
    const champion = byId(franchise, championId);
    franchise.playoffs.championId = championId;
    franchise.phase = 'offseason';
    franchise.history.push({
      season: franchise.season, championId, runnerUpId,
      standings: standings(franchise).map(({ team, ...row }) => row),
      rivalry: getRivalry(franchise).games.filter((game) => game.season === franchise.season),
      playoffs: franchise.playoffs.fixtures.map((game) => ({ ...game })),
      draftPicks: franchise.draft?.picks || [],
      playerStats: franchise.teams.flatMap((team) => team.roster.filter((player) => Object.keys(player.stats).length)
        .map(({ id, name, position, stats }) => ({ id, name, position, teamId: team.id, stats: { ...stats } }))),
    });
    franchise.draft = null;
    news(franchise, `${champion.city} ${champion.name} won the league championship.`);
    return;
  }
  const next = current + 1;
  franchise.week++;
  franchise.playoffs.round = STAGES[next];
  if (next === 3) {
    const finalists = games.map(winnerOf);
    const ranked = standings(franchise).filter((row) => finalists.includes(row.teamId));
    addPlayoffFixture(franchise, next, null, ranked[0].teamId, ranked[1].teamId);
    return;
  }
  for (const [conference, seeds] of Object.entries(franchise.playoffs.seeds)) {
    const winners = games.filter((game) => game.conference === conference).map(winnerOf);
    if (current === 0) winners.push(seeds[0]);
    winners.sort((a, b) => seeds.indexOf(a) - seeds.indexOf(b));
    addPlayoffFixture(franchise, next, conference, winners[0], winners.at(-1));
    if (winners.length === 4) addPlayoffFixture(franchise, next, conference, winners[1], winners[2]);
  }
}

function isRivalry(franchise, fixture) {
  return [fixture.homeId, fixture.awayId].includes(franchise.userTeamId) && [fixture.homeId, fixture.awayId].includes(franchise.rivalId);
}

export function getRivalry(franchise) {
  const archived = franchise.history.flatMap((season) => season.season === franchise.season ? [] : season.rivalry);
  const current = [...franchise.schedule, ...(franchise.playoffs?.fixtures || [])]
    .filter((fixture) => fixtureComplete(fixture) && isRivalry(franchise, fixture))
    .map((fixture) => ({ ...fixture, season: franchise.season }));
  const games = [...archived, ...current].sort((a, b) => a.season - b.season || a.week - b.week);
  const ties = games.filter((game) => game.homeScore === game.awayScore).length;
  const wins = games.filter((game) => game.homeScore !== game.awayScore && winnerOf(game) === franchise.userTeamId).length;
  return { team: getUserTeam(franchise), rival: byId(franchise, franchise.rivalId), wins, losses: games.length - wins - ties, ties, games };
}

function gamesThisWeek(franchise) {
  if (franchise.phase === 'regular') return franchise.schedule.filter((game) => game.week === franchise.week);
  if (franchise.phase === 'playoffs') return franchise.playoffs.fixtures.filter((game) => game.week === franchise.week);
  return [];
}

export function getNextGame(franchise) {
  const games = franchise.phase === 'expansion' || franchise.phase === 'regular' ? franchise.schedule : franchise.playoffs?.fixtures || [];
  return games.find((game) => game.week >= franchise.week && !fixtureComplete(game)
    && (game.homeId === franchise.userTeamId || game.awayId === franchise.userTeamId)) || null;
}

function unitAverage(team, positions) {
  const starters = [];
  for (const position of positions) {
    for (const id of team.depthChart[position].slice(0, STARTERS[position])) {
      const player = team.roster.find((candidate) => candidate.id === id);
      starters.push(player.overall);
    }
  }
  return starters.reduce((total, rating) => total + rating, 0) / starters.length || 58;
}

export function teamRatings(team) {
  const offense = unitAverage(team, ['QB', 'RB', 'WR', 'TE', 'OL']);
  const defense = unitAverage(team, ['DL', 'LB', 'CB', 'S']);
  return { offense: Math.round(offense), defense: Math.round(defense), overall: Math.round((offense + defense) / 2) };
}

export function matchTeam(team) {
  const players = POSITIONS.flatMap((position) => team.depthChart[position].map((id, depthSlot) => {
    const player = team.roster.find((candidate) => candidate.id === id);
    return { ...player, depthSlot };
  }));
  return { ...team, ...teamRatings(team), players };
}

export function bobovMatchTeam(seed = 'shared-roster') {
  return matchTeam(buildTeam(BOBOV_BALLERZ, seed));
}

export function communityMatchTeams(seed = 'shared-roster') {
  return COMMUNITY_TEAMS.map(identity => matchTeam(buildTeam(identity, seed)));
}

const STAT_KEYS = new Set(['passAttempts', 'completions', 'passYards', 'passTDs', 'interceptions', 'rushAttempts', 'rushYards', 'rushTDs', 'targets', 'receptions', 'recYards', 'recTDs', 'tackles', 'sacks', 'defensiveInterceptions', 'fumbles', 'fumbleRecoveries', 'returns', 'returnYards', 'returnTDs']);

function addStats(player, events) {
  for (const [key, value] of Object.entries(events)) {
    if (!STAT_KEYS.has(key) || !Number.isFinite(value) || Math.abs(value) > 2000) continue;
    player.stats[key] = (player.stats[key] || 0) + value;
    player.careerStats[key] = (player.careerStats[key] || 0) + value;
  }
}

function generateGameStats(team, points, rng) {
  const player = (position, index = 0) => team.roster.find(({ id }) => id === team.depthChart[position][index]);
  const qb = player('QB');
  const rb = player('RB');
  const wr = player('WR');
  const lb = player('LB');
  const dl = player('DL');
  const cb = player('CB');
  const touchdowns = Math.floor(points / 7);
  const passingTDs = Math.max(0, touchdowns - integer(rng, 0, 2));
  const rushingTDs = touchdowns - passingTDs;
  const passAttempts = integer(rng, 24, 44);
  const completions = clamp(integer(rng, 14, 31), 0, passAttempts);
  const passYards = Math.round(completions * (8 + rng() * 7));
  const rushAttempts = integer(rng, 13, 27);
  const receptions = Math.max(1, Math.round(completions * (0.22 + rng() * 0.2)));
  if (qb) addStats(qb, { passAttempts, completions, passYards, passTDs: passingTDs, interceptions: integer(rng, 0, 2) });
  if (rb) addStats(rb, { rushAttempts, rushYards: Math.round(rushAttempts * (2.5 + rng() * 4)), rushTDs: rushingTDs });
  if (wr) addStats(wr, { receptions, targets: receptions + integer(rng, 1, 4), recYards: Math.round(passYards * receptions / completions), recTDs: Math.min(passingTDs, integer(rng, 0, 2)) });
  if (lb) addStats(lb, { tackles: integer(rng, 4, 12) });
  if (dl) addStats(dl, { sacks: integer(rng, 0, 2), tackles: integer(rng, 1, 6) });
  if (cb) addStats(cb, { defensiveInterceptions: rng() < 0.18 ? 1 : 0, tackles: integer(rng, 2, 6) });
}

function simulateGame(franchise, game) {
  const home = byId(franchise, game.homeId);
  const away = byId(franchise, game.awayId);
  const homeRating = teamRatings(home);
  const awayRating = teamRatings(away);
  const rng = random(franchise.seed, franchise.season, game.id);
  const score = (offense, defense, homeField) => {
    const drives = 10 + integer(rng, 0, 2);
    const touchdown = clamp(0.22 + (offense - defense + homeField) / 125, 0.08, 0.43);
    let points = 0;
    for (let drive = 0; drive < drives; drive++) {
      const roll = rng();
      if (roll < touchdown) points += rng() < 0.94 ? 7 : 6;
      else if (roll < touchdown + 0.17) points += 3;
    }
    return points;
  };
  game.homeScore = score(homeRating.offense, awayRating.defense, game.stage === 'Championship' ? 0 : 2);
  game.awayScore = score(awayRating.offense, homeRating.defense, 0);
  if (game.homeScore === game.awayScore && (game.stage || rng() > 0.09)) {
    if (rng() < 0.52) game.homeScore += 3;
    else game.awayScore += 3;
  }
  generateGameStats(home, game.homeScore, rng);
  generateGameStats(away, game.awayScore, rng);
}

function settleWeek(franchise, games) {
  for (const game of games.filter((fixture) => !fixtureComplete(fixture))) simulateGame(franchise, game);
  if (franchise.phase === 'playoffs') advancePlayoffs(franchise, games);
  else if (franchise.week === REGULAR_WEEKS) startPlayoffs(franchise);
  else franchise.week++;
}

export function recordGame(franchise, fixtureId, homeScore, awayScore, stats) {
  const games = gamesThisWeek(franchise);
  const game = games.find((fixture) => fixture.id === fixtureId);
  if (!game || fixtureComplete(game) || ![game.homeId, game.awayId].includes(franchise.userTeamId)) {
    throw new Error('Select your unfinished game from the current league week.');
  }
  if (![homeScore, awayScore].every((score) => Number.isInteger(score) && score >= 0 && score <= 999)) throw new Error('Enter valid whole-number final scores.');
  if (game.stage && homeScore === awayScore) throw new Error('Playoff games require a winner.');
  if (stats !== undefined && (!stats || typeof stats !== 'object' || Array.isArray(stats))) throw new Error('Game statistics must be keyed by player ID.');
  game.homeScore = homeScore;
  game.awayScore = awayScore;
  for (const [teamId, points] of [[game.homeId, homeScore], [game.awayId, awayScore]]) {
    const team = byId(franchise, teamId);
    if (stats) {
      for (const player of team.roster) {
        const events = stats[player.id];
        if (events && typeof events === 'object' && !Array.isArray(events)) addStats(player, events);
      }
    } else {
      generateGameStats(team, points, random(franchise.seed, game.id, teamId, points));
    }
  }
  settleWeek(franchise, games);
  return franchise;
}

export function simulateWeek(franchise) {
  const games = gamesThisWeek(franchise);
  if (!games.length) throw new Error('Start the season before simulating a league week.');
  settleWeek(franchise, games);
  return franchise;
}

export function simulateSeason(franchise) {
  if (!['regular', 'playoffs'].includes(franchise.phase)) throw new Error('Start the season before simulating it.');
  while (['regular', 'playoffs'].includes(franchise.phase)) simulateWeek(franchise);
  return franchise;
}

export function simulateUserGame(franchise, fixtureId) {
  const fixture = gamesThisWeek(franchise).find((game) => game.id === fixtureId);
  if (!fixture || fixtureComplete(fixture) || ![fixture.homeId, fixture.awayId].includes(franchise.userTeamId)) {
    throw new Error('Select your unfinished game from the current league week.');
  }
  simulateGame(franchise, fixture);
  return fixture;
}

function progressPlayer(player, rng) {
  player.age++;
  player.experience++;
  const peak = player.position === 'K' || player.position === 'P' ? 34 : (player.position === 'RB' ? 27 : 30);
  const growth = player.age <= 26 ? integer(rng, 0, player.age <= 23 ? 4 : 2) : 0;
  const decline = player.age > peak ? integer(rng, 0, player.age > peak + 3 ? 5 : 3) : 0;
  player.overall = clamp(player.overall + growth - decline, 45, player.potential);
  player.stats = {};
}

function processOffseasonContracts(franchise) {
  const rng = random(franchise.seed, franchise.season, 'player development');
  franchise.freeAgents = franchise.freeAgents.filter((player) => player.age < (['K', 'P'].includes(player.position) ? 42 : 36));
  for (const player of franchise.freeAgents) {
    progressPlayer(player,rng);
    Object.assign(player,freeAgentDemand(player));
  }
  for (const team of franchise.teams) {
    team.deadCap = 0;
    let payroll = teamPayroll(team);
    let activeCount = team.roster.length;
    for (const group of ['roster', 'practiceSquad']) {
      const signed = [];
      for (const player of team[group]) {
        const retirementAge = ['K', 'P'].includes(player.position) ? 42 : 36;
        if (player.age >= retirementAge - 1 && (player.age >= retirementAge || rng() < 0.62)) {
          if (team.id === franchise.userTeamId) news(franchise, `${player.position} ${player.name} retired at age ${player.age}.`);
          payroll -= player.salary;
          activeCount -= Number(group==='roster');
          continue;
        }
        progressPlayer(player, rng);
        player.years--;
        if (player.bonusPerYear > 0) player.guaranteed = money(player.bonusPerYear * player.years);
        if (player.years > 0) {
          signed.push(player);
          continue;
        }
        const demand = freeAgentDemand(player);
        const salary = group==='practiceSquad' ? .25 : demand.salary;
        const room = CAP_LIMIT-payroll+player.salary-(ROSTER_LIMIT-activeCount)*REPLACEMENT_SALARY;
        if (team.id !== franchise.userTeamId && salary<=room && (rng() < 0.7 || player.overall >= 85)) {
          payroll += salary-player.salary;
          setContract(player,salary,group==='practiceSquad'?1:demand.years,group==='practiceSquad'?0:.08);
          signed.push(player);
          continue;
        }
        payroll -= player.salary;
        activeCount -= Number(group==='roster');
        putOnMarket(franchise,player);
      }
      team[group] = signed;
    }
    rebuildDepthChart(team);
  }
  franchise.freeAgents.push(...createFreeAgents(franchise, 44, 'offseason'));
}

function createDraftProspects(franchise) {
  const rng = random(franchise.seed, franchise.season, 'rookie class');
  const colleges = ['Pacific State', 'Ohio Valley', 'Gulf A&M', 'Lakeside', 'Western Tech', 'Piedmont', 'Great Plains', 'North Coast', 'Cumberland', 'Cascade', 'New England State', 'Central Valley', 'Hudson', 'Mountain State', 'Capital Tech', 'Red River'];
  const weightedPositions = ['QB', 'RB', 'WR', 'WR', 'TE', 'OL', 'OL', 'OL', 'DL', 'DL', 'LB', 'LB', 'CB', 'CB', 'S', 'S', 'K', 'P'];
  return Array.from({ length: franchise.teams.length >= 36 ? 320 : 280 }, (_, index) => {
    const position = pick(rng, weightedPositions);
    const high = index < 35 ? 84 : index < 110 ? 77 : 72;
    const overall = integer(rng, high - 12, high);
    const player = playerFor(rng, `draft-${franchise.season}-${index + 1}`, position, overall, true);
    const estimatedRating = clamp(player.overall + integer(rng, -5, 5), 45, 99);
    player.college = pick(rng, colleges);
    player.scouted = false;
    const forty = (4.38 + (position === 'OL' || position === 'DL' ? 0.6 : 0) + rng() * 0.45).toFixed(2);
    const size = ['OL','DL'].includes(position) ? 'Trench power' : ['QB','K','P'].includes(position) ? 'Technique' : 'Open-field speed';
    player.scouting = { grade: estimatedRating, low: estimatedRating - 5, high: estimatedRating + 5, college: player.college, forty,
      trait: player.potential - player.overall > 9 ? 'High upside' : size };
    return player;
  }).sort((a, b) => b.scouting.grade - a.scouting.grade || a.id.localeCompare(b.id));
}

function draftOrder(franchise) {
  const ranked = standings(franchise).map((row) => row.teamId).reverse();
  const games = franchise.playoffs.fixtures;
  const exits = new Map();
  for (const game of games) {
    const winner = winnerOf(game);
    exits.set(winner === game.homeId ? game.awayId : game.homeId, STAGES.indexOf(game.stage) + 1);
  }
  exits.set(franchise.playoffs.championId, STAGES.length + 1);
  return ranked.sort((a, b) => (exits.get(a) || 0) - (exits.get(b) || 0));
}

function recordFreeAgencySigning(franchise, team, player) {
  if (franchise.phase !== 'free-agency') return;
  const { round, signings } = franchise.freeAgency;
  signings.unshift({
    round, teamId:team.id, playerId:player.id, name:player.name, position:player.position,
    salary:player.salary, years:player.years,
  });
}

function openFreeAgency(franchise) {
  franchise.phase = 'free-agency';
  franchise.freeAgency = {round:1,signings:[],complete:false};
  news(franchise, `Season ${franchise.season} free agency is open. Build your roster before the rookie draft.`);
}

function cpuFreeAgentSignings(franchise) {
  const { round } = franchise.freeAgency;
  const rng = random(franchise.seed, franchise.season, round, 'free agency');
  const clubs = franchise.teams.filter(team=>team.id!==franchise.userTeamId)
    .map(team=>({team,priority:rng()})).sort((a,b)=>a.priority-b.priority);
  for (const {team} of clubs) {
    if (team.roster.length>=ROSTER_LIMIT) continue;
    const room = CAP_LIMIT-teamPayroll(team)-(ROSTER_LIMIT-team.roster.length-1)*REPLACEMENT_SALARY;
    const needs = new Map(draftTeamNeeds(team).map(need=>[need.position,need]));
    const market = franchise.freeAgents.filter(player=>player.salary<=room && player.overall>=73-round*2)
      .map(player=>{
        const need = needs.get(player.position);
        const backups = team.depthChart[player.position].length-STARTERS[player.position];
        const improvement = Math.max(0,player.overall-need.grade);
        const score = player.overall + Math.min(2,need.open)*9 + improvement*.5
          - Math.max(0,backups)*4 - player.salary*.55;
        return {player,score};
      }).sort((a,b)=>b.score-a.score);
    const player = market[0]?.player;
    if (!player) continue;
    franchise.freeAgents = franchise.freeAgents.filter(candidate=>candidate!==player);
    setContract(player,player.salary,player.years,player.overall>=80 ? .10 : 0);
    team.roster.push(player);
    rebuildDepthChart(team);
    const ranked = new Map(team.roster.map(candidate=>[candidate.id,candidate.overall]));
    team.depthChart[player.position].sort((a,b)=>ranked.get(b)-ranked.get(a));
    recordFreeAgencySigning(franchise,team,player);
  }
}

export function advanceFreeAgency(franchise) {
  if (franchise.phase!=='free-agency') throw new Error('Free agency is not open.');
  const before = franchise.freeAgency.signings.length;
  cpuFreeAgentSignings(franchise);
  const {round, signings} = franchise.freeAgency;
  const count = signings.length-before;
  if (count) news(franchise,`Clubs signed ${count} players in free agency round ${round}.`);
  if (round<FREE_AGENCY_ROUNDS) {
    franchise.freeAgency.round++;
  } else {
    franchise.phase = 'offseason';
    franchise.freeAgency.complete = true;
    news(franchise,`The Season ${franchise.season} rookie draft is open.`);
    runCpuDraft(franchise);
  }
  return franchise;
}

export function advanceSeason(franchise) {
  if (franchise.phase !== 'offseason' || !franchise.playoffs?.championId || franchise.draft) throw new Error('Finish the championship before advancing to the next season.');
  const order = draftOrder(franchise);
  franchise.season++;
  franchise.week = 1;
  franchise.playoffs = null;
  delete franchise.freeAgency;
  processOffseasonContracts(franchise);
  for (const team of franchise.teams) {
    if (team.id !== 'new-york' && team.id !== 'brooklyn') continue;
    const alignment = BASE_TEAMS.find(club => club.id === team.id);
    team.conference = alignment.conference;
    team.division = alignment.division;
  }
  const user = getUserTeam(franchise);
  const rival = franchise.teams.find(team => team.id === franchise.rivalId);
  if (rival && rival.division !== user.division) {
    const divisionRival = franchise.teams.find(team => team.id !== user.id && team.division === user.division);
    if (divisionRival) franchise.rivalId = divisionRival.id;
  }
  if (franchise.expansion?.wave === 1 && franchise.season === SECOND_EXPANSION_SEASON) {
    const entrants = franchise.expansion.pending.map((id,index)=>{
      const identity = EXPANSION_TEAMS.find(team=>team.id===id);
      const conference = index < 2 ? 'A' : 'B';
      return buildTeam({ ...identity, conference, division:`${conference}5` }, franchise.seed,true);
    });
    franchise.teams.push(...entrants);
    for (const season of [franchise.season,franchise.season+1]) allocatePickAssets(franchise,season,entrants);
    franchise.expansion = {
      ...franchise.expansion, wave:2, pending:[], veteranFirst:true, protectedIds:[],
      otherPicks:Object.fromEntries(entrants.map(team=>[team.id,[]])),
      firstWavePicks:{ user:franchise.expansion.userPicks, rival:franchise.expansion.cpuPicks, other:franchise.expansion.otherPicks },
      userPicks:[], cpuPicks:[],
    };
    order.unshift(...entrants.map(team=>team.id));
    franchise.phase = 'expansion-protection';
    franchise.expansion.protectedIds = expansionProtectedTeams(franchise).flatMap(team=>recommendedProtections(franchise,team));
    news(franchise,`${entrants.map(team=>team.city).join(', ')} join the league for Season ${franchise.season}. Review the veteran protection lists before the rookie draft.`);
  }
  franchise.schedule = generateSchedule(franchise.teams, franchise.seed, franchise.season);
  allocatePickAssets(franchise, franchise.season + 2);
  franchise.draft = makeRookieDraft(franchise, order);
  if (franchise.phase === 'offseason') openFreeAgency(franchise);
  return franchise;
}

function makeRookieDraft(franchise, order) {
  return {round:1,rounds:DRAFT_ROUNDS,cursor:0,picks:[],prospects:createDraftProspects(franchise),order,scoutingPoints:18,complete:false,watchlist:[]};
}

function draftingRookies(franchise) {
  return (franchise.phase === 'offseason' || franchise.phase === 'expansion-rookie') && franchise.draft;
}

export function toggleDraftWatch(franchise, playerId) {
  if (!getDraftProspects(franchise).some(player => player.id === playerId)) throw new Error('That prospect is unavailable.');
  const watchlist = franchise.draft.watchlist ??= [];
  const index = watchlist.indexOf(playerId);
  if (index < 0) watchlist.push(playerId);
  else watchlist.splice(index,1);
}

export function draftTeamNeeds(team) {
  return POSITIONS.map(position => {
    const starters = team.depthChart[position].slice(0,STARTERS[position])
      .map(id => team.roster.find(player=>player.id===id));
    const average = starters.length ? starters.reduce((total,player)=>total+player.overall,0)/starters.length : 52;
    return {position,grade:Math.round(average),open:STARTERS[position]-starters.length};
  }).sort((a,b)=>b.open-a.open || a.grade-b.grade);
}

export function getCapSheet(team, years = 4) {
  const contracts = [...team.roster,...team.practiceSquad];
  return Array.from({length:years},(_,index) => {
    const signed = contracts.filter(player=>player.years>index);
    const dead = index===0 ? team.deadCap || 0 : 0;
    const committed = money(signed.reduce((sum,player)=>sum+player.salary,dead));
    return {year:index+1, signed:signed.length, dead, committed, capSpace:money(CAP_LIMIT-committed)};
  });
}

export function getDraftProspects(franchise) {
  const preview = franchise.phase === 'free-agency' || franchise.expansion?.veteranFirst && ['expansion-setup','expansion-protection','expansion','expansion-rookie-ready'].includes(franchise.phase);
  if ((!draftingRookies(franchise) && !preview) || !franchise.draft || franchise.draft.complete) return [];
  return franchise.draft.prospects;
}

export function scoutProspect(franchise, playerId) {
  const player = getDraftProspects(franchise).find(({ id }) => id === playerId);
  if (!player) throw new Error('This prospect is unavailable.');
  if (player.scouted) return player;
  if (!franchise.draft.scoutingPoints) throw new Error('All scouting reports for this draft have been used.');
  franchise.draft.scoutingPoints--;
  player.scouted = true;
  player.scouting = { ...player.scouting, grade: player.overall, low: player.overall, high: player.overall, potential: player.potential };
  return player;
}

function assignRookie(franchise, team, player) {
  const activeAtPosition = team.roster.filter(({ position }) => position === player.position);
  const weakest = activeAtPosition.slice().sort((a, b) => a.overall - b.overall)[0];
  const releaseDead = weakest ? remainingBonus(weakest) : 0;
  if (team.roster.length < ROSTER_LIMIT && totalFor(team, [player]) <= CAP_LIMIT) {
    nameBobovPlayer(team, player, franchise.seed);
    team.roster.push(player);
  } else if (weakest && !(keepsExpansionRoster(franchise) && team.id===franchise.userTeamId && franchise.phase==='expansion-rookie') && !(franchise.phase === 'expansion-rookie' && !franchise.expansion.veteranFirst && weakest.historical?.sourceTeam) &&
    player.overall >= weakest.overall && money(totalFor(team, [player], [weakest]) + releaseDead) <= CAP_LIMIT) {
    team.roster = team.roster.filter(({ id }) => id !== weakest.id);
    nameBobovPlayer(team, player, franchise.seed);
    team.roster.push(player);
    team.deadCap = money((team.deadCap||0)+releaseDead);
    delete weakest.bonusPerYear;
    delete weakest.guaranteed;
    putOnMarket(franchise,weakest);
  } else if (team.practiceSquad.length < PRACTICE_SQUAD_LIMIT && totalFor(team, [player]) <= CAP_LIMIT) {
    nameBobovPlayer(team, player, franchise.seed);
    team.practiceSquad.push(player);
  } else {
    putOnMarket(franchise,player);
  }
  rebuildDepthChart(team);
}

export function pickOnClock(franchise) {
  if (!draftingRookies(franchise) || franchise.draft.complete) return null;
  const { order, cursor } = franchise.draft;
  const round = Math.floor(cursor / order.length) + 1;
  const originalTeamId = order[cursor % order.length];
  return franchise.pickAssets.find((asset) => asset.season === franchise.season && asset.round === round && asset.originalTeamId === originalTeamId);
}

export function firstRookiePick(franchise, teamId) {
  const { order } = franchise.draft;
  const picks = franchise.pickAssets.filter(asset=>asset.season===franchise.season&&asset.teamId===teamId);
  if (!picks.length) return null;
  return Math.min(...picks.map(asset=>(asset.round-1)*order.length+order.indexOf(asset.originalTeamId)+1));
}

function draftPick(franchise, player, asset) {
  const draft = franchise.draft;
  const teamId = asset.teamId;
  const team = byId(franchise, teamId);
  const round = Math.floor(draft.cursor / draft.order.length) + 1;
  const {salary,bonusRate} = rookieContractTerms(round,draft.cursor % draft.order.length,draft.order.length);
  setContract(player,salary,4,bonusRate);
  assignRookie(franchise, team, player);
  draft.picks.push({ round, pick: draft.cursor + 1, teamId, originalTeamId: asset.originalTeamId, playerId: player.id, name: player.name, position: player.position, overall: player.overall });
  franchise.pickAssets = franchise.pickAssets.filter(({ id }) => id !== asset.id);
  draft.prospects = draft.prospects.filter(({ id }) => id !== player.id);
  if (draft.watchlist) draft.watchlist = draft.watchlist.filter(id => id !== player.id);
  draft.cursor++;
  draft.complete = draft.cursor === draft.order.length * draft.rounds;
  draft.round = Math.min(draft.rounds, Math.floor(draft.cursor / draft.order.length) + 1);
  return player;
}

function cpuProspect(franchise, teamId) {
  const team = byId(franchise, teamId);
  const draft = franchise.draft;
  const needs = Object.fromEntries(POSITIONS.map((position) => [position, STARTERS[position] - team.roster.filter((player) => player.position === position).length]));
  return draft.prospects.slice(0, 30).reduce((best, player) => {
    const grade = (prospect) => prospect.scouting.grade + Math.max(0, needs[prospect.position]) * 3
      + (prospect.position === 'QB' ? 2 : 0) - (['K', 'P'].includes(prospect.position) && needs[prospect.position] <= 0 ? 7 : 0);
    return grade(player) > grade(best) ? player : best;
  });
}

function runCpuDraft(franchise, autoUser = false) {
  const draft = franchise.draft;
  while (!draft.complete) {
    const asset = pickOnClock(franchise);
    if (asset.teamId === franchise.userTeamId && !autoUser) return;
    draftPick(franchise, cpuProspect(franchise, asset.teamId), asset);
  }
}

export function draftPlayer(franchise, playerId) {
  const player = getDraftProspects(franchise).find(({ id }) => id === playerId);
  if (!player) throw new Error('This prospect is no longer on the draft board.');
  const asset = pickOnClock(franchise);
  if (asset?.teamId !== franchise.userTeamId) throw new Error('Your team is off the clock.');
  const result = draftPick(franchise, player, asset);
  runCpuDraft(franchise);
  return result;
}

export function finishDraft(franchise) {
  if (!draftingRookies(franchise)) throw new Error('There is no rookie draft in progress.');
  runCpuDraft(franchise, true);
  if (franchise.phase === 'expansion-rookie' && !franchise.expansion.veteranFirst) {
    franchise.expansion.protectedIds = expansionProtectedTeams(franchise).flatMap(team => recommendedProtections(franchise, team));
    franchise.phase = 'expansion-protection';
    news(franchise, 'The inaugural rookie draft is complete. Original clubs can protect 36 active players each.');
    return franchise;
  }
  franchise.teams.forEach((team) => fillRoster(franchise, team, 'preseason', 55, 69));
  franchise.phase = 'regular';
  news(franchise, `The seven-round draft is complete. Season ${franchise.season} begins.`);
  return franchise;
}

function fantasySlot(franchise) {
  const state=franchise.fantasyDraft;
  const length=state.order.length;
  const round=Math.floor(state.cursor/length)+1;
  const index=state.cursor%length;
  return { round, pick:state.cursor+1, teamId:state.order[round%2?index:length-1-index] };
}

function fantasyRosterCounts(team) {
  const counts=Object.fromEntries(POSITIONS.map(position=>[position,0]));
  for (const player of team.roster) counts[player.position]++;
  return counts;
}

function selectFantasyPlayer(franchise, team, index) {
  const state=franchise.fantasyDraft;
  const [player]=state.pool.splice(index,1);
  const { fromTeamId, ...signed }=player;
  team.roster.push(signed);
  state.cursor++;
}

function advanceFantasyCpu(franchise, autoUser=false) {
  const state=franchise.fantasyDraft;
  const max=state.order.length*ROSTER_LIMIT;
  const clubs=new Map(franchise.teams.map(team=>[team.id,team]));
  const changed=new Set();
  while (state.cursor<max) {
    const {teamId}=fantasySlot(franchise);
    if (teamId===franchise.userTeamId && !autoUser) {
      for (const club of changed) rebuildDepthChart(club);
      return;
    }
    const team=clubs.get(teamId);
    const counts=fantasyRosterCounts(team);
    let best=-1, bestRating=-Infinity;
    for (const [index,player] of state.pool.entries()) {
      const count=counts[player.position];
      if (count>=ROSTER_COUNTS[player.position]) continue;
      const starter=count<STARTERS[player.position];
      const critical=player.position==='QB'||player.position==='OL'||player.position==='DL';
      const specialist=player.position==='K'||player.position==='P';
      const grade=player.overall+(starter?(critical?14:8):0)-(specialist?27:0)-(player.age-24)*.21;
      if (grade>bestRating) { best=index; bestRating=grade; }
    }
    if (best<0) throw new Error('There are no remaining players for this roster.');
    selectFantasyPlayer(franchise,team,best);
    changed.add(team);
  }
  for (const team of franchise.teams) {
    const practiceCost=team.practiceSquad.reduce((total,player)=>total+player.salary,0);
    const flexibility=CAP_LIMIT*.97-practiceCost;
    const surplus=team.roster.reduce((total,player)=>total+Math.max(0,player.salary-REPLACEMENT_SALARY),0);
    if (teamPayroll(team)>CAP_LIMIT*.97 && surplus>0) {
      const scale=(flexibility-team.roster.length*REPLACEMENT_SALARY)/surplus;
      for (const player of team.roster) {
        player.salary=money(REPLACEMENT_SALARY+Math.max(0,player.salary-REPLACEMENT_SALARY)*scale);
        if (player.guaranteed!==undefined) player.guaranteed=money(player.guaranteed*scale);
        if (player.bonusPerYear!==undefined) player.bonusPerYear=money(player.bonusPerYear*scale);
      }
    }
    rebuildDepthChart(team);
  }
  for (const {fromTeamId,...player} of state.pool) putOnMarket(franchise,player);
  franchise.fantasyDraft=null;
  franchise.fantasyDraftComplete=true;
  franchise.phase='regular';
  news(franchise,'The inaugural fantasy draft is complete. Week 1 is ready.');
}

export function startFantasyDraft(franchise) {
  if (franchise.phase!=='regular' || franchise.season!==1 || franchise.week!==1 || franchise.expansion ||
      franchise.schedule.some(fixtureComplete) || franchise.fantasyDraft || franchise.fantasyDraftComplete) throw new Error('Start a new standard franchise for a fantasy draft.');
  const rng=random(franchise.seed,'fantasy order');
  const order=franchise.teams.map(team=>team.id);
  for (let i=order.length-1;i>0;i--) {
    const j=integer(rng,0,i);
    [order[i],order[j]]=[order[j],order[i]];
  }
  const pool=franchise.teams.filter(team=>team.id!==BOBOV_BALLERZ.id).flatMap(team=>
    team.roster.filter(player=>!player.bobovName).map(player=>({...player,fromTeamId:team.id})));
  for (const position of POSITIONS) {
    const count=pool.filter(player=>player.position===position).length;
    for (let i=count;i<order.length*ROSTER_COUNTS[position];i++) {
      pool.push(playerFor(rng,`fantasy-reserve-${position}-${i}`,position,integer(rng,61,73)));
    }
  }
  for (const team of franchise.teams) {
    team.roster=[];
    rebuildDepthChart(team);
  }
  franchise.fantasyDraft={order,pool,cursor:0};
  franchise.phase='fantasy-draft';
  advanceFantasyCpu(franchise);
  return franchise;
}

export function fantasyDraftBoard(franchise) {
  if (franchise.phase!=='fantasy-draft') return null;
  const team=getUserTeam(franchise);
  const counts=fantasyRosterCounts(team);
  return {
    ...fantasySlot(franchise), rounds:ROSTER_LIMIT,
    needs:POSITIONS.map(position=>({position,picked:counts[position],slots:ROSTER_COUNTS[position]})),
    players:franchise.fantasyDraft.pool.filter(player=>counts[player.position]<ROSTER_COUNTS[player.position])
      .sort((a,b)=>b.overall-a.overall||a.age-b.age||a.id.localeCompare(b.id)),
  };
}

export function draftFantasyPlayer(franchise, playerId) {
  const board=fantasyDraftBoard(franchise);
  if (!board || board.teamId!==franchise.userTeamId || !board.players.some(player=>player.id===playerId)) {
    throw new Error('This player is unavailable for your fantasy pick.');
  }
  const team=getUserTeam(franchise);
  const index=franchise.fantasyDraft.pool.findIndex(player=>player.id===playerId);
  selectFantasyPlayer(franchise,team,index);
  rebuildDepthChart(team);
  advanceFantasyCpu(franchise);
}

export function finishFantasyDraft(franchise) {
  if (franchise.phase!=='fantasy-draft') throw new Error('There is no fantasy draft in progress.');
  advanceFantasyCpu(franchise,true);
}

function objectRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function validPlayer(player) {
  return objectRecord(player) && typeof player.id === 'string' && typeof player.name === 'string' && POSITIONS.includes(player.position)
    && Number.isInteger(player.overall) && player.overall >= 0 && player.overall <= 99
    && Number.isInteger(player.potential) && player.potential >= player.overall && player.potential <= 99
    && Number.isInteger(player.age) && player.age >= 18 && player.age <= 65
    && Number.isFinite(player.salary) && player.salary >= 0 && player.salary <= CAP_LIMIT
    && Number.isInteger(player.years) && player.years >= 0 && player.years <= 10
    && Number.isInteger(player.experience) && player.experience >= 0
    && objectRecord(player.stats) && objectRecord(player.careerStats);
}

function validGame(game, teamIds) {
  if (!objectRecord(game) || typeof game.id !== 'string' || !teamIds.has(game.homeId) || !teamIds.has(game.awayId) || game.homeId === game.awayId || !Number.isInteger(game.week) || game.week < 1 || game.week > 22) return false;
  if (game.homeScore === undefined && game.awayScore === undefined) return true;
  return fixtureComplete(game) && game.homeScore >= 0 && game.awayScore >= 0 && game.homeScore <= 999 && game.awayScore <= 999;
}

function migrateFranchise(franchise) {
  if (franchise.version !== 1) return;
  franchise.version = VERSION;
  franchise.pickAssets = [];
  franchise.expansion ??= null;
  franchise.playoffs ??= null;
  franchise.draft ??= null;
  const userTeam = getUserTeam(franchise);
  if (!franchise.rivalId && franchise.teams.length === 32 && userTeam) {
    franchise.rivalId = franchise.teams.find((team) => team?.id !== userTeam.id && team?.division === userTeam.division)?.id;
  }
  for (const team of franchise.teams) {
    if (!objectRecord(team)) continue;
    team.deadCap = 0;
    team.taggedSeason = null;
    team.practiceSquad ??= [];
    for (const player of [...(team.roster || []), ...team.practiceSquad]) {
      if (objectRecord(player)) player.careerStats ??= { ...player.stats };
    }
    if (!team.depthChart && team.roster?.every((player) => objectRecord(player))) rebuildDepthChart(team);
  }
  for (const player of [...(franchise.freeAgents || []), ...(franchise.draft?.prospects || [])]) {
    if (objectRecord(player)) player.careerStats ??= { ...player.stats };
  }
  if (franchise.draft && Array.isArray(franchise.draft.order) && Array.isArray(franchise.draft.picks)) {
    franchise.draft.scoutingPoints ??= franchise.draft.scoutingRemaining ?? 18;
    allocatePickAssets(franchise, franchise.season);
    for (const [index, pick] of franchise.draft.picks.entries()) {
      if (!objectRecord(pick)) continue;
      pick.originalTeamId = franchise.draft.order[index % franchise.draft.order.length];
      franchise.pickAssets = franchise.pickAssets.filter((asset) => asset.originalTeamId !== pick.originalTeamId || asset.round !== pick.round);
    }
    if (franchise.playoffs?.championId) franchise.draft = null;
  }
  allocatePickAssets(franchise, franchise.season + 1);
  allocatePickAssets(franchise, franchise.season + 2);
}

export function exportFranchise(franchise) {
  return JSON.stringify(franchise, null, 2);
}

export function importFranchise(serialized) {
  let franchise;
  try {
    franchise = JSON.parse(serialized);
  } catch {
    throw new Error('Choose a valid Gridiron Dynasty JSON save.');
  }
  const fail = () => { throw new Error('This Gridiron Dynasty save is incomplete or uses an unsupported format.'); };
  if (objectRecord(franchise) && franchise.version === 1 && Array.isArray(franchise.teams) && franchise.teams.every(objectRecord)) {
    try { migrateFranchise(franchise); } catch { fail(); }
  }
  if (!objectRecord(franchise) || franchise.version !== VERSION || !(typeof franchise.seed === 'string' || Number.isFinite(franchise.seed))
    || !Number.isInteger(franchise.season) || franchise.season < 1 || !Number.isInteger(franchise.week) || franchise.week < 1 || franchise.week > 22
    || !['expansion-setup','expansion-rookie','expansion-rookie-ready','expansion-protection','expansion','fantasy-draft','regular','playoffs','offseason','free-agency'].includes(franchise.phase) || !Array.isArray(franchise.teams)
    || ![32, 34, 36, 40].includes(franchise.teams.length) || !Array.isArray(franchise.schedule) || !Array.isArray(franchise.freeAgents)
    || !Array.isArray(franchise.history) || !Array.isArray(franchise.news) || !Array.isArray(franchise.pickAssets)) fail();
  const teamIds = new Set(franchise.teams.map((team) => team?.id));
  if (teamIds.size !== franchise.teams.length || !teamIds.has(franchise.userTeamId) || !teamIds.has(franchise.rivalId)) fail();
  const market = franchise.freeAgency;
  if (market !== undefined && (!objectRecord(market) || !Number.isInteger(market.round) || market.round<1 || market.round>FREE_AGENCY_ROUNDS
    || typeof market.complete!=='boolean' || !Array.isArray(market.signings) || !market.signings.every(signing=>
      objectRecord(signing) && teamIds.has(signing.teamId) && typeof signing.playerId==='string' && typeof signing.name==='string'
      && POSITIONS.includes(signing.position) && Number.isInteger(signing.round) && signing.round>=1 && signing.round<=market.round
      && Number.isFinite(signing.salary) && Number.isInteger(signing.years)))) fail();
  if (franchise.phase==='free-agency' && (!market || market.complete || !franchise.draft || franchise.draft.cursor!==0 ||
    franchise.week!==1 || franchise.playoffs!==null)) fail();
  const inbox = franchise.tradeInbox;
  if (inbox !== undefined && (!objectRecord(inbox) || typeof inbox.window!=='string' || !Array.isArray(inbox.closed) ||
    inbox.closed.length>3 || new Set(inbox.closed).size!==inbox.closed.length ||
    !inbox.closed.every(id=>id!==franchise.userTeamId && teamIds.has(id)))) fail();
  const players = new Set();
  const fortyTeams = franchise.teams.length === 40;
  const internationalLeague = franchise.teams.length >= 36;
  const allowedExpansionIds = new Set(expansionChoices(franchise.userTeamId).map(team => team.id));
  const wave = franchise.expansion?.wave;
  const validatePlayers = (roster) => roster.every((player) => {
    if (!validPlayer(player) || players.has(player.id)) return false;
    players.add(player.id);
    return true;
  });
  for (const team of franchise.teams) {
    if (!objectRecord(team) || ![team.id, team.city, team.name, team.abbr, team.stadium, team.market].every((value) => typeof value === 'string' && value.length)
      || !['A', 'B'].includes(team.conference) || !new RegExp(`^${team.conference}[1-${internationalLeague ? 5 : 4}]$`).test(team.division)
      || ![team.primary, team.secondary].every((color) => /^#[a-fA-F0-9]{6}$/.test(color))
      || !Array.isArray(team.roster) || team.roster.length > ROSTER_LIMIT || !validatePlayers(team.roster)
      || !Array.isArray(team.practiceSquad) || team.practiceSquad.length > PRACTICE_SQUAD_LIMIT || !validatePlayers(team.practiceSquad)
      || !objectRecord(team.depthChart) || !Object.values(team.depthChart).every(Array.isArray)
      || !Number.isFinite(team.deadCap) || team.deadCap < 0 || team.deadCap > CAP_LIMIT) fail();
    if (team.venue !== undefined) {
      try {
        const venue = normalizeStadiumSettings(team.venue);
        if (Object.keys(venue).length !== Object.keys(team.venue).length) fail();
      } catch { fail(); }
    }
    for (const position of POSITIONS) {
      const ids = team.depthChart[position];
      const expected = team.roster.filter((player) => player.position === position).map((player) => player.id);
      if (!Array.isArray(ids) || new Set(ids).size !== expected.length || ids.length !== expected.length || ids.some((id) => !expected.includes(id))) fail();
    }
  }
  const fantasy=franchise.fantasyDraft;
  if (franchise.phase==='fantasy-draft') {
    if (franchise.expansion || franchise.season!==1 || franchise.week!==1 ||
        !objectRecord(fantasy) || !Array.isArray(fantasy.order) || fantasy.order.length!==teamIds.size ||
        new Set(fantasy.order).size!==teamIds.size || fantasy.order.some(id=>!teamIds.has(id)) ||
        !Number.isInteger(fantasy.cursor) || fantasy.cursor<0 || fantasy.cursor>=teamIds.size*ROSTER_LIMIT ||
        fantasy.cursor!==franchise.teams.reduce((total,team)=>total+team.roster.length,0) ||
        !Array.isArray(fantasy.pool) || !validatePlayers(fantasy.pool) ||
        fantasy.pool.some(player=>player.bobovName || (player.fromTeamId!==undefined && !teamIds.has(player.fromTeamId))) ||
        fantasySlot(franchise).teamId!==franchise.userTeamId) fail();
  } else if (fantasy!=null) fail();
  if (new Set(franchise.pickAssets.map((asset) => asset?.id)).size !== franchise.pickAssets.length
    || !franchise.pickAssets.every((asset) => objectRecord(asset) && teamIds.has(asset.teamId) && teamIds.has(asset.originalTeamId)
      && Number.isInteger(asset.season) && asset.season >= franchise.season && asset.season <= franchise.season + 2
      && Number.isInteger(asset.round) && asset.round >= 1 && asset.round <= DRAFT_ROUNDS
      && asset.id === `pick-${asset.season}-${asset.originalTeamId}-${asset.round}`)) fail();
  if (!validatePlayers(franchise.freeAgents) || franchise.schedule.length !== franchise.teams.length * 17 / 2
    || !franchise.schedule.every((game) => validGame(game, teamIds) && game.week <= 18)
    || new Set(franchise.schedule.map((game) => game.id)).size !== franchise.schedule.length
    || validateSchedule(franchise.teams, franchise.schedule).length) fail();
  if (franchise.expansion !== null && (!objectRecord(franchise.expansion) || !Array.isArray(franchise.expansion.protectedIds)
    || !Array.isArray(franchise.expansion.userPicks) || !Array.isArray(franchise.expansion.cpuPicks)
    || franchise.expansion.maxPicks !== (wave ? WAVE_EXPANSION_PICKS : EXPANSION_PICKS)
    || franchise.expansion.sourceLimit !== (internationalLeague ? EXPANSION_SOURCE_LIMIT : LEGACY_EXPANSION_SOURCE_LIMIT))) fail();
  if (internationalLeague) {
    const internationalIds = new Set(franchise.teams.filter(({ division }) => division.endsWith('5')).map(({ id }) => id));
    const rival = byId(franchise, franchise.rivalId);
    const user = getUserTeam(franchise);
    if (internationalIds.size !== (fortyTeams ? CITIES.length : 4) ||
      [...internationalIds].some(id=>!allowedExpansionIds.has(id))
      || !internationalIds.has(user.id) || !internationalIds.has(rival.id) || user.id === rival.id || user.division !== rival.division
      || !objectRecord(franchise.expansion?.otherPicks)
      || Object.keys(franchise.expansion.otherPicks).length !== (wave ? wave*2 : CITIES.length-2)
      || !Object.entries(franchise.expansion.otherPicks).every(([id, picks]) =>
        internationalIds.has(id) && id !== user.id && id !== rival.id && Array.isArray(picks))) fail();
  } else if (franchise.expansion && (franchise.teams.length !== 34 || !teamIds.has(franchise.expansion.realignedTeamId))) fail();
  if ((franchise.teams.length === 36 && wave !== 1) || (wave && ![1,2].includes(wave))) fail();
  if (wave) {
    const pending = franchise.expansion.pending;
    if (!Array.isArray(pending) || new Set(pending).size !== pending.length ||
      (wave === 1 && (fortyTeams || franchise.season >= SECOND_EXPANSION_SEASON || pending.length !== 4 ||
        pending.some(id=>teamIds.has(id)||!allowedExpansionIds.has(id)))) ||
      (wave === 2 && (!fortyTeams || franchise.season < SECOND_EXPANSION_SEASON || pending.length))) fail();
  }
  if (franchise.phase.startsWith('expansion') && (!franchise.expansion || franchise.week !== 1 ||
      franchise.season !== (wave===2 ? SECOND_EXPANSION_SEASON : 1))) fail();
  if (['expansion-setup','expansion-rookie','expansion-rookie-ready','expansion-protection'].includes(franchise.phase) && !internationalLeague) fail();
  if (['expansion-rookie','expansion-rookie-ready'].includes(franchise.phase) && !franchise.draft) fail();
  if (franchise.phase === 'expansion-protection' && !franchise.expansion.veteranFirst && !franchise.draft?.complete) fail();
  if (franchise.playoffs !== null && (!objectRecord(franchise.playoffs) || !Array.isArray(franchise.playoffs.fixtures)
    || !franchise.playoffs.fixtures.every((game) => validGame(game, teamIds) && STAGES.includes(game.stage) && game.week >= 19)
    || !objectRecord(franchise.playoffs.seeds) || !['A', 'B'].every((conference) => Array.isArray(franchise.playoffs.seeds[conference])
      && franchise.playoffs.seeds[conference].length === 7 && franchise.playoffs.seeds[conference].every((teamId) => teamIds.has(teamId)))
    || !STAGES.includes(franchise.playoffs.round) || (franchise.playoffs.championId && !teamIds.has(franchise.playoffs.championId)))) fail();
  if (franchise.phase === 'playoffs' && (!franchise.playoffs || franchise.week < 19)) fail();
  if (franchise.draft !== null && (!objectRecord(franchise.draft) || !Array.isArray(franchise.draft.picks)
    || !Array.isArray(franchise.draft.order) || franchise.draft.order.length !== franchise.teams.length
    || !franchise.draft.order.every((id) => teamIds.has(id)) || !Array.isArray(franchise.draft.prospects)
    || !validatePlayers(franchise.draft.prospects) || !franchise.draft.prospects.every((player) => objectRecord(player.scouting) && Number.isFinite(player.scouting.grade))
    || !Number.isInteger(franchise.draft.cursor) || franchise.draft.cursor !== franchise.draft.picks.length
    || franchise.draft.cursor > franchise.teams.length * DRAFT_ROUNDS || franchise.draft.rounds !== DRAFT_ROUNDS
    || franchise.pickAssets.filter((asset) => asset.season === franchise.season).length !== franchise.teams.length * DRAFT_ROUNDS - franchise.draft.cursor)) fail();
  if (!franchise.history.every((year) => objectRecord(year) && Number.isInteger(year.season) && teamIds.has(year.championId)
    && Array.isArray(year.rivalry) && year.rivalry.every((game) => validGame(game, teamIds)) && Array.isArray(year.standings))
    || !franchise.news.every((entry) => objectRecord(entry) && Number.isInteger(entry.season) && Number.isInteger(entry.week) && typeof entry.text === 'string')) fail();
  if (franchise.phase === 'regular' && franchise.week > 18) fail();
  upgradeEconomy(franchise);
  return franchise;
}

export function saveFranchise(franchise) {
  if (!globalThis.localStorage) return false;
  globalThis.localStorage.setItem(SAVE_KEY, JSON.stringify(franchise));
  return true;
}

export function loadFranchise() {
  try {
    const raw = globalThis.localStorage?.getItem(SAVE_KEY) || globalThis.localStorage?.getItem(PREVIOUS_SAVE_KEY);
    return raw ? importFranchise(raw) : null;
  } catch {
    return null;
  }
}
