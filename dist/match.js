import {adjustHotRoute, changePlayAtLine, controlledPlayerId, createPlay, createReturnPlay, sendMotion, setControlledPlayer, setDefenseAdjustment, setPassProtection, setPlayPlayerLock, stepPlay, stepPreSnapMotion} from './sim.js';
export { controlledPlayerId, HOT_ROUTES } from './sim.js';

import { OFFENSE, DEFENSE, offenseById, defenseById, playSituation, suggestedPlays } from './playbook.js';
export { OFFENSE, DEFENSE } from './playbook.js';
import { difficultyProfile } from './difficulty.js';
import { availableJersey, jerseyNumber, rosterJerseys } from './jerseys.js';
import { recordDefensiveScouting, scoutDefense } from './defense-scout.js';
const practiceCoverages=['cover-2','cover-3','man'];

export const other = team => team === 'home' ? 'away' : 'home';
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const uprightZ = 111.1;
const holderDepth = 7;
const placeKick = kind => kind === 'field-goal' || kind === 'extra-point';
export const isMyPlayerOnSideline = match =>
  match.phase !== 'final' && match.play.playerLock && !match.play.avatarId;

// Use the same clock and rules as a visible snap, with no user input.
export function advanceMyPlayerSideline(match, maxSteps = 240) {
  let steps = 0;
  while (steps < maxSteps && isMyPlayerOnSideline(match)) {
    stepMatch(match, 1 / 60);
    steps++;
  }
  return steps;
}

export function isCpuKick(match) {
  return Boolean(match.kick && !match.multiplayer && (match.kick.team !== match.userTeam || match.play.playerLock));
}

function random(match) {
  match.random = (Math.imul(match.random, 1664525) + 1013904223) >>> 0;
  return match.random / 4294967296;
}

function snapClock(match) {
  match.playClock = 24;
  match.delay = 0;
}

function shiftMomentum(match, team, delta) {
  const sign = team === 'home' ? 1 : -1;
  match.momentum = clamp((match.momentum || 0) + sign * delta, -100, 100);
}

function putBall(match, offense, yard) {
  const spot = clamp(yard, 1, 99);
  if (match.offense !== offense || !match.drive) {
    match.drive = { plays: 0, yards: 0, startYard: spot };
  }
  match.offense = offense;
  match.yard = spot;
  match.down = 1;
  match.firstDown = Math.min(100, match.yard + 10);
  match.clockRunning = false;
}

function callDefense(match) {
  if (match.practice && match.difficulty !== 'legend') return practiceCoverages[Math.floor(random(match)*practiceCoverages.length)];
  return callCpuPlay(match, false);
}

function callOffense(match) {
  return callCpuPlay(match, true);
}

function callCpuPlay(match, isOffense) {
  const situation = playSituation(match);
  const choices = suggestedPlays(match, isOffense);
  const book = isOffense ? OFFENSE : DEFENSE.filter(play => play.formation !== 'Goal Line' && play.id !== 'prevent');
  const actingTeam = isOffense ? match.offense : other(match.offense);
  const profile = difficultyProfile(actingTeam === match.userTeam ? undefined : match.difficulty);
  const variety = (situation === 'early' ? .66 : situation === 'third' ? .28 : 0) * profile.playVariety;
  const pool = variety && random(match) < variety ? book : choices;
  return pool[Math.floor(random(match)*pool.length)].id;
}

function scene(match, offenseId, defenseId, hotRoutes, specialTeams) {
  return createPlay({
    yard:match.yard,
    offense:match.offense,
    userTeam:match.userTeam,
    playId:offenseId || 'slants',
    defenseId:defenseId || 'cover-2',
    seed:Math.floor(random(match) * 4294967296),
    offenseRatings:match.teams[match.offense],
    defenseRatings:match.teams[other(match.offense)],
    difficulty:match.difficulty,
    flip:match.flip,
    hotRoutes,
    myPlayer:match.myPlayer,
    multiplayer:match.multiplayer,
    defensePlan:specialTeams?null:match.defensePlan,
    specialTeams,
    weather:match.weather || 'clear',
  });
}

function beginCall(match) {
  if (match.multiplayer) match.sceneId++;
  match.phase = 'call';
  match.defensePlan = null;
  match.kick = null;
  match.flip = false;
  match.hotRoutes = {};
  match.conversion = false;
  match.returning = false;
  match.offenseId = match.multiplayer || match.offense === match.userTeam ? null : callOffense(match);
  match.defenseId = match.multiplayer || match.offense !== match.userTeam ? null : callDefense(match);
  match.play = scene(match, match.offenseId, match.defenseId);
  snapClock(match);
}

