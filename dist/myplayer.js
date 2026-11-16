import { BASE_TEAMS, STARTERS } from './franchise.js';
import { generateSchedule } from './schedule.js';

const SAVE_KEY = 'gd.myplayer.v1';
const PLAYER_ID = 'myplayer';
const XP_PER_POINT = 250;
const MAX_RATING = 99;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const ratings = {
  speed: 'Speed', passing: 'Passing', rushing: 'Ball carrying', catching: 'Catching',
  blocking: 'Blocking', tackling: 'Tackling', coverage: 'Coverage', passRush: 'Pass rush',
};

const position = (label, primary, archetypes) => ({
  label, primary,
  archetypes: archetypes.map(([id, label, description, ratings]) => ({ id, label, description, ratings })),
});

export const CAREER_POSITIONS = {
  QB: position('Quarterback', ['passing', 'speed', 'rushing'], [
    ['pocket', 'Pocket passer', 'Accuracy and timing from the pocket.', [79, 69, 64]],
    ['dual-threat', 'Dual threat', 'Escape pressure and make plays on the run.', [73, 82, 77]],
  ]),
  RB: position('Running back', ['rushing', 'speed', 'catching', 'blocking'], [
    ['power', 'Power back', 'Run through contact and protect the quarterback.', [80, 75, 68, 76]],
    ['elusive', 'Elusive back', 'Find daylight and turn checkdowns into gains.', [76, 85, 77, 64]],
  ]),
  WR: position('Wide receiver', ['catching', 'speed', 'rushing', 'blocking'], [
    ['route-runner', 'Route runner', 'Reliable hands and separation underneath.', [82, 78, 70, 68]],
    ['deep-threat', 'Deep threat', 'Stretch the field and run after the catch.', [75, 86, 77, 61]],
  ]),
  LB: position('Linebacker', ['tackling', 'coverage', 'speed', 'passRush'], [
    ['field-general', 'Field general', 'Plug run lanes and tackle in space.', [83, 74, 76, 72]],
    ['edge-threat', 'Blitz specialist', 'Attack the quarterback from the second level.', [77, 66, 80, 84]],
  ]),
  CB: position('Cornerback', ['coverage', 'speed', 'tackling', 'catching'], [
    ['shutdown', 'Shutdown corner', 'Stay in phase and finish at the catch point.', [83, 82, 66, 74]],
    ['ball-hawk', 'Ball hawk', 'Jump routes and turn interceptions into returns.', [77, 86, 64, 82]],
  ]),
};

export const COLLEGE_PROGRAMS = [
  ['empire-state', 'Empire State', 'Sentinels', 'ESU', '#18386a', '#f3ce70', 'Founders Field', 77],
  ['gulf-coast', 'Gulf Coast', 'Hurricanes', 'GCU', '#00554f', '#fa873e', 'Bayfront Bowl', 76],
  ['red-rock', 'Red Rock', 'Mustangs', 'RRU', '#8f262d', '#f1d2a2', 'Canyon Stadium', 75],
  ['great-lakes', 'Great Lakes', 'Timberwolves', 'GLU', '#353462', '#9dd4ff', 'Lakeshore Field', 76],
].map(([id, city, name, abbr, primary, secondary, stadium, overall]) => (
  { id, city, name, abbr, primary, secondary, stadium, overall }
));

export const COMBINE_EVENTS = [
  { id: 'forty', name: '40-yard dash', description: 'Hit your start, acceleration, and finish marks.', target: 0.70, tolerance: 0.085, speed: 1.12, attempts: 3, unit: 's' },
  { id: 'bench', name: 'Bench press', description: 'Time each press to keep a steady lifting rhythm.', target: 0.59, tolerance: 0.12, speed: 0.93, attempts: 5, unit: 'reps' },
  { id: 'shuttle', name: '20-yard shuttle', description: 'Time your plants and final burst through the line.', target: 0.41, tolerance: 0.080, speed: 1.25, attempts: 3, unit: 's' },
  { id: 'position', name: 'Position workout', description: 'Hit your position coach’s marks cleanly under pressure.', target: 0.76, tolerance: 0.075, speed: 1.34, attempts: 4, unit: '/100' },
];

