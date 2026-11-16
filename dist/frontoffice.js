import { difficultySelect } from './difficulty.js';
import * as league from './franchise.js';
import { marketSalary } from './economy.js';
import { nflCodeForClub } from './current-roster.js';
import { createRenderer } from './render.js';
import { getStadium, ROOF_OPTIONS, STADIUM_NAME_LIMIT, TURF_OPTIONS } from './stadiums.js';

const citySymbols = {
  madrid: '✦', london: '◈', jerusalem: '⬢', paris: '✧',
  beijing: '▲', tokyo: '◉', lagos: '≈', accra: '◆',
};

const tabs = [
  ['overview', 'Overview'], ['schedule', 'Schedule'], ['standings', 'Standings'],
  ['roster', 'Roster'], ['cap', 'Contracts & cap'], ['stadium', 'Stadium'], ['market', 'Free agency'], ['trade', 'Trades'],
  ['draft', 'Scouting & draft'], ['history', 'History'], ['save', 'Save data'],
];

const positions = league.POSITIONS;
const money = value => `$${Number(value ?? 0).toFixed(1)}M`;
const html = value => String(value ?? '').replace(/[&<>"']/g, letter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letter]);
const color = (value, fallback = '#586f96') => /^#[a-f\d]{3,8}$/i.test(value ?? '') ? value : fallback;
const teamName = team => team?.name?.toLowerCase().startsWith(`${team.city?.toLowerCase()} `) ? team.name : [team?.city, team?.name].filter(Boolean).join(' ');
const nickname = team => teamName(team).startsWith(`${team.city} `) ? teamName(team).slice(team.city.length + 1) : team.name;
const stadiumName = team => team ? getStadium(team).name : '';
const stats = team => Math.round(league.teamRatings(team).overall);
const divisionName = division => ({ 1: 'East', 2: 'North', 3: 'South', 4: 'West', 5: 'Expansion' })[String(division).replace(/^[AB]/i, '')] ?? division;
const conferenceName = conference => ({ A: 'Conference A', B: 'Conference B' })[conference] ?? conference;
const phaseLabel = save => ({
  regular: `Week ${save.week}`,
  playoffs: save.playoffs?.round ?? 'Playoffs',
  'free-agency': `Free agency · Round ${save.freeAgency?.round ?? 1}`,
  offseason: save.draft ? 'Rookie draft' : 'Contract decisions',
  'expansion-setup': 'Expansion setup',
  'fantasy-draft': 'Fantasy draft',
  'expansion-protection': 'Protection lists',
  expansion: 'Veteran expansion draft',
  'expansion-rookie-ready': 'Rookie draft preparation',
  'expansion-rookie': 'Rookie draft',
})[save.phase] ?? 'Franchise';
const played = fixture => Number.isFinite(fixture.homeScore) && Number.isFinite(fixture.awayScore);
const record = row => row ? `${row.wins}–${row.losses}${row.ties ? `–${row.ties}` : ''}` : '0–0';
const table = (heads, rows) => `<div class="fo-table-wrap" tabindex="0" aria-label="Scrollable table"><table><thead><tr>${heads.map(title => `<th scope="col">${title}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const row = (fields, className = '') => `<tr${className ? ` class="${className}"` : ''}>${fields.map(cell => `<td>${cell}</td>`).join('')}</tr>`;
const button = (label, action, { style = '', value, disabled = false } = {}) => `<button type="button" class="fo-btn ${style}" data-action="${action}"${value == null ? '' : ` data-value="${html(value)}"`}${disabled ? ' disabled' : ''}>${label}</button>`;
const empty = message => `<p class="fo-empty">${message}</p>`;
const panel = (title, content, extra = '') => `<section class="fo-panel ${extra}"><h2>${title}</h2>${content}</section>`;
const optionPairs = items => items.map(({ id, label }) => [id, label]);
const turfLabel = id => TURF_OPTIONS.find(turf => turf.id === id)?.label ?? id;
const roofLabel = id => ROOF_OPTIONS.find(roof => roof.id === id)?.label ?? id;
const previewPlay = { yard: 39, phase: 'pre', players: [], elapsed: 0 };
const previewOpponent = { abbr: 'AWAY', primary: '#627389', secondary: '#a5afb9' };
const importInput = '<input type="file" id="fo-import" accept=".json,application/json" hidden>';
const statLabels = {
  passAttempts: 'Pass attempts', completions: 'Completions', passYards: 'Passing yards', passTDs: 'Passing TDs',
  interceptions: 'Interceptions thrown', rushAttempts: 'Rush attempts', rushYards: 'Rushing yards', rushTDs: 'Rushing TDs',
  targets: 'Targets', receptions: 'Receptions', recYards: 'Receiving yards', recTDs: 'Receiving TDs',
  tackles: 'Tackles', sacks: 'Sacks', defensiveInterceptions: 'Interceptions', fumbles: 'Fumbles', fumbleRecoveries: 'Fumble recoveries',
};

function emblem(team, size = '') {
  const symbol = citySymbols[team?.id] ?? team?.abbr ?? 'GD';
  return `<span class="fo-emblem ${size}" style="--team:${color(team?.primary)};--team-secondary:${color(team?.secondary, '#dae2f6')}" aria-hidden="true">${html(symbol)}</span>`;
}

export function createFrontOffice(container, { onPlay, onExit, getDifficulty = () => undefined, onNewFranchise = league.createFranchise, onImportFranchise, onContinue, confirm = async () => true, toast = () => {} }) {
  let screen = 'hub';
  let franchise;
  let tab = 'overview';
  let selectedCity = league.EXPANSION_TEAMS[0]?.id;
  let customName = '';
  let customPrimary = '';
  let customSecondary = '';
  let rosterSource='menu';
  let keepBobovRoster=false;
  let creating=false;
  let position = '';
  let division = '';
  let tradingTeam = '';
  let tradePlayers = [''];
  let receivePlayers = [''];
  let draftSearch = '';
  let draftWatchOnly = false;
  let protectionTeamId = '';
  let rosterView = 'active';
  let rosterSearch = '';
  let rosterPosition = '';
  let selectedPlayer = '';
  let tradeMode = 'inbox';
  let tradeFilters;
  let signingPlayer = '';
  let bigBoard = false;
  let page = 0;
  let selectedVenue = '';
  let venueDraft;
  let previewRenderer;
  let previewCanvas;
  let previewObserver;
  let incomingOffers = [];

  const userTeam = () => league.getUserTeam(franchise);
  const lookup = id => franchise.teams.find(team => team.id === id);
  const currentGame = () => {
    const fixture = league.getNextGame(franchise);
    return fixture?.week === franchise.week ? fixture : null;
  };
  const featured = (title, content, subtitle = '') => `<div class="fo-page-heading"><h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${content}`;
  const select = (label, id, options, current) => `<label class="fo-field"><span>${label}</span><select id="${id}">${options.map(([id, title]) => `<option value="${html(id)}"${id === current ? ' selected' : ''}>${html(title)}</option>`).join('')}</select></label>`;
  const positionSelect = () => select('Position', 'fo-position', [['', 'All positions'], ...positions.map(pos => [pos, pos])], position);
  const filterPosition = players => players.filter(player => !position || player.position === position);
  const save = () => league.saveFranchise(franchise);
  const fixtureLabel = fixture => fixture.stage ?? (fixture.week <= 18 ? `Week ${fixture.week}` : franchise.playoffs?.round ?? 'Playoffs');

  function pagedTable(heads, players, formatRow, emptyMessage) {
    if (!players.length) return empty(emptyMessage);
    const size = 32;
    const last = Math.ceil(players.length / size) - 1;
    const current = Math.min(page, last);
    const start = current * size;
    const end = Math.min(start + size, players.length);
    const navigation = last > 0 ? `<div class="fo-page-nav">${button('Previous', 'previous-page', { disabled: current === 0 })}<span>${start + 1}–${end} of ${players.length}</span>${button('Next', 'next-page', { disabled: current === last })}</div>` : '';
    return navigation + table(heads, players.slice(start, end).map(formatRow));
  }

  function franchiseHub() {
    const saved = league.loadFranchise();
    const savedClub = saved && league.getUserTeam(saved);
    const modes = [
      ['Existing club', 'Take charge of one of the 32 clubs. Set your depth chart, manage the cap, and build through trades and the draft.', 'Choose a club', 'standard'],
      ['Expansion', 'Start the Bobov Ballerz or an international club and build your roster through the veteran and rookie drafts.', 'Choose a club', 'expansion'],
      ['Fantasy draft', 'Redraft the active rosters of all 32 original teams in a 53-round snake draft.', 'Choose a club', 'fantasy'],
    ];
    const resume = savedClub
      ? panel('Continue your franchise', `<div class="fo-resume-club">${emblem(savedClub)}<div><strong>${html(teamName(savedClub))}</strong><p>Season ${saved.season} · ${phaseLabel(saved)}</p></div></div>${button('Continue franchise','continue-franchise',{style:'primary'})}`, 'fo-resume')
      : '';
    return featured('Franchise', `${resume}<div class="fo-grid two fo-franchise-paths">${modes.map(([title,description,label,action])=>panel(title,`<p>${description}</p>${button(label,action)}`)).join('')}</div><div class="fo-standard-import">${button('Import saved franchise','import')}${importInput}</div>`);
  }

  function startingRosterSelect() {
    return select('League rosters','fo-roster-source',[
      ['menu','Use main menu selection'],['current','Current NFL roster'],['fictional','Fictional rosters'],
    ],rosterSource);
  }

  function citiesScreen() {
    const active = league.EXPANSION_TEAMS.find(team => team.id === selectedCity) ?? league.EXPANSION_TEAMS[0];
    const cards = league.EXPANSION_TEAMS.map(team => {
      const place = getStadium(team);
      const name = place.location ? teamName(team) : team.city;
      const detail = place.location ?? `${place.country ?? team.market} · ${nickname(team)}`;
      return `<button class="fo-city ${team.id === active.id ? 'is-active' : ''}" type="button" data-action="choose-city" data-value="${html(team.id)}" aria-pressed="${team.id === active.id}" style="--team:${color(team.primary)}">${emblem(team)}<span><strong>${html(name)}</strong><small>${html(detail)}</small></span><span class="fo-city-mark" aria-hidden="true">${team.id === active.id ? '✓' : '›'}</span></button>`;
    }).join('');
    const primary = color(customPrimary || active.primary);
    const secondary = color(customSecondary || active.secondary, '#dae2f6');
    const preview = { ...active, primary, secondary };
    const rosterOptions=active.id===league.BOBOV_BALLERZ.id
      ? startingRosterSelect()+select('Bobov roster','fo-bobov-roster',[
        ['keep','Keep the current Bobov Ballerz roster'],['draft','Build through the expansion draft'],
      ],keepBobovRoster?'keep':'draft') : '';
    return featured('Expansion', `<div class="fo-setup-layout"><div class="fo-cities" aria-label="Expansion clubs">${cards}</div><section class="fo-identity" style="--team:${primary};--team-secondary:${secondary}">${venuePreview(preview)}<div class="fo-identity-details"><label class="fo-field"><span>Team nickname</span><input id="fo-team-name" maxlength="28" autocomplete="off" placeholder="${html(nickname(active))}" value="${html(customName)}"></label><div class="fo-identity-colors"><div class="fo-kits" aria-label="Team uniform colors"><div><span class="fo-kit home" aria-hidden="true"></span><span>Home</span></div><div><span class="fo-kit away" aria-hidden="true"></span><span>Away</span></div><div class="fo-abbr"><strong>${html(active.abbr)}</strong><span>Abbreviation</span></div></div><div class="fo-kits"><label><input id="fo-primary" type="color" value="${primary}"><span>Primary</span></label><label><input id="fo-secondary" type="color" value="${secondary}"><span>Secondary</span></label></div></div>${rosterOptions}${button('Start expansion franchise', 'new-expansion', { style: 'primary' })}</div></section></div>`, 'Your club joins in Season 1. Four more clubs arrive in Season 3.');
  }

  function venuePreview(team) {
    const venue = getStadium(team);
    return `<div class="fo-stadium-preview" style="--venue-field:${color(venue.field.light)};--venue-border:${color(venue.field.border)}"><canvas data-venue-preview aria-hidden="true"></canvas><div class="fo-venue-title"><span>${html(venue.architecture)}</span><h2 data-venue-name>${html(venue.name)}</h2></div></div><div class="fo-venue-details"><div class="fo-venue-properties"><span><i data-venue-swatch style="--swatch:${color(venue.field.light)}"></i><span data-venue-turf>${html(turfLabel(venue.turf))}</span></span><span data-venue-roof>${html(roofLabel(venue.roof))}</span></div><p>${html(venue.description)}</p></div>`;
  }

  function standardScreen(fantasy=false) {
    const teams = league.BASE_TEAMS ?? league.TEAMS ?? [];
    const cards = teams.map(team => `<button type="button" class="fo-city" data-action="${fantasy?'new-fantasy':'new-standard'}" data-value="${html(team.id)}">${emblem(team)}<span><strong>${html(teamName(team))}</strong><small>${html(conferenceName(team.conference))} · ${html(divisionName(team.division))}</small></span><span class="fo-city-mark" aria-hidden="true">›</span></button>`).join('');
    return featured(fantasy?'Choose a fantasy draft club':'Choose an existing club', (fantasy?panel('Player pool',startingRosterSelect()):'')+`<div class="fo-standard-teams">${cards || empty('League teams are unavailable.')}</div>`, 'Choose one of the 32 clubs to run.');
  }

  function fantasyScreen() {
    const team=userTeam();
    const board=league.fantasyDraftBoard(franchise);
    const players=filterPosition(board.players).filter(player=>!draftSearch ||
      player.name.toLowerCase().includes(draftSearch.toLowerCase()));
    const roster=[...team.roster].sort((a,b)=>b.overall-a.overall);
    const search=`<form class="fo-draft-search" id="fo-search-prospects"><label class="fo-field"><span>Find a player</span><input name="search" value="${html(draftSearch)}" type="search" placeholder="Player name"></label><button type="submit" class="fo-btn">Search</button></form>`;
    const needs=`<div class="fo-draft-needs">${board.needs.map(need=>`<span><b>${need.position}</b> ${need.picked}/${need.slots}</span>`).join('')}</div>`;
    const rows=pagedTable(['Player','Pos','OVR','Age','Former club',''],players,player=>row([
      html(player.name),player.position,player.overall,player.age,html(lookup(player.fromTeamId)?.abbr||'Free agent'),
      button('Draft','fantasy-pick',{value:player.id,style:'primary'}),
    ]),'No players match these filters.');
    return featured('Fantasy draft',
      panel(`${html(teamName(team))} on the clock`,`<p>Round ${board.round} of ${board.rounds} · Pick ${board.pick} · ${roster.length}/${board.rounds} players</p>`+
        needs+button('Auto-draft remaining rounds','finish-fantasy'))+
      panel('Available players',`<div class="fo-filters">${search}${positionSelect()}</div>`+rows)+
      panel('Your selections',roster.length?table(['Player','Pos','OVR'],roster.map(player=>row([html(player.name),player.position,player.overall]))):empty('Your selections will appear here.')),
      'The pick order reverses after each round.');
  }

  function expansionSteps() {
    if (!franchise.expansion?.veteranFirst) return '';
    const steps = [['expansion-setup','Starting rosters'],['expansion-protection','Protection lists'],['expansion','Veteran draft'],['expansion-rookie-ready','Rookie review'],['expansion-rookie','Rookie draft']];
    return `<div class="fo-expansion-steps"><ol aria-label="Expansion timeline">${steps.map(([phase,label])=>`<li${phase===franchise.phase?' aria-current="step"':''}>${label}</li>`).join('')}</ol>${league.getDraftProspects(franchise).length&&franchise.phase!=='expansion-rookie'?button(bigBoard?'Back to expansion':'Rookie big board','expansion-board',{style:'primary'}):''}</div>`;
  }

  function expansionSetup() {
    const team = userTeam();
    const imported = franchise.historicalRoster;
    const clubs = league.expansionProtectedTeams(franchise);
    const club = clubs.find(item=>item.id===protectionTeamId) ?? clubs[0];
    const current = imported?.source === 'nflverse';
    const rosterStatus = current ? `${html(imported.season)} NFL snapshot · ${html(imported.count)} players on their clubs' rosters.` : imported ? `${html(imported.count)} historical players across the league.` : 'The original clubs use fictional rosters.';
    const players = filterPosition(club.roster).sort((a,b)=>b.overall-a.overall);
    const roster = pagedTable(['Player','Pos','OVR','NFL club'],players,player=>row([html(player.name),player.position,player.overall,html(player.historical?.sourceTeam || '—')]),'No players at this position.');
    const draftPath=league.keepsExpansionRoster(franchise)
      ? 'Bobov keeps the Quick Play roster. Review the veterans available to the other expansion clubs.'
      : 'Scout the rookie class now. Review protection lists and draft veterans first, then use your rookie picks to fill the gaps.';
    return featured(`${html(team.city)} expansion setup`, `<div class="fo-grid two">${panel('Starting rosters', `<p>${rosterStatus}</p>${select('Original club','fo-protection-team',clubs.map(item=>[item.id,`${teamName(item)}${current ? ` (${nflCodeForClub(item.id) ?? '—'})` : ''}`]),club.id)}`)}${panel('Build your roster', `<p>${draftPath}</p>${button('Review protection lists','start-protection',{style:'primary'})}`)}</div>${panel(`${html(teamName(club))} roster`,positionSelect()+roster)}`, `Your club joins ${html(conferenceName(team.conference))} · ${html(divisionName(team.division))}. Your schedule includes two games against ${html(teamName(lookup(franchise.rivalId)))}.`);
  }

  function protectionScreen() {
    const teams = league.expansionProtectedTeams(franchise);
    const team = teams.find(item=>item.id===protectionTeamId) ?? teams[0];
    const protectedIds = new Set(franchise.expansion.protectedIds);
    const count = team.roster.filter(player=>protectedIds.has(player.id)).length;
    const players = filterPosition(league.expansionProtectablePlayers(franchise,team)).sort((a,b)=>b.overall-a.overall);
    const pool = league.usesNflExpansionPool(franchise) ? 'The expansion clubs choose from unprotected veterans in the imported NFL rosters.' : 'The expansion clubs choose from unprotected veterans.';
    const limit=league.protectionLimit(franchise,team);
    const rule=franchise.expansion.wave?'Clubs protect up to 42 players and expose at least 10 eligible veterans when available.':'Clubs can protect up to 36 active players.';
    return featured('Expansion protection lists', `<div class="fo-grid two">${panel('Protect the roster',`<p>${rule}</p>${select('Existing club','fo-protection-team',teams.map(item=>[item.id,teamName(item)]),team.id)}<p><strong>${count} / ${limit}</strong> protected · ${league.expansionProtectablePlayers(franchise,team).length-count} exposed</p><div class="fo-buttons">${button('Reset to recommended','auto-protect')}${button('Clear protection list','clear-protection',{disabled:!count})}</div>`)}${panel('Lock protection lists',`<p>${pool}</p>${button('Open veteran expansion draft','lock-protection',{style:'primary'})}`)}</div>${panel('Eligible players',`${positionSelect()}${table(['Player','Pos','OVR','Contract','Protection'],players.map(player=>row([html(player.name),html(player.position),player.overall,`${money(player.salary)} · ${player.years} yr`,button(protectedIds.has(player.id)?'Unprotect':'Protect','toggle-protection',{value:player.id,disabled:count>=limit&&!protectedIds.has(player.id)})]))) }`)}`);
  }

  function expansionScreen() {
    const team = userTeam();
    const expansion = franchise.expansion;
    const pool = filterPosition(league.getExpansionPool(franchise));
    const picks = expansion.userPicks.length;
    const keeping=league.keepsExpansionRoster(franchise);
    const cpuOnly=expansion.wave===2||keeping;
    const board = pagedTable(['Player','Pos','From','OVR','Age','Salary',...(cpuOnly?[]:[''])], pool, player => row([html(player.name),html(player.position),html(lookup(player.teamId)?.abbr ?? player.teamId),player.overall,player.age,money(player.salary),...(cpuOnly?[]:[button('Draft','expansion-pick',{value:player.id,disabled:picks>=expansion.maxPicks})])]),'No eligible players at this position.');
    const roster = [...team.roster].sort((a,b)=>b.overall-a.overall);
    const summary = keeping ? '<p>Bobov keeps its existing players. The other new clubs pick veterans.</p>' : cpuOnly ? `<p>${Object.keys(expansion.otherPicks).map(id=>html(lookup(id).city)).join(', ')} will make their picks. Your club participates through its protection list.</p>` : `<p>Choose up to ${expansion.maxPicks} unprotected veterans. Other newcomers pick after you each round.</p><div class="fo-inline-stats"><span><strong>${picks} / ${expansion.maxPicks}</strong>Selections</span><span><strong>${money(league.CAP_LIMIT-league.teamPayroll(team))}</strong>Cap space</span></div>`;
    return featured('Veteran expansion draft', `<div class="fo-grid two">${panel('Draft rules',summary+`<p>Each existing club can lose up to ${expansion.sourceLimit} players.</p>`+button(cpuOnly?'Run veteran draft':picks<expansion.maxPicks?'Auto-pick and finish veteran draft':'Finish veteran draft','finish-expansion',{style:'primary'}))}${panel(cpuOnly?'Your roster needs':`${html(team.city)} selections`,draftNeeds(team)+(cpuOnly?'':roster.length?`<ul class="fo-players-list fo-expansion-picks">${roster.map(player=>`<li>${html(player.name)} <span>${player.position} · ${player.overall} OVR</span></li>`).join('')}</ul>`:empty('Your selections will appear here.')))}</div>${panel('Available veterans',positionSelect()+board)}`);
  }

  function rookieReview() {
    const team=userTeam();
    const expansion=franchise.expansion;
    const first=league.firstRookiePick(franchise,team.id);
    const arrivals=Object.entries(expansion.otherPicks).map(([id,picks])=>row([html(teamName(lookup(id))),picks.length]));
    if (expansion.wave!==2) arrivals.unshift(row([html(teamName(team)),league.keepsExpansionRoster(franchise)?'Roster retained':expansion.userPicks.length]),row([html(teamName(lookup(franchise.rivalId))),expansion.cpuPicks.length]));
    return featured('Veteran draft complete',`<div class="fo-grid two">${panel('Expansion selections',table(['Club','Veterans selected'],arrivals))}${panel('Next up · Rookie draft',`<p>${first?`Your first scheduled pick is No. ${first}.`:'Your club has traded all its picks.'} Review your needs and watchlist before the seven-round draft.</p>${draftNeeds(team)}${button('Start rookie draft','start-expansion-rookies',{style:'primary'})}`)}</div>`);
  }

  function overview() {
    const team = userTeam();
    const rows = league.standings(franchise);
    const userRow = rows.find(item => item.teamId === team.id);
    const fixture = currentGame();
    const rival = franchise.rivalId ? league.getRivalry(franchise) : null;
    const opponent = fixture && lookup(fixture.homeId === team.id ? fixture.awayId : fixture.homeId);
    const atHome = fixture?.homeId === team.id;
    const rivalGame = fixture && opponent?.id === franchise.rivalId;
    const isPlayoffs = franchise.phase === 'playoffs';
    const cap = league.CAP_LIMIT - league.teamPayroll(team);
    const upcoming = fixture ? `<div class="fo-match-teams"><div>${emblem(team)}<span><strong>${html(team.abbr)}</strong><small>${record(userRow)}</small></span></div><b>${atHome ? 'vs.' : 'at'}</b><div>${emblem(opponent)}<span><strong>${html(opponent?.abbr)}</strong><small>${record(rows.find(item => item.teamId === opponent?.id))}</small></span></div></div><h2>${html(teamName(opponent))}</h2><p>${html(fixtureLabel(fixture))} · ${atHome ? 'Home' : 'Away'}${stadiumName(atHome ? team : opponent) ? ` · ${html(stadiumName(atHome ? team : opponent))}` : ''}${rivalGame ? ` · ${isPlayoffs ? 'Playoff rivalry' : 'Division rivalry'}` : ''}</p><div class="fo-buttons">${button('Play game', 'play', { style: 'primary' })}${button('Key moments', 'key-moments')}${difficultySelect(getDifficulty(),{persistent:true})}${button('Sim game', 'sim-game')}${button('Sim week', 'sim-week')}${button('Sim season', 'sim-season')}</div>` : offseasonActions();
    const news = franchise.news?.slice(0, 5) ?? [];
    const recent = [...franchise.schedule, ...(franchise.playoffs?.fixtures ?? [])].filter(item => played(item) && (item.homeId === team.id || item.awayId === team.id)).slice(-3).reverse();
    return `<div class="fo-overview-top"><section class="fo-match" style="--team:${color(team.primary)}"><span class="fo-kicker">${fixture ? 'Next game' : html(franchise.phase === 'regular' ? `Week ${franchise.week}` : isPlayoffs ? 'Playoffs' : 'Offseason')}</span>${upcoming}</section><aside class="fo-overview-side">${panel('Club snapshot', `<div class="fo-inline-stats"><span><strong>${record(userRow)}</strong>Record</span><span><strong>${stats(team)}</strong>Team OVR</span><span><strong>${money(cap)}</strong>Cap space</span></div><div class="fo-buttons">${button('Manage roster', 'tab', { value: 'roster' })}${button('View schedule', 'tab', { value: 'schedule' })}</div>`)}${rival ? rivalryPanel(rival) : panel('Recent results', recentResults(recent, team.id))}</aside></div><div class="fo-grid two">${panel('Division standings', standingsTable(rows.filter(item => item.team.division === team.division && item.team.conference === team.conference), team.id, false))}${rival ? panel('Recent results', recentResults(recent, team.id)) : ''}${panel('League news', news.length ? `<ul class="fo-news">${news.map(item => `<li><span>${item.week ? `Week ${html(item.week)}` : `Season ${html(item.season)}`}</span>${html(item.text)}</li>`).join('')}</ul>` : empty('League updates will appear as the season progresses.'))}${panel('Season goals', `<ul class="fo-goals"><li>Win the ${html(divisionName(team.division))} division.</li>${rival ? `<li>Win the season series against ${html(teamName(rival.rival))}.</li>` : '<li>Qualify for the playoffs.</li>'}<li>Keep the roster within the salary cap.</li></ul>`)}</div>`;
  }

  function offseasonActions() {
    const games = franchise.phase === 'playoffs' ? franchise.playoffs?.fixtures ?? [] : franchise.schedule;
    const completed = games.find(fixture => fixture.week === franchise.week && played(fixture)
      && [fixture.homeId, fixture.awayId].includes(franchise.userTeamId));
    if (completed && ['regular', 'playoffs'].includes(franchise.phase)) {
      const atHome = completed.homeId === franchise.userTeamId;
      const us = atHome ? completed.homeScore : completed.awayScore;
      const them = atHome ? completed.awayScore : completed.homeScore;
      const opponent = lookup(atHome ? completed.awayId : completed.homeId);
      return `<h2>Final · ${us}–${them}</h2><p>${html(teamName(opponent))} · ${us > them ? 'Win' : us < them ? 'Loss' : 'Tie'}</p>${button(franchise.phase === 'playoffs' ? 'Finish playoff round' : 'Finish week', 'sim-week', { style: 'primary' })}`;
    }
    if (franchise.phase === 'playoffs') return `<h2>${html(franchise.playoffs?.round ?? 'Playoffs')}</h2><p>${html(teamName(userTeam()))} has no game this round.</p><div class="fo-buttons">${button('Sim next round', 'sim-week', { style: 'primary' })}${button('Sim playoffs', 'sim-season')}</div>`;
    if (franchise.phase === 'regular') return `<h2>Bye week</h2><p>Your club has no game this week.</p><div class="fo-buttons">${button('Sim week', 'sim-week', { style: 'primary' })}${button('Sim season', 'sim-season')}</div>`;
    if (franchise.phase === 'free-agency') return `<h2>Free agency</h2><p>Round ${franchise.freeAgency.round} of ${league.FREE_AGENCY_ROUNDS}. Sign available players before the league moves to the next round.</p><div class="fo-buttons">${button('Open free agency','tab',{value:'market',style:'primary'})}${button('Scout the rookie class','tab',{value:'draft'})}</div>`;
    if (franchise.draft) return `<h2>Rookie draft</h2><p>${franchise.draft.complete ? 'All selections are complete. Start the season from the draft board.' : 'Scout prospects and make your selections before the season starts.'}</p>${button('Open draft board', 'tab', { value: 'draft', style: 'primary' })}`;
    const champion = lookup(franchise.playoffs?.championId);
    const expansionYear = franchise.expansion?.wave===1&&franchise.season+1===league.SECOND_EXPANSION_SEASON;
    return `<h2>Contract decisions</h2><p>${champion?`${html(teamName(champion))} won the championship. `:''}Review expiring contracts before ${expansionYear?'the next expansion wave':'free agency'}.</p><div class="fo-buttons">${button('Review expiring contracts','tab',{value:'cap'})}${button(expansionYear?'Open expansion protection':'Open free agency','advance-season',{style:'primary'})}</div>`;
  }

  function recentResults(games, teamId) {
    return games.length ? `<ul class="fo-players-list">${games.map(fixture => {
      const home = fixture.homeId === teamId;
      const scored = home ? fixture.homeScore : fixture.awayScore;
      const allowed = home ? fixture.awayScore : fixture.homeScore;
      const opponent = lookup(home ? fixture.awayId : fixture.homeId);
      return `<li>${html(teamName(opponent))}<span class="${scored > allowed ? 'fo-positive' : ''}">${scored > allowed ? 'W' : scored < allowed ? 'L' : 'T'} ${scored}–${allowed}</span></li>`;
    }).join('')}</ul>` : empty('No completed games yet.');
  }

  function rivalryPanel(rival) {
    const coming = franchise.schedule.filter(fixture => !played(fixture) && [fixture.homeId, fixture.awayId].includes(rival.team.id) && [fixture.homeId, fixture.awayId].includes(rival.rival.id));
    return panel('Rivalry', `<div class="fo-rival">${emblem(rival.rival)}<div><strong>${html(teamName(rival.rival))}</strong><p>${rival.wins} wins · ${rival.losses} losses${rival.ties ? ` · ${rival.ties} ties` : ''}</p></div></div>${coming.length ? `<p class="fo-rival-upcoming">${coming.map(fixture => `${html(fixtureLabel(fixture))} ${fixture.homeId === rival.team.id ? 'home' : 'away'}`).join(' · ')}</p>` : ''}${button('Rivalry history', 'tab', { value: 'history' })}`);
  }

  function standingsTable(rows, userId, detailed = true) {
    return table(detailed ? ['Team', 'W', 'L', 'T', 'Pct', 'PF', 'PA', 'Div W', 'Conf W'] : ['Team', 'W', 'L', 'T', 'Pct'], rows.map(item => row([
      `<span class="fo-table-team">${emblem(item.team, 'small')} ${html(teamName(item.team))}</span>`, item.wins, item.losses, item.ties, Number(item.pct ?? 0).toFixed(3), ...(detailed ? [item.pf, item.pa, item.divisionWins, item.conferenceWins] : []),
    ], item.teamId === userId ? 'is-user' : '')));
  }

  function schedule() {
    const team = userTeam();
    const fixtures = [...franchise.schedule, ...(franchise.playoffs?.fixtures ?? [])].filter(item => item.homeId === team.id || item.awayId === team.id);
    const list = Array.from({ length: 18 }, (_, index) => fixtures.find(item => item.week === index + 1) ?? { week: index + 1 });
    list.push(...fixtures.filter(item => item.week > 18));
    const rows = list.map(item => {
      const atHome = item.homeId === team.id;
      const opponent = lookup(atHome ? item.awayId : item.homeId);
      const status = played(item) ? `${atHome ? item.homeScore : item.awayScore}–${atHome ? item.awayScore : item.homeScore}` : '—';
      const label = opponent ? `<span class="fo-table-team">${emblem(opponent, 'small')}${html(teamName(opponent))}${opponent.id === franchise.rivalId ? ' <span class="fo-rival-note">Rival</span>' : ''}</span>` : 'Bye';
      return row([html(fixtureLabel(item)), label, opponent ? atHome ? 'Home' : 'Away' : '—', status], item.week === franchise.week ? 'is-user' : '');
    });
    return panel('Season schedule', table(['Week / round', 'Opponent', 'Venue', 'Score'], rows));
  }

  function allStandings() {
    const team = userTeam();
    const rows = league.standings(franchise);
    const groups = [...new Set(franchise.teams.map(club => `${club.conference}|${club.division}`))].sort();
    const active = division || `${team.conference}|${team.division}`;
    const choice = select('Division', 'fo-division', groups.map(key => { const [conference, div] = key.split('|'); return [key, `${conferenceName(conference)} · ${divisionName(div)}`]; }), active);
    const standings = standingsTable(rows.filter(item => `${item.team.conference}|${item.team.division}` === active), team.id);
    const playoffGames = franchise.playoffs?.fixtures ?? [];
    const bracket = playoffGames.length ? panel('Playoffs', table(['Round', 'Away', 'Home', 'Score'], playoffGames.map(fixture => row([html(fixtureLabel(fixture)), html(teamName(lookup(fixture.awayId))), html(teamName(lookup(fixture.homeId))), played(fixture) ? `${fixture.awayScore}–${fixture.homeScore}` : '—'])))) : '';
    return panel('League standings', `${choice}${standings}`) + bracket;
  }

  function roster() {
    const team = userTeam();
    const active = rosterView !== 'practice';
    const payroll = league.teamPayroll(team);
    const players = (active ? team.roster : team.practiceSquad).filter(player =>
      (!rosterPosition || player.position===rosterPosition) && player.name.toLowerCase().includes(rosterSearch.toLowerCase()));
    const depth = player => team.depthChart?.[player.position]?.indexOf(player.id) ?? -1;
    const highlighted = [...team.roster,...team.practiceSquad].find(player => player.id === selectedPlayer);
    const views = [['active',`Active · ${team.roster.length}/${league.ROSTER_LIMIT}`],['depth','Depth chart'],['practice',`Practice squad · ${team.practiceSquad.length}/${league.PRACTICE_SQUAD_LIMIT}`]];
    const nav = `<div class="fo-roster-nav" aria-label="Roster views">${views.map(([id,label])=>
      `<button type="button" data-action="roster-view" data-value="${id}" aria-pressed="${rosterView===id}">${label}</button>`).join('')}</div>`;
    const filters = `<form id="fo-roster-search" class="fo-roster-filters"><label class="fo-field"><span>Find a player</span><input name="search" type="search" value="${html(rosterSearch)}" placeholder="Player name"></label><button type="submit" class="fo-btn">Search</button>${select('Position','fo-roster-position',[['','All positions'],...positions.map(pos=>[pos,pos])],rosterPosition)}${rosterView==='depth'?button(rosterPosition?'Sort position by OVR':'Sort depth chart by OVR','optimize-depth'):''}</form>`;
    const names = player => button(html(player.name),'player-profile',{value:player.id,style:'text-button'});
    let list = '';
    if (rosterView==='depth') {
      list = `<div class="fo-depth-grid">${(rosterPosition?[rosterPosition]:positions).map(pos=>{
        const ordered = players.filter(player=>player.position===pos).sort((a,b)=>depth(a)-depth(b));
        if (rosterSearch && !ordered.length) return '';
        const count = team.depthChart[pos].length;
        const slots = Array.from({length:count},(_,index)=>[String(index),`#${index+1}`]);
        return `<section class="fo-depth-group"><header><h3>${pos}</h3><span>${count} active · ${league.STARTERS[pos]} starting</span></header>
          ${ordered.map(player=>`<div class="fo-depth-player${depth(player)<league.STARTERS[pos]?' is-starting':''}">${names(player)}<strong>${player.overall}</strong>${select(`Depth slot for ${html(player.name)}`,`fo-depth-${html(player.id)}`,slots,String(depth(player)))}</div>`).join('')}
          ${count<league.STARTERS[pos]?`<p>${league.STARTERS[pos]-count} starting slots open</p>`:''}</section>`;
      }).join('')}</div>`;
    } else {
      const ordered = players.sort((a,b)=>positions.indexOf(a.position)-positions.indexOf(b.position) ||
        (active ? depth(a)-depth(b) : b.overall-a.overall));
      if (ordered.length) list = `<div class="fo-roster-list"><div class="fo-roster-labels"><span>Player</span><span>OVR</span><span>Contract</span></div>
        ${ordered.map(player=>`<div class="fo-roster-player"><div>${names(player)}<small>${player.position} · ${player.age} yrs${active&&depth(player)<league.STARTERS[player.position]?' · Starter':''}</small></div><strong>${player.overall}</strong><span>${money(player.salary)} <small>${player.years} yr left</small></span></div>`).join('')}</div>`;
    }
    const summary = `<div class="fo-roster-summary"><strong>${money(league.CAP_LIMIT-payroll)}</strong> cap space</div>`;
    const marketLink = franchise.phase==='free-agency' ? `<div class="fo-offseason-bar"><strong>Free agency · Round ${franchise.freeAgency.round} of ${league.FREE_AGENCY_ROUNDS}</strong>${button('Back to free agency','tab',{value:'market'})}</div>` : '';
    return panel('Roster management',marketLink+nav+summary+filters+(highlighted?playerProfile(highlighted):'')+
      (players.length||rosterView==='depth'&&!rosterSearch ? list : empty('No players match these filters.')));
  }

  function playerProfile(player) {
    const recorded = Object.keys(statLabels).filter(key => key in (player.stats ?? {}) || key in (player.careerStats ?? {}));
    const statistics = recorded.length ? table(['Stat', 'This season', 'Career'], recorded.map(key => row([
      statLabels[key], html(player.stats?.[key] ?? 0), html(player.careerStats?.[key] ?? 0),
    ]))) : empty('No player statistics recorded.');
    const line = player.historical?.lineRating;
    const basis = line ? (line.snaps
      ? `<p>Estimated OL rating based on ${Number(line.snaps).toLocaleString()} NFL offensive snaps plus available career and draft data.</p>`
      : '<p>Provisional OL rating based on NFL draft position.</p>') : '';
    const team = userTeam();
    const active = team.roster.includes(player);
    const required = franchise.phase!=='offseason' && team.depthChart[player.position].length<=league.STARTERS[player.position];
    const swaps = !active && team.roster.length>=league.ROSTER_LIMIT ? team.roster.filter(candidate=>
      candidate.position===player.position || franchise.phase==='offseason' || team.depthChart[candidate.position].length>league.STARTERS[candidate.position])
      .sort((a,b)=>Number(b.position===player.position)-Number(a.position===player.position)||a.overall-b.overall) : [];
    const swap = swaps.length ? `<form id="fo-swap-practice">${select('Move down to make room','fo-swap-active',swaps.map(candidate=>[candidate.id,`${candidate.name} · ${candidate.position} · ${candidate.overall} OVR`]),swaps[0].id)}<button class="fo-btn" type="submit">Swap and promote</button></form>` : '';
    const actions = active ? button('Send to practice squad','to-practice',{value:player.id,disabled:required||team.practiceSquad.length>=league.PRACTICE_SQUAD_LIMIT}) :
      button('Promote to active roster','promote',{value:player.id,disabled:team.roster.length>=league.ROSTER_LIMIT});
    return panel(html(player.name), `<div class="fo-inline-stats"><span><strong>${html(player.position)}</strong>Position</span><span><strong>${player.overall}</strong>Overall</span><span><strong>${player.potential}</strong>Potential</span><span><strong>${money(player.salary)}</strong>Annual salary</span><span><strong>${player.years}</strong>Contract years</span></div>
      <div class="fo-buttons">${actions}${button('Release player','release',{value:player.id,disabled:active&&required})}${button('Close player profile','player-profile')}</div>${swap}${basis}${statistics}`, 'fo-profile');
  }

  function market() {
    const team = userTeam();
    const players = filterPosition(franchise.freeAgents ?? []).sort((a, b) => b.overall - a.overall);
    const board = pagedTable(['Player', 'Pos', 'OVR', 'Age', 'Ask / yr', 'Years', ''], players, player => row([html(player.name), html(player.position), player.overall, player.age, money(player.salary), player.years, button('Sign', 'sign', { value: player.id })]), 'No free agents are available at this position.');
    const period = franchise.phase === 'free-agency' && franchise.freeAgency;
    const rounds = period ? `<div class="fo-offseason-bar"><div><strong>Round ${period.round} of ${league.FREE_AGENCY_ROUNDS}</strong><p>Sign players before other clubs make their moves.</p></div>${button(period.round===league.FREE_AGENCY_ROUNDS?'Close free agency and open draft':'Advance free agency round','advance-free-agency',{style:'primary'})}</div>` : '';
    const signings = franchise.freeAgency?.signings?.slice(-10).reverse() ?? [];
    const recap = signings.length ? panel('Latest signings',table(['Club','Player','Pos','Per year','Years'],signings.map(deal=>row([
      html(lookup(deal.teamId)?.abbr),html(deal.name),html(deal.position),money(deal.salary),deal.years,
    ])))) : '';
    return (signingPlayer ? signingPanel() : '') + panel(period?'Free agency period':'Free agents', rounds+`<div class="fo-filters">${positionSelect()}<span>${money(league.CAP_LIMIT - league.teamPayroll(team))} cap space · ${league.ROSTER_LIMIT - team.roster.length} roster spots open</span></div>${board}`) + recap;
  }

  function signingPanel() {
    const { player, open, capSpace, moves } = league.freeAgentSigningOptions(franchise, signingPlayer);
    const reason = open ? `This deal is ${money(-capSpace)} over the cap. Release a player to make room.` : 'Your active roster is full. Make a roster move and complete the signing together.';
    const actionList = (action, title) => {
      const options = moves.filter(move=>move.action===action).slice(0,5);
      if (!options.length) return '';
      return `<h3>${title}</h3>` + table(['Player', 'Pos', 'OVR', 'Cap space after', 'Dead cap', ''], options.map(move=>row([
        html(move.player.name),move.player.position,move.player.overall,money(move.capSpace),money(move.deadCap),
        button(action==='practice'?'Move and sign':'Release and sign',`sign-${action}`,{value:move.player.id}),
      ])));
    };
    const choices = actionList('practice','Practice squad candidates') + actionList('release','Release candidates');
    return panel(`Sign ${html(player.name)}`,`<p>${player.position} · ${player.overall} OVR · ${money(player.salary)} per year · ${player.years} yr</p><p>${reason}</p>${choices || empty('No single roster move can make this deal fit.')}<div class="fo-buttons">${button('Cancel signing','cancel-sign')}</div>`,'fo-signing');
  }

  function contracts() {
    const team = userTeam();
    const projections = league.getCapSheet(team);
    const expiring = [...team.roster,...team.practiceSquad].filter(player=>player.years===1).sort((a,b)=>b.overall-a.overall);
    const negotiable = franchise.phase==='offseason'&&!franchise.draft;
    const expansionYear = franchise.expansion?.wave===1&&franchise.season+1===league.SECOND_EXPANSION_SEASON;
    const years = table(['Season','Under contract','Committed','Dead money','Cap space'],projections.map(item=>row([
      franchise.season+item.year-1,item.signed,money(item.committed),money(item.dead),money(item.capSpace),
    ])));
    const deals = expiring.map(player=>row([html(player.name),html(player.position),player.overall,money(player.salary),
      money(player.guaranteed||0),negotiable?`<div class="fo-buttons compact">${button('Extend','extend-contract',{value:player.id})}${button('Franchise tag','franchise-tag',{value:player.id,disabled:team.taggedSeason===franchise.season})}</div>`:'—',
    ]));
    return panel('Salary cap',`<div class="fo-inline-stats"><span><strong>${money(league.CAP_LIMIT)}</strong>League cap</span><span><strong>${money(projections[0].capSpace)}</strong>Available now</span><span><strong>${money(projections[0].dead)}</strong>Dead cap</span></div>${years}`)
      + panel('Expiring contracts',`<p>${negotiable?'Extend players or use your franchise tag before resolving expiring deals.':'Extensions and the franchise tag open after the championship.'}</p>${deals.length?table(['Player','Pos','OVR','Cap hit','Guaranteed','Actions'],deals):empty('No contracts expire this season.')}${negotiable?`<div class="fo-buttons">${button(expansionYear?'Open expansion protection':'Open free agency','advance-season',{style:'primary'})}</div>`:''}`);
  }

  function tradeDetails(team, partner) {
    const items = (club, selection) => selection.filter(Boolean).map(id=>club.roster.find(player=>player.id===id)).filter(Boolean);
    return league.tradeCapPreview(team,partner,items(team,tradePlayers),items(partner,receivePlayers));
  }

  function tradeAssets(club, playerIds, pickIds) {
    const players = playerIds.map(id=>club.roster.find(player=>player.id===id)).filter(Boolean);
    const picks = pickIds.map(id=>franchise.pickAssets.find(pick=>pick.id===id)).filter(Boolean);
    return { players, picks };
  }

  function tradeInbox() {
    if (!incomingOffers.length) return empty('No pending trade offers. Clubs can send offers as the season or offseason advances.');
    const team = userTeam();
    const details = (label,{players,picks})=>`<div><h4>${label}</h4><ul>${players.map(player=>`<li>${html(player.name)} <small>${player.position} · ${player.overall} OVR · ${money(player.salary)}/yr · ${player.years} yr</small></li>`).join('')}${picks.map(pick=>`<li>Season ${pick.season} Round ${pick.round} <small>${html(lookup(pick.originalTeamId)?.abbr)}</small></li>`).join('')}</ul></div>`;
    return `<div class="fo-trade-inbox">${incomingOffers.map(offer=>{
      const club = lookup(offer.teamId);
      const outgoing = tradeAssets(team,offer.sendIds,offer.sendPickIds);
      const incoming = tradeAssets(club,offer.receiveIds,offer.receivePickIds);
      const cap = league.tradeCapPreview(team,club,outgoing.players,incoming.players);
      return `<article class="fo-incoming-offer"><header>${emblem(club)}<h3>Offer from ${html(teamName(club))}</h3></header><div class="fo-grid two">${details('You receive',incoming)}${details('You send',outgoing)}</div><p>Your cap space after the trade ${money(cap.user.capSpace)}${cap.user.dead?` · ${money(cap.user.dead)} new dead cap`:''}</p><div class="fo-buttons">${button('Accept offer','accept-incoming',{value:offer.id,style:'primary'})}${button('Counter in trade editor','counter-incoming',{value:offer.id})}${button('Decline','decline-incoming',{value:offer.id})}</div></article>`;
    }).join('')}</div>`;
  }

  function tradeSearch() {
    const filters = tradeFilters ?? {};
    const number = (name,label,min,max) => `<label class="fo-field"><span>${label}</span><input name="${name}" type="number" min="${min}" max="${max}" placeholder="Any" value="${html(filters[name])}"></label>`;
    const form = `<form id="fo-trade-search" class="fo-trade-filters">${select('Position','fo-trade-position',[['','Any position'],...positions.map(pos=>[pos,pos])],filters.position??'')}${number('minOverall','Minimum OVR',0,99)}${number('minYears','Minimum years left',0,10)}${number('maxAge','Maximum age',18,65)}<button class="fo-btn primary" type="submit">Find offers</button></form>`;
    if (!tradeFilters) return form;
    const offers = league.findTradeOffers(franchise,tradeFilters);
    const label = id => {
      const player = userTeam().roster.find(candidate=>candidate.id===id);
      if (player) return player.name;
      const pick = franchise.pickAssets.find(asset=>asset.id===id);
      return pick ? `S${pick.season} Round ${pick.round}${pick.originalTeamId===userTeam().id?'':` (${lookup(pick.originalTeamId)?.abbr})`}` : '';
    };
    const summary = `<p>${offers.length} matching players · ${offers.filter(offer=>offer.proposal).length} offers from ${new Set(offers.filter(offer=>offer.proposal).map(offer=>offer.teamId)).size} clubs</p>`;
    const board = pagedTable(['Player','Club','Pos','OVR','Age','Contract','Market / yr','Asking price',''],offers,({player,teamId,proposal})=>row([
      html(player.name),html(lookup(teamId).abbr),player.position,player.overall,player.age,`${money(player.salary)} · ${player.years} yr`,
      money(marketSalary(player)), proposal ? html([...proposal.sendIds,...proposal.sendPickIds].map(label).join(' + ')) : 'No matching package found',
      button(proposal?'Negotiate':'Build offer','review-trade',{value:`${teamId}|${player.id}`}),
    ]),'No players match these filters.');
    return form+summary+board;
  }

  function trades() {
    const team = userTeam();
    const others = franchise.teams.filter(club => club.id !== team.id).sort((a,b)=>teamName(a).localeCompare(teamName(b)));
    const partner = others.find(club=>club.id===tradingTeam) ?? others[0];
    if (!partner) return panel('Trades',empty('No eligible trade partners.'));
    const choices = club => [
      ...[...club.roster].sort((a,b)=>b.overall-a.overall).map(player=>[player.id,`${player.name} · ${player.position} · ${player.overall} OVR · ${money(player.salary)} · ${player.years} yr`]),
      ...franchise.pickAssets.filter(asset=>asset.teamId===club.id).sort((a,b)=>a.season-b.season||a.round-b.round)
        .map(asset=>[asset.id,`Season ${asset.season} Round ${asset.round} · ${lookup(asset.originalTeamId)?.city}`]),
    ];
    const side = (label, kind, assets, picks) => `<div class="fo-grid"><strong>${label}</strong>${picks.map((pick,index)=>select(`Asset ${index+1}`,`fo-trade-${kind}-${index}`,[['','Select player or pick'],...assets.filter(([id])=>id===pick||!picks.includes(id))],pick)).join('')}${button('Add asset',`add-${kind}`,{disabled:picks.length>=assets.length||!picks.at(-1)})}</div>`;
    const cap = tradeDetails(team,partner);
    const capRow = (club,impact)=>row([html(club.city),money(league.CAP_LIMIT-league.teamPayroll(club)),money(impact.capSpace),money(impact.dead)]);
    const nav = `<div class="fo-roster-nav" aria-label="Trade views">${[['inbox',incomingOffers.length?`Inbox (${incomingOffers.length})`:'Inbox'],['search','Find players'],['manual','Trade editor']].map(([id,title])=>`<button type="button" data-action="trade-mode" data-value="${id}" aria-pressed="${tradeMode===id}">${title}</button>`).join('')}</div>`;
    if (tradeMode==='inbox') return panel('Trade inbox',nav+tradeInbox());
    if (tradeMode==='search') return panel('Trade finder',nav+tradeSearch());
    return panel('Trade proposal',nav+`<p>Trade players and picks. The acquiring team takes the remaining base salary and contract years. The original club takes the remaining signing bonus as dead cap. Young stars require a first-round pick or a comparable player.</p>${select('Trade partner','fo-trade-team',others.map(club=>[club.id,teamName(club)]),partner.id)}<div class="fo-grid two">${side('Your offer','send',choices(team),tradePlayers)}${side(`From ${html(partner.city)}`,'receive',choices(partner),receivePlayers)}</div>${table(['Club','Cap space now','Cap space after','New dead cap'],[capRow(team,cap.user),capRow(partner,cap.partner)])}${button('Submit trade offer','trade',{style:'primary',disabled:!tradePlayers.some(Boolean)||!receivePlayers.some(Boolean)||cap.user.capSpace<0||cap.partner.capSpace<0})}`);
  }

  function draftNeeds(team) {
    const needs=league.draftTeamNeeds(team).slice(0,5);
    return `<div class="fo-draft-needs">${needs.map(need=>`<span><b>${need.position}</b> ${need.open?`${need.open} open`:`${need.grade} OVR`}</span>`).join('')}</div>`;
  }

  function draft(preview = false) {
    const state = franchise.draft;
    preview ||= franchise.phase === 'free-agency' && Boolean(state);
    const inaugural = franchise.phase==='expansion-rookie';
    const drafting = (inaugural || franchise.phase==='offseason') && state;
    const open = drafting && !state.complete;
    const user = userTeam();
    const first = preview ? league.firstRookiePick(franchise,user.id) : null;
    const topProspects = preview ? league.getDraftProspects(franchise).slice(0,50) : [];
    const classDepth = preview ? `<div class="fo-draft-needs" aria-label="Positions in the top 50"><strong>Top 50 by position</strong>${positions.map(pos=>`<span><b>${pos}</b> ${topProspects.filter(player=>player.position===pos).length}</span>`).join('')}</div>` : '';
    const clock = open ? league.pickOnClock(franchise) : null;
    const club = clock && lookup(clock.teamId);
    const watchlist = new Set(state?.watchlist || []);
    const visible = filterPosition(league.getDraftProspects(franchise)).filter(player=>
      (!draftWatchOnly || watchlist.has(player.id)) && (!draftSearch || [player.name,player.college].some(text=>text?.toLowerCase().includes(draftSearch.toLowerCase()))));
    const board = pagedTable(['Prospect','Pos','College','Projected OVR','40 yd','Actions'],visible,player=>{
      const scouting = player.scouting;
      const grade = player.scouted ? `${player.overall} OVR · ${player.potential} potential` : `${scouting.low}–${scouting.high}`;
      return row([`<strong>${html(player.name)}</strong>${player.scouted&&scouting.trait?`<small class="fo-draft-trait">${html(scouting.trait)}</small>`:''}`,player.position,html(player.college),html(grade),html(scouting.forty??'—'),
        `<div class="fo-buttons compact">${button(watchlist.has(player.id)?'Remove from watchlist':'Watch','draft-watch',{value:player.id})}${button(player.scouted?'Scouted':'Scout','scout',{value:player.id,disabled:player.scouted||!state.scoutingPoints})}${button('Draft','draft-pick',{value:player.id,style:'primary',disabled:clock?.teamId!==user.id})}</div>`]);
    },'No prospects match your filters.');
    if (!drafting && !state) return panel('Rookie draft',empty('The next prospect class appears at the start of a new season.'));
    const status = preview ? `<p>Scout and watch prospects before the rookie draft. ${first?`Your first scheduled pick is No. ${first}.`:'Your club has traded all its picks.'} ${state.scoutingPoints} scouting points.</p>` :
      open ? `<div class="fo-draft-clock"><div>${emblem(club)}<div><span>Round ${state.round} · Pick ${state.cursor+1}</span><strong>${html(teamName(club))} on the clock</strong></div></div><p>${state.scoutingPoints} scouting points</p></div>` : `<p>${state.complete?'All seven rounds are complete.':'Draft recap'}</p>`;
    const legacyExpansion = inaugural && !franchise.expansion.veteranFirst;
    const finishLabel = legacyExpansion ? 'Review protection lists' : 'Start regular season';
    const actions = drafting ? `<div class="fo-buttons">${button(open?`Auto-draft and ${finishLabel.toLowerCase()}`:finishLabel,'finish-draft',{style:open?'':'primary'})}${open&&!inaugural?button('Trade players or picks','tab',{value:'trade'}):''}</div>` : '';
    const filters = open||preview?`<div class="fo-filters"><form class="fo-draft-search" id="fo-search-prospects"><label class="fo-field"><span>Find a prospect</span><input name="search" value="${html(draftSearch)}" type="search" placeholder="Name or college"></label><button type="submit" class="fo-btn">Search</button></form>${positionSelect()}${button(draftWatchOnly?'Show all prospects':`Watchlist (${watchlist.size})`,'draft-watch-only')}</div>${board}`:'';
    const pickRows = picks=>picks.map(item=>row([item.round,item.pick,html(lookup(item.teamId)?.abbr),html(item.name),item.position,item.overall]));
    const results = ['Round','Pick','Club','Player','Pos','OVR'];
    const your = state.picks.filter(item=>item.teamId===user.id);
    return panel(preview?'Rookie big board':inaugural?`Season ${franchise.season} rookie draft`:'Rookie draft',status+actions+draftNeeds(user)+classDepth+filters)
      + (state.picks.length?panel('Latest picks',table(results,pickRows(state.picks.slice(-10).reverse()))):'')
      + (your.length?panel('Your selections',table(results,pickRows(your))):'');
  }

  function history() {
    const team = userTeam();
    const rival = franchise.rivalId ? league.getRivalry(franchise) : null;
    const games = rival?.games ?? [];
    const rivalry = rival ? panel(`${html(team.city)} vs. ${html(rival.rival.city)}`, `<div class="fo-inline-stats"><span><strong>${rival.wins}</strong>Wins</span><span><strong>${rival.losses}</strong>Losses</span><span><strong>${rival.ties}</strong>Ties</span></div>${games.length ? table(['Season', 'Week / round', 'Away', 'Home', 'Score'], [...games].reverse().map(game => row([game.season, html(fixtureLabel(game)), html(teamName(lookup(game.awayId))), html(teamName(lookup(game.homeId))), `${game.awayScore}–${game.homeScore}`]))) : empty('No rivalry meetings played yet.')}`) : '';
    const seasons = Array.isArray(franchise.history) ? franchise.history : franchise.history?.seasons ?? [];
    return rivalry + panel('Championship history', seasons.length ? table(['Season', 'Champion', 'Runner-up'], [...seasons].reverse().map(item => row([html(item.season), html(teamName(lookup(item.championId)) || item.champion || '—'), html(teamName(lookup(item.runnerUpId)) || item.runnerUp || '—')]))) : empty('The first championship will be recorded here.'));
  }

  function rosterImport(showFile = false) {
    const imported = franchise.historicalRoster;
    if (imported?.source === 'nflverse') {
      const season = html(imported.season);
      const rated = html(imported.rated);
      const total = html(imported.count);
      const stats = imported.earliest === imported.latest ? html(imported.latest) : `${html(imported.earliest)}–${html(imported.latest)}`;
      return panel('NFL roster imported', `<p>${total} players from the ${season} roster. ${rated} had matching ${stats} regular-season stats at import.${imported.lineRatings ? ` ${html(imported.lineRatings)} offensive linemen have estimates based on snap counts and available career and draft data.` : ''}</p>`);
    }
    if (imported) return showFile ? panel('Historical roster imported', `<p>${html(imported.count)} players rated from ${html(imported.earliest)}–${html(imported.latest)} regular-season stats.</p>`) : '';
    return showFile ? panel('Starting roster', '<p>This franchise began with fictional players. Choose the starting roster for your next franchise on the main menu.</p>') : '';
  }

  function saveData() {
    return panel('Franchise save', `<p>Export your franchise as a JSON file or restore a previously exported save.</p><div class="fo-buttons">${button('Export save', 'export', { style: 'primary' })}${button('Import save', 'import')}</div>${importInput}`) + rosterImport(true);
  }

  function editedVenue(team) {
    if (!venueDraft || venueDraft.teamId !== team.id) return team;
    const { name, turf, roof } = venueDraft;
    return { ...team, venue: { ...team.venue, name: name.trim() || stadiumName(team), turf, roof } };
  }

  function stadium() {
    const user = userTeam();
    const club = lookup(selectedVenue) ?? user;
    const venue = getStadium(editedVenue(club));
    const others = franchise.teams.filter(team => team.id !== user.id).sort((a, b) => {
      return Number(b.market === 'International') - Number(a.market === 'International') || a.city.localeCompare(b.city);
    });
    const venueChoices = [user, ...others].map(team => [team.id, `${teamName(team)}${team.id === user.id ? ' (your club)' : ''}`]);
    const browser = panel('League venues', select('Club', 'fo-venue-team', venueChoices, club.id));
    const editor = panel('Customize home stadium', `<form class="fo-venue-form" id="fo-venue-form"><label class="fo-field"><span>Stadium name</span><input id="fo-venue-name" name="name" value="${html(venueDraft?.name ?? venue.name)}" required maxlength="${STADIUM_NAME_LIMIT}" autocomplete="off"></label><div class="fo-grid two">${select('Turf color', 'fo-venue-turf', optionPairs(TURF_OPTIONS), venue.turf)}${select('Roof', 'fo-venue-roof', optionPairs(ROOF_OPTIONS), venue.roof)}</div><button class="fo-btn primary" type="submit">Save stadium</button></form>`);
    return `<div class="fo-setup-layout fo-venues-layout"><section class="fo-identity" style="--team:${color(club.primary)};--team-secondary:${color(club.secondary)}">${venuePreview(editedVenue(club))}</section><div class="fo-grid">${browser}${editor}</div></div>`;
  }

  function drawPreview() {
    const canvas = container.querySelector('[data-venue-preview]');
    if (!canvas) return;
    const city = league.EXPANSION_TEAMS.find(team => team.id === selectedCity) ?? league.EXPANSION_TEAMS[0];
    const home = screen === 'cities'
      ? { ...city, primary: customPrimary || city.primary, secondary: customSecondary || city.secondary }
      : editedVenue(lookup(selectedVenue) ?? userTeam());
    try {
      previewRenderer ??= createRenderer(canvas);
      previewRenderer.render(previewPlay, { home, away: previewOpponent, quality: 'low' });
    } catch {
      // The text and turf swatch remain usable when drawing contexts are unavailable.
    }
  }

  function mountPreview() {
    previewObserver?.disconnect();
    const placeholder = container.querySelector('[data-venue-preview]');
    if (!placeholder) return;
    if (previewCanvas) placeholder.replaceWith(previewCanvas);
    else previewCanvas = placeholder;
    drawPreview();
    if (typeof ResizeObserver === 'function') {
      previewObserver ??= new ResizeObserver(drawPreview);
      previewObserver.observe(previewCanvas);
    }
  }

  function updateVenuePreview() {
    const venue = getStadium(editedVenue(lookup(selectedVenue) ?? userTeam()));
    container.querySelector('[data-venue-name]').textContent = venue.name;
    container.querySelector('[data-venue-turf]').textContent = turfLabel(venue.turf);
    container.querySelector('[data-venue-roof]').textContent = roofLabel(venue.roof);
    container.querySelector('[data-venue-swatch]').style.setProperty('--swatch', venue.field.light);
    const preview = container.querySelector('.fo-stadium-preview');
    preview.style.setProperty('--venue-field', venue.field.light);
    preview.style.setProperty('--venue-border', venue.field.border);
    drawPreview();
  }

  function dashboard() {
    const team = userTeam();
    const views = { overview, schedule, standings: allStandings, roster, cap:contracts, stadium, market, trade: trades, draft, history, save: saveData };
    const phase = phaseLabel(franchise);
    const status = franchise.phase==='free-agency' ? 1 : franchise.phase==='offseason' ? franchise.draft ? 2 : 0 : -1;
    const steps = ['Contract decisions','Free agency','Rookie draft','Regular season'];
    const timeline = status<0 ? '' : `<ol class="fo-franchise-timeline" aria-label="Offseason stages">${steps.map((label,index)=>`<li${status===index?' aria-current="step"':''}${status>index?' data-complete="true"':''}>${label}</li>`).join('')}</ol>`;
    const tradeBadge = incomingOffers.length ? ` <span class="fo-offer-count" aria-label="${incomingOffers.length} incoming offers">${incomingOffers.length}</span>` : '';
    const inboxNotice = tab==='overview' && incomingOffers.length ? `<div class="fo-offseason-bar"><strong>${incomingOffers.length} incoming trade offer${incomingOffers.length===1?'':'s'}</strong>${button('Review offers','trade-inbox')}</div>` : '';
    return `<header class="fo-team-header" style="--team:${color(team.primary)}">${emblem(team, 'large')}<div><p>Season ${html(franchise.season)} · ${html(phase)}</p><h1>${html(teamName(team))}</h1></div></header>${timeline}<nav class="fo-nav" aria-label="Franchise management">${tabs.map(([id, label]) => `<button type="button" data-action="tab" data-value="${id}"${id === tab ? ' aria-current="page"' : ''}>${label}${id==='trade'?tradeBadge:''}</button>`).join('')}</nav><div class="fo-dashboard-content">${inboxNotice}${tab === 'overview' && !franchise.historicalRoster || tab === 'roster' ? rosterImport() : ''}${views[tab]()}</div>`;
  }

  function render() {
    const views = { hub: franchiseHub, standard: standardScreen, fantasySetup:()=>standardScreen(true), fantasy:fantasyScreen, cities: citiesScreen, setup:expansionSetup, rookie:()=>draft(), rookieReview, protection:protectionScreen, expansion: expansionScreen, dashboard, missing: () => featured('Continue franchise', `<div class="fo-panel"><p>Start a franchise or restore an exported save.</p><div class="fo-buttons">${button('Back to franchise', 'franchise-hub', { style: 'primary' })}${button('Import save', 'import')}</div>${importInput}</div>`) };
    const steps=['setup','rookie','rookieReview','protection','expansion'].includes(screen) ? expansionSteps() : '';
    const body = steps + (bigBoard ? draft(true) : views[screen]());
    const previousTabScroll = container.querySelector('.fo-nav')?.scrollLeft ?? 0;
    const active = container.ownerDocument?.activeElement;
    const action = active?.dataset?.action;
    const value = active?.dataset?.value;
    container.innerHTML = `<div class="fo-shell"><div class="fo-topbar">${['standard','fantasySetup','cities','missing'].includes(screen)?button('‹ Franchise','franchise-hub',{style:'ghost'}):button('‹ Main menu','exit',{style:'ghost'})}<span>Gridiron Dynasty</span></div><div class="fo-main">${body}</div></div>`;
    const nav = container.querySelector('.fo-nav');
    if (nav) nav.scrollLeft = previousTabScroll;
    if (action) [...container.querySelectorAll('[data-action]')].find(button => button.dataset.action === action && button.dataset.value === value)?.focus({ preventScroll: true });
    mountPreview();
  }

  function resetTabs() {
    tab = 'overview';
    draftSearch = '';
    draftWatchOnly = false;
    protectionTeamId = '';
    position = '';
    division = '';
    tradingTeam = '';
    tradePlayers = [''];
    receivePlayers = [''];
    rosterView = 'active';
    rosterPosition = '';
    rosterSearch = '';
    selectedPlayer = '';
    tradeMode = 'inbox';
    incomingOffers = [];
    tradeFilters = undefined;
    signingPlayer = '';
    bigBoard = false;
    page = 0;
    selectedVenue = '';
    venueDraft = undefined;
  }

  function show(mode, suppliedFranchise) {
    resetTabs();
    if (suppliedFranchise) franchise = suppliedFranchise;
    else if (mode === 'continue') franchise = league.loadFranchise();
    if (mode === 'expansion') {
      customName = '';
      customPrimary = '';
      customSecondary = '';
      rosterSource='menu';
      keepBobovRoster=false;
      screen = 'cities';
    } else if (mode === 'existing') screen = 'standard';
    else if (mode === 'fantasy') { rosterSource='menu'; screen='fantasySetup'; }
    else if (mode === 'franchise' && !suppliedFranchise) screen = 'hub';
    else if (franchise) screen = ({'fantasy-draft':'fantasy','expansion-setup':'setup','expansion-rookie':'rookie','expansion-rookie-ready':'rookieReview','expansion-protection':'protection',expansion:'expansion'})[franchise.phase] || 'dashboard';
    else screen = 'missing';
    if (screen === 'protection' && franchise.expansion.wave === 2) protectionTeamId=franchise.userTeamId;
    if (screen === 'dashboard') {
      incomingOffers=league.getIncomingTradeOffers(franchise);
      if (franchise.phase==='free-agency') tab='market';
      if (franchise.phase==='offseason'&&franchise.draft) tab='draft';
    }
    if (mode === 'roster' && screen === 'dashboard') tab = 'roster';
    render();
  }

  async function newFranchise(options, nextScreen) {
    if (creating) return;
    creating=true;
    const startingScreen=screen;
    try {
      if (league.loadFranchise() && !await confirm('Replace your current franchise save? You can export a copy from Save data.')) return;
      const created=await onNewFranchise(options);
      if (startingScreen!==screen || container.hidden) return;
      franchise=created;
      screen=nextScreen;
      if (screen==='dashboard') incomingOffers=league.getIncomingTradeOffers(franchise);
      save();
      render();
    } finally { creating=false; }
  }

  function mutate(operation, message) {
    operation();
    if (screen==='dashboard') incomingOffers=league.getIncomingTradeOffers(franchise);
    save();
    render();
    if (message) toast(message);
  }

  function showNewSigning(player) {
    signingPlayer = '';
    selectedPlayer = player.id;
    rosterView = 'active';
    rosterPosition = player.position;
    rosterSearch = '';
    tab = 'roster';
  }

  container.addEventListener('click', async event => {
    const target = event.target.closest('[data-action]');
    if (!target || !container.contains(target)) return;
    const { action, value } = target.dataset;
    try {
      if (action === 'exit') return onExit();
      if (action === 'franchise-hub') return show('franchise');
      if (action === 'standard') return show('existing');
      if (action === 'expansion') return show('expansion');
      if (action === 'fantasy') return show('fantasy');
      if (action === 'continue-franchise') {
        target.disabled=true;
        try { return onContinue ? await onContinue() : show('continue'); }
        finally { target.disabled=false; }
      }
      if (action === 'choose-city') {
        if (selectedCity === value) return;
        selectedCity = value;
        customName = '';
        customPrimary = '';
        customSecondary = '';
        return render();
      }
      if (action === 'new-expansion') return await newFranchise({ cityId: selectedCity, keepBobovRoster, rosterSource:selectedCity===league.BOBOV_BALLERZ.id?rosterSource:'menu', teamName: customName.trim() || undefined, primary: customPrimary || undefined, secondary: customSecondary || undefined }, 'setup');
      if (action === 'new-standard') return await newFranchise({ userTeamId: value }, 'dashboard');
      if (action === 'new-fantasy') return await newFranchise({userTeamId:value,rosterSource,fantasy:true},'fantasy');
      if (action === 'fantasy-pick') return mutate(()=>{
        league.draftFantasyPlayer(franchise,value);
        page=0;
        if (franchise.phase==='regular') { screen='dashboard'; tab='overview'; }
      },'Player drafted.');
      if (action === 'finish-fantasy' && await confirm('Have the CPU finish your fantasy draft?')) return mutate(()=>{
        league.finishFantasyDraft(franchise);
        screen='dashboard';
        tab='overview';
      },'Fantasy draft complete.');
      if (action === 'expansion-board') { bigBoard=!bigBoard; position=''; page=0; return render(); }
      if (action === 'start-protection') return mutate(()=>{
        league.startExpansionProtection(franchise);
        screen='protection';
        position='';
        page=0;
      });
      if (action === 'start-expansion-rookies') return mutate(()=>{
        league.startExpansionRookieDraft(franchise);
        screen='rookie';
      });
      if (['toggle-protection','auto-protect','clear-protection'].includes(action)) return mutate(()=>{
        const teams=league.expansionProtectedTeams(franchise);
        const team=teams.find(item=>item.id===protectionTeamId)??teams[0];
        const saved=team.roster.filter(player=>franchise.expansion.protectedIds.includes(player.id)).map(player=>player.id);
        const ids=action==='auto-protect'?league.recommendedProtections(franchise,team):action==='clear-protection'?[]:
          saved.includes(value)?saved.filter(id=>id!==value):[...saved,value];
        league.setExpansionProtection(franchise,team.id,ids);
      });
      if (action === 'lock-protection') return mutate(()=>{
        league.startProtectedExpansionDraft(franchise);
        position='';
        page=0;
        screen='expansion';
      });
      if (action === 'draft-watch') return mutate(()=>league.toggleDraftWatch(franchise,value));
      if (action === 'draft-watch-only') {draftWatchOnly=!draftWatchOnly;page=0;return render();}
      if (action === 'extend-contract' && await confirm('Offer this player a three-year extension?')) return mutate(()=>league.extendContract(franchise,value,3),'Contract extended.');
      if (action === 'franchise-tag' && await confirm('Use the franchise tag on this player?')) return mutate(()=>league.franchiseTag(franchise,value),'Franchise tag applied.');
      if (action === 'tab') {
        tab = value;
        position = '';
        page = 0;
        return render();
      }
      if (action === 'roster-view') {
        rosterView = value;
        selectedPlayer = '';
        return render();
      }
      if (action === 'trade-inbox') {
        tab='trade';
        tradeMode='inbox';
        return render();
      }
      if (action === 'optimize-depth') return mutate(()=>league.optimizeDepthChart(franchise,rosterPosition),'Depth chart sorted by overall.');
      if (action === 'trade-mode') { tradeMode=value; page=0; return render(); }
      if (action === 'accept-incoming') {
        if (!await confirm('Accept this trade and exchange the listed players or picks?')) return;
        return mutate(()=>league.acceptIncomingTradeOffer(franchise,value),'Trade accepted.');
      }
      if (action === 'decline-incoming') return mutate(()=>league.declineIncomingTradeOffer(franchise,value),'Trade offer declined.');
      if (action === 'counter-incoming') {
        const offer = incomingOffers.find(item=>item.id===value);
        if (!offer) throw new Error('That offer is no longer available.');
        tradingTeam=offer.teamId;
        tradePlayers=[...offer.sendIds,...offer.sendPickIds];
        receivePlayers=[...offer.receiveIds,...offer.receivePickIds];
        tradeMode='manual';
        render();
        container.querySelector('#fo-trade-team')?.focus();
        return;
      }
      if (action === 'review-trade') {
        const [teamId,playerId]=value.split('|');
        const match=league.findTradeOffers(franchise,tradeFilters).find(offer=>offer.teamId===teamId&&offer.player.id===playerId);
        if (!match) throw new Error('That player is no longer available.');
        tradingTeam=teamId;
        receivePlayers=[playerId];
        tradePlayers=match.proposal?[...match.proposal.sendIds,...match.proposal.sendPickIds]:[''];
        tradeMode='manual';
        render();
        container.querySelector('#fo-trade-team')?.focus();
        return;
      }
      if (action === 'player-profile') {
        selectedPlayer = selectedPlayer === value ? '' : value ?? '';
        render();
        container.querySelector('.fo-profile')?.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (action === 'previous-page' || action === 'next-page') {
        page += action === 'previous-page' ? -1 : 1;
        return render();
      }
      if (action === 'add-send' || action === 'add-receive') {
        const selection = action === 'add-send' ? tradePlayers : receivePlayers;
        selection.push('');
        return render();
      }
      if (action === 'import') return container.querySelector('#fo-import').click();
      if (action === 'export') {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([league.exportFranchise(franchise)], { type: 'application/json' }));
        link.download = `gridiron-${userTeam().abbr.toLowerCase()}-season-${franchise.season}.json`;
        link.click();
        const url = link.href;
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      if (action === 'expansion-pick') return mutate(() => league.draftExpansionPlayer(franchise, value));
      if (action === 'finish-expansion' && await confirm('Let the front office make any remaining veteran picks?')) return mutate(() => {
        league.finishExpansionDraft(franchise);
        screen = franchise.phase==='expansion-rookie-ready'?'rookieReview':'dashboard';
        tab = franchise.phase==='free-agency'?'market':'overview';
        position='';
        page=0;
      }, 'Veteran draft complete.');
      if (action === 'play' || action === 'key-moments') return onPlay(franchise, currentGame(), { keyMoments: action === 'key-moments' });
      if (action === 'sim-game') return mutate(() => league.simulateUserGame(franchise, currentGame().id), 'Game simulated.');
      if (action === 'sim-week') return mutate(() => league.simulateWeek(franchise), 'Week simulated.');
      if (action === 'sim-season' && await confirm('Simulate the remaining games and playoffs?')) return mutate(() => league.simulateSeason(franchise), 'Season simulated.');
      if (action === 'advance-season' && await confirm('Advance the offseason? Expiring deals will be resolved.')) return mutate(() => {
        league.advanceSeason(franchise);
        tab = franchise.phase==='free-agency'?'market':'draft';
        position='';
        page=0;
        if (franchise.phase==='expansion-protection') { screen='protection'; protectionTeamId=franchise.userTeamId; position=''; page=0; }
      });
      if (action === 'advance-free-agency') {
        const lastRound = franchise.freeAgency.round===league.FREE_AGENCY_ROUNDS;
        if (!await confirm(lastRound?'Finish free agency and open the rookie draft?':'Advance the round? Other clubs will sign available free agents.')) return;
        return mutate(() => {
          league.advanceFreeAgency(franchise);
          signingPlayer='';
          position='';
          page=0;
          tab=franchise.phase==='free-agency'?'market':'draft';
        },lastRound?'The rookie draft is open.':'Free agency advanced.');
      }
      if (action === 'to-practice') return mutate(() => {
        league.moveToPracticeSquad(franchise, value);
        rosterView='practice';
      }, 'Player moved to practice squad.');
      if (action === 'promote') return mutate(() => showNewSigning(league.promotePlayer(franchise,value)), 'Player promoted to active roster.');
      if (action === 'release' && await confirm('Release this player?')) return mutate(() => league.releasePlayer(franchise, value), 'Player released.');
      if (action === 'sign') {
        if (league.freeAgentSigningOptions(franchise,value).canSign) {
          return mutate(()=>showNewSigning(league.signFreeAgent(franchise,value)),'Free agent signed. Roster updated.');
        }
        signingPlayer=value;
        render();
        container.querySelector('.fo-signing')?.scrollIntoView({ block:'start' });
        return;
      }
      if (action === 'cancel-sign') { signingPlayer=''; return render(); }
      if (action === 'sign-practice' || action === 'sign-release') return mutate(()=>{
        showNewSigning(league.signFreeAgent(franchise,signingPlayer,{action:action==='sign-practice'?'practice':'release',playerId:value}));
      },'Roster move complete. Free agent signed.');
      if (action === 'trade') return mutate(() => {
        const selected = (ids,picks) => ids.filter(id=>id&&id.startsWith('pick-')===picks);
        league.tradePlayers(franchise, {teamId:container.querySelector('#fo-trade-team').value,
          sendIds:selected(tradePlayers,false),receiveIds:selected(receivePlayers,false),
          sendPickIds:selected(tradePlayers,true),receivePickIds:selected(receivePlayers,true)});
        tradePlayers = [''];
        receivePlayers = [''];
      }, 'Trade accepted.');
      if (action === 'scout') return mutate(() => league.scoutProspect(franchise, value));
      if (action === 'draft-pick') return mutate(() => league.draftPlayer(franchise, value), 'Rookie drafted.');
      if (action === 'finish-draft' && (franchise.draft?.complete || await confirm(franchise.phase==='expansion-rookie'&&!franchise.expansion.veteranFirst?'Auto-draft the remaining picks and review protection lists?':'Auto-draft the remaining picks and start the regular season?'))) return mutate(() => {
        league.finishDraft(franchise);
        screen=franchise.phase==='expansion-protection'?'protection':'dashboard';
        position='';
        page=0;
        tab = 'overview';
      }, 'Draft complete.');
    } catch (error) {
      toast(error.message || 'The franchise action could not be completed.');
    }
  });

  container.addEventListener('input', event => {
    const { id, value } = event.target;
    if (id === 'fo-team-name') customName = value;
    if (id === 'fo-venue-name') {
      const club = lookup(selectedVenue) ?? userTeam();
      const { turf, roof } = getStadium(editedVenue(club));
      venueDraft = { teamId: club.id, name: value, turf, roof };
      updateVenuePreview();
    }
    if (id !== 'fo-primary' && id !== 'fo-secondary') return;
    const property = id === 'fo-primary' ? '--team' : '--team-secondary';
    if (id === 'fo-primary') customPrimary = value;
    else customSecondary = value;
    container.querySelector('.fo-identity').style.setProperty(property, value);
    drawPreview();
  });

  container.addEventListener('submit', event => {
    if (event.target.id === 'fo-roster-search') {
      event.preventDefault();
      rosterSearch=event.target.elements.search.value.trim();
      selectedPlayer='';
      return render();
    }
    if (event.target.id === 'fo-trade-search') {
      event.preventDefault();
      const fields=event.target.elements;
      const optional=name=>fields[name].value===''?null:Number(fields[name].value);
      tradeFilters={position:fields['fo-trade-position'].value,minOverall:optional('minOverall'),minYears:optional('minYears'),maxAge:optional('maxAge')};
      page=0;
      return render();
    }
    if (event.target.id === 'fo-swap-practice') {
      event.preventDefault();
      try {
        mutate(()=>showNewSigning(league.swapPracticePlayer(franchise,selectedPlayer,event.target.elements['fo-swap-active'].value)),'Players swapped.');
      } catch (error) { toast(error.message); }
      return;
    }
    if (event.target.id === 'fo-search-prospects') {
      event.preventDefault();
      draftSearch=event.target.elements.search.value.trim();
      page=0;
      render();
      return;
    }
    if (event.target.id !== 'fo-venue-form') return;
    event.preventDefault();
    const name = container.querySelector('#fo-venue-name').value;
    const turf = container.querySelector('#fo-venue-turf').value;
    const roof = container.querySelector('#fo-venue-roof').value;
    try {
      mutate(() => {
        league.updateStadium(franchise, { teamId: (lookup(selectedVenue) ?? userTeam()).id, name, turf, roof });
        venueDraft = undefined;
      }, 'Home stadium saved.');
      container.querySelector('#fo-venue-name')?.focus({ preventScroll: true });
    } catch (error) {
      toast(error.message || 'The stadium could not be saved.');
    }
  });

  container.addEventListener('change', async event => {
    const { id, value } = event.target;
    if (id.startsWith('fo-depth-')) {
      try {
        mutate(()=>league.moveDepthPlayer(franchise,id.slice('fo-depth-'.length),Number(value)),'Depth chart updated.');
        container.ownerDocument.getElementById(id)?.focus({preventScroll:true});
      } catch (error) { toast(error.message); render(); }
      return;
    }
    const asset = /^fo-trade-(send|receive)-(\d+)$/.exec(id);
    if (asset) {
      const selection = asset[1] === 'send' ? tradePlayers : receivePlayers;
      selection[Number(asset[2])] = value;
      render();
      container.querySelector(`#${id}`)?.focus({ preventScroll: true });
      return;
    }
    switch (id) {
      case 'fo-roster-source': rosterSource=value; return;
      case 'fo-bobov-roster': keepBobovRoster=value==='keep'; return;
      case 'fo-protection-team': protectionTeamId=value;position='';page=0;break;
      case 'fo-position': position = value; page = 0; break;
      case 'fo-division': division = value; break;
      case 'fo-venue-team': selectedVenue = value; venueDraft = undefined; break;
      case 'fo-venue-turf':
      case 'fo-venue-roof': {
        const property = id === 'fo-venue-turf' ? 'turf' : 'roof';
        const club = lookup(selectedVenue) ?? userTeam();
        const { turf, roof } = getStadium(editedVenue(club));
        venueDraft = { teamId: club.id, name: container.querySelector('#fo-venue-name').value, turf, roof, [property]: value };
        updateVenuePreview();
        return;
      }
      case 'fo-roster-position': rosterPosition = value; selectedPlayer=''; break;
      case 'fo-trade-team': tradingTeam = value; receivePlayers = ['']; break;
      case 'fo-import': {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
          const imported = league.importFranchise(await file.text());
          await onImportFranchise?.(imported);
          if (league.loadFranchise() && !await confirm('Replace your current franchise with this save?')) return;
          league.saveFranchise(imported);
          show('continue', imported);
          toast('Franchise imported.');
        } catch (error) {
          toast(error.message || 'This save could not be imported.');
        }
        return;
      }
      default: return;
    }
    render();
    container.querySelector(`#${id}`)?.focus({ preventScroll: true });
  });

  return { show };
}