function beginKick(match, kind, team) {
  if (match.multiplayer) match.sceneId++;
  match.clockRunning = false;
  match.conversion = false;
  match.returning = false;
  match.phase = 'kick';
  match.offense = team;
  if (match.practiceKick) match.practiceNextKicker=other(team);
  match.kick = {kind,team,stage:'power',value:0,aim:0,power:0,accuracy:0,elapsed:0,wind:(random(match)-0.5)*0.35};
  const spot = kind === 'kickoff' ? 35 : kind === 'safety-kick' ? 20 : kind === 'extra-point' ? 85 : match.yard;
  match.yard = spot;
  match.play = scene(match, 'inside-zone', 'cover-3', undefined, kind);
  const {play} = match;
  const kickoff = kind === 'kickoff' || kind === 'safety-kick';
  const placement = placeKick(kind);
  const kickZ = kickoff ? spot : spot - holderDepth;
  const kicker = play.players.find(player => player.team === team && player.role === 'QB');
  if (kicker) {
    const specialist = match.teams[team].players?.find(player => player.position === (kind === 'punt' ? 'P' : 'K'));
    kicker.x = placement ? -2.1 : kickoff ? -2.5 : 0;
    kicker.z = kickZ - (placement ? 3.4 : 5);
    kicker.role = kind === 'punt' ? 'P' : 'K';
    kicker.specialRole = 'kicker';
    kicker.name = specialist?.name;
    const reserved = team === match.userTeam ? jerseyNumber(match.myPlayer?.number) : undefined;
    const used = new Set(play.attackers.filter(player=>player!==kicker).map(player=>player.number));
    if (reserved !== undefined) used.add(reserved);
    kicker.number = availableJersey(rosterJerseys(match.teams[team],reserved).get(specialist) ?? 5, used, [1,19]);
    kicker.rosterId = specialist?.id;
    match.kick.kicker = kicker;
    match.kick.rating = specialist?.overall ?? 78;
    match.kick.startX = kicker.x;
    match.kick.startZ = kicker.z;
    if (match.multiplayer) setControlledPlayer(play, team, kicker.id);
    else if (!play.playerLock) play.controlledId = kicker.id;
  }
  if (placement) {
    const holder = play.rb;
    const snapper = play.attackers.find(player => player.slot === 'c');
    Object.assign(holder,{x:.73,z:kickZ-.2,vx:0,vz:0,facing:-1.25,action:'hold',actionProgress:0,specialRole:'holder'});
    Object.assign(snapper,{x:0,z:spot-.25,specialRole:'snapper'});
    match.kick.holder = holder;
    match.kick.snapper = snapper;
    match.kick.snapZ = spot;
    match.kick.holdZ = kickZ;
    const blockers = play.attackers.filter(player=>player!==holder && player!==kicker && player!==snapper);
    blockers.sort((a,b)=>a.x-b.x).forEach((player,index)=>{
      const side = index<4 ? -1 : 1;
      const width = index<4 ? 4-index : index-3;
      Object.assign(player,{x:side*width*1.12,z:spot-.28-Math.max(0,width-2)*.22});
    });
    play.defenders.forEach((player,index)=>{
      Object.assign(player,{x:(index-5)*1.16,z:spot+1.0+Math.abs(index-5)*.10});
    });
  } else if (kickoff) {
    const coverage = play.attackers.filter(player => player !== kicker);
    coverage.forEach((player,index) => Object.assign(player,{x:-23+index*(46/9),z:60,action:'stance'}));
    play.defenders.forEach((player,index) => {
      const x = index < 9 ? -23+index*5.75 : index === 9 ? -9 : 9;
      Object.assign(player,{x,z:index<9?67:92,startZ:index<9?67:92,facing:Math.PI,action:'idle'});
    });
  }
  play.specialTeams = kind;
  play.ball.x = 0;
  play.ball.z = placement ? spot : kickZ;
  play.ball.y = .15;
  play.ball.carrierId = null;
  snapClock(match);
}

