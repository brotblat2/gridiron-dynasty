import { difficultyProfile, difficultySelect } from './difficulty.js';
import { createPlayerLabels, playerIdentity } from './player-labels.js';
import {controlMode, createControls, playPulses} from './controls.js';
import {createRenderer} from './render.js';
import {createFrontOffice} from './frontoffice.js';
import {createMyPlayerHub, careerStatSummary} from './myplayer-ui.js';
import {createOnlineConnection, onlineSnapshot, readOnlineSnapshot, createOnlinePlayback, onlineInputContext, guestKickValue, hostOnlineGame, onlineInvite} from './online-game.js';
import {getStadium} from './stadiums.js';
import {offenseById, OFFENSE, DEFENSE, offensiveAlignments, offensivePlaybook, defensivePlaybook, receiverSlots, defaultReceiverSpots, playSituation, suggestedPlays} from './playbook.js';
import {playActionInProgress} from './sim.js';
import {applyHistoricalRoster, parseHistoricalStats, rateHistoricalPlayers} from './historical-ratings.js';
import {fetchCurrentRoster, fetchLineRatings} from './current-roster.js';
import {needsLineRating, upgradeLineRatings} from './line-ratings.js';
import {bobovMatchTeam, createFranchise, loadFranchise, matchTeam, recordGame, saveFranchise, startFantasyDraft} from './franchise.js';
import {createMatch, stepMatch, selectPlay, setAudible, setHotRoute, flipPlay, triggerMotion, adjustPassProtection, adjustDefensePreSnap, useTimeout, setMyPlayerControl, setMatchDifficulty, isCpuKick, isMyPlayerOnSideline, advanceMyPlayerSideline, HOT_ROUTES, other} from './match.js';

const $ = id => document.getElementById(id);
const escapeHTML = value => String(value).replace(/[&<>"']/g, character => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
}[character]));
const cameraNames = {madden:'Behind the offense',broadcast:'Broadcast sideline',all22:'All-22 tactical',action:'Action follow',player:'MyPlayer follow'};
const teamCameras=Object.entries(cameraNames).filter(([key])=>key!=='player');
const defaults = {camera:'madden',quality:'high',difficulty:'pro',weather:'clear',quarterLength:90,showRoutes:true,sound:true,touchLayout:'auto',touchSprint:'manual',playerLabels:'all'};
const weatherOptions = [['clear','Clear Day'],['night','Prime Time Night'],['rain','Heavy Rain'],['snow','Snow Game']];
const passProModes = [['standard','Pass Pro: Std'],['slide-left','Slide Left'],['slide-right','Slide Right'],['max-protect','Max Protect']];
const rosterKey = 'gd.starting-roster';
const rosterSeed = 'shared-roster';
let startingRoster, exhibitionTeams;
let startingRosterUpgrade;
const pendingLineRatings = new Map();
try {
  const stored = JSON.parse(localStorage.getItem(rosterKey));
  if (Array.isArray(stored?.players) && stored.players.length) startingRoster = stored;
} catch {}
let settings;
try { settings = {...defaults,...JSON.parse(localStorage.getItem('gd.settings') || '{}')}; }
catch { settings = {...defaults}; }
settings.difficulty=difficultyProfile(settings.difficulty).id;
let match, officeMatch, renderer, paused = false, activeView = 'home';
const newPlayFilters=()=>({offense:{type:'Suggested',formation:'',page:0},defense:{type:'Suggested',formation:'',page:0}});
let playFilters=newPlayFilters();
let presnapMenu = '', hotReceiver = 0, audiblePage = 0;
let lastFrame=0, accumulator=0, pendingInput={}, shownPhase='', contextHTML='', status='', currentCamera='', finalized=false, playPanelKey='';
let noticeTimer, audio, lastEventKey='', replay, replayFrames=[], lastPlay;
let online, onlineLobbyAttempt=0;
const field=$('field');
const renderPlayerLabels=createPlayerLabels($('player-labels'));
const getDifficulty=()=>settings.difficulty;
const controls=createControls($('input-host'),{onPlayShortcut:selectPlayShortcut,onInputChange:syncInputMethod});
const hotRoutesButton=document.createElement('button');
hotRoutesButton.type='button';
hotRoutesButton.className='mini-button';
hotRoutesButton.textContent='Hot routes';
hotRoutesButton.setAttribute('aria-controls','play-panel');
hotRoutesButton.setAttribute('aria-keyshortcuts','H');
$('play-audible').after(hotRoutesButton);
$('play-audible').setAttribute('aria-controls','play-panel');
$('play-audible').setAttribute('aria-keyshortcuts','Backspace');
const frontOffice=createFrontOffice($('office'),{getDifficulty,onPlay:playFixture,onExit:showHome,onNewFranchise:async options=>{
  await startingRosterUpgrade;
  let source=options.rosterSource==='fictional'?null:startingRoster;
  if (options.rosterSource==='current' && source?.metadata?.source!=='nflverse') {
    toast('Loading current NFL rosters…');
    source=await fetchCurrentRoster();
  }
  const franchise=newFranchise(options,source || null);
  if (options.fantasy) startFantasyDraft(franchise);
  return franchise;
},onContinue:resumeFranchise,onImportFranchise:upgradeFranchiseLine,confirm:confirmDialog,toast});
const myPlayerHub=createMyPlayerHub($('myplayer'),{getDifficulty,onExit:showHome,onPlay:playCareerFixture,toast});
const labels=Array.from({length:5},(_,index)=>{
  const button=document.createElement('button');
  button.className='rx-label';
  button.textContent=String(index+1);
  button.setAttribute('aria-label','Pass to receiver '+(index+1));
  button.hidden=true;
  controls.bindTarget(button,index);
  button.addEventListener('click',()=>{
    if (presnapMenu!=='hot' || match?.phase!=='presnap') return;
    hotReceiver=index;
    renderPlayPanel();
    $('play-panel').querySelector('[data-receiver="'+index+'"]')?.focus({preventScroll:true});
  });
  $('rx-labels').append(button);
  return button;
});

function persistSettings() {
  try { localStorage.setItem('gd.settings',JSON.stringify(settings)); }
  catch { toast('Settings will last for this visit.'); }
}

function saveDifficulty(value) {
  settings.difficulty=difficultyProfile(value).id;
  for (const select of document.querySelectorAll('[data-difficulty-default]')) select.value=settings.difficulty;
  persistSettings();
}

const playerLabelOptions = [['all','All players'],['featured','Controlled player and ball carrier'],['off','Off']];
const playerLabelSelect = () => `<label>On-field labels<select name="playerLabels">${options(playerLabelOptions,settings.playerLabels)}</select></label>`;

function onFieldLineup(match) {
  return '<details class="match-lineup"><summary>Players on the field</summary><div>' +
    ['away','home'].map(team=>'<section><h3>'+escapeHTML(match.teams[team].abbr)+'</h3><ul>'+
      match.play.players.filter(player=>player.team===team)
        .map(player=>'<li>'+escapeHTML(playerIdentity(player))+'</li>').join('')+
      '</ul></section>').join('')+'</div></details>';
}

function toast(message) {
  const t=$('toast');
  t.textContent=message;
  t.hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>{t.hidden=true;},3100);
}

function setView(view) {
  activeView=view;
  for (const id of ['home','office','myplayer','online-lobby','game']) $(id).hidden=id!==view;
  if (view!=='game') controls.update({active:false});
  scrollTo(0,0);
}

function showHome() {
  setView('home');
  match=null;
  officeMatch=null;
  paused=false;
  replay=null;
  updateRosterMenu();
}

function showMyPlayer() {
  setView('myplayer');
  match=null;
  officeMatch=null;
  paused=false;
  replay=null;
  myPlayerHub.show();
}

function newFranchise(options, source=startingRoster) {
  const franchise = createFranchise({ ...options, rosterSeed:source ? rosterSeed : options.rosterSeed });
  if (source) applyHistoricalRoster(franchise, source.players, source.metadata, rosterSeed);
  return franchise;
}

function activeExhibitionTeams() {
  return [...(exhibitionTeams ??= newFranchise({ seed:'exhibition', rosterSeed }).teams.map(matchTeam)), bobovMatchTeam(rosterSeed)];
}

function showOffice(mode, franchise) {
  setView('office');
  match=null;
  officeMatch=null;
  paused=false;
  replay=null;
  frontOffice.show(mode,franchise);
}

function openDialog(html) {
  const dialog=$('app-dialog');
  dialog.innerHTML=html;
  dialog.returnValue='';
  dialog.showModal();
  return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue),{once:true}));
}

async function confirmDialog(message) {
  const p=document.createElement('p');
  p.textContent=message;
  return await openDialog('<form method="dialog"><h2>Confirm</h2>'+p.outerHTML+'<div class="dialog-actions"><button class="outline-button" value="cancel">Cancel</button><button class="primary-button" value="confirm">Continue</button></div></form>')==='confirm';
}

function options(items,selected) {
  return items.map(([id,name])=>'<option value="'+id+'"'+(String(id)===String(selected)?' selected':'')+'>'+name+'</option>').join('');
}

function storeStartingRoster(players, metadata) {
  const trial = createFranchise({ seed:'exhibition', rosterSeed });
  const summary = applyHistoricalRoster(trial, players, metadata, rosterSeed);
  const roster = { players, metadata, summary };
  try { localStorage.setItem(rosterKey, JSON.stringify(roster)); }
  catch { throw new Error('Your browser could not save the roster. Free up storage and try again.'); }
  startingRoster = roster;
  exhibitionTeams = trial.teams.map(matchTeam);
  updateRosterMenu();
  return summary;
}

function lineRatingsFor(season) {
  if (!pendingLineRatings.has(season)) {
    pendingLineRatings.set(season,fetchLineRatings(season).catch(()=>null).then(rate=>{
      if (!rate) pendingLineRatings.delete(season);
      return rate;
    }));
  }
  return pendingLineRatings.get(season);
}

async function upgradeStartingRoster() {
  const original = startingRoster;
  if (original?.metadata?.source !== 'nflverse' || original.players.some(player=>player.lineRating)) return;
  const rate = await lineRatingsFor(original.metadata.season);
  if (!rate || original !== startingRoster) return;
  const players = original.players.map(player=>({ ...player,...rate(player) }));
  if (players.some(player=>player.lineRating)) storeStartingRoster(players,original.metadata);
}

async function upgradeFranchiseLine(franchise) {
  const info = franchise?.historicalRoster;
  if (info?.source !== 'nflverse' || ![...franchise.teams.flatMap(team=>[...team.roster,...team.practiceSquad]),...franchise.freeAgents].some(needsLineRating)) return 0;
  const rate = await lineRatingsFor(info.season);
  return rate ? upgradeLineRatings(franchise,rate) : 0;
}

async function resumeFranchise() {
  const officeScreen = $('office').firstElementChild;
  try {
    const franchise = loadFranchise();
    if (!franchise) return;
    const saved = JSON.stringify(franchise);
    const count = await upgradeFranchiseLine(franchise);
    if (activeView !== 'office' || $('office').firstElementChild !== officeScreen ||
        $('app-dialog').open || JSON.stringify(loadFranchise()) !== saved) return;
    saveFranchise(franchise);
    showOffice('continue',franchise);
    if (count) toast(`Updated ${count} offensive-line ratings in this franchise.`);
  } catch (error) {
    toast(error.message || 'Could not load the franchise.');
  }
}