export const CAREER_INTERVIEWS = [
  { id: 'team', label: 'Earn the locker room', description: 'Tell scouts how you’ll contribute from day one. Start your pro career with more coach trust.', stock: 0, trust: 11, xp: 0 },
  { id: 'compete', label: 'Bet on yourself', description: 'Make the case that you can start right away. Raise your draft stock and start with less coach trust.', stock: 4, trust: -4, xp: 0 },
  { id: 'film', label: 'Lead with film', description: 'Walk a coach through your reads. Gain development XP and a smaller boost to draft stock.', stock: 2, trust: 3, xp: 125 },
];

const gameGoals = {
  QB: [['passYards', 'Pass for 45 yards', 45], ['completions', 'Complete 4 passes', 4], ['passTDs', 'Throw a touchdown', 1]],
  RB: [['rushYards', 'Rush for 24 yards', 24], ['rushAttempts', 'Carry the ball 5 times', 5], ['rushTDs', 'Rush for a touchdown', 1]],
  WR: [['receptions', 'Make 3 catches', 3], ['recYards', 'Gain 30 receiving yards', 30], ['recTDs', 'Catch a touchdown', 1]],
  LB: [['tackles', 'Make 4 tackles', 4], ['sacks', 'Record a sack', 1], ['forcedFumbles', 'Force a fumble', 1]],
  CB: [['tackles', 'Make 3 tackles', 3], ['passBreakups', 'Break up a pass', 1], ['defensiveInterceptions', 'Intercept a pass', 1]],
};

const prospectRivals = {
  QB: 'Jalen Mercer', RB: 'Devin Rivers', WR: 'Isaiah Brooks', LB: 'Miles Grant', CB: 'Xavier Reed',
};

const draftFirstNames = ['Kendrick', 'Darius', 'Kai', 'Desmond', 'Eli', 'Malik', 'Jordan', 'Andre', 'Cameron', 'Trey', 'Marcus', 'Dante', 'Theo', 'Julian'];
const draftLastNames = ['Hale', 'Hawkins', 'Bennett', 'Pierce', 'Douglas', 'Washington', 'King', 'Knight', 'Carter', 'Bradley', 'Cruz', 'Frost', 'Reese', 'Mack', 'Vega', 'Briggs'];

function random(...parts) {
  let state = 2166136261;
  for (const char of parts.join('|')) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function chooseArchetype(player) {
  return CAREER_POSITIONS[player.position].archetypes.find(({ id }) => id === player.archetype);
}

function addStory(career, title, text) {
  career.story.unshift({ title, text, stage: career.stage, season: career.season, week: career.week });
  if (career.story.length > 80) career.story.length = 80;
}

function awardXP(career, amount) {
  const previous = Math.floor(career.xp / XP_PER_POINT);
  career.xp += amount;
  career.skillPoints += Math.floor(career.xp / XP_PER_POINT) - previous;
}

export function createCareer({ name, position = 'QB', archetype, number = 12, programId, seed = Date.now(), control = 'player' } = {}) {
  const fullName = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!fullName || fullName.length > 32) throw new Error('Enter a player name from 1 to 32 characters.');
  if (!Object.hasOwn(CAREER_POSITIONS, position)) throw new Error('Choose a position.');
  const role = CAREER_POSITIONS[position];
  const build = archetype ? role.archetypes.find(({ id }) => id === archetype) : role.archetypes[0];
  if (!build) throw new Error('Choose a build for your position.');
  const jersey = Number(number);
  if (String(number).trim() === '' || !Number.isInteger(jersey) || jersey < 0 || jersey > 99) throw new Error('Pick a jersey number from 0 to 99.');
  const program = programId ? COLLEGE_PROGRAMS.find(({ id }) => id === programId) : COLLEGE_PROGRAMS[0];
  if (!program) throw new Error('Choose a college program.');
  if (!['player', 'team'].includes(control)) throw new Error('Choose Player Lock or Full Team.');
  const next = random(seed, program.id, position);
  const rivals = COLLEGE_PROGRAMS.filter(({ id }) => id !== program.id);
  const rival = rivals[Math.floor(next() * rivals.length)];
  const starterRatings = Object.fromEntries(Object.keys(ratings).map(key => [key, 61]));
  role.primary.forEach((key, index) => { starterRatings[key] = build.ratings[index]; });
  const career = {
    version: 1, seed: Math.floor(next() * 4294967296), stage: 'college', control,
    player: { id: PLAYER_ID, name: fullName, position, archetype: build.id, number: jersey, ratings: starterRatings },
    programId: program.id, college: { opponentId: rival.id, result: null }, combine: {}, interview: null,
    draft: null, season: 1, week: 0, schedule: [], history: [], story: [], seasonSummaries: [],
    xp: 0, skillPoints: 0, coachTrust: 45, seasonStats: {}, careerStats: {},
  };
  addStory(career, 'One last Saturday', `Your final college game decides the National Championship. Pro scouts will be in the stands as ${program.city} takes on ${rival.city}, led by fellow ${role.label.toLowerCase()} prospect ${prospectRivals[position]}.`);
  return career;
}