export function createMatch({home, away, userTeam='home', seed=Date.now(), quarterLength=90, difficulty='pro', practice=false, practiceDefense=false, practiceKick=false, practiceFieldGoal=false, playoff=false, keyMoments=false, myPlayer=null, multiplayer=false, weather='clear'}) {
  const m = {
    teams:{home,away}, userTeam, seed, sceneId:0, random:Number(seed) >>> 0, quarterLength, difficulty:difficultyProfile(multiplayer ? undefined : difficulty).id, practice:practice || practiceFieldGoal, practiceDefense, practiceKick, practiceFieldGoal, playoff, keyMoments,
    multiplayer:Boolean(multiplayer),
    myPlayer:myPlayer && !multiplayer ? {...myPlayer,control:myPlayer.control === 'team' ? 'team' : 'player'} : null,
    weather: ['clear','rain','snow','night'].includes(weather) ? weather : 'clear',
    momentum:0, drive:{plays:0,yards:0,startYard:25},
    quarter:1, clock:quarterLength, clockRunning:false, playClock:24, phase:'call', delay:0,
    score:{home:0,away:0}, timeouts:{home:3,away:3}, offense:'home', yard:25, down:1, firstDown:35,
    play:null, kick:null, offenseId:null, defenseId:null, message:'', stats:{}, playCount:0,
    teamStats:{home:{plays:0,yards:0,turnovers:0},away:{plays:0,yards:0,turnovers:0}},
    log:[], scouting:[], kickoffTeam:other(userTeam), overtime:false, overtimePossessions:0, warned:{}, flip:false,
  };
  if (practiceFieldGoal) {
    m.yard = 72;
    beginKick(m,'field-goal',userTeam);
  } else if (practiceKick) {
    beginKick(m,'kickoff',userTeam);
  } else if (practice) {
    m.offense = practiceDefense ? other(userTeam) : userTeam;
    m.yard = 45;
    m.firstDown = 55;
    beginCall(m);
  } else if (keyMoments) {
    const base = 10 + Math.floor(random(m) * 4) * 7;
    m.score[userTeam] = base;
    m.score[other(userTeam)] = base + (random(m) < .5 ? 3 : 7);
    m.quarter = 4;
    m.clock = Math.min(quarterLength,85);
    putBall(m,userTeam,48+Math.floor(random(m)*19));
    beginCall(m);
    m.message = 'Fourth-quarter drive';
  } else {
    beginKick(m, 'kickoff', m.kickoffTeam);
  }
  return m;
}

export function setMatchDifficulty(match, value) {
  if (match.multiplayer || match.phase === 'final' || difficultyProfile(value).id !== value) return false;
  match.difficulty = value;
  return true;
}

export function setMyPlayerControl(match, mode) {
  if (!match.myPlayer || match.phase === 'final' || !['player','team'].includes(mode)) return false;
  match.myPlayer.control = mode;
  setPlayPlayerLock(match.play, mode === 'player');
  if (mode === 'team' && match.phase === 'kick' && match.kick.kicker) match.play.controlledId = match.kick.kicker.id;
  return true;
}

export function selectPlay(match, id, team = match.userTeam) {
  if (isMyPlayerOnSideline(match) || !controlsTeam(match, team)) return;
  lineUp(match,id,team);
}

function controlsTeam(match, team) {
  return team === match.userTeam || (match.multiplayer && team === other(match.userTeam));
}

function lineUp(match, id, team = match.userTeam) {
  if (!['call', 'presnap'].includes(match.phase) || (match.multiplayer && match.phase !== 'call')) return;
  const userOffense = team === match.offense;
  if (id === 'extra-point' && match.conversion && userOffense) return beginKick(match,'extra-point',match.offense);
  if (userOffense && id === 'punt' && match.down === 4) return beginKick(match, 'punt', match.offense);
  if (userOffense && id === 'field-goal' && match.yard >= 50 && match.down === 4) return beginKick(match, 'field-goal', match.offense);
  if (!(userOffense ? OFFENSE : DEFENSE).some(item => item.id === id)) return;
  if (userOffense) {
    const concept=offenseById[id];
    if (match.phase==='call' && !match.multiplayer && team===match.userTeam && !isMyPlayerOnSideline(match)) {
      const plan=scoutDefense(match.scouting,concept.formation,playSituation(match),match.difficulty);
      if (plan) {
        match.defensePlan=plan;
        match.defenseId=plan.calls[Math.floor(random(match)*plan.calls.length)];
      }
    }
    match.offenseId = concept.id;
  } else match.defenseId = defenseById[id].id;
  if (match.multiplayer && (!match.offenseId || !match.defenseId)) return;
  match.hotRoutes = {};
  match.play = scene(match, match.offenseId, match.defenseId);
  match.phase = 'presnap';
  match.delay = 0;
}

