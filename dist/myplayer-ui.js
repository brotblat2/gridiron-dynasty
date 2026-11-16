import { difficultySelect } from './difficulty.js';
import {
  CAREER_POSITIONS, COLLEGE_PROGRAMS, COMBINE_EVENTS, CAREER_INTERVIEWS,
  createCareer, loadCareer, saveCareer, careerFixture, careerPlayer, recordCareerGame,
  recordCombineEvent, scoreCombineRep, careerInterview, draftProjection, draftProspect,
  careerGoals, careerUpgrades, upgradeCareerRating, advanceCareerSeason,
} from './myplayer.js';

const stages = [
  ['college', 'College finale'], ['combine', 'NFL Combine'], ['draft', 'Draft night'], ['rookie', 'Pro career'],
];

const statLabels = {
  QB: [['completions','Completions'], ['passYards','Pass yards'], ['passTDs','Pass TD'], ['interceptions','INT thrown'], ['rushYards','Rush yards']],
  RB: [['rushAttempts','Carries'], ['rushYards','Rush yards'], ['rushTDs','Rush TD'], ['receptions','Receptions'], ['recYards','Rec yards']],
  WR: [['targets','Targets'], ['receptions','Receptions'], ['recYards','Rec yards'], ['recTDs','Rec TD']],
  LB: [['tackles','Tackles'], ['sacks','Sacks'], ['defensiveInterceptions','INT'], ['fumbleRecoveries','Recoveries']],
  CB: [['tackles','Tackles'], ['defensiveInterceptions','INT'], ['passBreakups','Breakups'], ['fumbleRecoveries','Recoveries']],
};

const controlDescriptions = {
  player: 'Control your player. The game simulates snaps you sit out and returns to your player’s camera when you’re back on the field.',
  team: 'Call plays and control the entire team from behind the offense. Your created player still earns stats and XP.',
};

const instructions = {
  QB: 'Read the coverage and use the numbered targets to pass. Scramble when the pocket breaks down.',
  RB: 'Find the running lane after the handoff. On pass plays, get open and call for the ball.',
  WR: 'Run your route, create separation, and call for the pass. The CPU quarterback reads the field.',
  LB: 'Read the run fit or drop into coverage. Use tackle, shed and pick to finish the play.',
  CB: 'Stay with your receiver or hold your zone. Use pick to make a play on the ball.',
};

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
}[c]));
const action = (id, label, className = 'primary-button') =>
  '<button type="button" class="' + className + '" data-career="' + id + '">' + escape(label) + '</button>';
const programName = team => [team?.city, team?.name].filter(Boolean).join(' ');
const statList = (position, stats = {}) => (statLabels[position] || [])
  .map(([key, label]) => [label, Number(stats?.[key]) || 0]);
const metrics = pairs => '<dl class="career-metrics">' + pairs.map(([label, value]) =>
  '<div><dt>' + escape(label) + '</dt><dd>' + escape(value) + '</dd></div>').join('') + '</dl>';

export function careerStatSummary(position, stats) {
  return metrics(statList(position, stats));
}