export function careerOverall(career) {
  const { position, ratings } = career.player;
  const weights = position === 'QB' ? [0.70, 0.20, 0.10] : [0.47, 0.27, 0.16, 0.10];
  return Math.round(CAREER_POSITIONS[position].primary.reduce((sum, key, index) => sum + ratings[key] * weights[index], 0));
}

export function careerPlayer(career) {
  const { id, name, position, ratings, number } = career.player;
  return { id, name, position, number, ratings: { ...ratings }, overall: careerOverall(career), control: career.control };
}

function upgradeCost(value) {
  return value < 85 ? 1 : value < 93 ? 2 : 3;
}

export function careerUpgrades(career) {
  return CAREER_POSITIONS[career.player.position].primary.map(key => {
    const value = career.player.ratings[key];
    const cost = upgradeCost(value);
    return { key, label: ratings[key], value, cost, available: value < MAX_RATING && career.skillPoints >= cost };
  });
}

export function upgradeCareerRating(career, key) {
  const attribute = careerUpgrades(career).find(item => item.key === key);
  if (!attribute?.available) throw new Error('You need skill points and an upgradeable rating.');
  career.skillPoints -= attribute.cost;
  career.player.ratings[key]++;
  return career.player.ratings[key];
}

function teamStrength(teamId, seed) {
  const next = random(seed, teamId, 'strength');
  return { offense: 72 + Math.floor(next() * 15), defense: 72 + Math.floor(next() * 15) };
}

function matchTeam(team, seed, prospectPosition) {
  const { offense, defense } = team.overall ? { offense: team.overall, defense: team.overall } : teamStrength(team.id, seed);
  const next = random(seed, team.id, 'roster');
  const players = Object.entries(STARTERS).flatMap(([position, count]) => {
    const average = ['DL', 'LB', 'CB', 'S'].includes(position) ? defense : offense;
    return Array.from({ length: count }, (_, depthSlot) => ({
      id: `${team.id}-${position.toLowerCase()}-${depthSlot + 1}`, position, depthSlot,
      overall: clamp(average + Math.floor(next() * 13) - 6, 55, 96),
    }));
  });
  if (prospectPosition) {
    const prospect = players.find(player => player.position === prospectPosition);
    prospect.name = prospectRivals[prospectPosition];
    prospect.overall = Math.min(95, prospect.overall + 6);
  }
  return { ...team, offense, defense, overall: Math.round((offense + defense) / 2), players };
}

const seedFor = (career, fixtureId) => Math.floor(random(career.seed, fixtureId)() * 4294967296);
const proTeam = id => BASE_TEAMS.find(team => team.id === id);
const collegeTeam = id => COLLEGE_PROGRAMS.find(team => team.id === id);