export function setAudible(match, id, team = match.userTeam) {
  if (match.phase !== 'presnap' || !controlsTeam(match, team) || !changePlayAtLine(match.play, id, team)) return false;
  match.offenseId = id;
  match.hotRoutes = match.play.hotRoutes;
  return true;
}

export function setHotRoute(match, receiverIndex, routeId, team = match.userTeam) {
  if (match.phase !== 'presnap' || !controlsTeam(match, team) || !adjustHotRoute(match.play, receiverIndex, routeId, team)) return false;
  match.hotRoutes = match.play.hotRoutes;
  return true;
}

export function flipPlay(match, team = match.userTeam) {
  if (match.phase !== 'presnap' || match.offense !== team || !controlsTeam(match, team)) return;
  match.flip = !match.flip;
  match.play = scene(match, match.offenseId, match.defenseId, match.hotRoutes);
}

export function triggerMotion(match, team = match.userTeam) {
  if (match.phase !== 'presnap' || !controlsTeam(match, team)) return false;
  return sendMotion(match.play, team);
}

export function adjustPassProtection(match, mode, team = match.userTeam) {
  if (match.phase !== 'presnap' || !controlsTeam(match, team)) return false;
  return setPassProtection(match.play, mode, team);
}

export function adjustDefensePreSnap(match, adjustment, team = match.userTeam) {
  if (match.phase !== 'presnap' || !controlsTeam(match, team)) return false;
  return setDefenseAdjustment(match.play, adjustment, team);
}

export function useTimeout(match, team = match.userTeam) {
  if (!controlsTeam(match, team) || !['call','presnap','dead'].includes(match.phase) || match.timeouts[team] <= 0 || !match.clockRunning) return false;
  match.timeouts[team]--;
  match.clockRunning = false;
  match.message = 'Timeout · ' + match.teams[team].abbr;
  return true;
}

function log(match, label) {
  match.message = label;
  match.log.unshift({quarter:match.quarter,clock:Math.ceil(match.clock),label});
  if (match.log.length > 24) match.log.pop();
}

function dead(match, label, next='call', clockRunning=false) {
  match.phase = 'dead';
  match.delay = 0;
  match.next = next;
  match.clockRunning = clockRunning;
  log(match,label);
}

function finish(match) {
  match.phase = 'final';
  match.clockRunning = false;
  match.delay = 0;
  match.kick = null;
}

function score(match, team, points) {
  match.score[team] += points;
}

function turnover(match, nextOffense, yard) {
  if (match.overtime) match.overtimePossessions++;
  putBall(match,nextOffense,yard);
}

function collectStats(match,result) {
  const ids = new Map(match.play.players.map(player=>[player.id,player.rosterId]));
  for (const [id, stats] of Object.entries(result.stats ?? {})) {
    const key = ids.get(id) ?? id;
    const total = match.stats[key] ??= {};
    for (const [stat,value] of Object.entries(stats)) {
      if (typeof value === 'number') total[stat] = (total[stat] ?? 0) + value;
    }
  }
}