export function createMyPlayerHub(root, { onExit, onPlay, toast, getDifficulty = () => undefined }) {
  let career = loadCareer();
  let draftReveal = Boolean(career?.draft && !career.draftNightViewed);
  let picksRevealed = 0;
  let drill;
  let frame;
  let gamepadFrame;
  let padPressed = false;

  function save() {
    try {
      if (saveCareer(career) === false) throw new Error('Storage unavailable');
    } catch {
      toast('Your browser could not save this MyPlayer career.');
    }
  }

  function stopDrill() {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(gamepadFrame);
    frame = gamepadFrame = undefined;
    drill = undefined;
    padPressed = false;
  }

  function heading() {
    const stage = draftReveal ? 'draft' : career?.stage === 'offseason' ? 'rookie' : career?.stage;
    const current = stages.findIndex(([id]) => id === stage);
    return '<header class="career-top"><div><button type="button" class="brand" data-career="exit" aria-label="Back to Gridiron Dynasty"><span class="brand-mark" aria-hidden="true">GD</span></button><strong>MYPLAYER</strong></div>' +
        action('exit', 'Main menu', 'outline-button') + '</header>' +
      '<ol class="career-stages" aria-label="Career progress">' + stages.map(([id, name], index) =>
        '<li class="' + (index < current ? 'career-complete' : '') + '"' +
        ((index === current || (!career && index === 0)) ? ' aria-current="step"' : '') + '>' + name + '</li>').join('') + '</ol>';
  }

  function creator() {
    return '<section class="career-hero career-college"><div><p class="career-kicker">MyPlayer</p><h1>Make your name.</h1><p>Play your final college game, work out for scouts, and find out who calls your name on draft night.</p></div></section>' +
      '<form class="career-panel career-create" id="career-creator"><h2>Create your player</h2>' +
      '<div class="career-form-grid"><label>Player name<input name="name" maxlength="32" placeholder="First and last name" required autocomplete="off"></label>' +
      '<label>Jersey number<input name="number" type="number" min="0" max="99" value="12" required></label>' +
      '<label>Position<select name="position">' + Object.entries(CAREER_POSITIONS).map(([id, position]) =>
        '<option value="' + id + '">' + id + ' · ' + escape(position.label) + '</option>').join('') + '</select></label>' +
      '<label>Archetype<select name="archetype"></select></label>' +
      '<label>College<select name="programId">' + COLLEGE_PROGRAMS.map(team =>
        '<option value="' + escape(team.id) + '">' + escape(programName(team)) + '</option>').join('') + '</select></label></div>' +
      '<p class="career-archetype" aria-live="polite"></p><button class="primary-button" type="submit">Start career</button></form>';
  }

  function profile() {
    const { name, number, position, overall } = careerPlayer(career);
    return '<section class="career-panel career-profile"><div class="career-number" aria-hidden="true">' + number + '</div><div><p class="career-kicker">' +
      escape(position) + ' <span>·</span> ' + escape(CAREER_POSITIONS[position].archetypes.find(item => item.id === career.player.archetype)?.label || '') +
      '</p><h2>' + escape(name) + '</h2></div><div class="career-ovr"><strong>' + overall + '</strong><small>OVR</small></div></section>';
  }

  function story() {
    if (!career.story?.length) return '';
    return '<section class="career-panel"><h2>Career story</h2><ol class="career-story">' + career.story.slice(0, 4).map(beat =>
      '<li><h3>' + escape(beat.title) + '</h3><p>' + escape(beat.text) + '</p></li>').join('') + '</ol></section>';
  }

  function controlPicker() {
    return '<fieldset class="career-control"><legend>Game controls</legend><div class="career-control-picker">' +
      [['player','Player Lock'], ['team','Full Team']].map(([id,label]) =>
        '<label><input type="radio" name="career-control" value="' + id + '"' + (career.control === id ? ' checked' : '') +
        '><span>' + label + '</span></label>').join('') +
      '</div><p>' + controlDescriptions[career.control] + '</p>' +
      (career.control === 'player' ? '<p class="career-position-help">' + instructions[career.player.position] + '</p>' : '') + '</fieldset>';
  }

  function fixture() {
    const upcoming = careerFixture(career);
    if (!upcoming) return '';
    const college = career.stage === 'college';
    const title = college ? 'One last Saturday' : 'Week ' + career.week;
    const yourTeam = upcoming[upcoming.userTeam];
    const opponent = upcoming[upcoming.userTeam === 'home' ? 'away' : 'home'];
    return '<section class="career-hero ' + (college ? 'career-college' : 'career-pro') + '"><div><p class="career-kicker">' +
      (college ? upcoming.title : 'Season ' + career.season) +
      '</p><h1>' + escape(title) + '</h1><p>' + (college ? 'One full rivalry game. Scouts are watching every quarter.' : 'Take the field and build your season.') +
      '</p></div></section><section class="career-panel"><h2>Matchup</h2><div class="career-matchup"><strong>' +
      escape(programName(yourTeam)) + '</strong><span>' + (upcoming.userTeam === 'home' ? 'vs' : 'at') + '</span><strong>' +
      escape(programName(opponent)) + '</strong></div>' + controlPicker() + difficultySelect(getDifficulty(),{persistent:true}) + action('play', college ? 'Play college finale' : 'Play game') + '</section>';
  }

  function projection() {
    const value = draftProjection(career);
    return '<section class="career-panel career-projection"><h2>Scouting report</h2>' + metrics([
      ['Projection', value.label], ['Pick range', value.range], ['Stock', value.score],
    ]) + '</section>';
  }

  function interview() {
    return '<section class="career-panel"><h2>Team interview</h2>' +
      (career.interview ? '<p>Answer on record · ' + escape(career.interview.label) + '</p>' :
        '<p>A scout asks what you’ll bring to a pro locker room. Your answer can affect your draft stock and early coach trust.</p><div class="career-interviews">' +
        CAREER_INTERVIEWS.map(choice => '<button type="button" class="outline-button" data-interview="' + escape(choice.id) +
          '"><strong>' + escape(choice.label) + '</strong><small>' + escape(choice.description) + '</small></button>').join('') + '</div>') + '</section>';
  }

  function combine() {
    return '<section class="career-hero career-combine"><div><p class="career-kicker">Indianapolis</p><h1>NFL Combine</h1><p>Put a number on the game tape. Hit the target zone in each rep to move up draft boards.</p></div></section>' +
      '<section class="career-panel"><h2>Workouts</h2><div class="career-drills">' + COMBINE_EVENTS.map(event => {
        const result = career.combine?.[event.id];
        return '<article><h3>' + escape(event.name) + '</h3><p>' + escape(event.description) + '</p>' +
          (result ? '<strong class="career-drill-result">' + escape(result.display || result.result) + '</strong>' +
            (result.scoutNote ? '<p>' + escape(result.scoutNote) + '</p>' : '') :
            '<button type="button" class="outline-button" data-drill="' + escape(event.id) + '">Start drill</button>') + '</article>';
      }).join('') + '</div></section>' + interview();
  }

  function drillView() {
    const { event, markers, started } = drill;
    const begin = Math.max(0, event.target - event.tolerance);
    const end = Math.min(1, event.target + event.tolerance);
    return '<section class="career-panel career-workout"><p class="career-kicker">NFL Combine · Rep ' + (markers.length + 1) + ' of ' + event.attempts +
      '</p><h1>' + escape(event.name) + '</h1><p>' + escape(event.description) +
      '</p><p>Start a rep, then stop the marker in the highlighted zone.</p>' +
      '<div class="career-timing" aria-hidden="true"><span style="left:' + begin * 100 + '%;width:' + (end - begin) * 100 + '%"></span><b></b></div>' +
      '<p class="career-rep-result" aria-live="polite">' + (markers.length ? 'Last rep · ' +
        Math.round(scoreCombineRep(event.id, markers.at(-1))) + '/100' : 'Ready') + '</p>' +
      '<div class="career-actions">' + action('back-drill', 'Back to workouts', 'outline-button') +
      action('rep', started ? 'Lock in' : 'Start rep') + '</div></section>';
  }

  function draftScreen() {
    return '<section class="career-hero career-draft"><div><p class="career-kicker">Draft night</p><h1>Wait for the call.</h1><p>Your college tape and combine scores are in. The draft is on the clock.</p></div></section>' +
      '<section class="career-panel"><h2>In the green room</h2><p>The draft order and each club’s positional needs determine where you land.</p>' +
      action('draft', 'Start draft night') + '</section>' + (!career.interview ? interview() : '');
  }

  function draftResult() {
    const pick = career.draft;
    const board = pick.board || [];
    if (picksRevealed <= board.length) {
      const onClock = board[picksRevealed] || pick;
      return '<section class="career-hero career-draft"><div><p class="career-kicker">Round ' + onClock.round +
        ' · Pick ' + onClock.overall + '</p><h1>On the clock</h1><p>' + escape(programName(onClock.team)) +
        ' are on the clock.</p></div></section><section class="career-panel"><h2>Draft board</h2><ol class="career-draft-board" aria-live="polite">' +
        board.slice(0,picksRevealed).map(selection => '<li><span>#' + selection.overall + ' · ' +
          escape(selection.team.abbr || programName(selection.team)) + '</span><strong>' + escape(selection.name) +
          ' · ' + escape(selection.position) + '</strong></li>').join('') + '</ol><div class="career-actions">' +
        action('next-pick',picksRevealed === board.length ? 'Hear the pick' : 'Announce pick') +
        (picksRevealed < board.length ? action('skip-picks', 'Skip to my pick','outline-button') : '') + '</div></section>';
    }
    const team = typeof pick.team === 'string' ? pick.team : programName(pick.team);
    return '<section class="career-hero career-draft career-announcement"><div><p class="career-kicker">Round ' + pick.round + ' · Pick ' + pick.overall +
      '</p><h1>' + escape(team) + '</h1><p>' + escape(pick.headline || 'Welcome to the league.') + '</p></div></section>' +
      '<section class="career-panel"><h2>The call</h2><p>' + escape(pick.text) + '</p>' + (pick.contract ? metrics([
        ['Rookie deal', pick.contract.years + ' years'], ['Contract value', '$' + pick.contract.value.toFixed(2) + 'M'],
      ]) : '') + action('pro', 'Enter rookie season') + '</section>';
  }

  function seasonProgress() {
    const stats = career.seasonStats?.stats || career.seasonStats || {};
    const games = (career.history || []).filter(result => result.season === career.season && result.week > 0);
    return '<section class="career-panel"><h2>Season ' + career.season + '</h2>' +
      metrics([['Record', games.filter(result => result.outcome === 'Win').length + '–' + games.filter(result => result.outcome === 'Loss').length +
        (games.some(result => result.outcome === 'Tie') ? '–' + games.filter(result => result.outcome === 'Tie').length : '')],
      ['Coach trust', career.coachTrust], ['Career XP', career.xp]]) + careerStatSummary(career.player.position, stats) +
      (games.length ? '<div class="career-game-log"><h3>Game log</h3><ol>' + games.slice(0, 8).map(game =>
        '<li><span>Wk ' + escape(game.week) + ' · ' + escape(programName(game.opponent)) + '</span><strong>' + escape(game.teamScore) +
        '–' + escape(game.opponentScore) + ' · ' + escape(game.grade) + '</strong></li>').join('') + '</ol></div>' : '') + '</section>';
  }

  function goals() {
    return '<section class="career-panel"><h2>Weekly goals</h2><ul class="career-goals">' + careerGoals(career).map(goal =>
      '<li><div><strong>' + escape(goal.label) + '</strong><small>+' + escape(goal.reward) + ' XP</small></div><span>' +
      escape(goal.value) + '/' + escape(goal.target) + '</span></li>').join('') + '</ul></section>';
  }

  function attributes() {
    return '<section class="career-panel"><h2>Player upgrades</h2><p>' + career.skillPoints + ' skill point' + (career.skillPoints === 1 ? '' : 's') +
      ' available</p><ul class="career-upgrades">' + careerUpgrades(career).map(item =>
        '<li><strong>' + escape(item.label) + '</strong><span>' + item.value + '</span><button type="button" class="outline-button" data-upgrade="' +
        escape(item.key) + '"' + (item.available ? '' : ' disabled') + ' aria-label="Upgrade ' + escape(item.label) + ' for ' + item.cost +
        ' skill points">+' + item.cost + ' SP</button></li>').join('') + '</ul></section>';
  }

  function afterCollege() {
    const result = career.college.result;
    if (!result) return '';
    return '<section class="career-panel"><h2>College game tape</h2>' + metrics([
      ['Final score', result.teamScore + '–' + result.opponentScore], ['Grade', result.grade], ['XP earned', '+' + result.xp],
    ]) + careerStatSummary(career.player.position, result.stats) + '</section>';
  }

  function updateArchetype(form, positionChanged = false) {
    const archetypes = CAREER_POSITIONS[form.position.value].archetypes;
    if (positionChanged) form.archetype.innerHTML = archetypes.map(item =>
      '<option value="' + escape(item.id) + '">' + escape(item.label) + '</option>').join('');
    form.querySelector('.career-archetype').textContent = archetypes.find(item => item.id === form.archetype.value)?.description || '';
  }

  function render() {
    let primary, side = '';
    if (!career) {
      root.innerHTML = heading() + creator();
      updateArchetype(root.querySelector('form'), true);
      return;
    }
    if (drill) {
      root.innerHTML = heading() + drillView();
      root.querySelector('[data-career="rep"]').focus({ preventScroll:true });
      return;
    }
    if (draftReveal) primary = draftResult();
    else if (career.stage === 'college') primary = fixture();
    else if (career.stage === 'combine' || career.stage === 'draft') {
      primary = career.stage === 'combine' ? combine() : draftScreen();
      side += projection() + afterCollege();
    } else {
      primary = career.stage === 'offseason'
        ? '<section class="career-panel"><h1>Offseason</h1><p>Your season is in the books. Invest your skill points and prepare for the next year.</p>' +
          action('season', 'Start next season') + '</section>' + seasonProgress()
        : fixture() + seasonProgress();
      side += (career.stage === 'offseason' ? '' : goals()) + attributes();
    }
    root.innerHTML = heading() + '<div class="career-layout"><div class="career-main">' + primary +
      '</div><aside class="career-side">' + profile() + side + story() + '</aside></div>';
  }

  function drawMarker(now) {
    if (!drill?.started) return;
    const elapsed = (now - drill.started) / 1000 * drill.event.speed;
    const loop = elapsed % 2;
    drill.marker = loop <= 1 ? loop : 2 - loop;
    root.querySelector('.career-timing b').style.left = (drill.marker * 100) + '%';
    frame = requestAnimationFrame(drawMarker);
  }

  function toggleRep() {
    if (!drill) return;
    if (!drill.started) {
      drill.started = performance.now();
      drill.marker = 0;
      root.querySelector('[data-career="rep"]').textContent = 'Lock in';
      frame = requestAnimationFrame(drawMarker);
      return;
    }
    cancelAnimationFrame(frame);
    drill.markers.push(drill.marker);
    drill.started = 0;
    if (drill.markers.length < drill.event.attempts) {
      render();
      return;
    }
    recordCombineEvent(career, drill.event.id, drill.markers);
    stopDrill();
    save();
    render();
    root.querySelector('h1')?.scrollIntoView({block:'start'});
  }

  function watchGamepad() {
    if (!drill) return;
    const gamepads = Array.from(navigator.getGamepads?.() ?? []);
    const pressed = gamepads.some(pad => pad?.connected && pad.buttons[0]?.pressed);
    if (pressed && !padPressed) toggleRep();
    padPressed = pressed;
    if (drill) gamepadFrame = requestAnimationFrame(watchGamepad);
  }

  root.addEventListener('submit', event => {
    if (event.target.id !== 'career-creator') return;
    event.preventDefault();
    const form = event.target;
    if (!form.elements.namedItem('name').value.trim()) return toast('Enter a player name.');
    career = createCareer({ ...Object.fromEntries(new FormData(form)), number:Number(form.number.value), control:'player' });
    save();
    render();
    scrollTo(0,0);
  });

  root.addEventListener('change', event => {
    const form = event.target.closest('#career-creator');
    if (form && ['position','archetype'].includes(event.target.name)) {
      updateArchetype(form, event.target.name === 'position');
    }
    if (career && event.target.name === 'career-control') {
      career.control = event.target.value;
      save();
      root.querySelector('.career-control p').textContent = controlDescriptions[career.control];
      const help = root.querySelector('.career-position-help');
      if (help) help.hidden = career.control !== 'player';
      else if (career.control === 'player') {
        const detail = document.createElement('p');
        detail.className = 'career-position-help';
        detail.textContent = instructions[career.player.position];
        root.querySelector('.career-control').append(detail);
      }
    }
  });

  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { career: command, drill: eventId, interview: choice, upgrade } = button.dataset;
    if (command === 'exit') {
      stopDrill();
      onExit();
      return;
    }
    if (!career) return;
    if (command === 'play') {
      const upcoming = careerFixture(career);
      onPlay(upcoming, careerPlayer(career));
      return;
    }
    if (eventId) {
      const workout = COMBINE_EVENTS.find(item => item.id === eventId);
      if (!workout || career.combine?.[eventId]) return;
      drill = {event:workout, markers:[], started:0, marker:0};
      render();
      watchGamepad();
      return;
    }
    if (command === 'rep') return toggleRep();
    if (command === 'back-drill') stopDrill();
    if (choice) careerInterview(career, choice);
    if (command === 'draft') {
      draftReveal = Boolean(draftProspect(career));
      picksRevealed = 0;
    }
    if (command === 'next-pick') picksRevealed++;
    if (command === 'skip-picks') picksRevealed = (career.draft.board?.length || 0) + 1;
    if (command === 'pro') {
      draftReveal = false;
      career.draftNightViewed = true;
    }
    if (command === 'season') advanceCareerSeason(career);
    if (upgrade) upgradeCareerRating(career, upgrade);
    save();
    render();
    if (['draft','season','pro','next-pick','skip-picks'].includes(command)) {
      scrollTo(0,0);
      root.querySelector('h1')?.setAttribute('tabindex','-1');
      root.querySelector('h1')?.focus({preventScroll:true});
    }
  });

  return {
    show:render,
    finish(match) {
      if (!career || !match.myPlayer) return;
      const result = recordCareerGame(career, match);
      save();
      return result;
    },
    setControl(control) {
      if (!career) return;
      career.control = control;
      save();
    },
  };
}