export function careerFixture(career) {
  if (!career) return null;
  const myPlayer = careerPlayer(career);
  if (career.stage === 'college') {
    return {
      id: 'college-finale', title: 'National Championship', userTeam: 'home', week: 0,
      seed: seedFor(career, 'college-finale'), home: matchTeam(collegeTeam(career.programId), career.seed),
      away: matchTeam(collegeTeam(career.college.opponentId), career.seed, myPlayer.position), myPlayer, playoff: true,
    };
  }
  if (career.stage !== 'rookie') return null;
  const game = career.schedule.find(fixture => fixture.week === career.week);
  if (!game) return null;
  const matchClub = id => matchTeam(proTeam(id), career.seed, id === career.draft.rivalTeamId ? myPlayer.position : undefined);
  return {
    id: game.id, title: `Week ${game.week}`, week: game.week, seed: seedFor(career, game.id),
    userTeam: game.homeId === career.draft.teamId ? 'home' : 'away',
    home: matchClub(game.homeId), away: matchClub(game.awayId),
    myPlayer, playoff: false,
  };
}

export function careerGoals(career, stats = {}) {
  if (!['college', 'rookie'].includes(career.stage)) return [];
  return gameGoals[career.player.position].map(([key, label, target], index) => {
    const value = stats[key] || 0;
    return { id: key, label, key, target, reward: [45, 35, 60][index], value, complete: value >= target };
  });
}

function gradeFor(position, stats) {
  const s = key => stats[key] || 0;
  const caps = (value, top) => clamp(value, -8, top);
  const base = s('snaps') || Object.keys(stats).length ? 48 : 35;
  const bonuses = {
    QB: caps(s('passYards') * 0.25, 23) + caps(s('completions') * 1.8, 11) + s('passTDs') * 12
      + caps(s('rushYards') * 0.28, 9) + s('rushTDs') * 9 - s('interceptions') * 16,
    RB: caps(s('rushYards') * 0.57, 28) + caps(s('recYards') * 0.30, 12) + s('rushTDs') * 14 + s('recTDs') * 12,
    WR: caps(s('recYards') * 0.43, 29) + caps(s('receptions') * 3.0, 15) + s('recTDs') * 14,
    LB: caps(s('tackles') * 6.3, 34) + s('sacks') * 13 + s('passBreakups') * 9 + s('defensiveInterceptions') * 19,
    CB: caps(s('tackles') * 4.8, 24) + s('passBreakups') * 13 + s('defensiveInterceptions') * 21,
  }[position];
  const value = Math.round(clamp(base + bonuses + s('forcedFumbles') * 11 + s('defensiveTDs') * 14 - s('fumbles') * 11, 20, 100));
  const thresholds = [[95, 'A+'], [86, 'A'], [80, 'A−'], [74, 'B+'], [67, 'B'], [61, 'B−'], [54, 'C+'], [48, 'C'], [42, 'D'], [0, 'F']];
  return { gradeValue: value, grade: thresholds.find(([min]) => value >= min)[1] };
}

function addStats(total, stats) {
  for (const [key, value] of Object.entries(stats)) total[key] = (total[key] || 0) + value;
}