function finishPlay(match,result) {
  const offense = match.offense;
  const defense = other(offense);
  const newYard = clamp(result.yard, 0, 100);
  const yards = Math.round(newYard-match.yard);
  if (match.conversion) {
    const good = result.type === 'touchdown';
    if (good) score(match,offense,2);
    match.scoringTeam = offense;
    match.conversion = false;
    return dead(match,good?'Two-point conversion is good':'Two-point attempt stopped','kickoff');
  }
  match.playCount++;
  if (!match.returning) {
    if (!match.multiplayer && offense===match.userTeam && !isMyPlayerOnSideline(match)) {
      recordDefensiveScouting(match.scouting,match.play,result);
    }
    match.teamStats[offense].plays++;
    if (!match.drive) match.drive = { plays: 0, yards: 0, startYard: match.yard };
    match.drive.plays++;
    if (result.type !== 'interception' && result.type !== 'fumble') {
      match.teamStats[offense].yards += yards;
      match.drive.yards += yards;
    }
    if (result.label?.toLowerCase().includes('sack')) shiftMomentum(match, defense, 14);
    else if (match.play.banner?.toLowerCase().includes('big hit')) shiftMomentum(match, defense, 6);
  }
  collectStats(match,result);
  if (match.practiceKick) return dead(match,result.label || 'Return complete','practice-kick');
  if (match.practice) {
    putBall(match,match.practiceDefense?other(match.userTeam):match.userTeam,45);
    return dead(match,result.label || (yards + ' yards'));
  }
  if (result.type === 'touchdown' || result.type === 'safety') {
    const safety = result.type === 'safety';
    const scorer = safety ? defense : offense;
    score(match,scorer,safety ? 2 : 6);
    shiftMomentum(match, scorer, safety ? 22 : 26);
    if (match.overtime) return finish(match);
    match.scoringTeam = scorer;
    return dead(match,result.label || (safety?'Safety':'Touchdown'),safety?'safety-kick':'conversion');
  }
  if (result.type === 'interception' || result.type === 'fumble') {
    match.teamStats[offense].turnovers++;
    shiftMomentum(match, defense, result.returnTouchdown ? 36 : 24);
    if (result.returnTouchdown) {
      score(match,defense,6);
      match.scoringTeam = defense;
      if (match.overtime) return finish(match);
      return dead(match,'Defensive touchdown','conversion');
    }
    const end = result.returnYard ?? newYard;
    turnover(match,defense,end >= 100 ? 20 : 100-end);
    return dead(match,result.label || 'Turnover');
  }
  if (match.returning) {
    match.returning = false;
    putBall(match,offense,newYard);
    return dead(match,'Return · ball on the '+Math.round(newYard<=50?newYard:100-newYard));
  }
  const clockRunning = result.type !== 'incomplete' && result.type !== 'out';
  if (newYard >= match.firstDown) {
    shiftMomentum(match, offense, yards >= 18 ? 14 : 8);
    putBall(match,offense,newYard);
    return dead(match,(yards >= 0 ? '+' : '') + yards + ' yd · First down','call',clockRunning);
  }
  if (match.down === 4) {
    shiftMomentum(match, defense, 18);
    turnover(match,defense,100-newYard);
    return dead(match,'Turnover on downs');
  }
  match.down++;
  match.yard = newYard;
  const label = result.label || ((yards >= 0 ? '+' : '') + yards + ' yards');
  return dead(match,label,'call',clockRunning);
}

function finishKick(match) {
  const k = match.kick;
  const distance = k.distance;
  const receiving = other(k.team);
  if (placeKick(k.kind)) {
    const extra = k.kind === 'extra-point';
    const required = 117-match.yard;
    const ball = match.play.ball;
    const good = ball.z >= uprightZ-.01 && ball.y > 3.34 && Math.abs(ball.x) < 3.03;
    if (match.practiceFieldGoal) {
      if (good) score(match,k.team,3);
      return dead(match,good ? `${required}-yard field goal is good` : 'Field goal missed','practice-field-goal');
    }
    if (good) {
      score(match,k.team,extra?1:3);
      shiftMomentum(match, k.team, extra ? 4 : 11);
      match.scoringTeam = k.team;
      if (match.overtime) return finish(match);
      return dead(match,extra?'Extra point is good':required+'-yard field goal is good','kickoff');
    }
    if (extra) {
      match.scoringTeam = k.team;
      return dead(match,'Extra point missed','kickoff');
    }
    shiftMomentum(match, receiving, 10);
    turnover(match,receiving,Math.max(20,107-match.yard));
    return dead(match,'Field goal missed');
  }
  const kickoff = k.kind === 'kickoff' || k.kind === 'safety-kick';
  const end = k.from + distance;
  const aim = k.lateral ?? ((k.aim+k.wind)*29);
  const bounds = 26.666;
  const crossesSideline = Math.abs(aim) > bounds;
  const outAt = crossesSideline ? k.from + distance * bounds / Math.abs(aim) : Infinity;
  if (outAt < 100) {
    if (kickoff) {
      putBall(match,receiving,Math.max(40,100-outAt));
      return dead(match,'Kickoff out of bounds · ball on the '+Math.round(match.yard),match.practiceKick?'practice-kick':'call');
    }
    turnover(match,receiving,100-outAt);
    return dead(match,'Punt out of bounds');
  }
  if (end >= 100) {
    const spot = kickoff ? 35 : 20;
    if (kickoff) putBall(match,receiving,spot);
    else turnover(match,receiving,spot);
    return dead(match,(kickoff?'Kickoff':'Punt')+' touchback · ball on the '+spot,match.practiceKick?'practice-kick':'call');
  }

  if (kickoff && end < 80) {
    putBall(match,receiving,40);
    return dead(match,'Kick short of the landing zone · ball on the 40',match.practiceKick?'practice-kick':'call');
  }

  const yard = clamp(100-end,1,99);
  if (kickoff) putBall(match,receiving,yard);
  else turnover(match,receiving,yard);
  match.returning = true;
  match.kick = null;
  match.phase = 'live';
  if (match.multiplayer) match.sceneId++;
  match.play = createReturnPlay({
    yard, offense:receiving, userTeam:match.userTeam, returnType:kickoff?'kickoff':'punt', x:-aim,
    kickFormation:kickoff ? { blockers:match.play.defenders, coverage:match.play.attackers } : null,
    seed:Math.floor(random(match)*4294967296),
    offenseRatings:match.teams[receiving], defenseRatings:match.teams[k.team], difficulty:match.difficulty,
    myPlayer:match.myPlayer, multiplayer:match.multiplayer,
  });
  match.message = kickoff?'Kick return':'Punt return';
}

