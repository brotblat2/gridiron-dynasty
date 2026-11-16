const profiles = [
  { id:'rookie', label:'Rookie', description:'Slower pursuit, more time to throw, and a slower kick meter.',
    defenseSpeed:.93, cpuSpeed:.97, reaction:.16, throwDelay:.22, cpuRead:2.5, tackle:-.07,
    scoutMinimum:4, scoutThreshold:.65, scoutCrossFormation:.76, playVariety:1.12, kickTempo:.88, kickPower:-.06, kickError:1.55 },
  { id:'pro', label:'Pro', description:'Balanced CPU play and standard kicking timing.',
    defenseSpeed:1, cpuSpeed:1, reaction:0, throwDelay:0, cpuRead:1.6, tackle:0,
    scoutMinimum:3, scoutThreshold:.65, scoutCrossFormation:.76, playVariety:1, kickTempo:1, kickPower:0, kickError:1 },
  { id:'all-pro', label:'All-Pro', description:'Faster pursuit, tighter coverage, and more precise CPU kicks.',
    defenseSpeed:1.055, cpuSpeed:1.035, reaction:-.055, throwDelay:-.12, cpuRead:.85, tackle:.07,
    scoutMinimum:3, scoutThreshold:.65, scoutCrossFormation:.76, playVariety:.86, kickTempo:1.07, kickPower:.022, kickError:.73 },
  { id:'legend', label:'Legend', description:'Fastest reactions, sharper QB reads, quicker adjustment to repeated plays, and the fastest kick meter.',
    defenseSpeed:1.10, cpuSpeed:1.065, reaction:-.11, throwDelay:-.20, cpuRead:.36, tackle:.12,
    scoutMinimum:2, scoutThreshold:.61, scoutCrossFormation:.71, playVariety:.52, kickTempo:1.17, kickPower:.045, kickError:.47 },
];

export const DEFAULT_DIFFICULTY = 'pro';
export const DIFFICULTIES = Object.freeze(Object.fromEntries(profiles.map(profile => [profile.id, Object.freeze(profile)])));

export function difficultyProfile(value) {
  return Object.hasOwn(DIFFICULTIES, value) ? DIFFICULTIES[value] : DIFFICULTIES[DEFAULT_DIFFICULTY];
}

export function difficultySelect(value, { persistent = false, describe = false } = {}) {
  const profile = difficultyProfile(value);
  const options = profiles.map(({id,label}) => `<option value="${id}"${profile.id === id ? ' selected' : ''}>${label}</option>`).join('');
  return `<label class="difficulty-picker">Difficulty<select name="difficulty"${persistent ? ' data-difficulty-default' : ''}
    ${describe ? ' aria-describedby="difficulty-description"' : ''}>${options}</select></label>` +
    (describe ? `<p class="difficulty-description" id="difficulty-description">${profile.description}</p>` : '');
}