export function recordCareerGame(career, match) {
  const fixture = careerFixture(career);
  if (!fixture || match?.phase !== 'final' || (match.seed !== undefined && fixture.seed !== match.seed)) {
    throw new Error('Finish the current career game to record your result.');
  }
  const other = fixture.userTeam === 'home' ? 'away' : 'home';
  const teamScore = match.score?.[fixture.userTeam];
  const opponentScore = match.score?.[other];
  if (![teamScore, opponentScore].every(score => Number.isInteger(score) && score >= 0)) throw new Error('The final score is invalid.');
  const stats = Object.fromEntries(Object.entries(match.stats?.[PLAYER_ID] ?? {}).filter(([, value]) => Number.isFinite(value)));
  const outcome = teamScore === opponentScore ? 'Tie' : teamScore > opponentScore ? 'Win' : 'Loss';
  const goals = careerGoals(career, stats);
  const { grade, gradeValue } = gradeFor(career.player.position, stats);
  const xp = 65 + gradeValue + goals.reduce((sum, goal) => sum + (goal.complete ? goal.reward : 0), 0) + (outcome === 'Win' ? 20 : 0);
  const trust = Math.round((gradeValue - 60) / 5) + (outcome === 'Win' ? 2 : 0);
  const opponent = fixture[other];
  const result = {
    fixtureId: fixture.id, title: fixture.title, season: career.season, week: fixture.week,
    opponent: { id: opponent.id, city: opponent.city, name: opponent.name, abbr: opponent.abbr },
    teamScore, opponentScore, outcome, stats, grade, gradeValue, goals, xp, trust,
  };
  awardXP(career, xp);
  career.coachTrust = clamp(career.coachTrust + trust, 0, 100);
  career.history.unshift(result);
  if (career.stage === 'college') {
    career.college.result = result;
    career.stage = 'combine';
    const finale = outcome === 'Win' ? 'You left school with the trophy.' : 'The title slipped away on your final Saturday.';
    const evaluation = gradeValue >= 75 ? 'Scouts took notice of your performance.' : 'Scouts want to see more in Indianapolis.';
    addStory(career, outcome === 'Win' ? 'Champions' : 'The final whistle', `${finale} ${evaluation} Your agent has secured a combine invitation.`);
    return result;
  }
  addStats(career.seasonStats, stats);
  addStats(career.careerStats, stats);
  if (career.schedule[0]?.id === fixture.id) {
    addStory(career, career.season === 1 ? 'Welcome to Sundays' : 'Opening day', `You earned a ${grade} coach grade in your ${career.season === 1 ? 'pro debut' : 'season opener'} against ${opponent.city}. ${gradeValue >= 67 ? 'The film gave the staff plenty to build on.' : 'Your position coach wants cleaner execution next week.'}`);
  } else if (opponent.id === career.draft.rivalTeamId) {
    addStory(career, 'Another scouting report', `You and ${prospectRivals[career.player.position]} shared the field again. ${outcome === 'Win' ? 'This time, your team took the win.' : 'The result adds fuel to the next meeting.'}`);
  } else if (gradeValue >= 86 && !career.story.some(entry => entry.title === 'Breakout game' && entry.season === career.season)) {
    addStory(career, 'Breakout game', `You earned a ${grade} against ${opponent.city}. Your coach singled out this tape in the film room.`);
  }
  const next = career.schedule.find(game => game.week > fixture.week);
  if (next) {
    career.week = next.week;
  } else {
    const games = career.history.filter(game => game.week > 0 && game.season === career.season);
    const wins = games.filter(game => game.outcome === 'Win').length;
    const ties = games.filter(game => game.outcome === 'Tie').length;
    const losses = games.length - wins - ties;
    const averageGrade = Math.round(games.reduce((sum, game) => sum + game.gradeValue, 0) / games.length);
    career.seasonSummaries.unshift({ season: career.season, games: games.length, wins, losses, ties, averageGrade, stats: { ...career.seasonStats } });
    career.stage = 'offseason';
    addStory(career, `${career.season === 1 ? 'Rookie' : `Year ${career.season}`} season complete`, `You finished ${wins}–${losses}${ties ? `–${ties}` : ''} with a ${averageGrade}/100 average coach grade. Work on your ratings before the next season.`);
  }
  return result;
}

export function scoreCombineRep(eventId, marker) {
  const drill = COMBINE_EVENTS.find(event => event.id === eventId);
  if (!drill || !Number.isFinite(marker) || marker < 0 || marker > 1) throw new Error('Stop the marker inside the drill lane.');
  const distance = Math.abs(marker - drill.target);
  return Math.round(100 * clamp(1 - distance / (drill.tolerance * 3), 0, 1));
}

