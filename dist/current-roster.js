import { jerseyNumber } from './jerseys.js';
import { parseHistoricalStats, rateHistoricalPlayers, readSeasonCsv, rosterPosition } from './historical-ratings.js';
import { rateOffensiveLine } from './line-ratings.js';

const activeStatuses = new Set(['ACT', 'ACTIVE', 'INA', 'INACTIVE']);
const franchiseClubs = Object.freeze({
  ARI:'phoenix', ATL:'atlanta', BAL:'baltimore', BUF:'buffalo', CAR:'charlotte',
  CHI:'chicago', CIN:'cincinnati', CLE:'cleveland', DAL:'dallas', DEN:'denver',
  DET:'detroit', GB:'milwaukee', HOU:'houston', IND:'indianapolis', JAX:'jacksonville', JAC:'jacksonville',
  KC:'kansas-city', LAR:'los-angeles', LA:'los-angeles', LAC:'san-diego', LV:'las-vegas',
  MIA:'miami', MIN:'minneapolis', NE:'boston', NO:'new-orleans', NYG:'new-york',
  NYJ:'brooklyn', PHI:'philadelphia', PIT:'pittsburgh', SEA:'seattle', SF:'san-francisco',
  TB:'tampa-bay', TEN:'nashville', WAS:'washington', WSH:'washington',
});
const nflCodesByClub = new Map(Object.entries(franchiseClubs).reverse().map(([code, club]) => [club, code]));
export const nflCodeForClub = clubId => nflCodesByClub.get(clubId);
const fallbackOverall = 68;

function normalizeRoster(csv, season) {
  const players = new Map();
  for (const row of readSeasonCsv(csv)) {
    if (Number(row.season) !== season || !row.team || !activeStatuses.has(String(row.status).toUpperCase())) continue;
    const sourceId = row.gsis_id?.trim();
    const name = (row.full_name || row.player_name || '').trim();
    const position = rosterPosition(row.position) || rosterPosition(row.depth_chart_position);
    if (!sourceId || sourceId.length > 100 || !name || name.length > 100 || /[\p{Cc}]/u.test(name) || !position) continue;
    const birthYear = /^(\d{4})-/.exec(row.birth_date || '')?.[1];
    const age = birthYear ? season - Number(birthYear) : undefined;
    const code = row.team.trim().toUpperCase();
    const teamId = Object.hasOwn(franchiseClubs, code) ? franchiseClubs[code] : undefined;
    const line = position === 'OL' ? {pfrId:row.pfr_id, draftPick:Number(row.draft_number)||null} : {};
    const number = jerseyNumber(row.jersey_number ?? row.jerseyNumber);
    players.set(sourceId, { sourceId, name, position, age, ...(number === undefined ? {} : {number}), teamId, sourceTeam: nflCodeForClub(teamId) || code, ...line });
  }
  return [...players.values()];
}

export function buildCurrentRoster(csv, stats, season, fetchedAt = new Date().toISOString(), rateLine = () => null) {
  const players = normalizeRoster(csv, season);
  if (!players.length) throw new Error('The source has no active roster for that season.');
  const ratings = rateHistoricalPlayers(stats, { startSeason: season - 2, endSeason: season });
  const rated = new Map(ratings.map(player => [player.sourceId, player]));
  const result = players.map(player => {
    const line = rateLine(player);
    if (line) return {...player,...line};
    const rating = rated.get(player.sourceId);
    if (rating?.position === player.position) return { ...rating, ...player };
    return { ...player, overall: fallbackOverall, seasonFrom: null, seasonTo: null, games: null };
  }).sort((a,b) => Number(!a.lineRating && a.seasonFrom == null) - Number(!b.lineRating && b.seasonFrom == null) ||
    b.overall - a.overall || a.sourceId.localeCompare(b.sourceId));
  if (!result.some(player => player.seasonFrom != null)) throw new Error('The roster was found, but the ratings data is temporarily unavailable.');
  return { players: result, metadata: { source: 'nflverse', season, fetchedAt } };
}

function createFeedRequest(fetcher, signal) {
  return async (type, season) => {
    const response = await fetcher('/api/nflverse?' + new URLSearchParams({type, season}), { signal });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('The NFL data feed is temporarily unavailable. Try again in a moment.');
    return response.text();
  };
}

async function optionalFeed(request, type, year, signal) {
  try { return await request(type, year); }
  catch (error) { if (signal?.aborted) throw error; return null; }
}

export async function fetchLineRatings(season, { signal, fetcher = globalThis.fetch } = {}) {
  const request = createFeedRequest(fetcher,signal);
  const [draft,...snaps] = await Promise.all([
    optionalFeed(request,'draft',season,signal),
    ...[season,season-1,season-2].map(year=>optionalFeed(request,'snaps',year,signal)),
  ]);
  if (!snaps.some(Boolean)) return null;
  return rateOffensiveLine(snaps,draft,season);
}

export async function fetchCurrentRoster({ signal, now = new Date(), fetcher = globalThis.fetch } = {}) {
  const request = createFeedRequest(fetcher,signal);

  const currentSeason = now.getUTCFullYear() - Number(now.getUTCMonth() < 2);
  const years = [currentSeason, currentSeason - 1, currentSeason - 2];
  const getLine = year => fetchLineRatings(year,{signal,fetcher}).catch(error=>{
    if (signal?.aborted) throw error;
    return null;
  });
  const [currentRoster, currentLine, ...responses] = await Promise.all([
    request('roster', currentSeason),
    getLine(currentSeason),
    ...years.map(year => request('stats', year).catch(error => {
      if (signal?.aborted) throw error;
      return null;
    })),
  ]);
  let roster = currentRoster;
  let season = currentSeason;
  if (!roster) {
    season--;
    roster = await request('roster', season);
    responses.push(await request('stats', season - 2).catch(error => {
      if (signal?.aborted) throw error;
      return null;
    }));
  }
  if (!roster) throw new Error('No current roster is published yet. Try again later or import a stats file.');
  const stats = responses.flatMap(csv => csv ? parseHistoricalStats(csv) : []);
  const rateLine = season===currentSeason ? currentLine : await getLine(season);
  return buildCurrentRoster(roster, stats, season, now.toISOString(), rateLine ?? undefined);
}