function stepPlaceKickApproach(match, dt) {
  const k = match.kick;
  const { kicker, holder, snapper } = k;
  const { ball, attackers, defenders } = match.play;
  const snap = clamp(k.elapsed/.29,0,1);
  const approach = clamp((k.elapsed-.12)/.55,0,1);
  const swing = clamp((k.elapsed-.51)/.21,0,1);
  snapper.action = snap < 1 ? 'long-snap' : 'block';
  snapper.actionProgress = snap;
  holder.actionProgress = snap;
  ball.x = Math.sin(Math.PI*snap)*.07;
  ball.z = k.snapZ+(k.holdZ-k.snapZ)*snap;
  ball.y = .18+Math.sin(Math.PI*snap)*.36+.16*snap;
  ball.held = snap === 1;
  kicker.x = k.startX*(1-approach);
  kicker.z = k.startZ+(k.holdZ-.35-k.startZ)*approach;
  kicker.facing = Math.atan2(-k.startX,k.holdZ-k.startZ)*(1-approach);
  kicker.vx = approach > 0 && approach < 1 ? -k.startX/.55 : 0;
  kicker.vz = approach > 0 && approach < 1 ? (k.holdZ-.35-k.startZ)/.55 : 0;
  kicker.action = k.elapsed < .12 ? 'stance' : k.elapsed < .51 ? 'run' : 'kick';
  kicker.actionProgress = swing*.65;
  for (const blocker of attackers) {
    if (blocker !== kicker && blocker !== holder && blocker !== snapper) {
      blocker.action = 'block';
      blocker.actionProgress = clamp(k.elapsed/.25,0,1);
    }
  }
  for (const defender of defenders) {
    defender.vz = defender.z>match.yard+.35 ? -2.6 : 0;
    defender.z = Math.max(match.yard+.35,defender.z+dt*defender.vz);
    defender.action = defender.vz ? 'run' : 'block';
    defender.actionProgress = clamp(k.elapsed/.25,0,1);
  }
  return swing === 1;
}