export function recordCombineEvent(career, eventId, markers) {
  const drill = COMBINE_EVENTS.find(event => event.id === eventId);
  if (career.stage !== 'combine' || !drill || career.combine[eventId]) throw new Error('This combine workout is already complete or unavailable.');
  if (!Array.isArray(markers) || markers.length !== drill.attempts) throw new Error('Finish every rep to record a combine result.');
  const scores = markers.map(marker => scoreCombineRep(eventId, marker));
  const precision = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const { position, ratings } = career.player;
  const base = eventId === 'bench' ? Math.max(ratings.blocking, ratings.tackling, ratings.rushing) :
    eventId === 'position' ? ratings[CAREER_POSITIONS[position].primary[0]] : ratings.speed;
  const score = Math.round(precision * 0.88 + base * 0.12);
  const values = {
    forty: 5.36 - score * 0.0074 - (ratings.speed - 70) * 0.0095,
    bench: 7 + score * 0.20 + (base - 65) * 0.18,
    shuttle: 4.94 - score * 0.0075 - (ratings.speed - 70) * 0.010,
    position: score,
  };
  const result = Number(values[eventId].toFixed(drill.unit === 's' ? 2 : 0));
  const display = drill.unit === 's' ? `${result.toFixed(2)} s` : drill.unit === 'reps' ? `${result} reps` : `${result}/100`;
  const scoutNote = score >= 88 ? 'Standout workout' : score >= 69 ? 'Solid showing' : score >= 50 ? 'Mixed evaluations' : 'Room to improve';
  const completed = { id: eventId, name: drill.name, markers: [...markers], scores, score, result, unit: drill.unit, display, scoutNote };
  career.combine[eventId] = completed;
  awardXP(career, 30 + Math.round(score * 0.45));
  if (COMBINE_EVENTS.every(event => career.combine[event.id])) {
    career.stage = 'draft';
    const projection = draftProjection(career);
    addStory(career, 'The board is set', `The combine is in the books. Your agent says your current projection is ${projection.label.toLowerCase()}. ${projection.round <= 2 ? 'Several teams have asked whether you will be in the green room.' : 'Expect to spend some time waiting for that call.'}`);
  }
  return completed;
}

export function careerInterview(career, choice) {
  const interview = CAREER_INTERVIEWS.find(item => item.id === choice);
  if (!['combine', 'draft'].includes(career.stage) || career.interview || !interview) throw new Error('The pre-draft interview is unavailable.');
  const { id, label, stock, trust, xp } = interview;
  career.interview = { id, label, stock, trust, xp };
  awardXP(career, xp);
  addStory(career, 'Behind closed doors', { team: 'Coaches remembered your answer about earning trust in the locker room.',
    compete: 'Your confidence caught scouts’ attention. Several clubs moved you up their board and want you to back it up in camp.',
    film: 'A position coach gave you an extra film session after you walked the room through your decision-making.',
  }[id]);
  return career.interview;
}

export function draftProjection(career) {
  const collegeGrade = career.college.result?.gradeValue ?? 62;
  const workouts = Object.values(career.combine);
  const combineScore = (workouts.reduce((sum, result) => sum + result.score, 0) + (COMBINE_EVENTS.length - workouts.length) * 60) / COMBINE_EVENTS.length;
  const score = Math.round(clamp(collegeGrade * 0.51 + combineScore * 0.49 + (career.interview?.stock || 0), 0, 100));
  const projectedRounds = [[84, 1, 'Picks 1–32'], [75, 2, 'Picks 33–64'], [67, 3, 'Picks 65–96'], [59, 4, 'Picks 97–128'],
    [51, 5, 'Picks 129–160'], [41, 6, 'Picks 161–192'], [0, 7, 'Picks 193–224']];
  const [, round, range] = projectedRounds.find(([min]) => score >= min);
  return { score, round, label: `Round ${round}`, range };
}

function buildSchedule(career) {
  return generateSchedule(BASE_TEAMS, career.seed, career.season)
    .filter(game => game.homeId === career.draft.teamId || game.awayId === career.draft.teamId)
    .sort((a, b) => a.week - b.week)
    .map(({ id, week, homeId, awayId }) => ({ id, week, homeId, awayId }));
}

function draftClub(order, round, pick) {
  return order[(pick - 1 + (round - 1) * 7) % order.length].team;
}

function recentDraftPicks(order, overall, seed) {
  const positions = Object.keys(STARTERS).filter(position => !['K', 'P'].includes(position));
  return Array.from({ length: Math.min(3, overall - 1) }, (_, index) => {
    const selection = Math.max(1, overall - 3) + index;
    const round = Math.ceil(selection / 32);
    const pick = (selection - 1) % 32 + 1;
    const team = draftClub(order, round, pick);
    const nameIndex = (selection - 1 + seed % 224) % 224;
    const name = `${draftFirstNames[nameIndex % draftFirstNames.length]} ${draftLastNames[Math.floor(nameIndex / draftFirstNames.length)]}`;
    const position = positions[Math.floor(random(seed, selection, 'prospect')() * positions.length)];
    return { overall: selection, round, pick, teamId: team.id, team, name, position };
  });
}