function updateRosterMenu() {
  const summary = startingRoster?.summary;
  $('roster-status').textContent = summary?.source === 'nflverse'
    ? `${summary.season} NFL roster · ${summary.count.toLocaleString()} players`
    : summary ? `Historical roster · ${summary.count.toLocaleString()} players` : 'Fictional rosters selected';
  $('roster-open').textContent = summary?.source === 'nflverse' ? 'Refresh NFL roster' : 'Import current NFL roster';
  $('roster-options').textContent = summary ? 'Roster options' : 'Import a stats file';
}

async function openRosterOptions() {
  if (!startingRoster) return openHistoricalRoster();
  const action = await openDialog(`<form method="dialog"><h2>Starting roster</h2><p>${escapeHTML($('roster-status').textContent)}</p><div class="dialog-actions"><button class="outline-button" value="cancel">Back</button><button class="outline-button" value="fictional">Use fictional rosters</button><button class="primary-button" value="file">Import a stats file</button></div></form>`);
  if (action === 'file') return openHistoricalRoster();
  if (action === 'fictional') {
    try { localStorage.removeItem(rosterKey); }
    catch { return toast('Your browser could not update the starting roster.'); }
    startingRoster = undefined;
    exhibitionTeams = undefined;
    updateRosterMenu();
  }
}

async function openCurrentRoster() {
  const request = new AbortController();
  const result = openDialog(`<form method="dialog" id="current-roster-form">
    <h2>Import current NFL players</h2>
    <p id="current-roster-progress" role="status" aria-live="polite">Fetching the latest roster and season statistics…</p>
    <p class="current-roster-source">Data from <a class="historical-source" href="https://github.com/nflverse/nflverse-data" target="_blank" rel="noopener">nflverse</a>. Your roster saves in this browser.</p>
    <div class="dialog-actions"><button class="outline-button" value="cancel">Cancel</button><button class="outline-button" value="file" hidden>Import a file instead</button></div></form>`);
  const dialog = $('app-dialog');
  const form = $('current-roster-form');
  const message = $('current-roster-progress');
  const completion = result.then(async choice => {
    request.abort();
    if (choice === 'file') await openHistoricalRoster();
  });
  try {
    const { players, metadata } = await fetchCurrentRoster({ signal: request.signal });
    if (!dialog.open || !dialog.contains(form) || request.signal.aborted) return;
    const summary = storeStartingRoster(players, metadata);
    dialog.close('import');
    toast(`${summary.count} players imported from the ${summary.season} NFL roster.`);
  } catch (error) {
    if (!request.signal.aborted) {
      message.textContent = error.message || 'The NFL roster could not be loaded.';
      form.querySelector('[value="file"]').hidden = false;
    }
  }
  await completion;
}

async function openHistoricalRoster() {
  const result = openDialog(`<form method="dialog" id="historical-roster-form">
    <h2>Historical roster</h2>
    <p>Choose regular-season player stats to calculate overalls. Rated players fill matching positions across your fictional league. The files are processed in your browser. <a class="historical-source" href="https://nflreadr.nflverse.com/reference/load_player_stats.html" target="_blank" rel="noopener">nflverse stats format</a></p>
    <label>Stats files <span>CSV or JSON</span><input type="file" name="stats" accept=".csv,.json,text/csv,application/json" multiple></label>
    <div class="historical-seasons">
      <label>First season<input type="number" name="from" min="1920" max="2100" placeholder="Latest 3 seasons"></label>
      <label>Last season<input type="number" name="to" min="1920" max="2100" placeholder="Latest in file"></label>
    </div>
    <p id="historical-import-status" role="status" hidden></p>
    <div class="dialog-actions"><button class="outline-button" value="cancel">Cancel</button><button class="primary-button" value="import">Import roster</button></div></form>`);
  const dialog = $('app-dialog');
  const form = $('historical-roster-form');
  const message = $('historical-import-status');
  const importButton = form.querySelector('[value="import"]');
  const files = form.elements.stats;
  const from = form.elements.from;
  const to = form.elements.to;
  form.addEventListener('submit', async event => {
    if (event.submitter !== importButton) return;
    event.preventDefault();
    const inputs = [...files.files];
    importButton.disabled = true;
    message.hidden = false;
    message.textContent = 'Calculating ratings…';
    try {
      if (!inputs.length) throw new Error('Choose at least one statistics file.');
      if (inputs.reduce((size,file)=>size+file.size,0) > 35 * 1024 * 1024) {
        throw new Error('Use up to 35 MB of CSV or JSON. Regular-season totals use less space than weekly data.');
      }
      const batches = await Promise.all(inputs.map(async file => parseHistoricalStats(await file.text())));
      if (!dialog.open || !dialog.contains(form)) return;
      const ratings = rateHistoricalPlayers(batches.flat(), {startSeason:from.value ? Number(from.value) : undefined,endSeason:to.value ? Number(to.value) : undefined});
      const summary = storeStartingRoster(ratings);
      dialog.close('import');
      toast(`${summary.count} players rated from ${summary.earliest}–${summary.latest} regular-season stats.`);
    } catch (error) {
      message.textContent = error.message || 'The statistics could not be imported.';
    } finally {
      importButton.disabled = false;
    }
  });
  await result;
}

async function openSettings() {
  const result=openDialog(`<form method="dialog"><h2>Settings</h2>
    <label>Default camera<select name="camera">${options(teamCameras,settings.camera)}</select></label>
    <label>Graphics<select name="quality">${options([['high','High'],['low','Performance']],settings.quality)}</select></label>
    <label>Weather &amp; time<select name="weather">${options(weatherOptions,settings.weather)}</select></label>
    ${difficultySelect(settings.difficulty,{describe:true})}
    ${playerLabelSelect()}
    <label>Quarter length<select name="quarterLength">${options([[60,'1 minute'],[90,'1½ minutes'],[120,'2 minutes'],[180,'3 minutes'],[300,'5 minutes']],settings.quarterLength)}</select></label>
    <label>Touch controls<select name="touchLayout">${options([['auto','Auto · show on touch'],['touch-right','Joystick left · actions right'],['touch-left','Joystick right · actions left']],settings.touchLayout)}</select></label>
    <label>Touch sprint<select name="touchSprint">${options([['manual','Hold Sprint'],['auto','Push the joystick to the edge or hold Sprint']],settings.touchSprint)}</select></label>
    <label class="check"><input name="showRoutes" type="checkbox" ${settings.showRoutes?'checked':''}> Show pre-snap play art</label>
    <label class="check"><input name="sound" type="checkbox" ${settings.sound?'checked':''}> Sound effects</label>
    <div class="dialog-actions"><button class="outline-button" value="cancel">Cancel</button><button class="primary-button" value="save">Save settings</button></div></form>`);
  const form=$('app-dialog').querySelector('form');
  if (await result!=='save') return;
  const data=new FormData(form);
  settings={camera:data.get('camera'),quality:data.get('quality'),weather:data.get('weather')||'clear',difficulty:data.get('difficulty'),quarterLength:Number(data.get('quarterLength')),showRoutes:data.has('showRoutes'),sound:data.has('sound'),touchLayout:data.get('touchLayout'),touchSprint:data.get('touchSprint'),playerLabels:data.get('playerLabels')};
  saveDifficulty(settings.difficulty);
}