function stepKick(match, dt, input) {
  const k = match.kick;
  const cpu = isCpuKick(match);
  const kickoff = k.kind === 'kickoff' || k.kind === 'safety-kick';
  const punt = k.kind === 'punt';
  const placement = placeKick(k.kind);
  const kicker = k.kicker;
  const ball = match.play.ball;
  k.elapsed += dt;
  match.play.elapsed += dt;

  if (k.stage === 'approach') {
    if (placement) {
      if (!stepPlaceKickApproach(match,dt)) return;
    } else {
      const progress = clamp(k.elapsed / .7,0,1);
      kicker.x = k.startX * (1-progress);
      kicker.z = k.startZ + (k.from - .4 - k.startZ)*progress;
      kicker.vx = -k.startX/.7;
      kicker.vz = (k.from - .4 - k.startZ)/.7;
      kicker.action = progress < .72 ? 'run' : 'kick';
      kicker.actionProgress = clamp((progress-.72)/.28,0,1);
      if (progress < 1) return;
    }
    k.stage = 'flight';
    k.elapsed = 0;
    match.play.phase = 'live';
    if (placement) for (const defender of match.play.defenders) defender.vz = 0;
    ball.held = false;
    ball.flight = {kind:'kick'};
    kicker.vx = kicker.vz = 0;
    return;
  }

  if (k.stage === 'flight') {
    const duration = k.hangTime ?? 2.3;
    const end = placement ? Math.min(1,(uprightZ-k.from)/k.distance) : 1;
    const t = Math.min(end,k.elapsed/duration);
    const lateral = k.lateral ?? ((k.aim+k.wind)*29);
    ball.x = lateral*t;
    ball.z = k.from+k.distance*t;
    ball.y = .22 + 4*t*(1-t)*(kickoff ? 17 : punt ? 22 : placement ? 16 : 12);
    if (placement && k.elapsed <= .3) kicker.actionProgress = .65+.35*k.elapsed/.3;
    else if (kicker && k.elapsed > .21) kicker.action = 'idle';
    if (kickoff) {
      for (const player of match.play.defenders) {
        if (player.startZ >= 80) {
          const targetX = clamp(lateral,-25,25);
          player.vx = clamp((targetX-player.x)*1.2,-4.5,4.5);
          player.vz = clamp(((k.from+k.distance)-player.z)*.7,-5,5);
          player.x += dt*player.vx;
          player.z += dt*player.vz;
          if (Math.hypot(player.vx,player.vz)>0.5) player.action='run';
        }
      }
    }
    if (Math.abs(ball.x)>26.666 || t>=end) {
      ball.flight = null;
      finishKick(match);
    }
    return;
  }

  const difficulty = match.play.difficulty;
  const cpuProfile = k.team === match.userTeam ? difficultyProfile() : difficulty;
  const period = (k.stage === 'power' ? 2.45 : 1.64) / (cpu ? 1 : difficulty.kickTempo);
  k.value = .5-.5*Math.cos(k.elapsed*2*Math.PI/period);
  if (!cpu && k.stage === 'power') {
    if (input.centerAim) k.aim = 0;
    else k.aim = clamp(k.aim+(input.x||0)*dt*1.18,-1,1);
  }
  const trigger = cpu ? k.elapsed > (k.stage === 'power' ? .94 : .42) : input.kick || input.snap;
  if (!trigger) return;
  const value = match.multiplayer && Number.isFinite(input.kickValue) ? clamp(input.kickValue,0,1) : k.value;
  if (k.stage === 'power') {
    k.power = cpu ? clamp((kickoff ? .69+random(match)*.22 : .80+random(match)*.18)+cpuProfile.kickPower,0,1) : value;
    k.stage = 'accuracy';
    k.elapsed = 0;
    return;
  }
  k.accuracy = cpu ? .5+(random(match)-.5)*.16*cpuProfile.kickError : value;
  const rating = ((k.rating ?? 78)-78)*.14;
  k.distance = Math.round((kickoff?30:21)+k.power*(kickoff ? 42 : punt ? 36 : 46)+rating);
  k.from = placement ? k.holdZ : ball.z;
  if (placement) {
    const lateralAtPosts = k.aim*9+k.wind*3.3+(k.accuracy-.5)*10;
    k.lateral = lateralAtPosts*k.distance/(uprightZ-k.from);
  } else {
    k.lateral = (k.aim+k.wind+(k.accuracy-.5)*.76)*29;
  }
  k.hangTime = kickoff ? 2.30+k.power*.58 : punt ? 2.6 : 1.68;
  k.stage = 'approach';
  k.elapsed = 0;
}

function nextQuarter(match) {
  if (match.quarter === 4) {
    if (match.score.home !== match.score.away) return finish(match);
    match.quarter = 5;
    match.overtime = true;
    match.clock = Math.max(45,match.quarterLength/2);
    match.timeouts = {home:2,away:2};
    return beginKick(match,'kickoff',random(match)<0.5?'home':'away');
  }
  if (match.quarter >= 5) {
    if (!match.playoff || match.score.home !== match.score.away) return finish(match);
    match.quarter++;
    match.clock = Math.max(45,match.quarterLength/2);
    return beginCall(match);
  }
  match.quarter++;
  match.clock = match.quarterLength;
  if (match.quarter === 3) {
    match.timeouts = {home:3,away:3};
    return beginKick(match,'kickoff',other(match.kickoffTeam));
  }
  return beginCall(match);
}

function continueDead(match) {
  if (match.next === 'practice-field-goal') {
    match.yard = 72;
    return beginKick(match,'field-goal',match.userTeam);
  }
  if (match.next === 'practice-kick') return beginKick(match,'kickoff',match.practiceNextKicker ?? match.userTeam);
  if (match.next === 'conversion') {
    const team=match.scoringTeam;
    if (!controlsTeam(match, team) || match.play.playerLock) return beginKick(match,'extra-point',team);
    putBall(match,team,98);
    beginCall(match);
    match.conversion=true;
    return;
  }
  if (match.clock <= 0 && !match.practice) return nextQuarter(match);
  if (match.next === 'safety-kick') return beginKick(match,'safety-kick',other(match.scoringTeam));
  if (match.next === 'kickoff') return beginKick(match,'kickoff',match.scoringTeam);
  return beginCall(match);
}

