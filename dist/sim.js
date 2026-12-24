import { difficultyProfile } from './difficulty.js'
import { availableJersey, jerseyNumber, rosterJerseys } from './jerseys.js'
import { offenseById, defenseById, offensiveAlignments } from './playbook.js'

const SIDELINE = 26.666
const END_LINE = 110
const SNAPSHOT_STEP = 1 / 60
const clamp = (n, low, high) => Math.max(low, Math.min(high, n))
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const otherTeam = team => team === 'home' ? 'away' : 'home'
const emptyInput = Object.freeze({})
const humanTeam = (play, team) => play.multiplayer || team === play.userTeam
const moveInput = ({ x, z, sprint }) => ({ x, z, sprint })

export function controlledPlayerId(play, team = play.userTeam) {
  return play.controlledIds?.[team] ?? (team === play.userTeam ? play.controlledId : null)
}

export function setControlledPlayer(play, team, id) {
  if (play.controlledIds) play.controlledIds[team] = id
  if (team === play.userTeam) play.controlledId = id
}

const isControlled = (play, player) => player.id === controlledPlayerId(play, player.team)
const hasDirection = input => Math.abs(input.x || 0) + Math.abs(input.z || 0) > 0.12
const offensiveLine = ['LT', 'LG', 'C', 'RG', 'RT']
const defensiveLine = ['DE', 'DT']
const eligible = ['WR', 'TE', 'RB']
const offenseFormation = [
  ['QB', 'qb', 0, -3.6, 12],
  ['RB', 'rb', -0.6, -6.5, 28, 4],
  ['WR', 'x', -20.5, -0.35, 18, 0],
  ['WR', 'slot', -10, -0.9, 11, 1],
  ['TE', 'te', 5, -0.65, 87, 2],
  ['WR', 'z', 20.5, -0.45, 84, 3],
  ['LT', 'lt', -3.55, -0.12, 71],
  ['LG', 'lg', -1.8, -0.12, 66],
  ['C', 'c', 0, -0.12, 62],
  ['RG', 'rg', 1.8, -0.12, 73],
  ['RT', 'rt', 3.55, -0.12, 77],
]
const defenseFormation = [
  ['DE', 'le', -4.3, 1.25, 91],
  ['DT', 'ldt', -1.5, 1.08, 98],
  ['DT', 'rdt', 1.45, 1.08, 96],
  ['DE', 're', 4.35, 1.25, 94],
  ['OLB', 'will', -7.7, 4.6, 54],
  ['MLB', 'mike', -0.25, 4.65, 55],
  ['OLB', 'sam', 7.7, 4.6, 56],
  ['CB', 'lcb', -19.7, 4.7, 24],
  ['CB', 'rcb', 19.7, 4.7, 21],
  ['FS', 'fs', -9.7, 12.7, 31],
  ['SS', 'ss', 9.7, 11.8, 33],
]
const baseSpeed = {
  QB: 6.6, RB: 8.6, WR: 8.8, TE: 7.7, LT: 5.5, LG: 5.3, C: 5.2,
  RG: 5.3, RT: 5.5, DE: 7.3, DT: 6.35, OLB: 7.8, MLB: 7.55,
  CB: 8.55, FS: 8.35, SS: 8.1,
}
const rosterPosition = {
  LT: 'OL', LG: 'OL', C: 'OL', RG: 'OL', RT: 'OL', DE: 'DL', DT: 'DL',
  OLB: 'LB', MLB: 'LB', FS: 'S', SS: 'S',
}
const avatarSlots = { QB: 'qb', RB: 'rb', WR: 'x', LB: 'mike', CB: 'lcb' }
const manTargets = { lcb: 0, will: 1, sam: 2, rcb: 3, mike: 4 }
const runGaps = { will: -8, mike: 0.8, sam: 8, lcb: -18, rcb: 18, fs: -10, ss: 11 }
function seededRandom(seed) {
  const str = String(seed ?? 1)
  let state = 2166136261
  for (const char of str) {
    state = Math.imul(state ^ char.charCodeAt(0), 16777619)
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function rosterMap(ratings) {
  const roster = Array.isArray(ratings) ? ratings : ratings?.players || []
  const positions = new Map()
  for (const player of roster) {
    if (player.injured || (player.injuryWeeks || 0) > 0) continue
    const position = player.position || player.role
    if (!positions.has(position)) positions.set(position, [])
    positions.get(position).push(player)
  }
  for (const candidates of positions.values()) {
    candidates.sort((a, b) => (a.depthSlot ?? Infinity) - (b.depthSlot ?? Infinity)
      || (b.overall || b.rating || 0) - (a.overall || a.rating || 0))
  }
  return positions
}

function unitRating(ratings, player, side, key, defaultRating = 74) {
  const positional = ratings?.positions?.[player.role] ?? ratings?.[player.role]
  const values = [
    player.roster?.ratings?.[key], player.roster?.attributes?.[key], player.roster?.[key],
    positional?.[key], ratings?.[key], player.roster?.overall, player.roster?.rating,
    typeof positional === 'number' ? positional : positional?.overall, ratings?.[side], ratings?.overall,
    typeof ratings === 'number' ? ratings : null,
  ]
  return clamp(values.find(value => typeof value === 'number') ?? defaultRating, 35, 99)
}

function makeUnit(formation, team, yard, side, ratings, defense, formationSide, alignment = {}, avatar, reserved) {
  const jerseys = rosterJerseys(ratings, reserved)
  const usedNumbers = new Set(jerseys.values())
  if (reserved !== undefined) usedNumbers.add(reserved)
  const candidates = rosterMap(ratings)
  const usage = new Map()
  return formation.map(([role, slot, baseX, depth, defaultNumber, receiverIndex]) => {
    const x = (alignment[slot]?.[0] ?? baseX) * formationSide
    const position = rosterPosition[role] || role
    const used = usage.get(position) || 0
    const isAvatar = avatar?.slot === slot
    const roster = isAvatar ? avatar.profile : (candidates.get(position) || candidates.get(role))?.[used]
    if (!isAvatar) usage.set(position, used + 1)
    let preSnapDepth = alignment[slot]?.[1] ?? depth
    if (side === 'defense') {
      if (defense.press && role === 'CB') preSnapDepth = 2.15
      if (defense.formation === 'Goal Line' && !defense.rush?.includes(slot)) preSnapDepth = Math.min(5.9,preSnapDepth)
      if (defense.rush?.includes(slot)) preSnapDepth = role === 'FS' || role === 'SS' ? 5.1 : 2.1
      if (defense.id === 'cover-3' && slot === 'ss') preSnapDepth = 8.4
      if (defense.id === 'cover-4' || defense.id === 'prevent') {
        if (role === 'CB') preSnapDepth = 7.6
        if (role === 'FS' || role === 'SS') preSnapDepth = 15.2
      }
    }
    const z = clamp(yard + preSnapDepth, -8.8, END_LINE - 1)
    const number = (isAvatar ? reserved : jerseys.get(roster)) ?? availableJersey(defaultNumber, usedNumbers)
    usedNumbers.add(number)
    const player = {
      id: `${team}-${slot}`, team, role, slot, roster, rosterId: roster?.id, name: roster?.name, isAvatar,
      number, receiverIndex, x, z, y: 0, vx: 0, vz: 0,
      facing: side === 'offense' ? 0 : Math.PI, action: 'stance', actionTimer: 0, cooldown: 0, contact: 0,
      actionProgress: 0, stamina: 1,
      startX: x, startZ: z, goal: null, routeIndex: 0,
    }
    player.rating = unitRating(ratings, player, side, 'overall')
    player.speed = baseSpeed[role] * (0.90 + unitRating(ratings, player, side, 'speed') / 740)
    player.ratings = Object.fromEntries(
      ['passing', 'catching', 'blocking', 'rushing', 'tackling', 'coverage', 'passRush'].map(
        attribute => [attribute, unitRating(ratings, player, side, attribute)],
      ),
    )
    return player
  })
}

function worldRoute(points, yard, formationSide) {
  return points.map(([x, depth], index) => ({
    x: clamp(x * formationSide, -24.9, 24.9),
    z: clamp(yard + depth, -8.5, 108.6 - Math.min(index, 4) * 0.18),
  }))
}

const hotRoutes = {
  go: { name: 'Go', path: x => [[x, 8], [x, 34]] },
  slant: { name: 'Slant', path: (x, side) => [[x, 3], [x - side * 8, 10], [x - side * 16, 17]] },
  out: { name: 'Out', path: (x, side) => [[x, 8], [x + side * 4, 9], [x + side * 11, 9]] },
  in: { name: 'Dig', path: (x, side) => [[x, 12], [x - side * 5, 13], [x - side * 18, 13]] },
  curl: { name: 'Curl', path: (x, side) => [[x, 10], [x - side * 2, 8]] },
  post: { name: 'Post', path: (x, side) => [[x, 11], [x - side * 9, 21], [x - side * 17, 33]] },
  corner: { name: 'Corner', path: (x, side) => [[x - side * 2, 9], [x + side * 5, 17], [x + side * 10, 27]] },
  flat: { name: 'Flat', path: (x, side) => [[x + side * 5, 0], [x + side * 14, 2]] },
  drag: { name: 'Drag', path: (x, side) => [[x, 3], [x - side * 8, 4], [x - side * 29, 5]] },
}

export const HOT_ROUTES = [
  { id: 'default', name: 'Original' },
  ...Object.entries(hotRoutes).map(([id, route]) => ({ id, name: route.name })),
]

function makeRoutes(play) {
  return play.receivers.map((player, index) => {
    const set = play.concept.routes
    const hot = set && Object.hasOwn(hotRoutes, play.hotRoutes[index]) ? hotRoutes[play.hotRoutes[index]] : null
    const x = player.x * play.formationSide
    const layout = hot?.path(x, x === 0 ? 1 : Math.sign(x)) || set?.[index] || (index === 4
      ? play.concept.run
      : [[player.x * play.formationSide, 2.8], [player.x * play.formationSide * 0.94, 6.5], [player.x * play.formationSide * 0.89, 10]])
    const points = worldRoute(layout, play.yard, play.formationSide)
    player.route = points
    return { receiverIndex: index, playerId: player.id, points: [{ x: player.x, z: player.z }, ...points] }
  })
}

export function adjustHotRoute(play, index, routeId, team = play.userTeam) {
  if (play.phase !== 'pre' || play.offense !== team || !humanTeam(play, team) || !play.concept.routes || !Number.isInteger(index) ||
      !play.receivers[index] || (routeId !== 'default' && !Object.hasOwn(hotRoutes, routeId))) return false
  if (routeId === 'default') delete play.hotRoutes[index]
  else play.hotRoutes[index] = routeId
  play.routes = makeRoutes(play)
  return true
}

export function changePlayAtLine(play, id, team = play.userTeam) {
  const concept = Object.hasOwn(offenseById, id) ? offenseById[id] : null
  if (play.phase !== 'pre' || play.offense !== team || !humanTeam(play, team) || !concept || concept.formation !== play.concept.formation) return false
  if (play.playId === id) return true
  play.playId = id
  play.concept = concept
  play.isRun = Boolean(concept.run)
  play.hotRoutes = {}
  play.routes = makeRoutes(play)
  return true
}

export function sendMotion(play, team = play.userTeam) {
  if (play.phase !== 'pre' || play.offense !== team || !humanTeam(play, team) || play.motion?.active) return false
  const candidates = ['slot', 'z', 'te', 'x'].map(s => play.attackers.find(p => p.slot === s)).filter(Boolean)
  const mover = candidates.find(p => !p.motioned) || candidates[0]
  if (!mover) return false
  const targetX = clamp(-mover.x * 0.78, -21.5, 21.5)
  if (Math.abs(targetX - mover.x) < 3) return false
  let tracker = null
  if (play.defense.man) {
    tracker = play.defenders.find(d => manTargets[d.slot] === mover.receiverIndex && !play.defense.rush?.includes(d.slot))
  }
  play.motion = {
    active: true, playerId: mover.id, fromX: mover.x, toX: targetX,
    z: Math.min(mover.z, play.yard - 1.15), elapsed: 0, duration: 0.72,
    defenderId: tracker?.id || null, defenderFromX: tracker?.x ?? 0,
  }
  mover.motioned = true
  showEvent(play, `${mover.name?.split(' ').at(-1) || mover.role} in motion`)
  return true
}

export function stepPreSnapMotion(play, dt) {
  const m = play?.motion
  if (!m || !m.active) return
  const mover = play.playerById[m.playerId]
  if (!mover) { m.active = false; return }
  m.elapsed = Math.min(m.duration, m.elapsed + dt)
  const t = m.elapsed / m.duration
  const smooth = t * t * (3 - 2 * t)
  const nextX = m.fromX + (m.toX - m.fromX) * smooth
  mover.vx = (nextX - mover.x) / Math.max(0.01, dt)
  mover.vz = 0
  mover.x = nextX
  mover.z = m.z
  mover.startX = nextX
  mover.startZ = m.z
  mover.facing = Math.sign(m.toX - m.fromX) * (Math.PI / 2)
  mover.action = t < 1 ? 'run' : 'stance'
  if (m.defenderId) {
    const def = play.playerById[m.defenderId]
    if (def) {
      const defToX = clamp(m.toX * 0.92, -23.5, 23.5)
      const defNextX = m.defenderFromX + (defToX - m.defenderFromX) * smooth
      def.vx = (defNextX - def.x) / Math.max(0.01, dt)
      def.x = defNextX
      def.startX = defNextX
      def.action = t < 1 ? 'run' : 'stance'
    }
  }
  if (t >= 1) {
    m.active = false
    mover.vx = 0
    mover.facing = 0
    mover.action = 'stance'
    if (m.defenderId && play.playerById[m.defenderId]) {
      play.playerById[m.defenderId].vx = 0
      play.playerById[m.defenderId].facing = Math.PI
      play.playerById[m.defenderId].action = 'stance'
    }
    play.routes = makeRoutes(play)
  }
}

export function setPassProtection(play, mode, team = play.userTeam) {
  if (play.phase !== 'pre' || play.offense !== team || !humanTeam(play, team)) return false
  if (!['standard', 'slide-left', 'slide-right', 'max-protect'].includes(mode)) return false
  play.passPro = mode
  const labels = { standard: 'Standard protection', 'slide-left': 'Slide protection left', 'slide-right': 'Slide protection right', 'max-protect': 'Max protect (RB blocks)' }
  showEvent(play, labels[mode])
  return true
}

export function setDefenseAdjustment(play, adjustment, team = play.userTeam) {
  if (play.phase !== 'pre' || play.offense === team || !humanTeam(play, team)) return false
  play.defenseAdjust ??= {}
  play.lastDefenseAdjustment = adjustment
  if (adjustment === 'pinch-dl') {
    for (const d of play.defenders) {
      if (defensiveLine.includes(d.role)) {
        d.x = clamp(d.x * 0.72, -6, 6)
        d.startX = d.x
      }
    }
    play.defenseAdjust.dl = 'pinch'
    showEvent(play, 'D-Line pinched')
    return true
  }
  if (adjustment === 'spread-dl') {
    for (const d of play.defenders) {
      if (defensiveLine.includes(d.role)) {
        d.x = clamp(d.x * 1.32 + Math.sign(d.x || 1) * 0.65, -9.5, 9.5)
        d.startX = d.x
      }
    }
    play.defenseAdjust.dl = 'spread'
    showEvent(play, 'D-Line spread')
    return true
  }
  if (adjustment === 'press') {
    for (const d of play.defenders) {
      if (d.role === 'CB') {
        d.z = clamp(play.yard + 1.85, 0, END_LINE - 1)
        d.startZ = d.z
      }
    }
    play.defenseAdjust.coverage = 'press'
    showEvent(play, 'Coverage: Press')
    return true
  }
  if (adjustment === 'cushion') {
    for (const d of play.defenders) {
      if (d.role === 'CB' || d.role === 'FS' || d.role === 'SS') {
        d.z = clamp(d.z + 3.1, play.yard + 4, END_LINE - 1)
        d.startZ = d.z
      }
    }
    play.defenseAdjust.coverage = 'cushion'
    showEvent(play, 'Coverage: Give cushion')
    return true
  }
  if (adjustment === 'show-blitz') {
    for (const d of play.defenders) {
      if (['FS', 'SS', 'OLB', 'MLB'].includes(d.role)) {
        d.z = clamp(play.yard + 3.4, play.yard + 1.2, END_LINE - 1)
        d.startZ = d.z
      }
    }
    play.defenseAdjust.shell = 'show-blitz'
    showEvent(play, 'Showing blitz')
    return true
  }
  if (adjustment === 'qb-spy') {
    play.qbSpy = !play.qbSpy
    showEvent(play, play.qbSpy ? 'MLB assigned QB Spy' : 'QB Spy cleared')
    return true
  }
  return false
}


function alignScoutDefense(defenders, attackers, plan, side, yard) {
  if (!plan) return;
  const lineSlots=['will','mike','sam'];
  if (plan.kind==='inside' || plan.kind==='edge') {
    const near=plan.lane<0?'will':'sam';
    for (const player of defenders) {
      if (!lineSlots.includes(player.slot)) continue;
      if (plan.kind==='edge' && player.slot===near) player.x+=Math.sign(plan.lane)*3.5*side;
      else if (plan.kind==='inside') {
        player.x=player.x*.74+clamp(plan.lane,-4,4)*side*.35;
        player.z=Math.max(yard+2.6,player.z-1.55);
      }
      player.startX=player.x;
      player.startZ=player.z;
    }
    return;
  }
  if (plan.kind==='scramble') return;
  const slot=plan.kind==='deep' && plan.lane<0?'fs':'ss';
  const support=defenders.find(player=>player.slot===slot);
  const deep=plan.kind==='deep';
  const lane=plan.kind==='crossing'?clamp(plan.lane,-10,10):plan.lane;
  support.x=support.x*.15+lane*side*.85;
  support.z=clamp(yard+(deep?Math.max(14,plan.depth*.77):Math.min(9,Math.max(3.5,plan.depth*.72))),yard+.5,106);
  support.startX=support.x;
  support.startZ=support.z;

  const receiver=attackers.find(player=>player.receiverIndex===plan.target && plan.target!==undefined);
  const primary=receiver && defenders.find(player=>manTargets[player.slot]===plan.target);
  if (primary) {
    primary.x=clamp(receiver.x*.84+lane*side*.16,-24.5,24.5);
    primary.z=Math.min(106,yard+(deep?8:2.6));
    primary.startX=primary.x;
    primary.startZ=primary.z;
  }
  return {...plan,slot,lane,primary:primary?.slot};
}

export function createPlay(options = {}) {
  const requestedYard = Number(options.yard ?? 25)
  const yard = Number.isFinite(requestedYard) ? clamp(requestedYard, 0, 100) : 25
  const offense = options.offense === 'away' ? 'away' : 'home'
  const userTeam = options.userTeam === 'away' ? 'away' : 'home'
  const multiplayer = Boolean(options.multiplayer)
  const concept = Object.hasOwn(offenseById, options.playId) ? offenseById[options.playId] : offenseById.slants
  const defense = Object.hasOwn(defenseById, options.defenseId) ? defenseById[options.defenseId] : defenseById['cover-2']
  const { id: playId } = concept
  const { id: defenseId } = defense
  const formationSide = options.flip ? -1 : 1
  const difficulty = difficultyProfile(multiplayer ? undefined : options.difficulty)
  const profile = options.myPlayer
  const reserved = jerseyNumber(profile?.number)
  const avatar = options.specialTeams || !profile || !Object.hasOwn(avatarSlots, profile.position)
    ? null : { slot: avatarSlots[profile.position], profile }
  const attackAvatar = offense === userTeam && (!options.returnType || profile?.position === 'RB') ? avatar : null
  const defenseAvatar = offense !== userTeam ? avatar : null
  const attackers = makeUnit(offenseFormation, offense, yard, 'offense', options.offenseRatings, defense,
    formationSide, offensiveAlignments[concept.formation], attackAvatar, offense === userTeam ? reserved : undefined)
  const dbSlots = defense.formation === 'Dime' ? ['will','sam'] : defense.formation === 'Nickel' ? ['sam'] : []
  const defenders = makeUnit(defenseFormation.map(slot=>dbSlots.includes(slot[1])
    ? ['CB',slot[1],slot[2],slot[3]+1.8,slot[4]+6] : slot),
  otherTeam(offense), yard, 'defense', options.defenseRatings, defense, formationSide, {}, defenseAvatar, offense !== userTeam ? reserved : undefined)
  const tendency=!multiplayer && offense===userTeam?options.defensePlan:null;
  const defensePlan=alignScoutDefense(defenders,attackers,tendency,formationSide,yard)||tendency;
  const players = [...attackers, ...defenders]
  const playerById = Object.fromEntries(players.map(player => [player.id, player]))
  const receivers = attackers.filter(player => player.receiverIndex !== undefined)
    .sort((a, b) => a.receiverIndex - b.receiverIndex)
  const [qb, rb] = attackers
  const play = {
    yard, lineOfScrimmage: yard, offense, possession: offense, userTeam, multiplayer, playId, defenseId, formationSide, difficulty, concept, defense, defensePlan,
    players, attackers, defenders, playerById, receivers, qb, rb, routes: [], hotRoutes: {...options.hotRoutes}, elapsed: 0,
    phase: 'pre', result: null, lastEvent: '', lastEventTime: -10,
    controlledId: (offense === userTeam ? qb : defenders[5]).id,
    avatarId: players.find(player => player.isAvatar)?.id ?? null,
    playerLock: profile?.control === 'player',
    ball: { x: 0, y: 0.21, z: yard, carrierId: null, targetId: null, flight: null },
    random: seededRandom(options.seed), stats: {}, isRun: Boolean(concept.run), handoff: false,
    passThrown: false, passCaught: false, userStartedRun: false, turnover: null,
    rushBlocks: new Map(), cpuThrowTime: 1.9, qbPressure: 0, scrambled: false,
    weather: options.weather || 'clear', passPro: 'standard', defenseAdjust: {}, qbSpy: false,
  }
  if (multiplayer) play.controlledIds = { [offense]: qb.id, [otherTeam(offense)]: defenders[5].id }
  if (play.playerLock) play.controlledId = play.avatarId
  for (const player of players) {
    if (!humanTeam(play, player.team)) player.speed *= player.team === offense ? difficulty.cpuSpeed : difficulty.defenseSpeed
  }
  play.routes = makeRoutes(play)
  const readDelay = concept.fake ? 0.38 : playId === 'four-verts' ? 0.32 : 0
  play.cpuThrowTime = 1.28 + play.random() * 0.74 + readDelay + (offense === userTeam ? 0 : difficulty.throwDelay)
  return play
}

export function createReturnPlay(options = {}) {
  const punt = options.returnType === 'punt'
  const returnType = punt ? 'punt' : 'kickoff'
  const play = createPlay({ ...options, playId: 'sweep', returnType })
  play.isReturn = true
  play.returnType = returnType
  play.handoff = true
  play.handoffTime = -1.6
  play.routes = []
  const startX = clamp(Number(options.x) || 0, -25.7, 25.7)
  Object.assign(play.rb, { x: startX, z: play.yard, startX, startZ: play.yard, vx: 0, vz: 1.2 })
  const receivingSetup = [
    [0, 15], [-14, 14], [-8, 11], [8, 10], [14, 13], [-19, 20], [-12, 23], [-4, 22], [4, 22], [12, 23],
  ]
  const coverageSetup = [
    [-17, 22], [-11, 24], [10, 23], [16, 22], [-21, 26], [0, 27], [21, 26],
    [-22, 18], [22, 18], [-7, 34], [7, 33],
  ]
  let slot = 0
  for (const player of play.attackers) {
    if (player === play.rb) continue
    const [x, depth] = receivingSetup[slot++]
    Object.assign(player, { x, z: Math.min(106.8, play.yard + depth), startX: x })
  }
  for (const [index, player] of play.defenders.entries()) {
    const [x, depth] = coverageSetup[index]
    const z = Math.min(109, play.yard + depth - (punt ? 7 : 0))
    Object.assign(player, { x, z, startX: x, vx: -Math.sign(x) * 1.6, vz: -2.35 })
  }
  if (options.kickFormation) {
    const mirror = (player, previous) => Object.assign(player,{x:-previous.x,z:100-previous.z,startX:-previous.x,
      startZ:100-previous.z,vx:-previous.vx,vz:-previous.vz})
    const incoming = [...options.kickFormation.blockers]
    const depth = incoming.slice(-2).reduce((nearest,player)=>Math.abs(player.x+startX)<Math.abs(nearest.x+startX)?player:nearest)
    let blockers = incoming.filter(player=>player!==depth)
    for (const player of play.attackers.filter(player=>player!==play.rb)) mirror(player,blockers.shift())
    play.defenders.forEach((player,index)=>mirror(player,options.kickFormation.coverage[index]))
  }
  if (!punt) {
    for (const [slot,x,depth] of [['fs',-11,32],['ss',11,37]]) {
      const safety=play.defenders.find(player=>player.slot===slot);
      if (!safety) continue;
      const z=Math.min(108,play.yard+depth);
      Object.assign(safety,{x,z,startX:x,startZ:z,vx:0,vz:-1.7});
    }
  }
  snap(play)
  takeBall(play, play.rb)
  const coverage = otherTeam(play.offense)
  if (!play.playerLock && humanTeam(play, coverage)) {
    setControlledPlayer(play, coverage, nearest(play.defenders, play.rb).player.id)
  }
  setAction(play.rb,'catch',.30)
  showEvent(play, punt ? 'Punt fielded' : 'Kickoff fielded')
  return play
}

export function setPlayPlayerLock(play, locked) {
  if (play.playerLock === locked) return
  play.playerLock = locked
  if (locked) {
    play.controlledId = play.avatarId
    return
  }
  play.passRequestUntil = 0
  const carrier = play.playerById[play.ball.carrierId]
  const target = play.playerById[play.ball.targetId]
  if (carrier?.team === play.userTeam || target?.team === play.userTeam) {
    play.controlledId = (carrier?.team === play.userTeam ? carrier : target).id
  } else if (play.phase === 'live') {
    play.controlledId = nearest(play.players, play.ball.flight?.landing || carrier || play.ball,
      player => player.team === play.userTeam).player?.id ?? null
  } else {
    play.controlledId = (play.offense === play.userTeam ? play.qb : play.defenders[5]).id
  }
}

function addStat(play, player, values) {
  if (!player) return
  const key = player.rosterId ?? player.id
  play.stats[key] ||= {}
  for (const [stat, value] of Object.entries(values)) {
    play.stats[key][stat] = (play.stats[key][stat] || 0) + value
  }
}

function spotBall(play, x, y, z) {
  Object.assign(play.ball, { x, y, z })
}

function takeBall(play, player) {
  play.ball.carrierId = player.id
  play.ball.targetId = null
  play.ball.flight = null
  spotBall(play, player.x, 1.12, player.z + 0.2)
  if (!play.playerLock && humanTeam(play, player.team)) setControlledPlayer(play, player.team, player.id)
}

function showEvent(play, message) {
  play.lastEvent = message
  play.lastEventTime = play.elapsed
}

function setAction(player, action, seconds) {
  player.action = action
  player.actionTimer = seconds
  player.actionDuration = seconds
  player.actionProgress = 0
}

function snap(play) {
  if (play.motion?.active) {
    play.motion.elapsed = play.motion.duration
    stepPreSnapMotion(play, 0.016)
  }
  play.phase = 'live'
  for (const player of play.players) player.action = 'idle'
  takeBall(play, play.qb)
  addStat(play, play.playerById[play.avatarId], { snaps: 1 })
  if (!play.isReturn && play.concept.formation !== 'Singleback Ace') {
    play.snapAnimation = {from:play.yard, elapsed:0, duration:.13}
  }
  showEvent(play, 'Ball snapped')
}

function pathGoal(player) {
  const points = player.route
  if (!points?.length) return { x: player.x, z: player.z }
  while (player.routeIndex < points.length - 1 && distance(player, points[player.routeIndex]) < 1.35) {
    player.routeIndex++
  }
  return points[player.routeIndex]
}

function projectRoute(player, seconds, speed) {
  let x = player.x
  let z = player.z
  let steps = speed * seconds
  for (const goal of (player.route || []).slice(player.routeIndex)) {
    const segment = distance({ x, z }, goal)
    if (steps <= segment && segment > 0) {
      return { x: x + (goal.x - x) * steps / segment, z: z + (goal.z - z) * steps / segment }
    }
    x = goal.x
    z = goal.z
    steps -= segment
  }
  return { x, z }
}

function projectReceiver(play, player, seconds) {
  if (play.playerLock && player.isAvatar) {
    return { x: clamp(player.x + player.vx * seconds, -25.8, 25.8),
      z: clamp(player.z + player.vz * seconds, -9.4, 109.5) }
  }
  return projectRoute(player, seconds, player.speed * 0.93)
}

function nearest(players, point, filter) {
  let best = null
  let gap = Infinity
  for (const player of players) {
    if (filter && !filter(player)) continue
    const current = distance(player, point)
    if (current < gap) {
      best = player
      gap = current
    }
  }
  return { player: best, gap }
}

function setMovement(player, x, z, speed, dt, weather = 'clear') {
  const magnitude = Math.hypot(x, z)
  const cap = Math.max(1, magnitude)
  const slick = weather === 'rain' ? 0.86 : weather === 'snow' ? 0.82 : 1
  const topScale = weather === 'snow' ? 0.96 : 1
  const wantedX = x / cap * speed * topScale
  const wantedZ = z / cap * speed * topScale
  const acceleration = (player.action === 'block' ? 8.6 : 10.4) * slick
  const smoothing = 1 - Math.exp(-acceleration * dt)
  player.vx += (wantedX - player.vx) * smoothing
  player.vz += (wantedZ - player.vz) * smoothing
  if (Math.hypot(player.vx, player.vz) > 0.33 && !(['throw','fake','mesh','handoff'].includes(player.action) && player.actionTimer > 0)) {
    player.facing = Math.atan2(player.vx, player.vz)
  }
}

function goTo(player, target, speed, dt) {
  const x = target.x - player.x
  const z = target.z - player.z
  setMovement(player, x * 1.7, z * 1.7, speed, dt)
}

function setAutoAction(player, sprint = false) {
  if (player.actionTimer > 0) return
  const speed = Math.hypot(player.vx, player.vz)
  player.action = speed > 0.4 ? (sprint && speed > player.speed * 0.76 ? 'sprint' : 'run') : 'idle'
}

function executeMove(play, carrier, input) {
  const move = input.move
  if (!move || carrier.cooldown > 0 || (play.isRun && !play.handoff && carrier === play.qb)) return
  if (!['juke', 'spin', 'truck', 'dive', 'slide', 'stiff'].includes(move)) return
  if (move === 'slide' && carrier === play.qb && !play.passThrown) play.scrambled = true
  const duration = { juke: 0.36, spin: 0.46, truck: 0.4, dive: 0.43, slide: 0.48, stiff: 0.37 }[move]
  setAction(carrier, move, duration)
  carrier.cooldown = duration + 0.58
  carrier.moveSign = Math.abs(input.x || 0) > 0.18 ? Math.sign(input.x) : (carrier.x > 0 ? -1 : 1)
  carrier.moveFacing = carrier.facing
  carrier.stamina = Math.max(0.13, carrier.stamina - 0.14)
  if (move === 'dive' || move === 'slide') carrier.downOnMoveEnd = true
  showEvent(play, { juke: 'Juke', spin: 'Spin move', truck: 'Truck attempt', dive: 'Dive', slide: 'QB slide', stiff: 'Stiff arm' }[move])
}

export function playerRunSpeed(player, sprint, returning) {
  const boost=returning ? .054 : .096;
  return player.speed * (.96 + (sprint ? boost * (.72 + (player.stamina ?? 1)*.28) : 0));
}

function userMovement(play, player, input, dt) {
  const direction = player.team === play.offense ? 1 : -1
  const hasBall = play.ball.carrierId === player.id
  const moving = hasDirection(input)
  if (player.stamina <= .09) player.sprintSpent = true
  if (player.stamina >= .42) player.sprintSpent = false
  const sprint = input.sprint && moving && !player.sprintSpent
  player.stamina = clamp(player.stamina + dt * (sprint ? -.50 : input.sprint && moving ? -.025 : .32), 0, 1)
  let speed = playerRunSpeed(player,sprint,play.isReturn)
  let x = input.x || 0
  let z = input.z || 0
  if (hasBall && player === play.qb && !play.passThrown && !moving) {
    if (play.elapsed < .5) z = -.58
    if (play.concept.rollout && play.elapsed < 1.34 && !play.passWindup) {
      x = .86 * play.concept.rollout * play.formationSide
      z = play.elapsed < .88 ? -.48 : -.10
    }
  }
  if (player.actionTimer > 0) {
    if (player.action === 'throw') speed *= 0.42
    if (player.action === 'juke') {
      x = player.moveSign
      z = (z || direction) * 0.64
      speed *= 1.22
    }
    if (player.action === 'spin') {
      x = (x || player.moveSign) * 0.7
      z ||= direction * 0.66
      speed *= 0.89
    }
    if (player.action === 'truck') {
      z ||= direction
      speed *= 1.12
    }
    if (player.action === 'dive' || player.action === 'tackle') {
      x = Math.sin(player.moveFacing ?? player.facing)
      z = Math.cos(player.moveFacing ?? player.facing)
      speed *= player.actionProgress < 0.76 ? 1.26 : 0.51
    }
    if (player.action === 'slide') {
      x = Math.sin(player.moveFacing ?? player.facing) * 0.62
      z = Math.cos(player.moveFacing ?? player.facing) * 0.62
      speed *= 0.72
    }
    if (player.action === 'shed') speed *= 1.15
    if (play.isReturn && player.action === 'shed' && player.shedVector) {
      x = clamp(x*.58 + player.shedVector.x*.82,-1,1)
      z = clamp(z*.58 + player.shedVector.z*.82,-1,1)
    }
  }
  if (player.contact > 0.035 && !hasBall && player.team !== play.offense) speed *= play.isReturn ? .74 : .59
  if (!moving && hasBall && player === play.rb && play.isRun && !play.userStartedRun && play.handoff
    && play.elapsed < play.handoffTime + 0.48 && player.actionTimer <= 0) {
    goTo(player, pathGoal(player), speed, dt)
  } else {
    setMovement(player, x, z, speed, dt, play.weather)
  }
  if (hasBall && moving) play.userStartedRun = true
  setAutoAction(player, sprint)
}

function runLane(play, carrier) {
  const direction = carrier.team === play.offense ? 1 : -1
  const opponents = direction === 1 ? play.defenders : play.attackers
  const candidates = [0, -2.7, 2.7, -5.5, 5.5, -9, 9]
  let bestScore = -Infinity
  let goal = { x: carrier.x, z: carrier.z + direction * 6 }
  for (const change of candidates) {
    const x = clamp(carrier.x + change, -23.8, 23.8)
    const z = carrier.z + direction * 6.2
    let score = 1.8 - Math.abs(change) * 0.20 - Math.abs(x) * 0.015
    for (const opponent of opponents) {
      const depth = (opponent.z - carrier.z) * direction
      if (depth < -2.3 || depth > 16) continue
      const xOnLane = carrier.x + (x - carrier.x) * clamp(depth / 6.2, 0.15, 1)
      const lateralGap = Math.abs(opponent.x + opponent.vx * 0.21 - xOnLane)
      const block = opponent.contact > 0.08 ? 0.24 : 1
      score -= block * Math.max(0, 3.55 - lateralGap) * (1.35 - Math.min(depth, 13) / 15)
    }
    if (score > bestScore) {
      bestScore = score
      goal = { x, z }
    }
  }
  return goal
}

function moveRunner(play, player, dt) {
  const isHandoff = play.isRun && player === play.rb && play.handoff
  let goal
  if (isHandoff && player.z < play.yard + 2 && play.elapsed < play.handoffTime + 1.6) {
    goal = pathGoal(player)
  } else {
    if (!player.lane || play.elapsed > player.laneTime) {
      player.lane = runLane(play, player)
      player.laneTime = play.elapsed + 0.16
    }
    goal = player.lane
  }
  const direction = player.team === play.offense ? 1 : -1
  const opponents = direction === 1 ? play.defenders : play.attackers
  const threat = nearest(opponents, player, opponent => opponent.contact < 0.05
    && (opponent.z - player.z) * direction > -0.3)
  if (threat.gap < 2.7 && player.cooldown === 0 && player !== play.qb && play.random() < dt * 3.1) {
    const away = Math.sign(player.x - threat.player.x) || (player.x > 0 ? -1 : 1)
    executeMove(play, player, { x: away, move: Math.abs(player.x) < 20 ? 'juke' : 'stiff' })
  }
  if (player.action === 'juke' && player.actionTimer > 0) {
    setMovement(player, player.moveSign, direction * 0.69, player.speed * 1.12, dt)
  } else {
    goTo(player, goal, player.speed * (player.action === 'catch' && player.actionTimer > 0 ? 0.79 : 1.04), dt)
  }
  setAutoAction(player, true)
}

function fakeExchange(play, dt) {
  const { qb, rb } = play
  const side = play.concept.fake * play.formationSide
  if (play.elapsed < .31) {
    goTo(qb, { x: side * .75, z: play.yard - 3.4 }, qb.speed * .87, dt)
    goTo(rb, { x: side * .9, z: play.yard - 3.8 }, rb.speed * .70, dt)
  } else {
    const boot = play.concept.rollout
    goTo(qb, { x: (boot ?? 0) * play.formationSide * 8.8, z: play.yard - 5.7 }, qb.speed * .90, dt)
    goTo(rb, { x: side * 3.5, z: play.yard + .35 }, rb.speed * .78, dt)
  }
  if (play.elapsed >= .15 && !play.fakeStarted) {
    play.fakeStarted = true
    setAction(qb, 'fake', .47)
    setAction(rb, 'mesh', .48)
    qb.fakeSide = side
    rb.fakeSide = side
    showEvent(play, 'Play-action fake')
  }
  setAutoAction(qb)
  setAutoAction(rb)
}

export function playActionInProgress(play) {
  return Boolean(play.concept.fake && play.elapsed < .66 && play.ball.carrierId === play.qb.id)
}

function moveQuarterback(play, player, dt) {
  const carrier = play.ball.carrierId === player.id
  if (!carrier) {
    const carrierPlayer = play.playerById[play.ball.carrierId]
    if (carrierPlayer && play.possession !== play.offense) {
      pursue(play, player, carrierPlayer, dt)
      return
    }
    if (play.isReturn) {
      block(play, player, dt)
      return
    }
    const ball = carrierPlayer || play.ball
    goTo(player, { x: player.x * 0.94, z: Math.min(play.yard + 2, ball.z - 5) }, player.speed * 0.49, dt)
  } else if (play.isRun && !play.handoff) {
    const exchange = play.concept.exchange ?? (['power','sweep'].includes(play.concept.blocking) ? 1 : -.5)
    goTo(player, { x: exchange * play.formationSide, z: play.yard - 4.55 }, player.speed * 0.64, dt)
  } else {
    const pressure = nearest(play.defenders, player)
    if (player.z > play.yard + 0.1 || (play.elapsed > 3.65 && pressure.gap < 5)) {
      moveRunner(play, player, dt)
      return
    }
    const rollout = (play.concept.rollout || 0) * play.formationSide * 8.5
    const x = pressure.gap < 3.7 ? clamp(player.x + (player.x >= pressure.player.x ? 3.8 : -3.8), -10.8, 10.8) : rollout
    const speed = play.passWindup ? 0.31 : play.concept.rollout ? 0.91 : 0.68
    goTo(player, { x, z: play.yard - (play.playId === 'four-verts' ? 6.7 : 5.5) }, player.speed * speed, dt)
  }
  setAutoAction(player)
}

function assignRushBlocks(play) {
  const blockers = play.attackers.filter(player => offensiveLine.includes(player.role))
  const rushers = play.defenders.filter(player => defensiveLine.includes(player.role) || isBlitzer(play, player))
  const taken = new Set()
  play.rushBlocks.clear()
  if (play.isReturn) {
    for (const blocker of play.attackers) {
      if (blocker === play.rb) continue
      const target = nearest(play.defenders, blocker, player => !taken.has(player.id)).player
      if (!target) continue
      taken.add(target.id)
      play.rushBlocks.set(blocker.id, target.id)
    }
    return
  }
  if (play.isRun) {
    const bySlot = Object.fromEntries(play.defenders.map(player => [player.slot, player]))
    const runAssignments = {
      zone: { lt: 'le', lg: 'ldt', c: 'mike', rg: 'rdt', rt: 're', te: 'sam', slot: 'will', x: 'lcb', z: 'rcb' },
      power: { lt: 'le', lg: 'ldt', c: 'rdt', rg: 'mike', rt: 're', te: 'sam', slot: 'will', x: 'lcb', z: 'rcb' },
      sweep: { lt: 'le', lg: 'ldt', c: 'rdt', rg: 'mike', rt: 're', te: 'sam', slot: 'will', x: 'lcb', z: 'rcb' },
      draw: { lt: 'le', lg: 'ldt', c: 'mike', rg: 'rdt', rt: 're', te: 'sam', slot: 'will', x: 'lcb', z: 'rcb' },
    }[play.concept.blocking]
    for (const player of play.attackers) {
      const target = bySlot[runAssignments[player.slot]]
      if (target) play.rushBlocks.set(player.id, target.id)
    }
    return
  }
  const slideShift = play.passPro === 'slide-left' ? -1.8 : play.passPro === 'slide-right' ? 1.8 : 0
  for (const blocker of blockers) {
    const probe = slideShift ? { x: blocker.x + slideShift, z: blocker.z } : blocker
    const target = nearest(rushers, probe, player => !taken.has(player.id)).player
    if (!target || distance(target, probe) > 4.4) continue
    taken.add(target.id)
    play.rushBlocks.set(blocker.id, target.id)
  }
}

function isBlitzer(play, player) {
  return play.defense.rush?.includes(player.slot) || false
}

function shedRunBlock(play, defender, blocker, input = {}) {
  const carrier = play.playerById[play.ball.carrierId]
  const side = Math.sign(input.x || defender.x-blocker.x || (carrier?.x ?? 0)-blocker.x) || 1
  defender.contact = 0
  defender.blockContact = null
  defender.runBlock = null
  defender.shedQueuedUntil = 0
  defender.shedUntil = play.elapsed+.62
  defender.shedVector = {x:side*.85,z:carrier && carrier.z>defender.z ? .6 : -.6}
  setAction(defender,'shed',.32)
  setAction(blocker,'idle',.18)
  if (blocker.blockContact?.defender === defender.id) blocker.blockContact = null
  if (isControlled(play, defender)) showEvent(play,'Block shed')
}

function block(play, player, dt) {
  const carrier = play.playerById[play.ball.carrierId]
  const isLine = offensiveLine.includes(player.role)
  const assigned = play.playerById[play.rushBlocks.get(player.id)]
  const rushThreat = candidate => (
    Math.abs(candidate.x - player.x) < (isLine ? 6.9 : 10)
    && candidate.z > player.z - (isLine ? 1.7 : 1.2)
    && candidate.z < player.z + (isLine ? 10 : 13)
  )
  const threat = nearest(play.defenders, player, rushThreat).player
  const leadBlocker = play.isRun && (player.slot === 'rg' || player.slot === 'te') && ['power', 'sweep'].includes(play.concept.blocking)
  const assignmentOpen = assigned && (rushThreat(assigned) || ((leadBlocker || play.isReturn) && distance(assigned, player) < 13))
  let target = assignmentOpen ? assigned : threat
  if (carrier && carrier.z > play.yard + 2.2 && target && target.z < carrier.z - 1) target = null
  if (target) {
    const openField=play.isReturn || (play.isRun && carrier?.z>play.yard+3);
    const push = play.isRun ? 0.57 : 0.73
    const engage = distance(player, target) < (play.isRun ? 1.68 : 1.45)
    const direction = play.isRun && player.slot === 'te' && play.concept.blocking === 'sweep' ? 0.5 * play.formationSide : 0
    goTo(player, { x: target.x + direction, z: target.z - push }, player.speed * (play.isRun ? 0.93 : 0.68), dt)
    if (engage && player.actionTimer <= 0) {
      setAction(player, 'block', 0.13)
      const leverage = clamp((player.ratings.blocking - target.ratings.passRush + 51) / 64, 0.31, 0.94)
      const userShed = target.action === 'shed' || target.action === 'tackle' || target.shedUntil > play.elapsed
      const time = play.isRun ? 0.36 : play.elapsed < target.releaseTime ? 0.27 : 0.18
      if (!userShed) {
        if (play.isReturn && target.shedQueuedUntil > play.elapsed) {
          shedRunBlock(play,target,player)
          return
        }
        const runBlock = target.runBlock
        if (openField && (!runBlock || play.elapsed-runBlock.last > .23)) {
          target.runBlock = {start:play.elapsed,last:play.elapsed}
        } else if (openField) {
          runBlock.last = play.elapsed
          const limit = clamp((play.isReturn ? .44 : 1.03)+(player.ratings.blocking-target.ratings.passRush)*.007,.27,1.26)
          if (play.elapsed-runBlock.start >= limit) {
            shedRunBlock(play,target,player)
            return
          }
        }
        target.contact = Math.max(target.contact, leverage * (play.isReturn ? .22 : time))
        const contact = { blocker: player.id, defender: target.id, time: play.elapsed, leverage }
        player.blockContact = contact
        target.blockContact = contact
      }
      if (play.isRun && !play.isReturn && !userShed && target.contact > 0.14) {
        target.vz += leverage * 1.15
        if (leadBlocker) target.vx += leverage * (target.x > player.x ? 0.92 : -0.92)
      }
    }
  } else if (play.isReturn && carrier) {
    goTo(player, { x: clamp(carrier.x + player.startX * 0.6, -23.8, 23.8), z: carrier.z + 7 }, player.speed * 0.84, dt)
  } else if (isLine) {
    const exchange = play.concept.exchange ?? (['power','sweep'].includes(play.concept.blocking) ? 1 : -.5)
    const lateral = play.isRun && exchange > 0 ? 2.4 * play.formationSide : 0
    const z = play.isRun || (carrier && carrier.z > play.yard + 1)
      ? Math.min(play.yard + 10, Math.max(play.yard + 1.5, (carrier?.z || play.yard) + 2.4))
      : play.yard - 1.6
    goTo(player, { x: player.startX + lateral, z }, player.speed * 0.79, dt)
  } else {
    goTo(player, pathGoal(player), player.speed * 0.77, dt)
  }
  setAutoAction(player)
}

function moveReceiver(play, player, dt) {
  if (!play.isRun && play.passPro === 'max-protect' && player === play.rb && !play.passThrown) {
    block(play, player, dt)
    return
  }
  if (play.isRun && (player !== play.rb || play.handoff)) {
    block(play, player, dt)
    return
  }
  if (play.isRun && player === play.rb && !play.handoff) {
    const exchange = play.concept.exchange ?? (['power','sweep'].includes(play.concept.blocking) ? 1 : -.5)
    goTo(player, { x: exchange * play.formationSide, z: play.yard - 4.55 }, player.speed * 0.74, dt)
    setAutoAction(player)
    return
  }
  const flight = play.ball.flight
  const target = flight?.kind === 'pass' && flight.targetId === player.id ? flight.landing : pathGoal(player)
  goTo(player, target, player.speed * (player.role === 'RB' ? 0.91 : 0.99), dt)
  setAutoAction(player)
}

function pursue(play, player, carrier, dt) {
  const gap = distance(player, carrier)
  const edgeFit=play.defensePlan?.kind==='edge' &&
    player.slot===(play.defensePlan.lane<0?'will':'sam') && carrier.z<play.yard+7;
  const ahead=play.isReturn ? clamp((gap-1.5)/Math.max(10.8,player.speed+4),0,.60)
    : clamp(gap/Math.max(10.8,player.speed+4),.06,.54);
  const run=play.isRun && carrier.team===play.offense;
  const safety=player.role==='FS'||player.role==='SS';
  const goalSide=player.z-carrier.z;
  const contain=run && safety && goalSide>2.15;
  const leverage=contain ? (player.role==='FS'?-1:1)*Math.min(2.3,goalSide*.42) : 0;
  const grip = player.contact > 0.02 ? (play.isReturn ? .79 : player.contact > 0.12 ? 0.27 : 0.52) : 1
  const target = {
    x: clamp(carrier.x + carrier.vx * ahead + leverage + (edgeFit?Math.sign(play.defensePlan.lane)*play.formationSide*1.35:0), -25.8, 25.8),
    z: Math.min(109,carrier.z + carrier.vz * ahead + (contain?Math.min(3,goalSide*.34):0)),
  }
  const recovery = player.action === 'hit' && player.actionTimer > 0 ? 0.42 : 1
  if (play.isReturn && player.action === 'shed' && player.actionTimer > 0 && player.shedVector) {
    setMovement(player,player.shedVector.x,player.shedVector.z,player.speed*1.07,dt)
  } else {
    goTo(player, target, player.speed * grip * recovery * (play.isReturn ? 1.10 : run && carrier.z>play.yard+4 ? 1.075 : 1.04), dt)
  }
  setAutoAction(player, true)
}

function defend(play, player, carrier, dt) {
  if (play.turnover?.returnerId && carrier?.team === player.team) {
    const target = nearest(play.attackers, player, opponent => opponent.z <= carrier.z + 3).player
    const lead = { x: carrier.x + clamp(player.startX * 0.35, -7, 7), z: carrier.z - 4 }
    if (target && distance(player, target) < 9) {
      goTo(player, { x: target.x, z: target.z + 0.72 }, player.speed * 0.86, dt)
      if (distance(player, target) < 1.4) {
        setAction(player, 'block', 0.13)
        target.contact = Math.max(target.contact, 0.10)
      }
    } else {
      goTo(player, lead, player.speed * 0.89, dt)
    }
    setAutoAction(player)
    return
  }
  const flight = play.ball.flight
  const linePlayer = defensiveLine.includes(player.role) || isBlitzer(play, player)
  const scout=play.defensePlan;
  const looseBall = flight?.kind === 'loose'
  if (looseBall) {
    goTo(player, flight.landing, player.speed, dt)
    setAutoAction(player, true)
    return
  }
  if (carrier) {
    const fit=scout?.kind==='inside' || scout?.kind==='edge';
    const readHandoff = play.handoff && play.elapsed > play.handoffTime + (linePlayer ? .30 : .40) - (fit ? .12 : 0);
    if (play.passCaught || play.turnover || readHandoff || carrier.z > play.yard + 0.15) {
      pursue(play, player, carrier, dt)
      return
    }
  }
  if (linePlayer) {
    const point = carrier || play.qb
    const leverage = player.contact > 0.025
      ? (play.isRun ? 0.17 : play.elapsed >= player.releaseTime ? 0.56 : 0.27) : 1
    const edge = player.role === 'DE' ? Math.sign(player.startX) * (play.elapsed < 1.3 ? 3 : 0.28) : 0
    let target = { x: point.x + edge, z: point.z + 0.38 }
    if (play.isRun && play.elapsed <= (play.handoffTime ?? 0.5) + 0.3) {
      const drawRead = play.concept.blocking === 'draw' && play.elapsed < 0.55
      const gain = drawRead ? -0.84 : 0.52
      target = { x: player.startX * 0.96 + (carrier?.x || 0) * 0.18, z: play.yard + gain }
    }
    goTo(player, target, player.speed * leverage * 0.98, dt)
    setAutoAction(player)
    return
  }
  if (flight?.kind === 'pass') {
    const gap = distance(player, flight.landing)
    const secondary = ['CB', 'FS', 'SS'].includes(player.role)
    const difficulty = humanTeam(play, player.team) ? 0 : play.difficulty.reaction
    const guarded=scout && play.receivers[scout.target]?.id===flight.targetId &&
      (scout.slot===player.slot || scout.primary===player.slot) &&
      Math.abs(flight.landing.x-scout.lane*play.formationSide)<11;
    const reaction = (secondary ? 0.11 : 0.19) + (92 - player.ratings.coverage) / 330 + difficulty - (guarded ? .08 : 0);
    const remaining = Math.max(0, flight.duration - flight.elapsed)
    if (flight.elapsed >= reaction && gap < (guarded?4.4:3) + remaining * player.speed * 1.04) {
      const catchPoint = play.playerById[flight.targetId]
      const anticipation = guarded?0:clamp(remaining * 0.21, 0, 0.23)
      goTo(player, {
        x: flight.landing.x - catchPoint.vx * anticipation,
        z: flight.landing.z - catchPoint.vz * anticipation,
      }, player.speed * 0.98, dt)
      setAutoAction(player, true)
      return
    }
  }
  if (!play.isRun && carrier===play.qb && (play.qbSpy || scout?.kind==='scramble') && player.slot==='mike') {
    const x=clamp(carrier.x+carrier.vx*.26,-19,19);
    goTo(player,{x,z:Math.min(107,play.yard+3.0)},player.speed*.96,dt)
    setAutoAction(player)
    return
  }
  if (!play.isRun && !flight && play.pumpFake && play.elapsed < play.pumpFake.until && !linePlayer) {
    if (distance(player, play.pumpFake) < 16 && player.ratings.coverage < 94) {
      goTo(player, play.pumpFake, player.speed * 0.88, dt)
      setAutoAction(player)
      return
    }
  }
  if (!play.isRun && scout?.primary===player.slot && !flight) {
    const receiver=play.receivers[scout.target];
    const cushion=scout.kind==='deep'?Math.max(1.2,6.4-(receiver.z-play.yard)*.22):.65;
    const x=receiver.x+receiver.vx*.21;
    goTo(player,{x,z:Math.min(108,receiver.z+cushion+receiver.vz*.17)},player.speed*.98,dt)
    setAutoAction(player)
    return
  }
  if (!play.isRun && scout?.slot===player.slot && !flight) {
    const deep=scout.kind==='deep';
    const anchor=scout.lane*play.formationSide;
    const receiver=play.receivers[scout.target];
    const inWindow=receiver && Math.abs(receiver.x-anchor)<(deep?10:13);
    const x=inWindow?clamp(receiver.x+receiver.vx*.21,anchor-9,anchor+9):anchor;
    const baseDepth=deep?Math.max(14,scout.depth*.76):Math.max(3,Math.min(12,scout.depth));
    const depth=inWindow?clamp(receiver.z-play.yard+(deep?4:1),baseDepth-4,baseDepth+10):baseDepth;
    goTo(player,{x,z:Math.min(108,play.yard+depth)},player.speed*.96,dt)
    setAutoAction(player)
    return
  }
  if (play.isRun) {
    let gap=runGaps[player.slot];
    if (scout?.kind==='inside' && ['will','mike','sam'].includes(player.slot)) gap=gap*.62+clamp(scout.lane,-4,4)*.5;
    if (scout?.kind==='edge' && player.slot===(scout.lane<0?'will':'sam')) gap=scout.lane*.64+gap*.36;
    const x = gap * play.formationSide
    const depth = ['FS', 'SS'].includes(player.role) ? 7 : ['CB'].includes(player.role) ? 4.7 : 2.9
    const read = carrier ? clamp(carrier.x - x, -4, 4) * 0.45 : 0
    goTo(player, { x: x + read, z: Math.min(107.5, play.yard + depth) }, player.speed * 0.72, dt)
    setAutoAction(player)
    return
  }
  if (playActionInProgress(play) && ['will','mike','sam'].includes(player.slot)
    && play.elapsed >= .21 && player.ratings.coverage + (player.slot === 'mike' ? 4 : 0) < 91) {
    goTo(player, { x: player.startX * .52 + play.rb.x * .48, z: play.yard + 1.7 }, player.speed * .56, dt)
    setAutoAction(player)
    return
  }
  const coverage = play.defense.zones[player.slot]
  const manIndex = play.defense.man ? manTargets[player.slot] : undefined
  const man = play.receivers[manIndex]
  if (man) {
    const cushionMod = play.defenseAdjust?.coverage === 'press' ? -0.45 : play.defenseAdjust?.coverage === 'cushion' ? 1.8 : 0
    const cushion = Math.max(0.55, 1.22 + (99 - player.ratings.coverage) / 73 + cushionMod)
    goTo(player, { x: man.x + man.vx * 0.19, z: man.z + cushion + man.vz * 0.13 }, player.speed * 0.95, dt)
    setAutoAction(player)
    return
  }
  const [baseX, depth] = coverage || [player.startX * play.formationSide, player.startZ - play.yard + 3]
  const x = baseX * play.formationSide
  const deepZone = depth >= 15
  const anchor = { x, z: Math.min(108, play.yard + depth) }
  const receiver = deepZone
    ? play.receivers.filter(candidate => Math.abs(candidate.x - x) <= (play.defenseId === 'cover-2' ? 14 : play.defenseId === 'cover-4' ? 9.5 : 11))
      .reduce((deepest, candidate) => (!deepest || candidate.z > deepest.z ? candidate : deepest), null)
    : nearest(play.receivers, anchor).player
  if (deepZone && receiver) {
    const cushion = 3.4 + (99 - player.ratings.coverage) / 39
    const leverage = clamp(receiver.x + receiver.vx * 0.19, x - 8, x + 8)
    anchor.x = x + (leverage - x) * 0.83
    anchor.z = Math.min(108, Math.max(anchor.z, receiver.z + cushion))
    goTo(player, anchor, player.speed * 0.94, dt)
    setAutoAction(player)
    return
  }
  const read = receiver ? clamp((8.2 - distance(anchor, receiver)) / 10, 0, 0.52) : 0
  const target = {
    x: anchor.x + ((receiver?.x ?? anchor.x) - anchor.x) * read,
    z: anchor.z + ((receiver?.z ?? anchor.z) + 1.4 - anchor.z) * read,
  }
  goTo(player, target, player.speed * 0.71, dt)
  setAutoAction(player)
}

function decideCpuThrow(play) {
  const qb = play.qb
  const userQB = humanTeam(play, qb.team) && (!play.playerLock || isControlled(play, qb))
  if (userQB || play.isRun || play.passThrown || play.passWindup || play.ball.carrierId !== qb.id || qb.z > play.yard + 0.05) return
  const pressure = nearest(play.defenders, qb)
  const earlyRead = play.elapsed < play.cpuThrowTime && (play.elapsed < 1.05 || pressure.gap > 3.1)
  const request = play.passRequestUntil > play.elapsed && play.elapsed >= 0.54
  if (earlyRead && !request) return
  let score = -Infinity
  let target = null
  const cpuRead = qb.team === play.userTeam ? difficultyProfile().cpuRead : play.difficulty.cpuRead
  for (const player of play.receivers) {
    const range = distance(qb, player)
    const anticipation = clamp(range / 29, 0.32, 1.52)
    const forecast = projectReceiver(play, player, anticipation)
    let coverage = Infinity
    for (const defender of play.defenders) {
      if (defensiveLine.includes(defender.role) && forecast.z > play.yard + 4) continue
      const future = { x: defender.x + defender.vx * anticipation * 0.78, z: defender.z + defender.vz * anticipation * 0.78 }
      coverage = Math.min(coverage, distance(future, forecast))
    }
    const depth = forecast.z - play.yard
    const calledOpen = request && player.id === play.avatarId && coverage >= 2.15 && range <= 39
    if (earlyRead && !calledOpen) continue
    const candidate = Math.min(coverage, 9) * 1.33 + Math.min(depth, 24) * 0.10
      - Math.max(0, range - 27) * 0.12 + (play.random() - 0.5) * cpuRead + (calledOpen ? 3.2 : 0)
    if (candidate > score) {
      score = candidate
      target = player
    }
  }
  if (target && (score >= 1.8 || play.elapsed > play.cpuThrowTime + 0.45 || pressure.gap < 2.4)) {
    const depth = target.z - qb.z
    const type = depth > 19 && score > 6.6 ? 'lob' : depth > 11 ? 'touch' : 'bullet'
    beginThrow(play, target, type)
  }
}

function beginThrow(play, target, throwType, lead = null) {
  const qb = play.qb
  if (!target || playActionInProgress(play) || play.ball.carrierId !== qb.id || play.isRun || play.scrambled
    || play.passThrown || play.passWindup || qb.z > play.yard + 0.05 || qb.actionTimer > 0) return
  const type = ['bullet', 'touch', 'lob'].includes(throwType) ? throwType : 'touch'
  qb.facing = Math.atan2(target.x - qb.x, target.z - qb.z)
  play.passWindup = { target, type, lead, time: play.elapsed + (type === 'bullet' ? 0.09 : 0.13) }
  setAction(qb, 'throw', 0.39)
}

function throwPass(play, target, throwType, lead = null) {
  const qb = play.qb
  if (!target || play.ball.carrierId !== qb.id || play.isRun || play.scrambled || play.passThrown || qb.z > play.yard + 0.05) return
  const type = ['bullet', 'touch', 'lob'].includes(throwType) ? throwType : 'touch'
  const speed = { bullet: 39, touch: 30, lob: 24 }[type]
  const speedFactor = 0.88 + qb.ratings.passing / 600
  const airtime = { bullet: 0.35, touch: 0.56, lob: 0.84 }[type]
  const origin = { x: qb.x, y: 1.92, z: qb.z + 0.22 }
  let duration = clamp(distance(origin, target) / (speed * speedFactor), airtime, 2.85)
  let landing = projectReceiver(play, target, duration)
  for (let step = 0; step < 4; step++) {
    duration = clamp(distance(origin, landing) / (speed * speedFactor), airtime, 2.85)
    landing = projectReceiver(play, target, duration)
  }
  const pressure = nearest(play.defenders, qb).gap
  const moving = Math.hypot(qb.vx, qb.vz)
  const weatherErr = play.weather === 'rain' ? 0.16 : play.weather === 'snow' ? 0.12 : 0
  const inaccuracy = (99 - qb.ratings.passing) / 79 + Math.max(0, 3.3 - pressure) * 0.55 + moving * 0.12 + weatherErr
  const horizontalError = inaccuracy * (type === 'bullet' ? 1.2 : 0.92)
  const leadX = lead && Math.abs(lead.x || 0) > 0.2 ? clamp(lead.x, -1, 1) * 1.35 : 0
  const leadZ = lead && Math.abs(lead.z || 0) > 0.2 ? clamp(lead.z, -1, 1) * 1.35 : 0
  landing.x = clamp(landing.x + leadX + (play.random() - 0.5) * horizontalError, -26.4, 26.4)
  landing.z = clamp(landing.z + leadZ + (play.random() - 0.5) * inaccuracy, -9.4, 109.5)
  play.passScouting={
    target:target.receiverIndex, lane:landing.x*play.formationSide, depth:landing.z-play.yard,
    crossing:Math.abs(landing.x-target.startX)>=7 && landing.x*target.startX<8,
  }
  const endHeight = 1.23
  const arc = { bullet: 1.04, touch: 1.95, lob: 3.08 }[type] + distance(origin, landing) * (type === 'lob' ? 0.092 : type === 'touch' ? 0.055 : 0.021)
  const gravity = 8 * arc / (duration * duration)
  const verticalSpeed = (endHeight - origin.y + 0.5 * gravity * duration * duration) / duration
  qb.facing = Math.atan2(landing.x - qb.x, landing.z - qb.z)
  setAction(qb, 'throw', 0.30)
  play.passThrown = true
  play.passer = qb
  play.ball.carrierId = null
  play.ball.targetId = target.id
  play.ball.flight = { kind: 'pass', origin, landing, targetId: target.id, duration, elapsed: 0, verticalSpeed, gravity, throwType: type }
  spotBall(play, origin.x, origin.y, origin.z)
  addStat(play, qb, { passAttempts: 1 })
  addStat(play, target, { targets: 1 })
  if (!play.playerLock && humanTeam(play, qb.team)) setControlledPlayer(play, qb.team, target.id)
  showEvent(play, { bullet: 'Bullet pass', touch: 'Touch pass', lob: 'Lob pass' }[type])
}

function finishCatch(play, player) {
  const intended = play.playerById[play.ball.targetId]
  takeBall(play, player)
  setAction(player, 'catch', 0.28)
  if (player.team === play.offense) {
    play.passCaught = true
    play.caughtBy = player
    addStat(play, play.passer, { completions: 1 })
    addStat(play, player, { receptions: 1 })
    showEvent(play, `${player.name?.split(' ').at(-1) || player.role} makes the catch`)
  } else {
    play.turnover = {
      type: 'interception', yard: clamp(player.z, 0, 100), returnerId: player.id,
      endZoneCatch: player.z >= 100, leftEndZone: false,
    }
    addStat(play, play.passer, { interceptions: 1 })
    addStat(play, player, { defensiveInterceptions: 1 })
    if (!play.playerLock && intended && humanTeam(play, intended.team)) {
      setControlledPlayer(play, intended.team, intended.id)
    }
    showEvent(play, 'Intercepted')
  }
}

function catchPass(play, flight) {
  const y = play.ball.y
  const descending = flight.verticalSpeed - flight.gravity * flight.elapsed < 0
  if (flight.elapsed < flight.duration * 0.68 || y > 3.15 || !descending) return false
  const target = play.playerById[flight.targetId]
  const receiver = nearest(play.receivers, play.ball)
  const defender = nearest(play.defenders, play.ball, player => !defensiveLine.includes(player.role)
    || distance(player, play.ball) < 0.82)
  const controlled = play.playerById[controlledPlayerId(play, otherTeam(play.offense))]
  if (controlled?.action === 'jump') {
    const userGap = distance(controlled, play.ball)
    if (userGap <= defender.gap + 0.55 && userGap <= 1.72) {
      defender.player = controlled
      defender.gap = userGap
    }
  }
  const intendedGap = distance(target, play.ball)
  const actualReceiver = intendedGap <= receiver.gap + 0.48 ? target : receiver.player
  const receiverGap = distance(actualReceiver, play.ball)
  const catchStyle = actualReceiver.catchStyle || null
  const catchCommand = actualReceiver.action === 'jump' && actualReceiver.actionTimer > 0
  const possessionCmd = catchStyle === 'possession' && actualReceiver.actionTimer > 0
  const racCmd = catchStyle === 'rac' && actualReceiver.actionTimer > 0
  const userPick = defender.player?.action === 'jump' && defender.player.actionTimer > 0
  const catchRadius = (actualReceiver === target ? 1.62 : 0.94) + (catchCommand ? 0.48 : possessionCmd ? 0.34 : 0)
  const pickRadius = 0.79 + (userPick ? 0.80 : 0)
  const targetCanCatch = receiverGap <= catchRadius && y <= (catchCommand ? 3.15 : 2.53)
  const defenderCanCatch = defender.gap <= pickRadius && y <= (userPick ? 3.15 : 2.33)
  if (!targetCanCatch && !defenderCanCatch) return false
  if (!userPick && !catchCommand && flight.elapsed < flight.duration - 0.035) return false
  if (flight.catchChecked) return false
  flight.catchChecked = true
  const contest = defender.gap <= 1.85
  const scout=play.defensePlan
  const bracketed=contest && scout?.target===target.receiverIndex && scout.slot &&
    [scout.slot,scout.primary].every(slot=>{
      const helper=play.defenders.find(player=>player.slot===slot)
      return helper && distance(helper,play.ball)<(scout.kind==='deep'?3.55:2.9)
    })
  const bulletPenalty = flight.throwType === 'bullet' ? 0.07 : 0
  const pickChance = (targetCanCatch ? 0.16 : 0.54) + (userPick ? 0.48 : 0)
    + ((defender.player?.ratings.coverage || 74) - 74) / 125 - bulletPenalty
    + (defender.gap < 0.4 ? 0.10 : 0)
  if (defenderCanCatch && play.random() < clamp(pickChance, 0.08, 0.96)) {
    finishCatch(play, defender.player)
    return true
  }
  const catchChance = 0.96 + (actualReceiver.ratings.catching - 74) / 180 - (contest ? 0.18 : 0) - (bracketed ? 0.22 : 0)
    - bulletPenalty * 0.34 + (catchCommand ? 0.14 : possessionCmd ? 0.18 : 0) - Math.max(0, receiverGap - 1.0) * 0.13
  if (targetCanCatch && play.random() < clamp(catchChance, 0.53, 0.995)) {
    finishCatch(play, actualReceiver)
    if (possessionCmd) {
      actualReceiver.catchStyle = null
      showEvent(play, 'Possession catch!')
      if (actualReceiver.z < 100) finishPlay(play, 'tackle', actualReceiver.z, { label: 'Possession catch' })
    } else if (racCmd) {
      actualReceiver.catchStyle = null
      actualReceiver.vz += 1.25
      showEvent(play, 'RAC catch!')
    } else if (catchCommand && contest) {
      showEvent(play, 'Spectacular catch!')
    }
    return true
  }
  flight.incompleteReason = contest ? 'Pass broken up' : 'Pass dropped'
  if (contest && targetCanCatch) addStat(play, defender.player, { passBreakups: 1 })
  showEvent(play, flight.incompleteReason)
  return false
}

function finishPlay(play, type, yard, details = {}) {
  if (play.phase === 'dead') return
  const ballCarrier = play.playerById[play.ball.carrierId]
  const finalYard = clamp(yard, 0, 100)
  const gain = finalYard - play.yard
  if (play.passCaught && play.caughtBy) {
    addStat(play, play.passer, { passYards: Math.round(gain), ...(type === 'touchdown' ? { passTDs: 1 } : {}) })
    addStat(play, play.caughtBy, { recYards: Math.round(gain), ...(type === 'touchdown' ? { recTDs: 1 } : {}) })
  } else if (ballCarrier?.team === play.offense && !play.passThrown && !details.sack && !play.isReturn) {
    addStat(play, ballCarrier, { rushAttempts: 1, rushYards: Math.round(gain), ...(type === 'touchdown' ? { rushTDs: 1 } : {}) })
  } else if (ballCarrier?.team === play.offense && play.isReturn) {
    addStat(play, ballCarrier, { returns: 1, returnYards: Math.round(gain), ...(type === 'touchdown' ? { returnTDs: 1 } : {}) })
  }
  const labels = {
    tackle: gain > 0 ? `Gain of ${Math.round(gain)}` : gain < -0.5 ? `Loss of ${Math.round(-gain)}` : 'No gain',
    incomplete: 'Incomplete pass', touchdown: 'Touchdown', safety: 'Safety',
    out: 'Out of bounds', interception: 'Interception', fumble: 'Fumble',
  }
  let result = { type, yard: finalYard, label: labels[type], ...details, stats: play.stats }
  if (play.turnover) {
    const turnover = play.turnover
    const touchback = turnover.endZoneCatch && !turnover.leftEndZone && yard >= 100
    if (yard <= 0) addStat(play, play.playerById[turnover.returnerId], { defensiveTDs: 1 })
    result = {
      ...result,
      type: turnover.type,
      yard: turnover.yard,
      returnYard: touchback ? 80 : finalYard,
      returnTouchdown: yard <= 0,
      touchback,
      label: touchback ? 'Interception touchback' : yard <= 0
        ? (turnover.type === 'interception' ? 'Pick six' : 'Fumble return touchdown') : labels[turnover.type],
    }
  }
  play.phase = 'dead'
  play.result = result
  play.passWindup = null
  showEvent(play, result.label)
  play.ball.flight = null
  play.ball.targetId = null
}

function tackleVisual(play, carrier, tackler, type) {
  const dx = carrier.x - tackler.x
  const dz = carrier.z - tackler.z
  const angle = Math.hypot(dx, dz) > 0.04 ? Math.atan2(dx, dz) : tackler.facing
  const closingSpeed = (tackler.vx - carrier.vx) * Math.sin(angle) + (tackler.vz - carrier.vz) * Math.cos(angle)
  play.tackleContact = {
    type, time: play.elapsed, tackler: tackler.id, carrier: carrier.id, angle,
    x: (carrier.x + tackler.x) / 2, z: (carrier.z + tackler.z) / 2,
    strength: clamp(closingSpeed / 12, 0.24, 1),
  }
}

function looseBall(play, carrier, tackler) {
  const direction = carrier.team === play.offense ? 1 : -1
  const origin = { x: carrier.x, y: 1.08, z: carrier.z }
  const landing = {
    x: clamp(carrier.x + (play.random() - 0.5) * 3.2, -27.6, 27.6),
    z: clamp(carrier.z + direction * (0.8 + play.random() * 1.3), -9.6, 109.6),
  }
  const duration = 0.48
  const gravity = 23
  const verticalSpeed = (0.22 - origin.y + 0.5 * gravity * duration * duration) / duration
  setAction(tackler, 'tackle', 0.46)
  setAction(carrier, 'hit', 0.52)
  carrier.downOnMoveEnd = false
  play.fumble = { yard: clamp(carrier.z, 0, 100), team: carrier.team }
  play.ball.carrierId = null
  play.ball.flight = { kind: 'loose', origin, landing, duration, elapsed: 0, verticalSpeed, gravity }
  addStat(play, carrier, { fumbles: 1 })
  addStat(play, tackler, { forcedFumbles: 1 })
  showEvent(play, 'Ball loose')
}

function recoverFumble(play, flight) {
  if (flight.elapsed < flight.duration) return
  if (Math.abs(flight.landing.x) >= SIDELINE) {
    finishPlay(play, 'out', play.fumble.yard, { label: 'Fumble out of bounds' })
    return
  }
  const recovery = nearest(play.players, flight.landing, player => player.action !== 'hit' || player.actionTimer < 0.12)
  if (recovery.gap > 1.05 && flight.elapsed < flight.duration + 1.9) return
  const player = recovery.player || nearest(play.players, flight.landing).player
  if (player.team !== play.fumble.team) {
    if (!play.turnover || player.team !== play.offense) {
      play.turnover = { type: 'fumble', yard: play.fumble.yard, returnerId: player.id }
    } else {
      play.turnover = null
    }
  }
  if (player.team !== play.offense && play.turnover) play.turnover.returnerId = player.id
  play.possession = player.team
  takeBall(play, player)
  setAction(player, 'catch', 0.23)
  addStat(play, player, { fumbleRecoveries: 1 })
  showEvent(play, player.team === play.offense ? 'Offense recovers' : 'Defense recovers')
}

function stepBall(play, dt) {
  const flight = play.ball.flight
  if (flight) {
    flight.elapsed += dt
    const t = clamp(flight.elapsed / flight.duration, 0, 1)
    const x = flight.origin.x + (flight.landing.x - flight.origin.x) * t
    const z = flight.origin.z + (flight.landing.z - flight.origin.z) * t
    const y = Math.max(0.19, flight.origin.y + flight.verticalSpeed * flight.elapsed - 0.5 * flight.gravity * flight.elapsed * flight.elapsed)
    spotBall(play, x, y, z)
    if (flight.kind === 'loose') {
      recoverFumble(play, flight)
      return
    }
    if (catchPass(play, flight)) {
      play.possession = play.playerById[play.ball.carrierId].team
    } else if (y <= 0.20 || flight.elapsed >= flight.duration + 0.16) {
      finishPlay(play, 'incomplete', play.yard, flight.incompleteReason ? { label: flight.incompleteReason } : {})
    }
    return
  }
  const player = play.playerById[play.ball.carrierId]
  if (!player) return
  if (play.snapAnimation && player === play.qb) {
    const exchange = play.snapAnimation
    exchange.elapsed += dt
    const time = clamp(exchange.elapsed / exchange.duration,0,1)
    spotBall(play,player.x*time,.26+.84*time,exchange.from+(player.z-exchange.from)*time)
    if (time>=1) play.snapAnimation=null
    return
  }
  if (player === play.qb && player.action === 'fake' && player.actionTimer > 0) {
    const reach = Math.sin(Math.PI * player.actionProgress) * .86
    spotBall(play, player.x + (play.rb.x - player.x) * reach, 1.12, player.z + (play.rb.z - player.z) * reach)
    return
  }
  const low = ['slide', 'dive', 'hit'].includes(player.action)
  spotBall(play, player.x + Math.sin(player.facing) * 0.26, (low ? 0.44 : 1.14) + player.y, player.z + Math.cos(player.facing) * 0.25)
}

function switchPlayer(play, team) {
  const candidates = play.players.filter(player => player.team === team)
  const carrier = play.playerById[play.ball.carrierId]
  if (carrier?.team === team) return
  const ballTarget = play.ball.flight?.landing || carrier || play.ball
  let choices = candidates
  if (play.ball.flight?.kind === 'pass' && team === play.offense) {
    choices = candidates.filter(player => player.receiverIndex !== undefined)
  }
  choices.sort((a, b) => distance(a, ballTarget) - distance(b, ballTarget))
  const current = choices.findIndex(player => isControlled(play, player))
  const selection = current === 0 ? choices[1] : choices[0]
  if (selection) setControlledPlayer(play, team, selection.id)
}

function userDefenseAction(play, player, input) {
  if (input.shed && play.isReturn && player.team !== play.offense) {
    const blocker = play.playerById[player.blockContact?.blocker]
    if (player.contact > 0 && blocker && distance(player,blocker)<2.3) shedRunBlock(play,player,blocker,input)
    else if (!(player.shedUntil > play.elapsed)) player.shedQueuedUntil = play.elapsed+.20
  } else if (input.shed && player.cooldown < 0.24) {
    setAction(player, 'shed', 0.37)
    player.contact = 0
    player.cooldown = 0.59
  }
  const passInFlight = play.ball.flight?.kind === 'pass'
  if (passInFlight && player.team === play.offense && player.cooldown < 0.22) {
    if (input.possessionCatch) {
      setAction(player, 'catch', 0.46)
      player.catchStyle = 'possession'
      player.cooldown = 0.62
      return
    }
    if (input.racCatch) {
      setAction(player, 'run', 0.42)
      player.catchStyle = 'rac'
      player.cooldown = 0.55
      return
    }
  }
  if (input.intercept && player.cooldown < 0.22) {
    setAction(player, 'jump', 0.52)
    player.catchStyle = 'aggressive'
    player.cooldown = 0.68
  }
  if ((input.hitStick || input.tackle) && player.cooldown < 0.24 && player.team !== play.possession) {
    const carrier = play.playerById[play.ball.carrierId]
    if (carrier && carrier.team !== player.team && distance(player, carrier) < 6.4) {
      player.facing = Math.atan2(carrier.x - player.x, carrier.z - player.z)
    }
    player.moveFacing = player.facing
    player.hitStick = Boolean(input.hitStick)
    setAction(player, 'tackle', input.hitStick ? 0.45 : 0.41)
    player.cooldown = input.hitStick ? 0.82 : 0.64
    if (input.hitStick) showEvent(play, 'Hit Stick!')
  }
}

function movePlayers(play, dt, inputs) {
  const carrier = play.playerById[play.ball.carrierId]
  const attackInput = inputs[play.offense] || emptyInput
  const defenseInput = inputs[otherTeam(play.offense)] || emptyInput
  const initialRunExchange = play.isRun && !play.handoff
  if (play.ball.flight?.kind === 'loose') {
    const landing = play.ball.flight.landing
    for (const player of play.players) {
      if (isControlled(play, player)) userMovement(play, player, inputs[player.team] || emptyInput, dt)
      else {
        goTo(player, landing, player.speed * 0.96, dt)
        setAutoAction(player, true)
      }
    }
    return
  }
  const faking = playActionInProgress(play)
  if (faking) fakeExchange(play, dt)
  for (const player of play.attackers) {
    if (faking && (player === play.qb || player === play.rb)) continue
    const flight = play.ball.flight
    const autoRouteOnPass = flight?.kind === 'pass' && !hasDirection(attackInput) && (!play.playerLock || flight.targetId === player.id)
    const scriptedExchange = initialRunExchange && (!play.playerLock || player === play.qb || player === play.rb)
    if (isControlled(play, player) && !scriptedExchange && !autoRouteOnPass) {
      if (player.blockUntil > play.elapsed) block(play, player, dt)
      else userMovement(play, player, attackInput, dt)
    } else if (carrier?.team !== play.offense && carrier) {
      pursue(play, player, carrier, dt)
    } else if (player === play.qb) {
      moveQuarterback(play, player, dt)
    } else if (player === carrier) {
      moveRunner(play, player, dt)
    } else if (eligible.includes(player.role)) {
      moveReceiver(play, player, dt)
    } else {
      block(play, player, dt)
    }
  }
  for (const player of play.defenders) {
    if (isControlled(play, player)) {
      userMovement(play, player, defenseInput, dt)
    } else if (carrier === player) {
      moveRunner(play, player, dt)
    } else {
      defend(play, player, carrier, dt)
    }
  }
}

function integratePlayers(play, dt) {
  for (const player of play.players) {
    const wasActive = player.actionTimer > 0
    player.actionTimer = Math.max(0, player.actionTimer - dt)
    player.actionProgress = wasActive ? 1 - player.actionTimer / player.actionDuration : 0
    player.cooldown = Math.max(0, player.cooldown - dt)
    player.contact = Math.max(0, player.contact - dt)
    player.x = clamp(player.x + player.vx * dt, -28.2, 28.2)
    player.z = clamp(player.z + player.vz * dt, -10.3, END_LINE + 0.3)
    if (player.action === 'jump' && player.actionTimer > 0) {
      player.y = Math.sin(Math.PI * (1 - player.actionTimer / 0.52)) * 0.53
    } else if (player.action === 'dive' && player.actionTimer > 0) {
      player.y = Math.sin(Math.PI * (1 - player.actionTimer / 0.43)) * 0.31
    } else {
      player.y = 0
    }
    if (wasActive && player.actionTimer === 0 && player.downOnMoveEnd) {
      player.downOnMoveEnd = false
      if (play.ball.carrierId === player.id) {
        finishPlay(play, 'tackle', player.z, { label: player.action === 'slide' ? 'Runner slides down' : 'Runner dives down' })
      }
    }
  }
}

function playerSeparation(play) {
  for (let a = 0; a < play.players.length; a++) {
    const first = play.players[a]
    for (let b = a + 1; b < play.players.length; b++) {
      const second = play.players[b]
      const dx = first.x - second.x
      const dz = first.z - second.z
      if (Math.abs(dx) > 0.69 || Math.abs(dz) > 0.69) continue
      const overlap = Math.hypot(dx, dz)
      if (overlap > 0.70 || overlap < 0.0001) continue
      const boost = first.team === second.team ? 0.41 : 0.25
      const correction = (0.70 - overlap) * boost / overlap
      first.x += dx * correction
      first.z += dz * correction
      second.x -= dx * correction
      second.z -= dz * correction
    }
  }
}

function runExchange(play) {
  if (!play.isRun || play.handoff || play.ball.carrierId !== play.qb.id) return
  const timing = play.concept.blocking === 'draw' ? 0.76 : 0.48
  if (play.elapsed < timing) return
  play.handoff = true
  play.handoffTime = play.elapsed
  setAction(play.qb,'handoff',.30)
  setAction(play.rb,'mesh',.25)
  takeBall(play, play.rb)
  showEvent(play, 'Handoff')
}

function checkTackle(play, carrier, tackler, gap, dt) {
  if (carrier === play.qb && playActionInProgress(play) && play.elapsed < .40 && tackler.z > play.yard - 1) return false
  if (tackler.lastMiss && play.elapsed - tackler.lastMiss < 0.56) return false
  const user = isControlled(play, tackler)
  const manual = tackler.action === 'tackle' && tackler.actionTimer > 0 && tackler.actionProgress < 0.83
  const wrapping = tackler.contact > 0.08 && !manual
  const inReach = gap < (manual ? 1.67 : 1.14)
  if (!inReach || (wrapping && gap > 0.79)) {
    tackler.wrap = 0
    return false
  }
  const avoiding = carrier.actionTimer > 0 && carrier.actionProgress > 0.10 && carrier.actionProgress < 0.85
    && ['juke', 'spin', 'truck', 'stiff'].includes(carrier.action)
  const ratingGap = tackler.ratings.tackling - carrier.ratings.rushing
  const difficulty = humanTeam(play, tackler.team) ? 0 : play.difficulty.tackle
  const base = (manual ? 0.94 : user ? 0.55 : 0.86) + difficulty + ratingGap / 245 - (avoiding ? 0.41 : 0)
    - (wrapping ? 0.26 : 0) + (gap < 0.68 ? 0.11 : 0)
  tackler.wrap = (tackler.wrap || 0) + dt
  if (tackler.wrap < (manual ? 0.03 : 0.065)) return false
  tackler.wrap = 0
  if (play.random() >= clamp(base, 0.10, 0.98)) {
    tackler.lastMiss = play.elapsed
    setAction(tackler, 'hit', 0.26)
    if (avoiding) {
      tackleVisual(play, carrier, tackler, 'escape')
      const moveCallout = { juke: 'Ankle breaker!', spin: 'Spin cycle!', truck: 'Trucked!', stiff: 'Stiff-arm!' }[carrier.action] || 'Broken tackle!'
      showEvent(play, moveCallout)
      // Brief momentum burst on clean broken tackle
      const dir = carrier.team === play.offense ? 1 : -1
      carrier.vz += dir * 1.15
    }
    return false
  }
  const sack = carrier === play.qb && !play.isRun && !play.scrambled && !play.passThrown && carrier.z < play.yard - 0.05
  const isHitStick = manual && tackler.hitStick
  const wetFumble = play.weather === 'rain' ? 0.014 : 0
  const fumbleChance = (isHitStick ? 0.072 : manual ? 0.039 : 0.019) + Math.max(0, ratingGap) / 1200
    + (sack ? 0.025 : 0) + (carrier.action === 'truck' ? 0.012 : 0) + wetFumble
  addStat(play, tackler, { tackles: 1, ...(sack ? { sacks: 1 } : {}) })
  if (play.random() < fumbleChance) {
    tackleVisual(play, carrier, tackler, 'fumble')
    looseBall(play, carrier, tackler)
    return true
  }
  setAction(tackler, 'tackle', 0.46)
  setAction(carrier, 'hit', 0.49)
  const closing = Math.hypot(tackler.vx - carrier.vx, tackler.vz - carrier.vz)
  const bigHit = !sack && (isHitStick || (manual && closing > 6.8))
  tackleVisual(play, carrier, tackler, sack ? 'sack' : bigHit ? 'big-hit' : manual ? 'drive' : 'wrap')
  if (bigHit) showEvent(play, 'Big hit!')
  if (carrier.team === play.offense && carrier.z <= 0) {
    finishPlay(play, 'safety', carrier.z)
  } else {
    finishPlay(play, 'tackle', carrier.z, sack ? { sack: true, label: 'Quarterback sacked' } : bigHit ? { bigHit: true } : {})
  }
  return true
}

function checkCarrier(play, dt) {
  const carrier = play.playerById[play.ball.carrierId]
  if (!carrier || play.phase === 'dead') return
  const direction = carrier.team === play.offense ? 1 : -1
  if (play.turnover && carrier.z < 100) play.turnover.leftEndZone = true
  if ((direction === 1 && carrier.z >= 100) || (direction === -1 && carrier.z <= 0)) {
    finishPlay(play, 'touchdown', carrier.z)
    return
  }
  if (Math.abs(carrier.x) >= SIDELINE || carrier.z <= -10 || carrier.z >= END_LINE) {
    const endZone = direction === 1 && carrier.z <= 0
    finishPlay(play, endZone ? 'safety' : 'out', carrier.z)
    return
  }
  const pursuit = direction === 1 ? play.defenders : play.attackers
  if (carrier === play.qb && play.elapsed < 0.22) return
  for (const tackler of pursuit) {
    const gap = distance(tackler, carrier)
    if (gap > 1.65) {
      tackler.wrap = 0
      continue
    }
    if (checkTackle(play, carrier, tackler, gap, dt)) return
  }
  if (play.elapsed > 19) finishPlay(play, 'tackle', carrier.z, { label: 'Play whistled dead' })
}

function applyPlayerInput(play, team, input, carrier) {
  if (input.switchPlayer && !play.playerLock) switchPlayer(play, team)
  const control = play.playerById[controlledPlayerId(play, team)]
  if (control && control === carrier && !playActionInProgress(play)) executeMove(play, control, input)
  else if (control) userDefenseAction(play, control, input)
  if (input.callForPass && play.playerLock && control?.receiverIndex !== undefined
    && carrier === play.qb && !play.isRun && !play.passWindup && !play.passThrown) {
    play.passRequestUntil = play.elapsed + 1.45
    showEvent(play, 'Called for the ball')
  }
  if (play.playerLock && input.block && play.isRun && control && control !== carrier && control.team === play.possession) {
    control.blockUntil = play.elapsed + 0.44
  }
  if (input.pumpFake && team === play.offense && control === play.qb && play.ball.carrierId === play.qb.id
      && !play.isRun && !play.passThrown && !play.passWindup && !play.scrambled && play.qb.cooldown === 0) {
    const decoy = play.receivers.reduce((best, r) => (!best || r.z > best.z ? r : best), null)
    if (decoy) {
      play.qb.facing = Math.atan2(decoy.x - play.qb.x, decoy.z - play.qb.z)
      setAction(play.qb, 'throw', 0.26)
      play.qb.cooldown = 0.78
      play.pumpFake = { x: decoy.x, z: decoy.z + 3, until: play.elapsed + 0.58 }
      showEvent(play, 'Pump fake!')
    }
  }
  if (team === play.offense && (!play.playerLock || control === play.qb) && Number.isInteger(input.target)) {
    const lead = (Math.abs(input.x || 0) > 0.2 || Math.abs(input.z || 0) > 0.2) ? { x: input.x || 0, z: input.z || 0 } : null
    beginThrow(play, play.receivers[input.target], input.throwType, lead)
  }
}

function advancePlay(play, dt, inputs) {
  play.elapsed += dt
  const carrier = play.playerById[play.ball.carrierId]
  for (const [team, input] of Object.entries(inputs)) applyPlayerInput(play, team, input, carrier)
  decideCpuThrow(play)
  if (!play.blocksAssigned) {
    assignRushBlocks(play)
    for (const player of play.defenders) {
      player.releaseTime = 1.75 + play.random() * 1.08 + (82 - player.ratings.passRush) / 41
    }
    play.blocksAssigned = true
  }
  movePlayers(play, dt, inputs)
  integratePlayers(play, dt)
  if (play.phase === 'dead') return
  playerSeparation(play)
  runExchange(play)
  if (play.isRun && !play.isReturn && play.handoff && play.runScouting===undefined &&
      (play.rb.z>=play.yard+2 || play.elapsed>=play.handoffTime+1)) {
    play.runScouting=play.rb.x*play.formationSide
  }
  stepBall(play, dt)
  checkCarrier(play, dt)
  if (play.phase === 'live' && play.passWindup && play.elapsed >= play.passWindup.time) {
    const { target, type, lead } = play.passWindup
    play.passWindup = null
    throwPass(play, target, type, lead)
  }
  if (play.ball.carrierId === play.qb.id && !play.isRun) {
    const pressure = nearest(play.defenders, play.qb).gap
    play.qbPressure = clamp((5.2 - pressure) / 4.3, 0, 1)
    if (play.qb.z > play.yard + 0.11) play.scrambled = true
    if (play.qbPressure > 0.49 && play.lastEvent === 'Ball snapped') showEvent(play, 'Pressure in the pocket')
  } else {
    play.qbPressure = 0
  }
}

export function stepPlay(play, dt, input = {}) {
  if (!play || play.phase === 'dead') return play
  const inputs = play.multiplayer ? { home: input.home || emptyInput, away: input.away || emptyInput }
    : { [play.userTeam]: input }
  if (play.phase === 'pre') {
    if (!(play.multiplayer ? inputs[play.offense].snap : input.snap)) return play
    snap(play)
  }
  let remaining = clamp(Number(dt) || 0, 0, 0.25)
  let frameInputs = inputs
  while (remaining > 0.00001 && play.phase === 'live') {
    const tick = Math.min(remaining, SNAPSHOT_STEP)
    advancePlay(play, tick, frameInputs)
    remaining -= tick
    if (remaining > 0.00001 && frameInputs === inputs) {
      frameInputs = Object.fromEntries(Object.entries(inputs).map(([team, commands]) => [team, moveInput(commands)]))
    }
  }
  return play
}