async function chooseQuickPlay() {
  await startingRosterUpgrade;
  if (activeView !== 'home' || $('app-dialog').open) return;
  const teams = activeExhibitionTeams();
  const pairs = teams.map(team => [team.id, escapeHTML(`${team.city} ${team.name}`)]);
  const sideCard = (label, name, picked) => `<section class="matchup-card">
    <label>${label}<select name="${name}">${options(pairs,picked)}</select></label>
    <div class="matchup-team" data-side="${name}" aria-live="polite"></div>
  </section>`;
  const result=openDialog(`<form method="dialog" class="matchup-form"><h2>Quick Play</h2>
    <div class="matchup-grid">
      ${sideCard('Your team','home',teams[0].id)}
      ${sideCard('Opponent','away','chicago')}
    </div>
    ${difficultySelect(settings.difficulty,{describe:true})}
    <label>Weather &amp; time<select name="weather">${options(weatherOptions,settings.weather)}</select></label>
    <p class="matchup-error" hidden>Choose two different teams.</p>
    <div class="dialog-actions"><button class="outline-button" value="cancel">Cancel</button><button class="primary-button" value="play">Kick off</button></div></form>`);
  const dialog = $('app-dialog');
  const form = dialog.querySelector('form');
  function refresh() {
    for (const side of ['home','away']) {
      const team = teams.find(team => team.id === form.elements.namedItem(side).value);
      const topPlayers = team.players.slice().sort((a,b) => b.overall-a.overall || a.name.localeCompare(b.name)).slice(0,5);
      const ratings = [['Overall',team.overall],['Offense',team.offense],['Defense',team.defense]];
      const container = form.querySelector(`[data-side="${side}"]`);
      container.innerHTML = `<dl class="matchup-ratings">${ratings.map(([label,value]) =>
        `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
        <h3>Top 5 players</h3><ol class="matchup-players">${topPlayers.map(player =>
          `<li><span>${escapeHTML(player.name)}<small>${escapeHTML(player.position)}</small></span><strong>${player.overall}</strong></li>`).join('')}</ol>`;
    }
    const duplicate = form.home.value === form.away.value;
    form.querySelector('.matchup-error').hidden = !duplicate;
    form.querySelector('button[value="play"]').disabled = duplicate;
  }
  form.addEventListener('change',event=>{ if (['home','away'].includes(event.target.name)) refresh(); });
  refresh();
  if (await result !== 'play') return;
  const matchup = [form.home.value, form.away.value].map(id=>teams.find(team=>team.id===id));
  settings.weather = form.elements.weather?.value || settings.weather || 'clear';
  saveDifficulty(form.elements.difficulty.value);
  startMatch(...matchup,'home',{weather:settings.weather});
}

function onlineTeams(config) {
  const teams=activeExhibitionTeams();
  return [teams.find(team=>team.id===config.home),teams.find(team=>team.id===config.away)];
}

function renderOnlineLobby(content) {
  $('online-lobby').innerHTML='<header class="site-header"><span class="brand"><span class="brand-mark" aria-hidden="true">GD</span> GRIDIRON DYNASTY</span>' +
    '<button id="online-back" class="outline-button">Main menu</button></header>' +
    '<section class="online-panel"><h1>Head to Head</h1>'+content+'</section>';
  $('online-back').onclick=leaveOnline;
}

function leaveOnline() {
  onlineLobbyAttempt++;
  const connection=online?.connection;
  online=null;
  connection?.close().catch(()=>{});
  if (new URL(location.href).searchParams.has('room')) history.replaceState(null,'',location.pathname);
  showHome();
}

function setOnlineLobbyError(message) {
  const error=$('online-lobby').querySelector('.online-error');
  error.textContent=message;
  error.hidden=false;
}

function openOnlineLobby(inviteCode) {
  setView('online-lobby');
  if (inviteCode) {
    renderOnlineLobby('<p>A friend invited you to a football game. You’ll take the away team.</p><form class="online-form">' +
      '<button class="primary-button">Join game</button><p class="online-error" role="status" hidden></p></form>');
  } else {
    const teams=activeExhibitionTeams().map(team=>[team.id,escapeHTML(team.city+' '+team.name)]);
    renderOnlineLobby('<p>Create a game and send the invite link to a friend. You’ll play as the home team.</p><form class="online-form">' +
      '<div class="online-choices"><label>Your team<select name="home">'+options(teams,teams[0][0])+'</select></label>' +
      '<label>Friend’s team<select name="away">'+options(teams,'chicago')+'</select></label></div>' +
      '<label>Quarter length<select name="quarterLength">'+options([[60,'1 minute'],[90,'1½ minutes'],[120,'2 minutes'],[180,'3 minutes'],[300,'5 minutes']],settings.quarterLength)+'</select></label>' +
      '<button class="primary-button">Create invite</button><p class="online-error" role="status" hidden></p></form>');
  }
  $('online-lobby').querySelector('form').onsubmit=async event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const button=event.currentTarget.querySelector('button');
    const attempt=++onlineLobbyAttempt;
    if (!inviteCode && data.get('home')===data.get('away')) return setOnlineLobbyError('Choose two different teams.');
    button.disabled=true;
    button.textContent=inviteCode?'Joining…':'Creating invite…';
    try {
      const config={home:data.get('home'),away:data.get('away'),quarterLength:Number(data.get('quarterLength')),
        seed:crypto.getRandomValues(new Uint32Array(1))[0]};
      const room=await (inviteCode?onlineInvite(inviteCode):hostOnlineGame(config));
      if (attempt!==onlineLobbyAttempt) return void room.close().catch(()=>{});
      connectOnlineRoom(room);
    } catch (error) {
      if (attempt!==onlineLobbyAttempt) return;
      setOnlineLobbyError(error.message || 'The room could not be opened.');
      button.disabled=false;
      button.textContent=inviteCode?'Join game':'Create invite';
    }
  };
}

function connectOnlineRoom(room) {
  const host=room.role==='host';
  const config=room.options;
  const [home,away]=onlineTeams(config);
  if (!home || !away) throw new Error('This room’s teams are unavailable.');
  const localSide=host?'home':'away';
  const session={host,localSide,remoteInput:{},remotePulses:{},status:'waiting',started:false,playback:createOnlinePlayback()};
  online=session;
  session.connection=createOnlineConnection(room,{
    status(next) {
      session.status=next;
      if (activeView==='online-lobby') {
        const status=$('online-lobby').querySelector('.online-room-status');
        if (status) status.textContent=next==='closed'?'This game room is closed.':next==='reconnecting'?'Trying to reconnect…':host?'Waiting for your friend…':'Waiting for kickoff…';
      }
    },
    ready() {
      if (!session.started) begin();
    },
    snapshot(snapshot) {
      if (!session.started) begin();
      session.receivedAt=performance.now();
      match=readOnlineSnapshot(snapshot,{home,away});
    },
    input(input) {
      const axis=value=>Number.isFinite(value)?Math.max(-1,Math.min(1,value)):0;
      session.remoteInput={context:input.context,x:axis(input.x),z:axis(input.z),sprint:input.sprint===true};
    },
    event(event) {
      if (!session.started || (event.context!=null && event.context!==onlineInputContext(match))) return;
      if (event.type==='pulse') {
        if (session.pulseContext!==event.context) session.remotePulses={};
        session.pulseContext=event.context;
        if (match.phase==='kick' && match.kick.team==='away' && event.input?.kick===true && Number.isFinite(event.input.kickValue)) {
          session.remotePulses.kickValue=Math.max(0,Math.min(1,event.input.kickValue));
        }
        for (const pulse of playPulses) if (event.input?.[pulse]===true) session.remotePulses[pulse]=true;
        if (['juke','spin','truck','stiff','dive','slide'].includes(event.input?.move)) session.remotePulses.move=event.input.move;
        if (Number.isInteger(event.input?.target) && event.input.target>=0 && event.input.target<5) {
          session.remotePulses.target=event.input.target;
          session.remotePulses.throwType=['bullet','touch','lob'].includes(event.input.throwType)?event.input.throwType:'touch';
        }
      } else if (Array.isArray(event.args)) applyMatchAction(event.type,event.args,'away');
    },
  });
  function begin() {
    session.started=true;
    startMatch(home,away,localSide,{multiplayer:true,seed:config.seed,quarterLength:config.quarterLength,difficulty:'pro'});
  }
  const matchup=escapeHTML(home.city+' '+home.name+' vs. '+away.city+' '+away.name);
  renderOnlineLobby('<p><strong>'+matchup+'</strong></p><p class="online-room-status" role="status">'+
    (host?'Waiting for your friend…':'Waiting for kickoff…')+'</p>'+
    (host?'<div class="online-form"><label>Invite link<span class="online-link"><input readonly id="online-link" value="'+
      escapeHTML(room.inviteUrl)+'"><button class="primary-button" id="online-copy">Copy link</button></span></label></div>':''));
  if (host) $('online-copy').onclick=async()=>{
    try {
      await navigator.clipboard.writeText(room.inviteUrl);
      $('online-copy').textContent='Copied';
    } catch {
      $('online-link').select();
      toast('Select and copy the invite link.');
    }
  };
  session.connection.start();
}

function onlinePlayKey() {
  return [match.quarter,match.playCount,match.offense,match.down,match.yard,match.conversion].join('/');
}

function waitingForPlay() {
  if (!online || match.phase!=='call') return false;
  const picked=match.offense===match.userTeam?match.offenseId:match.defenseId;
  return Boolean(picked || online.pendingPlay===onlinePlayKey());
}

function applyMatchAction(type,args,team) {
  if (type==='play') return selectPlay(match,args[0],team);
  if (type==='audible') return setAudible(match,args[0],team);
  if (type==='hot-route') return setHotRoute(match,args[0],args[1],team);
  if (type==='flip') return flipPlay(match,team);
  if (type==='motion') return triggerMotion(match,team);
  if (type==='pass-pro') return adjustPassProtection(match,args[0],team);
  if (type==='def-adj') return adjustDefensePreSnap(match,args[0],team);
  if (type==='timeout') return useTimeout(match,team);
  return false;
}

function matchAction(type,...args) {
  if (!online || online.host) return applyMatchAction(type,args,match.userTeam);
  if (type==='play') online.pendingPlay=onlinePlayKey();
  online.connection.send({type,args,context:onlineInputContext(match)});
  return true;
}

function playFixture(franchise,fixture,extra={}) {
  const home=franchise.teams.find(team=>team.id===fixture.homeId);
  const away=franchise.teams.find(team=>team.id===fixture.awayId);
  officeMatch={franchise,fixture};
  startMatch(matchTeam(home),matchTeam(away),franchise.userTeamId===fixture.homeId?'home':'away',{playoff:franchise.phase==='playoffs',keyMoments:extra.keyMoments});
}

function playCareerFixture(fixture, myPlayer) {
  if (!fixture) return;
  const {home,away,userTeam,seed,playoff}=fixture;
  startMatch(home,away,userTeam,{seed,playoff,myPlayer});
}

function primeAudio() {
  if (!settings.sound) return;
  try {
    audio ??= new AudioContext();
    if (audio.state==='suspended') audio.resume().catch(()=>{});
  } catch {}
}

let noiseBuffer = null;
function getNoiseBuffer() {
  if (noiseBuffer || !audio) return noiseBuffer;
  const length = audio.sampleRate * 1.6;
  const buf = audio.createBuffer(1, length, audio.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.04 * white) / 1.04;
    data[i] = last * 2.8;
  }
  noiseBuffer = buf;
  return buf;
}

function playCrowdRoar(duration = 1.25, peak = 0.14) {
  if (!audio) return;
  const now = audio.currentTime;
  const src = audio.createBufferSource();
  src.buffer = getNoiseBuffer();
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(620, now);
  filter.frequency.exponentialRampToValueAtTime(1180, now + duration * 0.35);
  filter.frequency.exponentialRampToValueAtTime(520, now + duration);
  filter.Q.value = 0.85;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.18);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.destination);
  src.start(now);
  src.stop(now + duration + 0.05);
}

function sound(type) {
  if (!settings.sound || !audio || audio.state !== 'running') return;
  const now = audio.currentTime;
  const tone = (freq1, freq2, dur, wave = 'sine', peak = 0.07, delay = 0) => {
    const t = now + delay;
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq1, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t + dur);
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(0.02, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(g);
    g.connect(audio.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  };
  const noiseBurst = (freq, q, dur, peak, delay = 0) => {
    const t = now + delay;
    const src = audio.createBufferSource();
    src.buffer = getNoiseBuffer();
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;
    const g = audio.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(audio.destination);
    src.start(t);
    src.stop(t + dur + 0.03);
  };
  if (type === 'snap') {
    tone(145, 58, 0.09, 'triangle', 0.11);
    noiseBurst(900, 1.8, 0.07, 0.06);
  } else if (type === 'throw') {
    noiseBurst(1400, 2.2, 0.14, 0.055);
    tone(320, 520, 0.10, 'sine', 0.025);
  } else if (type === 'catch') {
    tone(180, 74, 0.08, 'triangle', 0.10);
    noiseBurst(1200, 1.5, 0.06, 0.05);
  } else if (type === 'move') {
    noiseBurst(1600, 2.5, 0.11, 0.045);
    tone(240, 410, 0.09, 'sine', 0.03);
  } else if (type === 'bighit' || type === 'tackle') {
    const heavy = type === 'bighit';
    tone(heavy ? 128 : 108, heavy ? 28 : 36, heavy ? 0.24 : 0.17, 'triangle', heavy ? 0.24 : 0.15);
    noiseBurst(heavy ? 760 : 880, 1.1, heavy ? 0.19 : 0.13, heavy ? 0.16 : 0.09);
    if (heavy) playCrowdRoar(0.75, 0.08);
  } else if (type === 'whistle') {
    const osc = audio.createOscillator();
    const lfo = audio.createOscillator();
    const lfoGain = audio.createGain();
    const g = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2820, now);
    lfo.frequency.setValueAtTime(36, now);
    lfoGain.gain.setValueAtTime(115, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.048, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(audio.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.26);
    lfo.stop(now + 0.26);
  } else if (type === 'firstdown') {
    tone(440, 440, 0.16, 'sawtooth', 0.032, 0);
    tone(554, 554, 0.22, 'sawtooth', 0.035, 0.08);
    playCrowdRoar(0.85, 0.07);
  } else if (type === 'turnover') {
    tone(311, 233, 0.34, 'sawtooth', 0.045, 0);
    tone(233, 175, 0.42, 'triangle', 0.055, 0.12);
    playCrowdRoar(1.15, 0.12);
  } else if (type === 'score') {
    tone(392, 392, 0.22, 'sawtooth', 0.04, 0);
    tone(494, 494, 0.24, 'sawtooth', 0.04, 0.08);
    tone(587, 587, 0.44, 'sawtooth', 0.048, 0.16);
    tone(784, 784, 0.50, 'triangle', 0.045, 0.16);
    playCrowdRoar(1.55, 0.16);
  } else if (type === 'kick') {
    tone(118, 42, 0.19, 'triangle', 0.18);
    noiseBurst(420, 1.4, 0.12, 0.08);
  } else if (type === 'pump') {
    noiseBurst(1100, 2.0, 0.09, 0.035);
  }
}

let ambientCrowd = null;
function syncAmbientCrowd(active, intensity = 0.25) {
  if (!settings.sound || !audio || audio.state !== 'running' || !active) {
    if (ambientCrowd?.gain) {
      try { ambientCrowd.gain.gain.setTargetAtTime(0.0001, audio.currentTime, 0.25); } catch {}
    }
    return;
  }
  if (!ambientCrowd) {
    try {
      const src = audio.createBufferSource();
      src.buffer = getNoiseBuffer();
      src.loop = true;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 540;
      filter.Q.value = 0.7;
      const gain = audio.createGain();
      gain.gain.value = 0.0001;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(audio.destination);
      src.start();
      ambientCrowd = { src, filter, gain };
    } catch { return; }
  }
  const targetGain = 0.012 + Math.min(1, Math.max(0, intensity)) * 0.022;
  ambientCrowd.gain.gain.setTargetAtTime(targetGain, audio.currentTime, 0.35);
  ambientCrowd.filter.frequency.setTargetAtTime(480 + intensity * 260, audio.currentTime, 0.35);
}

let commentaryText = '';
function setCommentary(text) {
  const el = $('commentary-bar');
  if (!el || text === commentaryText) return;
  commentaryText = text;
  el.textContent = text;
  el.hidden = !text;
}

function buildCommentary(m, msg) {
  const off = m.teams[m.offense]?.name || 'Offense';
  const def = m.teams[other(m.offense)]?.name || 'Defense';
  if (/pick six/i.test(msg)) return `Unbelievable! ${def} jumps the route and takes it all the way to the house!`;
  if (/touchdown/i.test(msg)) return `TOUCHDOWN ${off.toUpperCase()}! The stadium erupts as they punch it into the end zone!`;
  if (/is good/i.test(msg)) return `${msg} — split right down the middle through the uprights!`;
  if (/safety/i.test(msg)) return `Swarmed in the end zone! ${def} comes up with a huge two-point safety!`;
  if (/interception/i.test(msg)) return `Picked off by ${def}! A massive momentum-swinging takeaway!`;
  if (/fumble/i.test(msg)) return `Ball is out! ${def} jars it loose and recovers the fumble!`;
  if (/sacked/i.test(msg)) return `Nowhere to go! ${def} collapses the pocket and drops the quarterback!`;
  if (m.play.result?.bigHit) return `What a bone-rattling hit! The ${def} defender laid the boom on that tackle!`;
  if (/first down/i.test(msg)) return `${off} moves the chains! ${m.yard >= 80 ? 'Now knocking on the red-zone door.' : 'Fresh set of downs.'}`;
  if (/turnover on downs/i.test(msg)) return `Stopped cold on fourth down! ${def} gets the ball back!`;
  if (m.phase === 'presnap' && m.yard >= 80) return `${off} in the Red Zone at the ${100 - Math.round(m.yard)}-yard line — crowd getting loud!`;
  if (m.phase === 'presnap' && m.down === 3) return `Big third down for ${off} — ${Math.max(1, Math.ceil(m.firstDown - m.yard))} yards to move the chains.`;
  return msg ? `${off}: ${msg}` : '';
}

let bannerTimer = null;
let lastLiveEventStamp = -1;
function showBroadcastBanner(title, subtitle = '', accent = '') {
  const el = $('broadcast-banner');
  if (!el) return;
  el.innerHTML = '<strong>' + escapeHTML(title) + '</strong>' + (subtitle ? '<span>' + escapeHTML(subtitle) + '</span>' : '');
  el.style.setProperty('--banner-accent', accent || 'var(--accent)');
  el.hidden = false;
  el.classList.remove('is-active');
  void el.offsetWidth;
  el.classList.add('is-active');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.classList.remove('is-active'); el.hidden = true; }, 1900);
}

function startMatch(home,away,userTeam,extra={}) {
  setView('game');
  syncInputMethod();
  currentCamera=extra.myPlayer?.control==='player'?'player':settings.camera;
  $('venue-label').textContent=getStadium(home).name;
  match=createMatch({home,away,userTeam,quarterLength:settings.quarterLength,difficulty:settings.difficulty,weather:settings.weather,...extra});
  paused=false;
  replay=null;
  replayFrames=[];
  lastPlay=null;
  lastEventKey='';
  shownPhase='';
  playPanelKey='';
  contextHTML='';
  status='';
  finalized=false;
  playFilters=newPlayFilters();
  presnapMenu='';
  hotReceiver=0;
  audiblePage=0;
  pendingInput={};
  controls.clear();
  $('match-final').hidden=true;
  $('field-warning').hidden=true;
  for (const team of ['home','away']) {
    $(team+'-score').querySelector('strong').textContent=match.teams[team].abbr;
    $(team+'-score').style.setProperty('--team-color',match.teams[team].primary);
  }
  try {
    renderer ??= createRenderer(field);
  } catch (error) {
    $('field-warning').textContent='3D rendering is unavailable in this browser. Enable WebGL or try a different browser.';
    $('field-warning').hidden=false;
    console.error(error);
  }
  primeAudio();
  updateHUD();
}

function cycleCamera() {
  if (!match) return;
  const values=match.myPlayer?Object.keys(cameraNames):teamCameras.map(([key])=>key);
  currentCamera=values[(values.indexOf(currentCamera)+1)%values.length];
  toast(cameraNames[currentCamera]);
}

async function leaveMatch() {
  if (!match) return;
  const wasPaused=paused;
  paused=true;
  const leaveMessage=online?'Leave and end this online game?':'Leave this match? The current game will restart from kickoff.';
  if (match.phase==='final' || match.practice || await confirmDialog(leaveMessage)) {
    if (online) leaveOnline();
    else if (match.myPlayer) showMyPlayer();
    else if (officeMatch) showOffice('continue',officeMatch.franchise);
    else showHome();
  } else paused=wasPaused;
}

async function pauseMatch() {
  if (!match || $('app-dialog').open || match.phase==='final') return;
  paused=true;
  controls.clear();
  pendingInput={};
  const careerControl=match.myPlayer ? '<button class="outline-button" value="control">Switch to ' +
    (match.myPlayer.control==='player'?'Full Team':'Player Lock')+'</button>' : '';
  const result=openDialog(`<form method="dialog"><h2>Paused</h2>
    ${match.multiplayer?'':difficultySelect(match.difficulty,{describe:true})+'<small class="pause-difficulty-note">Changes apply when the next play is set up and carry over to future games.</small>'}
    ${playerLabelSelect()}${onFieldLineup(match)}<details class="match-controls-help"><summary>Controls</summary><dl><dt>Touch</dt><dd>Drag the stick to move. Hold Sprint. Tap a receiver, or swipe up for a lob and down for a bullet.</dd><dt>Keyboard</dt><dd>WASD or arrows to move, Shift to sprint, Space for the primary action. Keys 1–5 choose a play or receiver. Q bullet, T touch, E lob.</dd><dt>Ball carrier</dt><dd>J juke, X spin, C truck, B stiff arm, V dive, Z QB slide.</dd><dt>Defense</dt><dd>Space tackle, F switch, R pick, G shed a block. F also switches to the receiver after a pass. Space or R attempts a catch.</dd>${match.myPlayer?'<dt>Player Lock</dt><dd>Space requests a pass or engages a block when playing off the ball on offense. The CPU handles special teams.</dd>':''}<dt>Kicking</dt><dd>A / D or the arrow keys aim, 0 centers aim, and K or Space sets power and accuracy.</dd></dl></details><div class="dialog-actions"><button class="outline-button" value="exit">Leave</button>${careerControl}<button class="outline-button" value="timeout" ${match.phase==='live' || !match.clockRunning?'disabled':''}>Timeout</button><button class="outline-button" value="replay" ${lastPlay?.length>1?'':'disabled'}>Last play</button><button class="primary-button" value="resume">Resume</button></div></form>`);
  const form=$('app-dialog').querySelector('form');
  const decision=await result;
  if (decision && decision!=='exit') {
    const nextLabels=form.elements.playerLabels.value;
    const nextDifficulty=form.elements.difficulty?.value;
    const changedLabels=settings.playerLabels!==nextLabels;
    settings.playerLabels=nextLabels;
    if (nextDifficulty && nextDifficulty!==match.difficulty && setMatchDifficulty(match,nextDifficulty)) {
      saveDifficulty(nextDifficulty);
      toast(difficultyProfile(nextDifficulty).label+' · next play setup');
    } else if (changedLabels) persistSettings();
  }
  if (decision==='exit') {
    paused=false;
    return leaveMatch();
  }
  if (decision==='control') {
    const next=match.myPlayer.control==='player'?'team':'player';
    if (setMyPlayerControl(match,next)) {
      currentCamera=next==='player'?'player':settings.camera;
      myPlayerHub.setControl(next);
      presnapMenu='';
      clearInput();
      toast(next==='player'?'Player Lock':'Full Team control');
    }
  }
  if (decision==='timeout' && !matchAction('timeout')) toast('Timeout unavailable.');
  if (decision==='replay' && lastPlay?.length>1) startReplay();
  paused=false;
}

const routeColors = ['#adf56b','#76dfff','#ffcf79','#dcb3ff','#ff937c'];
const specialPlays = {
  punt: {id:'punt',type:'Special',name:'Punt',formation:'Special teams',note:'Pin the return team deep.'},
  'field-goal': {id:'field-goal',type:'Special',name:'Field Goal',formation:'Special teams',note:'Kick for three points.'},
  'extra-point': {id:'extra-point',type:'Special',name:'Extra Point',formation:'Special teams',note:'Kick from the 15-yard line.'},
};
const playSituationLabels = {
  conversion:'Two-point try', goal:'Near the goal line', short:'Short yardage', long:'Long yardage',
  late:'Late-game passing', backedUp:'Backed up', third:'Third or fourth down', early:'Early down',
};
const coverageSpots = {will:[-7.7,4.6],mike:[-.25,4.65],sam:[7.7,4.6],lcb:[-19.7,4.7],rcb:[19.7,4.7],fs:[-9.7,12.7],ss:[9.7,11.8]};

function diagram(play, lineToGain) {
  const x = width => 52 + width * 1.8;
  const z = depth => 58 - Math.max(-8, Math.min(44,depth)) * 1.19;
  const line = (points,color,weight=2.2,dash='') => '<polyline points="'+points.map(([a,b])=>x(a)+','+z(b)).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="'+weight+'" stroke-linecap="round" stroke-linejoin="round"'+dash+'/>';
  const dot = (a,b,color,r=2.1) => '<circle cx="'+x(a)+'" cy="'+z(b)+'" r="'+r+'" fill="'+color+'"/>';
  let drawing = '';
  if (play.routes || play.run) {
    const alignment = offensiveAlignments[play.formation];
    const spots = receiverSlots.map((slot,index)=>alignment[slot]??defaultReceiverSpots[index]);
    const routeSet = play.run ? [play.run] : play.routes;
    routeSet.forEach((route,index)=>{
      const color=routeColors[play.run?4:index];
      drawing += line([spots[play.run?4:index],...route],color,play.run?3:2.2);
      drawing += dot(...route.at(-1),color,1.6);
    });
    drawing += spots.map(([a,b],index)=>dot(a,b,routeColors[index])).join('');
    drawing += [-3.5,-1.75,0,1.75,3.5].map(a=>dot(a,-.35,'#aebdd2',1.65)).join('');
    const qb = alignment.qb ?? [0,-3.6];
    drawing += dot(...qb,'#f1eddd',2);
    if (play.fake || play.rollout) {
      const fake=play.fake?[[play.fake*2,-4]]:[];
      drawing += line([qb,...fake,[(play.rollout??0)*8,-6]],'#f1eddd',1.5,' stroke-dasharray="2 2"');
    }
  } else if (play.zones) {
    for (const [slot,[a,b]] of Object.entries(play.zones)) {
      drawing += '<ellipse cx="'+x(a)+'" cy="'+z(b)+'" rx="'+(b>=15?11:7)+'" ry="'+(b>=15?6:4)+'" fill="#55c6ff30" stroke="#72d2f8" stroke-width=".9"/>';
      drawing += line([coverageSpots[slot],[a,b]],'#72d2f877',1,' stroke-dasharray="2 2"');
    }
    if (play.man) for (const [slot,index] of Object.entries({lcb:0,will:1,sam:2,rcb:3,mike:4})) {
      if (!play.rush?.includes(slot)) drawing += line([coverageSpots[slot],defaultReceiverSpots[index]],'#d5b5ff',1.6,' stroke-dasharray="3 2"');
    }
    for (const slot of play.rush??[]) {
      const [a,b]=coverageSpots[slot];
      drawing += line([[a,b],[a*.62,3],[a*.47,-3]],'#ff987c',2.5);
    }
    drawing += Object.values(coverageSpots).map(([a,b])=>dot(a,b,'#d6eafa',1.4)).join('');
  } else {
    drawing = '<path d="M26 66Q50 13 80 19M72 22L80 19L76 27" stroke="#adf56b" stroke-width="2.6" fill="none"/>';
  }
  const sticks = lineToGain > 0 && lineToGain <= 30 ? '<path d="M0 '+z(lineToGain)+'H104" stroke="#f4c56a" stroke-opacity=".55" stroke-width="1" stroke-dasharray="2 3"/>' : '';
  return '<svg aria-hidden="true" viewBox="0 0 104 72"><path d="M0 19H104M0 32H104M0 45H104M34 9V66M70 9V66" stroke="#7894a23b" stroke-width=".7"/><path d="M0 58H104" stroke="#8ed9f57a" stroke-width="1.2" stroke-dasharray="3 2"/>'+sticks+drawing+'</svg>';
}

const cardsPerPage = 5;

function playCards(plays, lineToGain, action) {
  return '<div class="play-list">'+(plays.length?plays.map((play,index)=>{
    const key=index+1;
    return `<button class="play-card" data-${action}="${play.id}" aria-keyshortcuts="${key}" title="${escapeHTML(play.note)}">
      ${diagram(play,lineToGain)}
      <span class="play-card-copy"><strong>${play.name}</strong><small>${play.type} · ${play.formation}</small><span class="play-card-note">${play.note}</span></span>
      <kbd aria-hidden="true">${key}</kbd>
    </button>`;
  }).join(''):'<p class="play-empty">No alternate plays in this formation.</p>')+'</div>';
}

function pagination(total, page, action) {
  if (total<=cardsPerPage) return '';
  return `<div class="play-pagination">
    <button data-${action}="-1" aria-label="Previous plays" ${page===0?'disabled':''}>‹</button>
    <span aria-live="polite">${page*cardsPerPage+1}–${Math.min((page+1)*cardsPerPage,total)} of ${total}</span>
    <button data-${action}="1" aria-label="Next plays" ${(page+1)*cardsPerPage>=total?'disabled':''}>›</button>
  </div>`;
}

function renderPresnapPanel(panel, lineToGain, play) {
  const back='<button type="button" class="mini-button" data-close-adjustment>Done</button>';
  if (presnapMenu==='audible') {
    const plays=offensivePlaybook.get(play.formation).filter(candidate=>candidate.id!==play.id);
    const page=plays.slice(audiblePage*cardsPerPage,(audiblePage+1)*cardsPerPage);
    panel.innerHTML=`<div class="play-panel-head"><div class="play-panel-heading"><h2>Audible</h2><span>${play.formation} · ${play.name}</span></div>${back}</div>
      ${playCards(page,lineToGain,'audible')}
      ${pagination(plays.length,audiblePage,'audible-page')}`;
    return;
  }
  const receivers=match.play.receivers;
  const selected=match.hotRoutes?.[hotReceiver] || 'default';
  const adjustments=HOT_ROUTES.map(route=>`<button type="button" data-route="${route.id}" aria-pressed="${route.id===selected}">${escapeHTML(route.name)}</button>`).join('');
  panel.innerHTML=`<div class="play-panel-head"><div class="play-panel-heading"><h2>Hot routes</h2><span>${play.name}</span></div>${back}</div>
    <div class="hot-route-menu">
      <div class="play-panel-tabs hot-receivers" aria-label="Eligible receivers">${receivers.map((receiver,index)=>{
        const assignment=HOT_ROUTES.find(route=>route.id===match.hotRoutes?.[index])?.name;
        const name=escapeHTML(receiver.name || receiver.role);
        return `<button type="button" data-receiver="${index}" style="--receiver:${routeColors[index]}" aria-pressed="${index===hotReceiver}" aria-label="Receiver ${index+1}, ${name}"><b>${index+1}</b> ${name}${assignment?` <small>· ${escapeHTML(assignment)}</small>`:''}</button>`;
      }).join('')}</div>
      <div class="play-panel-tabs hot-options" aria-label="Route for receiver ${hotReceiver+1}">${adjustments}</div>
    </div>`;
}

function currentPlayFilters() {
  return playFilters[match.offense===match.userTeam?'offense':'defense'];
}

function renderPlayPanel(force=false) {
  const panel=$('play-panel');
  const isOffense=match.offense===match.userTeam;
  const adjusting=match.phase==='presnap'&&isOffense&&presnapMenu&&!paused&&!replay;
  panel.hidden=(match.phase!=='call'||(match.play.playerLock&&!match.play.avatarId))&&!adjusting;
  if (panel.hidden) return;
  if (waitingForPlay()) {
    if (playPanelKey!=='online-wait') {
      playPanelKey='online-wait';
      panel.innerHTML='<p class="play-empty" role="status">Play called. Waiting for your opponent.</p>';
    }
    return;
  }
  const lineToGain=match.firstDown-match.yard;
  if (adjusting) {
    const play=offenseById[match.offenseId];
    const key=[presnapMenu,play.id,hotReceiver,audiblePage,...Object.values(match.hotRoutes||{}),...Object.keys(match.hotRoutes||{})].join('/');
    if (!force && key===playPanelKey) return;
    playPanelKey=key;
    renderPresnapPanel(panel,lineToGain,play);
    return;
  }

  const special=match.conversion&&isOffense?[specialPlays['extra-point']]:match.down===4&&isOffense?[
    specialPlays.punt,...(match.yard>=50?[specialPlays['field-goal']]:[]),
  ]:[];
  const book=isOffense?offensivePlaybook:defensivePlaybook;
  const categories=isOffense?['Suggested','Run','Pass','Play Action']:['Suggested','Zone','Man','Pressure'];
  if (special.length) categories.push('Special teams');
  const filter=currentPlayFilters();
  if (!categories.includes(filter.type)) filter.type='Suggested';
  const inFormation=book.get(filter.formation);
  const situation=playSituation(match);
  const allPlays=isOffense?OFFENSE:DEFENSE;
  const choices=inFormation || (filter.type==='Special teams'?special:filter.type==='Suggested'
    ? [...special,...suggestedPlays(match,isOffense)] : allPlays.filter(play=>play.type===filter.type));
  filter.page=Math.max(0,Math.min(filter.page,Math.ceil(choices.length/cardsPerPage)-1));
  const key=[match.offense,match.down,match.yard,lineToGain,match.playCount,situation,filter.type,filter.formation,filter.page].join('/');
  if (!force && key===playPanelKey) return;
  playPanelKey=key;

  const page=choices.slice(filter.page*cardsPerPage,(filter.page+1)*cardsPerPage);
  const title=match.conversion?'Conversion':isOffense?'Offensive playbook':'Defensive playbook';
  const meta=!inFormation&&filter.type==='Suggested'?playSituationLabels[situation]:choices.length+' '+(choices.length===1?'play':'plays');
  const types=categories.map(type=>`<button type="button" data-play-type="${type}" aria-pressed="${!inFormation&&type===filter.type}">${type}</button>`).join('');
  const formations=[...book.keys()].map(formation=>`<option value="${formation}"${formation===filter.formation?' selected':''}>${formation}</option>`).join('');
  panel.innerHTML=`<div class="play-panel-head"><div class="play-panel-heading"><h2>${title}</h2><span>${meta}</span></div></div>
    <div class="play-browse">
      <div class="play-panel-tabs" role="group" aria-label="Play types">${types}</div>
      <select aria-label="Filter by formation" data-play-formation class="play-formation${inFormation?' is-selected':''}">
        <option value="">By formation</option>${formations}
      </select>
    </div>
    ${playCards(page,lineToGain,'play')}
    ${pagination(choices.length,filter.page,'page')}`;
}

function togglePresnapMenu(menu) {
  if (!match || match.phase!=='presnap' || match.userTeam!==match.offense || paused || replay) return;
  if (menu==='hot' && !offenseById[match.offenseId]?.routes) return;
  const prior=presnapMenu;
  presnapMenu=prior===menu?'':menu;
  if (presnapMenu==='audible') audiblePage=0;
  clearInput();
  updateHUD();
  if (presnapMenu) $('play-panel').querySelector('[data-receiver="'+hotReceiver+'"],.play-card,[data-close-adjustment]')?.focus({preventScroll:true});
  else (prior==='hot'?hotRoutesButton:$('play-audible')).focus({preventScroll:true});
}

function clockText(clock) {
  const seconds=Math.ceil(clock);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}

function syncInputMethod() {
  $('game').dataset.input=settings.touchLayout==='auto' ? controls.getInputMethod() : 'touch';
}

function selectPlayShortcut(index) {
  if (activeView!=='game' || paused || replay || $('app-dialog').open || !match) return false;
  const inMenu=match.phase==='presnap'&&presnapMenu;
  if (match.phase!=='call' && !inMenu) return false;
  const selector=inMenu==='hot'?'[data-receiver]':'.play-card';
  const play=$('play-panel').querySelectorAll(selector)[index];
  if (!play) return false;
  play.click();
  return true;
}

const keyboardGuide={
  snap:[['Space','Snap'],['O','Motion'],['L','Pass Pro'],['M','Flip'],['Backspace','Audible'],['H','Hot routes']],
  'defense-ready':[['WASD','Move'],['F','Switch'],['Space','Ready']],
  pass:[['1–5','Pass'],['Q / T / E','Bullet / Touch / Lob'],['U','Pump fake'],['Shift','Sprint']],
  catch:[['Space / R','Aggro'],['Z / C','Possess'],['X','RAC'],['F','Switch']],
  run:[['WASD','Move'],['Shift','Sprint'],['J / X','Juke / Spin'],['C / B','Truck / Stiff arm'],['V','Dive']],
  defense:[['WASD','Move'],['Shift','Sprint'],['Space','Tackle'],['C','Hit Stick'],['F','Switch'],['R / G','Pick / Shed']],
  continue:[['Space','Continue']],
  kick:[['A / D','Aim'],['0','Center'],['Space / K','Set power']],
  developing:[['WASD','Move'],['Shift','Sprint']],
  route:[['WASD','Run route'],['Shift','Sprint'],['Space','Call for pass']],
  block:[['WASD','Move'],['Space','Block']],
  call:[['1–5','Call a play']],
};
const gamepadGuide={
  snap:[['A','Snap']], 'defense-ready':[['X','Switch'],['A','Ready']],
  pass:[['D-pad ← / →','Select receiver'],['A','Touch'],['LT / RT','Bullet / Lob']],
  catch:[['A / Y','Catch'],['X','Switch']], run:[['RB','Sprint'],['B','Spin'],['LB + B','Juke'],['Y','Truck'],['↓','Dive']],
  defense:[['A','Primary action'],['X','Switch'],['Y','Pick'],['LB','Shed'],['RB','Sprint']],
  continue:[['A','Continue']], kick:[['Left stick','Aim'],['A','Set power']],
  route:[['Left stick','Run route'],['A','Call for pass']],
  block:[['A','Block']],
  call:[['D-pad ← / →','Select play'],['A','Call play']],
};
const touchGuide={
  pass:'Tap a receiver to pass. Swipe ↑ lob or ↓ bullet.',
  'defense-ready':'Move or switch defenders. Tap Ready to start the play.',
  developing:'Move the quarterback while the play develops.',
};
let guideSignature='';
function updateControlGuide(mode, canSlide, kickStage, locked) {
  const method=$('game').dataset.input;
  const key=[method,mode,canSlide,kickStage,Boolean(replay),paused,locked,Boolean(online)].join('/');
  if (key===guideSignature) return;
  guideSignature=key;
  const hint=$('game-hint');
  const layout=method==='gamepad' ? gamepadGuide : keyboardGuide;
  const defenseWaiting=Boolean(online)&&mode==='defense-ready';
  const entries=mode==='kick' && kickStage==='accuracy' ? [[method==='gamepad'?'A':'Space / K','Kick']] :
    [...(layout[mode]||[]).filter(([,label])=>(!locked||label!=='Switch')&&(!defenseWaiting||label!=='Ready')),...(mode==='run'&&canSlide&&method==='keyboard'?[['Z','Slide']]:[])];
  hint.innerHTML=paused ? '' : replay ? 'Esc exits replay' : method==='touch' ? (defenseWaiting?'Line up before your opponent snaps.':locked&&mode==='defense-ready'?'Move into position. Tap Ready to start the play.':touchGuide[mode] || '') :
    entries.map(([key,label])=>'<span><kbd>'+key+'</kbd>'+label+'</span>').join('');
  hint.hidden=!hint.innerHTML;
}

function updateHUD(projectedPlay) {
  if (!match) return;
  const m=match;
  for (const team of ['home','away']) {
    const elem=$(team+'-score');
    const score=String(m.score[team]);
    if (elem.querySelector('span').textContent!==score) elem.querySelector('span').textContent=score;
    elem.classList.toggle('has-ball',m.offense===team);
    elem.title=m.timeouts[team]+' timeouts remaining';
    const pips = elem.querySelectorAll('.to-pips b');
    pips.forEach((pip, idx) => pip.classList.toggle('spent', idx >= (m.timeouts[team] ?? 3)));
  }
  $('game').dataset.online=String(Boolean(online));
  $('game-clock').textContent=clockText(m.clock);
  $('game-quarter').textContent=m.practice?'Practice':m.quarter<=4?'Q'+m.quarter:'OT'+(m.quarter>5?' '+(m.quarter-4):'');
  const inKick=m.phase==='kick';
  const isOffense=m.offense===m.userTeam;
  const liveOffense=(m.play.possession||m.offense)===m.userTeam;
  const controlled=m.play.players.find(p=>p.id===m.play.controlledId);
  const isCarrier=m.play.ball.carrierId===controlled?.id && (controlled?.role!=='QB'||m.play.scrambled);
  const userQB=controlled?.role==='QB';
  const passReady=m.phase==='live' && !m.returning && !m.play.scrambled && !m.play.passWindup && !m.play.passThrown && !playActionInProgress(m.play) && isOffense && userQB && m.play.ball.carrierId===m.play.controlledId && Boolean(offenseById[m.offenseId]?.routes);
  const locked=m.play.playerLock;
  const onSideline=isMyPlayerOnSideline(m);
  const kickUser=inKick&&m.kick.team===m.userTeam&&!isCpuKick(m)&&['power','accuracy'].includes(m.kick.stage);
  const passInFlight=m.play.ball.flight?.kind==='pass';
  const offBall=locked&&m.phase==='live'&&isOffense&&liveOffense&&!m.returning&&!isCarrier&&!userQB;
  const mode=onSideline?'':offBall&&!passInFlight?(m.play.isRun?'block':!m.play.passThrown?'route':'developing'):
    controlMode({phase:m.phase,liveOffense,isOffense,isCarrier,passReady,passInFlight});
  const defenseAction=passInFlight?'intercept':controlled?.contact>.12?'shed':'tackle';
  const position=m.yard<=50?'OWN '+Math.round(m.yard):'OPP '+Math.round(100-m.yard);
  const distance=Math.max(1,Math.ceil(m.firstDown-m.yard));
  const possession=escapeHTML(m.teams[m.offense].abbr);
  const plays=['1st','2nd','3rd','4th'];
  const context=m.returning?'<span>'+possession+' RETURN</span>':m.conversion?'<span>CONVERSION</span><span>'+possession+' OPP 2</span>':inKick?'<span>'+m.kick.kind.replace('-',' ').toUpperCase()+'</span>':'<span>'+plays[m.down-1]+' &amp; '+(m.firstDown===100?'Goal':distance)+'</span><span>'+possession+' '+position+'</span><span class="play-time '+(m.playClock<6?'low':'')+'">:'+String(Math.ceil(m.playClock)).padStart(2,'0')+'</span>';
  if (contextHTML!==context) {$('game-context').innerHTML=context;contextHTML=context;}
  const careerBadge=$('career-on-field');
  careerBadge.hidden=!m.myPlayer;
  if (m.myPlayer) {
    const detail=locked ? (onSideline?'Sideline · Simulating':'Player Lock') : 'Full Team';
    const badge='#'+m.myPlayer.number+' '+m.myPlayer.name+' · '+detail;
    if (careerBadge.textContent!==badge) careerBadge.textContent=badge;
  }
  const onlineBadge=$('online-status');
  onlineBadge.hidden=!online;
  if (online) {
    const text=online.status==='closed'?'Opponent left the game':online.status!=='connected'?'Reconnecting…':
      m.paused?'Host paused the game':'Online · '+m.teams[m.userTeam].abbr;
    if (onlineBadge.textContent!==text) onlineBadge.textContent=text;
    onlineBadge.title=online.connection.direct()?'Direct connection':'Room relay';
  }
  let banner=replay?'Instant replay':m.phase==='dead'?m.message:'';
  if (!replay && onSideline) {
    const unit=inKick||m.returning||m.play.specialTeams?'special teams':m.play.offense===m.userTeam?'offense':'defense';
    banner='Simulating '+unit;
  } else if (!replay) {
    if (inKick && !kickUser && ['power','accuracy'].includes(m.kick.stage)) banner=m.kick.kind==='kickoff'?'Receiving kickoff':m.kick.kind==='punt'?'Receiving punt':'Defending the kick';
    if (m.phase==='live' && m.play.lastEvent && m.play.elapsed-(m.play.lastEventTime??0)<.8 && m.play.lastEvent!=='Ball snapped') banner=m.play.lastEvent;
    if (m.phase==='presnap' && m.play.defensePlan && !presnapMenu) banner=m.play.defensePlan.label;
    if (passReady && m.phase==='live' && m.play.qbPressure>0.6) banner='Pocket collapsing';
    if (online&&!online.host && online.snapPending===onlineInputContext(m) && m.phase==='presnap') banner='Snapping…';
  }
  if (banner!==status) {
    $('game-status').textContent=banner;
    $('game-status').hidden=!banner;
    status=banner;
  }
  const pressureEl = $('pressure-vignette');
  if (pressureEl) {
    const pLevel = !replay && passReady && m.phase === 'live' ? Math.max(0, (m.play.qbPressure || 0) - 0.35) / 0.65 : 0;
    pressureEl.style.opacity = pLevel > 0.02 ? String((pLevel * 0.78).toFixed(2)) : '0';
  }
  if (!replay && !onSideline && m.phase === 'live' && m.play.lastEvent && m.play.lastEventTime !== lastLiveEventStamp) {
    lastLiveEventStamp = m.play.lastEventTime;
    const ev = m.play.lastEvent;
    if (/pump fake/i.test(ev)) sound('pump');
    else if (/pass$/i.test(ev)) sound('throw');
    else if (/catch/i.test(ev)) sound('catch');
    else if (/juke|spin|truck|stiff|dive|slide|ankle|broken/i.test(ev)) sound('move');
    else if (/big hit/i.test(ev)) {
      sound('bighit');
      showBroadcastBanner('BIG HIT!', '', m.teams[m.offense === 'home' ? 'away' : 'home'].primary);
    } else if (/intercepted/i.test(ev)) {
      sound('turnover');
      showBroadcastBanner('INTERCEPTED!', '', m.teams[m.offense === 'home' ? 'away' : 'home'].primary);
    } else if (/ankle breaker|spin cycle|trucked|spectacular catch/i.test(ev)) {
      showBroadcastBanner(ev.toUpperCase(), '', m.teams[m.offense].primary);
    }
  }
  if (shownPhase!==m.phase) {
    shownPhase=m.phase;
    if (m.phase!=='presnap') presnapMenu='';
    if (m.phase==='presnap') { controls.clear(); lastLiveEventStamp = -1; }
    if (m.phase==='live'&&!m.returning&&!onSideline) sound('snap');
    if (m.phase==='dead'&&!onSideline) {
      const key=(m.log?.length||0)+'-'+m.playCount+'-'+m.message;
      if (lastEventKey!==key) {
        const msg = m.message || '';
        const teamColor = m.teams[m.offense]?.primary || 'var(--accent)';
        if (/touchdown|pick six/i.test(msg)) {
          sound('score');
          showBroadcastBanner(/pick six/i.test(msg) ? 'PICK SIX!' : 'TOUCHDOWN!', msg, teamColor);
        } else if (/is good/i.test(msg)) {
          sound('score');
          showBroadcastBanner('IT IS GOOD!', msg, teamColor);
        } else if (/safety/i.test(msg)) {
          sound('score');
          showBroadcastBanner('SAFETY!', msg, teamColor);
        } else if (/interception|fumble/i.test(msg)) {
          sound('turnover');
          showBroadcastBanner(/fumble/i.test(msg) ? 'FUMBLE!' : 'TURNOVER!', msg, teamColor);
        } else if (/sacked/i.test(msg)) {
          sound('bighit');
          sound('whistle');
          showBroadcastBanner('SACK!', msg, m.teams[m.offense === 'home' ? 'away' : 'home']?.primary);
        } else if (m.play.result?.bigHit) {
          sound('bighit');
          sound('whistle');
          showBroadcastBanner('BIG HIT!', msg, m.teams[m.offense === 'home' ? 'away' : 'home']?.primary);
        } else if (/first down/i.test(msg)) {
          sound('firstdown');
          showBroadcastBanner('FIRST DOWN', msg, teamColor);
        } else {
          sound(/incomplete|out of bounds/i.test(msg) ? 'whistle' : 'tackle');
        }
        setCommentary(buildCommentary(m, msg));
        lastEventKey=key;
      }
    }
  }
  renderPlayPanel();
  $('play-tools').hidden=m.phase!=='presnap'||!isOffense||paused||!!replay;
  $('defense-tools').hidden=m.phase!=='presnap'||isOffense||paused||!!replay||onSideline;
  $('game-replay').hidden=!(lastPlay?.length>1) || !!replay || m.phase==='live';
  $('replay-bar').hidden=!replay;
  hotRoutesButton.hidden=!offenseById[m.offenseId]?.routes;
  hotRoutesButton.setAttribute('aria-expanded',String(presnapMenu==='hot'));
  $('play-audible').setAttribute('aria-expanded',String(presnapMenu==='audible'));
  const currentPro = m.play.passPro || 'standard';
  const proEntry = passProModes.find(([id]) => id === currentPro) || passProModes[0];
  $('play-passpro').textContent = proEntry[1];
  const defAdj = m.play.lastDefenseAdjustment || '';
  for (const btn of $('defense-tools').querySelectorAll('[data-def-adj]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.defAdj === defAdj));
  }
  // Drive & Momentum HUD
  const dm = $('drive-momentum');
  if (dm) {
    const showDm = !m.practice && m.phase !== 'final' && !inKick;
    dm.hidden = !showDm;
    if (showDm) {
      const dr = m.drive || { plays: 0, yards: 0 };
      const sumText = `${dr.plays}P · ${dr.yards >= 0 ? dr.yards : dr.yards} YDS`;
      if ($('drive-summary').textContent !== sumText) $('drive-summary').textContent = sumText;
      const mom = Math.max(-100, Math.min(100, m.momentum || 0));
      const fill = $('momentum-fill');
      const pct = Math.abs(mom) * 0.5;
      fill.style.left = mom >= 0 ? '50%' : (50 - pct) + '%';
      fill.style.width = pct + '%';
      fill.style.background = mom >= 0 ? (m.teams.home?.primary || 'var(--lime)') : (m.teams.away?.primary || '#ff6b57');
    }
  }
  if (m.phase === 'presnap' && (m.yard >= 80 || m.down === 3)) {
    const preLine = buildCommentary(m, '');
    if (preLine) setCommentary(preLine);
  }
  const crowdHeat = (Math.abs(m.momentum || 0) / 100) * 0.5 + (m.yard >= 80 ? 0.35 : 0) + (m.down >= 3 ? 0.15 : 0);
  syncAmbientCrowd(activeView === 'game' && !paused && m.phase !== 'final', crowdHeat);
  const receivers=m.play.receivers;
  const openReceivers=passReady ? receivers.map(p=>m.play.defenders.every(d=>Math.hypot(p.x-d.x,p.z-d.z)>2.45)) : [];
  const adjusting=m.phase==='presnap'&&!!presnapMenu;
  const selecting=adjusting||(m.phase==='call'&&!onSideline);
  const playSelection=$('play-panel').querySelectorAll(presnapMenu==='hot'?'[data-receiver]':'.play-card');
  controls.update({active:!paused&&!replay&&!adjusting&&(!online||online.status==='connected'&&!m.paused)&&(inKick?kickUser:!!mode),mode,defenseAction,locked,canSlide:userQB&&isCarrier,
    receivers:passReady?receivers.map((p,index)=>({name:p.name||p.role,color:routeColors[index]})):[],openReceivers,
    playCount:selecting?playSelection.length:0,
    kickStage:m.kick?.stage,touchLayout:settings.touchLayout,touchSprint:settings.touchSprint});
  if (selecting) for (const [index, card] of [...playSelection].entries()) {
    card.classList.toggle('is-selected',controls.getInputMethod()==='gamepad'&&index===controls.getSelectedTarget());
  }
  $('kick-meter').hidden=!kickUser;
  if (kickUser) {
    const accuracy=m.kick.stage==='accuracy';
    const meter=$('kick-meter');
    if (meter.dataset.stage!==m.kick.stage) {
      meter.dataset.stage=m.kick.stage;
      meter.innerHTML='<strong>'+ (accuracy?'Hit the center for accuracy':'Set kick power') +'</strong><div class="meter-track '+(accuracy?'accuracy':'')+'"><b></b></div><small></small>';
    }
    const meterValue=online&&!online.host&&!m.paused&&!paused
      ? guestKickValue(m.kick,performance.now()-(online.receivedAt||performance.now())):m.kick.value;
    meter.querySelector('b').style.left=(meterValue*100)+'%';
    meter.querySelector('small').textContent=accuracy?'Time the marker in the green zone':`Aim ${m.kick.aim<-.12?'left':m.kick.aim>.12?'right':'center'}`;
  } else $('kick-meter').dataset.stage='';

  updateControlGuide(adjusting||onSideline?'':kickUser||!inKick?(mode || m.phase):'',userQB&&isCarrier,m.kick?.stage,locked);
  const pickingReceiver=adjusting&&presnapMenu==='hot';
  const showTargets=!replay&&!paused&&(passReady||pickingReceiver)&&renderer?.project;
  const fieldWrap=$('field-wrap');
  renderPlayerLabels(projectedPlay,renderer,settings.playerLabels,fieldWrap.clientWidth,fieldWrap.clientHeight);
  const identity=$('controlled-player');
  const selected=projectedPlay?.players.find(player=>player.id===projectedPlay.controlledId);
  identity.hidden=!selected||settings.playerLabels==='off'||m.phase==='final';
  if (selected && !identity.hidden) {
    const text=playerIdentity(selected);
    const stam = Math.round(Math.max(0, Math.min(1, selected.stamina ?? 1)) * 100);
    const stamColor = stam > 45 ? 'var(--lime)' : stam > 20 ? '#ffcf56' : '#ff5544';
    const html = '<span class="cp-name">' + escapeHTML(text) + '</span><span class="cp-stamina"><i style="width:' + stam + '%;background:' + stamColor + '"></i></span>';
    if (identity.dataset.sig !== text + '/' + stam) {
      identity.dataset.sig = text + '/' + stam;
      identity.innerHTML = html;
    }
  }
  for (const p of receivers) {
    const element=labels[p.receiverIndex];
    if (!element) continue;
    const rendered=projectedPlay?.players.find(player=>player.id===p.id)||p;
    const point=showTargets&&renderer.project(rendered.x,(settings.playerLabels==='all'?3.65:2.8)+(rendered.y||0),rendered.z);
    const open=openReceivers[p.receiverIndex];
    element.style.setProperty('--route',routeColors[p.receiverIndex]);
    element.classList.toggle('open-target',open);
    element.classList.toggle('is-selected',pickingReceiver?hotReceiver===p.receiverIndex:
      controls.getInputMethod()==='gamepad'&&controls.getSelectedTarget()===p.receiverIndex);
    const label=pickingReceiver?'Adjust receiver '+(p.receiverIndex+1)+', '+(p.name||p.role):
      'Pass to receiver '+(p.receiverIndex+1)+', '+(p.name||p.role)+', '+(open?'open':'covered');
    if (element.getAttribute('aria-label')!==label) element.setAttribute('aria-label',label);
    element.hidden=!point?.visible;
    if (point?.visible) {
      element.style.left=Math.max(23,Math.min(fieldWrap.clientWidth-23,point.x))+'px';
      element.style.top=Math.max(48,Math.min(fieldWrap.clientHeight-6,point.y))+'px';
    }
  }
  if (!showTargets) for (const label of labels) label.hidden=true;
  if (m.phase==='final' && !finalized) finalizeMatch();
}

function finalizeMatch() {
  const m=match;
  let saveError='', careerResult;
  if (m.myPlayer) {
    try { careerResult=myPlayerHub.finish(m); }
    catch (error) { saveError=error.message; }
  }
  if (officeMatch) {
    try {
      recordGame(officeMatch.franchise,officeMatch.fixture.id,m.score.home,m.score.away,m.stats);
      saveFranchise(officeMatch.franchise);
    } catch (error) { saveError=error.message; }
  }
  finalized=true;
  const final=$('match-final');
  const winner=m.score.home===m.score.away?'Tie game':m.teams[m.score.home>m.score.away?'home':'away'].name+' win';
  final.innerHTML='<div class="final-card"><h2></h2><div class="final-score"><span></span><span></span></div><table class="final-stats"><thead><tr><th>Stat</th><th>'+escapeHTML(m.teams.away.abbr)+'</th><th>'+escapeHTML(m.teams.home.abbr)+'</th></tr></thead><tbody>'+[['Yards','yards'],['Plays','plays'],['Turnovers','turnovers']].map(([label,key])=>'<tr><th>'+label+'</th><td>'+m.teamStats.away[key]+'</td><td>'+m.teamStats.home[key]+'</td></tr>').join('')+'</tbody></table><button id="final-exit" class="primary-button">'+(m.myPlayer?'Continue MyPlayer':officeMatch?'Back to franchise':'Back to main menu')+'</button><p class="final-error" hidden></p></div>';
  final.querySelector('h2').textContent=winner;
  final.querySelector('.final-score span:first-child').textContent=m.teams.away.abbr+' '+m.score.away;
  final.querySelector('.final-score span:last-child').textContent=m.score.home+' '+m.teams.home.abbr;
  if (careerResult) {
    const section=document.createElement('section');
    const completed=careerResult.goals?.filter(goal=>goal.complete).length || 0;
    section.className='career-final';
    section.innerHTML='<h3>'+escapeHTML(m.myPlayer.name)+' · Grade '+escapeHTML(careerResult.grade)+
      ' · +'+careerResult.xp+' XP</h3>'+careerStatSummary(m.myPlayer.position,careerResult.stats)+
      '<p>'+completed+' of '+(careerResult.goals?.length||0)+' goals met</p>';
    final.querySelector('#final-exit').before(section);
  }
  if (saveError) {
    const warning=final.querySelector('.final-error');
    warning.hidden=false;
    warning.textContent=saveError;
  }
  $('final-exit').onclick=leaveMatch;
  final.hidden=false;
}

function capture(play) {
  return {...play,players:play.players.map(p=>({...p})),ball:{...play.ball}};
}

function playFrame(now) {
  requestAnimationFrame(playFrame);
  const dt=lastFrame?Math.min(online?.host ? .18 : .06,(now-lastFrame)/1000):0;
  if (lastFrame && online?.started && activeView==='game' && !online.reduceDetail) {
    online.slowFrames=Math.max(0,(online.slowFrames||0)+(now-lastFrame>35?1:-1));
    if (online.slowFrames>=16) online.reduceDetail=true;
  }
  lastFrame=now;
  if (activeView!=='game'||!match||!match.play) { accumulator=0; return; }
  if (replay) {
    replay.time+=dt*28*(replay.speed || 0.75);
    if (replay.time>=replay.frames.length+18) replay=null;
  } else if (!paused && isMyPlayerOnSideline(match)) {
    clearInput();
    accumulator=0;
    replayFrames=[];
    advanceMyPlayerSideline(match);
  } else if (!paused) {
    const raw=controls.read();
    const transformed=renderer?.screenMovement?.(raw.x,raw.y)??{x:raw.x,z:raw.y};
    for (const key of playPulses) if (raw[key]) pendingInput[key]=true;
    if (raw.move) pendingInput.move=raw.move;
    if (raw.target!=null) Object.assign(pendingInput,{target:raw.target,throwType:raw.throwType});
    const input={...raw,...transformed,...pendingInput};
    if (match.phase==='kick') input.x=raw.x;
    if (online && !online.host) {
      const pulses={};
      for (const key of playPulses) if (input[key]) pulses[key]=true;
      if (input.move) pulses.move=input.move;
      if (input.target!=null) Object.assign(pulses,{target:input.target,throwType:input.throwType});
      const context=onlineInputContext(match);
      online.localInput={context,x:input.x,z:input.z,sprint:input.sprint};
      online.connection.updateInput(online.localInput);
      if (pulses.snap && match.phase==='presnap' && match.offense===match.userTeam) online.snapPending=context;
      if (pulses.kick && match.phase==='kick') pulses.kickValue=guestKickValue(match.kick,now-online.receivedAt);
      if (Object.keys(pulses).length) online.connection.send({type:'pulse',context,input:pulses});
      pendingInput={};
      accumulator=0;
    } else if (!online || online.status==='connected') accumulator+=dt;
    let first=true;
    while (accumulator>=1/60) {
      const was=match.phase;
      const current=first?input:{x:input.x,z:input.z,sprint:raw.sprint};
      if (online) {
        const context=onlineInputContext(match);
        const held=online.remoteInput.context==null || online.remoteInput.context===context?online.remoteInput:{};
        const pulses=first && (online.pulseContext==null || online.pulseContext===context)?online.remotePulses:{};
        stepMatch(match,1/60,{home:current,away:{...held,...pulses}});
        if (first) online.remotePulses={};
      } else stepMatch(match,1/60,current);
      if (first) { pendingInput={}; first=false; }
      if (was!=='live' && match.phase==='live') replayFrames=[];
      if (was==='live' && (match.phase!=='live' || Math.round(match.play.elapsed*60)%2===0)) {
        replayFrames.push(capture(match.play));
        if (replayFrames.length>480) replayFrames.shift();
      }
      if (was==='live' && match.phase!=='live' && replayFrames.length>1) lastPlay=replayFrames;
      accumulator-=1/60;
      if (isMyPlayerOnSideline(match)) break;
    }
  }
  if (!replay && !paused && isMyPlayerOnSideline(match)) {
    updateHUD();
    return;
  }
  if (online?.host) {
    const context=onlineInputContext(match)+'/'+paused+'/'+Boolean(replay);
    const urgent=context!==online.snapshotContext;
    if (urgent || !online.nextSnapshot || online.nextSnapshot<=now) {
      online.connection.updateSnapshot(onlineSnapshot(match,paused||!!replay),urgent);
      online.snapshotContext=context;
      online.nextSnapshot=now+32;
    }
  }
  const visual=replay?replay.frames[Math.min(replay.frames.length-1,Math.floor(replay.time))]:
    online&&!online.host?online.playback(match,online.localInput||{},online.receivedAt,now,online.connection.direct()):match.play;
  try {
    renderer?.render(visual,{camera:replay?(replay.camera||'broadcast'):currentCamera,replay:!!replay,home:match.teams.home,away:match.teams.away,score:match.score,weather:match.weather||settings.weather||'clear',firstDown:match.firstDown,quality:online?.reduceDetail?'low':settings.quality,showRoutes:!replay&&(settings.showRoutes||!!presnapMenu)&&match.phase==='presnap'&&match.userTeam===match.offense});
  } catch (error) {
    $('field-warning').textContent='The 3D view could not render.';
    $('field-warning').hidden=false;
    console.error(error);
    renderer=null;
  }
  updateHUD(visual);
}

$('quick-open').onclick=chooseQuickPlay;
$('online-open').onclick=()=>openOnlineLobby();
$('roster-open').onclick=openCurrentRoster;
$('roster-options').onclick=openRosterOptions;
$('practice-open').onclick=async()=>{
  const result=openDialog('<form method="dialog"><h2>Practice</h2>'+difficultySelect(settings.difficulty,{describe:true})+'<div class="dialog-actions"><button class="outline-button" value="cancel">Back</button><button class="outline-button" value="defense">Defense</button><button class="outline-button" value="kickoff">Kickoffs</button><button class="outline-button" value="field-goal">Field goals</button><button class="primary-button" value="offense">Offense</button></div></form>');
  const form=$('app-dialog').querySelector('form');
  const decision=await result;
  if (['defense','offense','kickoff','field-goal'].includes(decision)) {
    await startingRosterUpgrade;
    if (activeView !== 'home' || $('app-dialog').open) return;
    saveDifficulty(form.elements.difficulty.value);
    const teams = activeExhibitionTeams();
    const opponent = teams.find(team=>team.id==='chicago');
    startMatch(teams[0],opponent,'home',{
      practice:true,
      practiceDefense:decision==='defense',
      practiceKick:decision==='kickoff',
      practiceFieldGoal:decision==='field-goal',
    });
  }
};
$('settings-open').onclick=openSettings;
$('home-difficulty').innerHTML=difficultySelect(settings.difficulty,{persistent:true});
document.addEventListener('change',event=>{
  if (event.target.name!=='difficulty') return;
  if (event.target.hasAttribute('data-difficulty-default')) saveDifficulty(event.target.value);
  const description=event.target.form?.querySelector('.difficulty-description');
  if (description) description.textContent=difficultyProfile(event.target.value).description;
});
$('myplayer-open').onclick=showMyPlayer;
$('franchise-open').onclick=()=>showOffice('franchise');
$('game-home').onclick=leaveMatch;
const replayCameras = ['broadcast','action','all22','madden'];
function startReplay() {
  if (!lastPlay || lastPlay.length <= 1) return;
  replay = { frames: lastPlay, time: 0, speed: 0.75, camera: 'broadcast' };
  for (const b of $('replay-bar').querySelectorAll('[data-replay-speed]')) {
    b.setAttribute('aria-pressed', String(Number(b.dataset.replaySpeed) === 0.75));
  }
}
$('game-replay').onclick=startReplay;
$('replay-exit').onclick=()=>{ replay=null; };
$('replay-cam').onclick=()=>{
  if (!replay) return;
  replay.camera = replayCameras[(replayCameras.indexOf(replay.camera) + 1) % replayCameras.length];
  toast('Replay: ' + cameraNames[replay.camera]);
};
$('replay-bar').addEventListener('click', event => {
  const btn = event.target.closest('[data-replay-speed]');
  if (!btn || !replay) return;
  replay.speed = Number(btn.dataset.replaySpeed) || 0.75;
  for (const b of $('replay-bar').querySelectorAll('[data-replay-speed]')) {
    b.setAttribute('aria-pressed', String(b === btn));
  }
});
$('game-camera').onclick=cycleCamera;
$('game-pause').onclick=pauseMatch;
$('play-flip').onclick=()=>{matchAction('flip');updateHUD();};
$('play-motion').onclick=()=>{
  if (matchAction('motion')) { sound('pump'); toast('Receiver in motion'); updateHUD(); }
  else toast('No eligible motion receiver');
};
$('play-passpro').onclick=()=>{
  const cur = match?.play?.passPro || 'standard';
  const idx = (passProModes.findIndex(([id]) => id === cur) + 1) % passProModes.length;
  const [nextId, label] = passProModes[idx];
  if (matchAction('pass-pro', nextId)) { toast(label); updateHUD(); }
};
$('defense-tools').addEventListener('click', event => {
  const btn = event.target.closest('[data-def-adj]');
  if (!btn) return;
  if (matchAction('def-adj', btn.dataset.defAdj)) { toast('Defense: ' + btn.textContent); updateHUD(); }
});
$('play-audible').onclick=()=>togglePresnapMenu('audible');
hotRoutesButton.onclick=()=>togglePresnapMenu('hot');
$('play-panel').addEventListener('click',event=>{
  if (!match) return;
  const button=event.target.closest('button');
  if (button?.hasAttribute('data-close-adjustment')) {
    togglePresnapMenu(presnapMenu);
    return;
  }
  if (button?.dataset.receiver!==undefined && presnapMenu==='hot') {
    hotReceiver=Number(button.dataset.receiver);
    renderPlayPanel();
    $('play-panel').querySelector('[data-receiver="'+hotReceiver+'"]')?.focus({preventScroll:true});
    return;
  }
  if (button?.dataset.route && presnapMenu==='hot') {
    const route=button.dataset.route;
    if (matchAction('hot-route',hotReceiver,route)) {
      updateHUD();
      $('play-panel').querySelector('[data-route="'+route+'"]')?.focus({preventScroll:true});
    }
    return;
  }
  if (button?.dataset.audible && matchAction('audible',button.dataset.audible)) {
    togglePresnapMenu('audible');
    return;
  }
  if (button?.dataset.playType) {
    Object.assign(currentPlayFilters(),{type:button.dataset.playType,formation:'',page:0});
    renderPlayPanel();
    $('play-panel').querySelector('[data-play-type][aria-pressed="true"]')?.focus({preventScroll:true});
    return;
  }
  if (button?.dataset.page || button?.dataset.audiblePage) {
    const direction=button.dataset.page ?? button.dataset.audiblePage;
    const control=button.dataset.page?'data-page':'data-audible-page';
    if (button.dataset.page) currentPlayFilters().page+=Number(direction);
    else audiblePage+=Number(direction);
    renderPlayPanel();
    ($('play-panel').querySelector('['+control+'="'+direction+'"]:not(:disabled)')??$('play-panel').querySelector('.play-card'))?.focus({preventScroll:true});
    return;
  }
  if (button?.dataset.play && match.phase==='call') {
    matchAction('play',button.dataset.play);
    clearInput();
    updateHUD();
  }
});
$('play-panel').addEventListener('change',event=>{
  if (!match || !event.target.hasAttribute('data-play-formation')) return;
  Object.assign(currentPlayFilters(),{type:'Suggested',formation:event.target.value,page:0});
  renderPlayPanel();
  $('play-panel').querySelector('[data-play-formation]')?.focus({preventScroll:true});
});
document.addEventListener('keydown',event=>{
  if (!match || activeView!=='game' || $('app-dialog').open || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key==='Escape') {
    if (presnapMenu) togglePresnapMenu(presnapMenu);
    else if (replay) replay=null;
    else pauseMatch();
  }
  if (event.key.toLowerCase()==='m' && !paused) matchAction('flip');
  if (event.key.toLowerCase()==='o' && match.phase==='presnap' && match.offense===match.userTeam && !paused) $('play-motion').click();
  if (event.key.toLowerCase()==='l' && match.phase==='presnap' && match.offense===match.userTeam && !paused) $('play-passpro').click();
  if (event.key.toLowerCase()==='p') cycleCamera();
  if (event.key==='Backspace' && match.phase==='presnap' && match.offense===match.userTeam && !paused) {
    event.preventDefault();
    togglePresnapMenu('audible');
  }
  if (event.key.toLowerCase()==='h' && match.phase==='presnap' && match.offense===match.userTeam && !paused) {
    event.preventDefault();
    togglePresnapMenu('hot');
  }
});
function clearInput() { controls.clear(); pendingInput={}; }
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{ if (document.hidden) clearInput(); });
showHome();
const inviteCode=new URL(location.href).searchParams.get('room');
if (inviteCode) openOnlineLobby(inviteCode);
startingRosterUpgrade=upgradeStartingRoster().catch(()=>{});
requestAnimationFrame(playFrame);