function adjustDefense(match, dt, input, team = match.userTeam) {
  const play=match.play;
  const defenders=play.defenders;
  if (input.switchPlayer && !play.playerLock) {
    const index=defenders.findIndex(player=>player.id===controlledPlayerId(play, team));
    setControlledPlayer(play, team, defenders[(index+1)%defenders.length].id);
  }
  const controlled=play.playerById[controlledPlayerId(play, team)];
  if (!controlled) return;
  controlled.x=clamp(controlled.x+(input.x||0)*dt*6,-25.4,25.4);
  controlled.z=clamp(controlled.z+(input.z||0)*dt*6,match.yard+.6,109);
}

export function stepMatch(match, dt, input={}) {
  if (match.phase === 'final') return;
  const clockWas = match.clock;
  if (!match.practice && !match.conversion && (match.phase === 'live' || match.clockRunning)) {
    match.clock = Math.max(0,match.clock-dt*1.45);
  }
  const warning = match.quarterLength > 120 ? 120 : Math.min(30,match.quarterLength/3);
  if ([2,4].includes(match.quarter) && !match.warned[match.quarter] && clockWas > warning && match.clock <= warning && match.phase !== 'live') {
    match.warned[match.quarter] = true;
    match.clockRunning = false;
    match.clock = warning;
    if (match.phase !== 'dead') dead(match,match.quarterLength > 120?'Two-minute warning':'Late-half warning');
  }
  if (match.phase === 'kick') {
    const kickInput = match.multiplayer ? input[match.kick.team] : input;
    stepKick(match,dt,{x:0,...kickInput});
    return;
  }
  if (match.phase === 'dead') {
    match.delay += dt;
    const resume = match.multiplayer ? input.home?.snap || input.away?.snap : input.snap;
    if (match.delay >= 1.55 || (resume && match.delay > 0.35)) continueDead(match);
    return;
  }
  if (match.clock === 0 && match.phase !== 'live' && !match.practice && !match.conversion) return nextQuarter(match);
  if (match.phase === 'call' || match.phase === 'presnap') {
    if (!match.practice) match.playClock = Math.max(0,match.playClock-dt);
    if (match.playClock === 0) {
      if (match.conversion) return beginKick(match,'extra-point',match.offense);
      match.yard = Math.max(1,match.yard-5);
      return dead(match,'Delay of game · 5-yard penalty');
    }
    const offField = isMyPlayerOnSideline(match);
    if (match.phase === 'call') {
      if (match.multiplayer && !match.defenseId && match.playClock <= 12) {
        lineUp(match, callDefense(match), other(match.offense));
      } else if (offField) {
        match.delay += dt;
        if (match.delay >= .60) lineUp(match, callCpuPlay(match, match.offense === match.userTeam));
      }
      return;
    }
    match.delay += dt;
    stepPreSnapMotion(match.play, dt);
    const opponentOffense = !match.multiplayer && match.offense !== match.userTeam;
    const cpu = opponentOffense || offField;
    const offenseInput = match.multiplayer ? input[match.offense] : input;
    const ready = (!offField && offenseInput?.snap) || (cpu && match.delay >= (offField ? 1.25 : 2.4));
    if (match.multiplayer) {
      const defenseTeam = other(match.offense);
      adjustDefense(match, dt, input[defenseTeam] ?? {}, defenseTeam);
    } else if (opponentOffense && !offField) adjustDefense(match, dt, input);
    if (cpu && ready && match.down === 4 && !match.practice) {
      const deficit = match.score[other(match.offense)] - match.score[match.offense];
      if (match.yard >= 61 && !(match.quarter === 4 && match.clock < 26 && deficit > 3)) {
        return beginKick(match,'field-goal',match.offense);
      }
      if (match.yard < 61 && !(match.quarter >= 4 && match.clock < 32 && deficit > 0)) {
        return beginKick(match,'punt',match.offense);
      }
    }
    if (ready) {
      match.phase = 'live';
      const snapInput = { ...offenseInput, snap:true };
      stepPlay(match.play, dt, match.multiplayer ? { ...input, [match.offense]:snapInput } : snapInput);
    }
    return;
  }
  stepPlay(match.play,dt,input);
  if (match.play.result) {
    if ([2,4].includes(match.quarter) && !match.warned[match.quarter] && match.clock <= warning && clockWas >= warning && !match.practice) {
      match.warned[match.quarter]=true;
      finishPlay(match,match.play.result);
      match.clockRunning=false;
    } else {
      finishPlay(match,match.play.result);
    }
  }
}