export function draftProspect(career) {
  if (career.stage !== 'draft') throw new Error('Complete all combine workouts before draft night.');
  const projection = draftProjection(career);
  const { round, score } = projection;
  const next = random(career.seed, career.player.position, 'draft');
  const needs = BASE_TEAMS.map(team => {
    const roster = matchTeam(team, career.seed);
    const competition = roster.players.filter(player => player.position === career.player.position);
    const yearNeed = competition.reduce((sum, player) => sum + player.overall, 0) / competition.length;
    return { team, value: yearNeed + next() * 4 };
  }).sort((a, b) => a.value - b.value);
  const roundFloor = [0, 84, 75, 67, 59, 51, 41, 0][round];
  const roundCeiling = [0, 101, 84, 75, 67, 59, 51, 41][round];
  const pick = clamp(Math.round(32 - ((score - roundFloor) / (roundCeiling - roundFloor)) * 31 + next() * 4 - 2), 1, 32);
  const team = draftClub(needs, round, pick);
  const rivalTeam = BASE_TEAMS.find(club => club.id !== team.id && club.division === team.division);
  const overall = (round - 1) * 32 + pick;
  const headline = round <= 2 ? 'The commissioner calls your name' : round <= 4 ? 'The call comes on draft weekend' : 'One phone call changes everything';
  const text = `${team.city} ${team.name} select ${career.player.name} with pick ${overall}. ${round <= 2 ? 'The front office expects you to make an impact early.' : 'The staff wants to see what you bring to the depth chart.'} ${prospectRivals[career.player.position]} lands with division rival ${rivalTeam.city}.`;
  career.draft = {
    round, pick, overall, teamId: team.id, team: { ...team }, projection, headline, text,
    rivalTeamId: rivalTeam.id, contract: { years: 4, value: Number((3.4 + (225 - overall) ** 2 / 1230).toFixed(2)) },
    board: recentDraftPicks(needs, overall, career.seed),
  };
  career.coachTrust = clamp(career.coachTrust + (career.interview?.trust || 0) + Math.max(0, 5 - round), 0, 100);
  career.stage = 'rookie';
  career.schedule = buildSchedule(career);
  career.week = career.schedule[0].week;
  addStory(career, headline, text);
  return career.draft;
}

export function advanceCareerSeason(career) {
  if (career.stage !== 'offseason') throw new Error('Finish the regular season before advancing.');
  career.season++;
  career.stage = 'rookie';
  career.seasonStats = {};
  career.schedule = buildSchedule(career);
  career.week = career.schedule[0].week;
  addStory(career, `Year ${career.season}`, `Training camp is over. ${career.draft.team.city} is ready for opening day.`);
  return career.schedule;
}

export function saveCareer(career, storage = globalThis.localStorage) {
  if (!storage) return false;
  storage.setItem(SAVE_KEY, JSON.stringify(career));
  return true;
}

export function loadCareer(storage) {
  try {
    storage ??= globalThis.localStorage;
    const raw = storage?.getItem(SAVE_KEY);
    if (!raw) return null;
    const career = JSON.parse(raw);
    if (career?.version !== 1 || !Object.hasOwn(CAREER_POSITIONS, career.player?.position)
      || !chooseArchetype(career.player) || !collegeTeam(career.programId) || !collegeTeam(career.college?.opponentId)
      || !['player', 'team'].includes(career.control) || !['college', 'combine', 'draft', 'rookie', 'offseason'].includes(career.stage)
      || !Array.isArray(career.history) || !Array.isArray(career.story) || !Array.isArray(career.schedule)
      || !Array.isArray(career.seasonSummaries) || !career.combine || !career.careerStats || !career.seasonStats
      || !Object.keys(ratings).every(key => Number.isInteger(career.player.ratings?.[key]))
      || (['rookie', 'offseason'].includes(career.stage) && !proTeam(career.draft?.teamId))) return null;
    return career;
  } catch {
    return null;
  }
}
