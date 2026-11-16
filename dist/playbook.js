const play = (id, name, type, formation, note, routes, options = {}) =>
  ({ id, name, type, formation, note, routes, ...options });

// Waypoints are [field width offset, yards past the line of scrimmage].
// Receiver order is X, slot, tight end, Z, running back.
export const OFFENSE = [
  play('slants','Quick Slants','Pass','Shotgun Doubles','Hit the inside break before pressure arrives.',[
    [[-20,4],[-10,10],[6,18]], [[-10,4],[-3,7],[15,12]], [[5,5],[5,11],[-7,15]], [[20,5],[12,11],[-8,22]], [[3,-4],[12,0],[20,5]]
  ]),
  play('four-verts','Four Verticals','Pass','Shotgun Doubles','Read the seams against two deep safeties.',[
    [[-21,12],[-20,42]], [[-10,12],[-7,41]], [[5,12],[6,43]], [[21,12],[21,44]], [[-5,-4],[-15,4]]
  ]),
  play('mesh','Mesh Cross','Pass','Shotgun Doubles','Two shallow crossers beat tight man coverage.',[
    [[-21,12],[-18,38]], [[-10,4],[5,5],[20,8]], [[5,5],[-9,6],[-22,9]], [[20,8],[4,15],[-15,21]], [[5,-3],[20,2]]
  ]),
  play('levels','Levels','Pass','Shotgun Doubles','Read the shallow in, then the dig behind it.',[
    [[-20,14],[-11,18],[13,20]], [[-10,5],[4,7],[21,10]], [[5,10],[-7,13],[-20,16]], [[21,12],[20,40]], [[5,-3],[20,4]]
  ]),
  play('stick','Y Stick','Pass','Gun Trips','Read the tight end settling against the flat defender.',[
    [[-20,8],[-13,12],[5,17]], [[8,4],[19,4],[23,6]], [[4,5],[6,6],[7,6]], [[21,12],[21,35]], [[-5,-4],[-15,2]]
  ]),
  play('spacing','Spacing','Pass','Gun Bunch','Find a soft spot on a short curl or the swing.',[
    [[-20,7],[-18,5]], [[8,6],[4,5]], [[4,5],[12,5]], [[21,8],[20,6]], [[-5,-4],[-18,0]]
  ]),
  play('smash','Smash','Pass','Shotgun Doubles','High-low the corner with a hitch and corner route.',[
    [[-21,6],[-20,4]], [[-9,8],[-18,16],[-24,22]], [[5,6],[5,13],[-2,17]], [[21,10],[20,33]], [[5,-3],[18,2]]
  ]),
  play('sail','Sail','Pass','Gun Trips','Read vertical, deep out, then the flat.',[
    [[-20,8],[-16,15],[4,24]], [[8,10],[13,15],[24,16]], [[4,4],[12,6],[23,7]], [[21,11],[21,38]], [[-5,-3],[-17,2]]
  ]),
  play('dagger','Dagger','Pass','Gun Trips','Clear the middle with a seam and hit the deep dig.',[
    [[-20,13],[-17,17],[9,19]], [[8,11],[9,41]], [[4,4],[-4,5],[-18,7]], [[21,12],[19,39]], [[5,-3],[17,3]]
  ]),
  play('post-wheel','Post Wheel','Pass','Gun Bunch','Let the wheel climb after the post clears the sideline.',[
    [[-20,10],[-9,20],[8,31]], [[7,3],[16,4],[22,8],[22,32]], [[4,6],[-5,9],[-18,12]], [[21,11],[17,21],[4,34]], [[-5,-3],[-16,2]]
  ]),
  play('double-outs','Double Outs','Pass','Shotgun Doubles','Time the throw to the boundary break.',[
    [[-20,7],[-25,8]], [[-10,9],[-23,11]], [[5,8],[14,11],[23,11]], [[21,7],[25,8]], [[-4,-3],[-12,1]]
  ]),
  play('curl-flat','Curl Flat','Pass','Gun Trips','Let the receiver turn into the open window.',[
    [[-20,12],[-17,9]], [[8,10],[11,7]], [[4,3],[17,4],[23,4]], [[21,13],[19,10]], [[-5,-4],[-18,1]]
  ]),
  play('drive','Drive','Pass','Gun Doubles Flex','Read the shallow crosser, then the dig breaking behind it.',[
    [[-22,9],[-21,31]], [[-11,3],[-3,4],[19,6]], [[9,9],[8,13],[-13,15]], [[22,9],[24,16],[24,30]], [[-5,-3],[-15,1]]
  ]),
  play('y-cross','Y Cross','Pass','Gun Trips','Lead the tight end across the linebackers. The back is your outlet.',[
    [[-21,10],[-22,31]], [[8,7],[15,9],[24,9]], [[4,6],[-4,13],[-23,22]], [[21,10],[21,36]], [[-4,-3],[-12,0]]
  ]),
  play('spot','Bunch Spot','Pass','Gun Bunch','Read the corner and flat. Settle on the spot route against zone.',[
    [[-21,7],[-23,9]], [[9,6],[7,6],[6,5]], [[6,3],[15,3],[24,4]], [[12,8],[15,13],[24,19]], [[-5,-3],[-13,1]]
  ]),
  play('switch-verts','Switch Verticals','Pass','Gun Bunch','The two outside routes exchange lanes up the seam and boundary.',[
    [[-20,10],[-14,22],[3,35]], [[9,4],[17,7],[23,14],[23,40]], [[6,5],[3,10],[-2,34]], [[12,7],[8,11],[7,40]], [[-5,-3],[-16,1]]
  ]),
  play('pistol-texas','Texas Angle','Pass','Pistol Strong','Let the back clear the line, then throw as he cuts inside.',[
    [[-20,9],[-23,14]], [[-10,8],[-4,12],[11,15]], [[7,7],[11,14],[22,21]], [[20,11],[22,32]], [[6,-3],[8,0],[6,3],[-6,9]]
  ]),
  play('empty-stick','Empty Stick','Pass','Gun Empty','Find the quick stick route or throw to either outside outlet.',[
    [[-22,8],[-22,27]], [[-8,4],[-4,6],[-6,6]], [[7,4],[15,4]], [[22,9],[21,25]], [[-16,3],[-24,4]]
  ]),
  play('empty-seams','Empty Seams','Pass','Gun Empty','Attack the inside seams with a boundary out as a checkdown.',[
    [[-22,6],[-24,9]], [[-8,9],[-10,37]], [[7,10],[4,35]], [[22,11],[23,37]], [[-16,7],[-3,13],[15,16]]
  ]),
  play('pistol-flood','Pistol Flood','Pass','Pistol Strong','Read the back in the flat, then the out and corner above him.',[
    [[-20,9],[-10,14],[8,19]], [[-10,5],[-15,5],[-23,6]], [[7,7],[12,11],[24,13]], [[20,10],[17,18],[24,28]], [[4,-4],[12,0],[23,3]]
  ]),
  play('ace-come-back','Boundary Comebacks','Pass','Singleback Ace','Work either boundary at the sticks, then the back underneath.',[
    [[-18,13],[-19,17],[-24,13]], [[-8,5],[-5,6],[12,8]], [[5,9],[6,14],[2,19]], [[20,13],[21,17],[24,13]], [[4,-3],[11,0],[17,1]]
  ]),
  play('bunch-pivot','Pivot Return','Pass','Gun Bunch','The inside receiver sells a cross and breaks back away from man.',[
    [[-21,8],[-18,13],[3,17]], [[9,3],[5,5],[6,6],[16,7]], [[6,8],[2,12],[-16,13]], [[12,11],[16,18],[22,32]], [[-5,-3],[-17,0]]
  ]),
  play('flex-hoss','Hitch Seams','Pass','Gun Doubles Flex','Throw outside hitches quickly or hit a seam behind the hook zones.',[
    [[-22,7],[-21,5]], [[-11,11],[-9,34]], [[9,10],[10,32]], [[22,7],[21,5]], [[1,-3],[8,0],[16,2]]
  ]),
  play('ace-slant-flat','Slant Flat','Pass','Singleback Ace','Read the flat defender and throw into the space he leaves.',[
    [[-18,3],[-12,8],[5,16]], [[-8,2],[-15,3],[-24,3]], [[5,6],[4,10],[1,18]], [[20,6],[14,11],[-3,19]], [[2,-4],[10,-1],[19,1]]
  ]),
  play('trips-sprint-out','Trips Sprint Out','Pass','Gun Trips','Roll toward trips and read the flat, out, and corner at three depths.',[
    [[-20,9],[-8,14],[10,19]], [[8,5],[15,8],[24,8]], [[4,2],[12,3],[22,4]], [[21,10],[20,16],[25,23]], [[-2,-3],[-13,1]]
  ],{rollout:1}),
  play('flex-spacing','Flex Spacing','Pass','Gun Doubles Flex','Hit a short sit route between underneath defenders.',[
    [[-22,7],[-21,5]], [[-11,5],[-7,7],[-5,6]], [[9,6],[5,7],[4,6]], [[22,8],[22,6]], [[4,-3],[14,1],[21,2]]
  ]),
  play('inside-zone','Inside Zone','Run','Singleback Ace','Press the middle, then cut off the center.',null,{run:[[0,-3],[0,0],[1,6],[3,13]], blocking:'zone'}),
  play('power','Power O','Run','Singleback Ace','Follow the lead block through the strong-side gap.',null,{run:[[1,-4],[4,-2],[6,3],[7,11]], blocking:'power'}),
  play('sweep','HB Sweep','Run','Singleback Ace','Get outside the tackle and turn up the sideline.',null,{run:[[2,-4],[9,-4],[15,-1],[19,7]], blocking:'sweep'}),
  play('draw','HB Draw','Run','Shotgun Doubles','Let the rush come upfield before taking the handoff.',null,{run:[[-1,-4],[-1,0],[0,6],[2,12]], blocking:'draw'}),
  play('outside-zone','Outside Zone','Run','Singleback Ace','Stretch the defense, then plant and cut uphill.',null,{run:[[3,-4],[8,-3],[10,0],[11,8]], blocking:'sweep'}),
  play('counter','HB Counter','Run','Singleback Ace','Show one way and follow your blockers back across.',null,{run:[[-1,-4],[-3,-3],[2,-2],[6,3],[7,11]], blocking:'power',exchange:-1}),
  play('trap','Guard Trap','Run','Gun Bunch','Cut behind the trap block inside the tackle.',null,{run:[[1,-4],[2,-1],[2,5],[1,12]], blocking:'power'}),
  play('dive','HB Dive','Run','Singleback Ace','Take the quickest path into the A-gap.',null,{run:[[0,-3],[0,1],[0,7]], blocking:'zone'}),
  play('pistol-duo','HB Duo','Run','Pistol Strong','Press straight downhill and cut off the middle linebacker.',null,{run:[[0,-4],[.6,-2],[1.2,3],[-.6,9]],blocking:'zone'}),
  play('pistol-stretch','Pistol Stretch','Run','Pistol Strong','Press the edge and turn up behind the tight end.',null,{run:[[2,-4],[7,-4],[11,-2],[12,2],[15,10]],blocking:'sweep'}),
  play('bunch-power','Bunch Power','Run','Gun Bunch','Use the extra bodies to hit the inside shoulder of the tight end.',null,{run:[[0,-4],[3,-2],[5,1],[8,9]],blocking:'power'}),
  play('bunch-perimeter','Bunch Perimeter','Run','Gun Bunch','Race to the perimeter and cut behind the bunch blocks.',null,{run:[[2,-5],[7,-5],[14,-4],[20,0],[22,8]],blocking:'sweep'}),
  play('trips-split-zone','Split Zone','Run','Gun Trips','Press the play side and cut back across the center.',null,{run:[[-1,-4],[1,-2],[1,0],[-3,4],[-6,12]],blocking:'zone'}),
  play('flex-draw','Flex Draw','Run','Gun Doubles Flex','Take the delayed handoff and bend it behind the rushing tackles.',null,{run:[[0,-4],[0,-2],[2,2],[1,8]],blocking:'draw'}),
  play('pistol-counter','Pistol Counter','Run','Pistol Strong','Step away from the strong side and follow the lead block back.',null,{run:[[-2,-4],[-4,-3],[1,-2],[5,2],[9,10]],blocking:'power',exchange:-1}),
  play('doubles-power','Shotgun Power','Run','Shotgun Doubles','Take the handoff across the quarterback and follow the inside lead block.',null,{run:[[1,-4],[4,-2],[5,2],[7,9]],blocking:'power'}),
  play('rollout','PA Boot Flood','Play Action','Singleback Ace','Sell the run and roll to a three-level flood.',[
    [[-18,7],[-9,16],[5,23],[21,24]], [[-9,5],[3,13],[22,17]], [[5,3],[10,5],[23,8]], [[20,10],[21,38]], [[-4,-4],[-10,-3],[-16,1]]
  ],{fake:-1, rollout:1}),
  play('pa-cross','PA Deep Cross','Play Action','Singleback Ace','Pull the linebackers in and find the crosser behind them.',[
    [[-18,9],[-12,17],[0,21],[22,23]], [[-8,6],[-4,11],[16,13]], [[5,6],[9,10],[16,14]], [[20,14],[17,28],[10,40]], [[4,-4],[9,-2],[16,4]]
  ],{fake:1}),
  play('pa-post','PA Post Shot','Play Action','Singleback Ace','Hold the safeties, then take the deep post.',[
    [[-18,12],[-10,22],[2,35]], [[-8,8],[-8,16],[-21,19]], [[5,5],[12,8],[23,9]], [[20,13],[22,42]], [[4,-4],[14,0],[19,3]]
  ],{fake:1}),
  play('pa-throwback','PA Boot Throwback','Play Action','Gun Bunch','Boot left with a throwback outlet across the field.',[
    [[-21,8],[-20,23]], [[8,6],[3,10],[-22,13]], [[4,4],[14,5],[24,6]], [[20,12],[16,25],[8,34]], [[5,-4],[13,-4],[22,0]]
  ],{fake:1,rollout:-1}),
  play('pa-pistol-slide','PA Slide','Play Action','Pistol Strong','Fake downhill and read the tight end crossing behind the linebackers.',[
    [[-20,11],[-16,19],[1,26]], [[-10,6],[-17,10],[-23,13]], [[7,3],[3,5],[-9,7],[-22,8]], [[20,11],[23,33]], [[3,-4],[9,-3],[16,1]]
  ],{fake:1,rollout:-1}),
  play('pa-yankee','PA Yankee','Play Action','Singleback Ace','Pair a deep over with a post. Keep the back as the late outlet.',[
    [[-18,10],[-12,23],[12,36]], [[-8,6],[-18,9],[-22,10]], [[5,5],[16,8],[24,9]], [[20,11],[13,16],[-5,22],[-20,24]], [[4,-4],[10,-3],[15,0]]
  ],{fake:1}),
  play('pa-bunch-leak','PA Bunch Leak','Play Action','Gun Bunch','Roll toward the bunch and look back to the tight end leaking across.',[
    [[-21,9],[-19,33]], [[9,7],[13,11],[24,14]], [[6,1],[3,2],[-5,3],[-22,7]], [[12,10],[13,24],[23,31]], [[-6,-4],[-13,-3],[-20,1]]
  ],{fake:-1,rollout:1}),
  play('pa-trips-dig','PA Trips Dig','Play Action','Gun Trips','Pull the underneath coverage in and hit the dig behind it.',[
    [[-21,10],[-19,15],[1,18]], [[8,9],[9,14],[-12,15]], [[4,4],[12,5],[22,6]], [[21,11],[23,39]], [[-5,-4],[-14,0]]
  ],{fake:-1}),
  play('pa-doubles-smash','PA Smash','Play Action','Shotgun Doubles','Fake the inside handoff and high-low the corner on either boundary.',[
    [[-20,6],[-20,4]], [[-10,8],[-14,13],[-24,20]], [[5,8],[12,14],[23,22]], [[21,6],[21,4]], [[3,-4],[9,-2],[18,1]]
  ],{fake:1}),
  play('pa-flex-seam','PA Flex Seams','Play Action','Gun Doubles Flex','Hold the linebackers with the fake and throw a seam behind them.',[
    [[-22,10],[-21,32]], [[-11,9],[-8,15],[-7,34]], [[9,9],[7,16],[7,32]], [[22,8],[18,12],[5,16]], [[3,-4],[12,0],[20,3]]
  ],{fake:1}),
];

const defense = (id, name, type, formation, note, zones, options = {}) =>
  ({id, name, type, formation, note, zones, ...options});
export const DEFENSE = [
  defense('cover-2','Cover 2','Zone','4–3 Base','Two deep safeties with corners in the flats.',{will:[-9,8],mike:[0,12],sam:[9,8],lcb:[-20,6],rcb:[20,6],fs:[-12,19],ss:[12,19]}),
  defense('cover-3','Cover 3 Sky','Zone','4–3 Base','Three deep defenders and four underneath.',{will:[-14,8],mike:[0,9],sam:[11,8],lcb:[-19,19],rcb:[19,19],fs:[0,22],ss:[-6,9]}),
  defense('cover-4','Cover 4 Quarters','Zone','Nickel','Protect the seams with four deep zones.',{will:[-13,8],mike:[0,10],sam:[13,8],lcb:[-21,19],fs:[-8,20],ss:[8,20],rcb:[21,19]}),
  defense('tampa-2','Tampa 2','Zone','4–3 Base','Send the middle linebacker down the seam.',{will:[-9,7],mike:[0,18],sam:[9,7],lcb:[-20,6],rcb:[20,6],fs:[-15,21],ss:[15,21]}),
  defense('cover-6','Cover 6','Zone','Nickel','Play quarters on one side and a deep half on the other.',{will:[-11,7],mike:[0,9],sam:[12,8],lcb:[-21,19],fs:[-8,21],ss:[14,22],rcb:[22,6]}),
  defense('prevent','Three Deep Prevent','Zone','Dime','Back off to protect the end zone late.',{will:[-15,12],mike:[0,13],sam:[15,12],lcb:[-21,28],rcb:[21,28],fs:[0,34],ss:[0,21]}),
  defense('man','Cover 1 Robber','Man','4–3 Base','Man underneath with a robber and a deep safety.',{fs:[0,21],ss:[0,9]},{man:true, press:true}),
  defense('two-man','2 Man Under','Man','Nickel','Trail the receivers with two safeties over the top.',{fs:[-11,22],ss:[11,22]},{man:true}),
  defense('cover-zero','Cover 0','Pressure','4–3 Base','Bring both safeties and play man across the board.',{}, {man:true,press:true,rush:['fs','ss']}),
  defense('blitz','Mike & Will Blitz','Pressure','4–3 Base','Send two linebackers through the interior.',{lcb:[-19,9],rcb:[19,9],fs:[-10,16],ss:[10,16],sam:[7,5]},{rush:['will','mike']}),
  defense('edge-fire','Edge Fire','Pressure','Nickel','Bring pressure off the strong edge with three deep.',{will:[-9,7],mike:[0,9],lcb:[-19,19],rcb:[19,19],fs:[0,22],ss:[12,8]},{rush:['sam']}),
  defense('goal-line','Goal Line Crash','Pressure','Goal Line','Pack the box and attack the gaps.',{lcb:[-12,4],rcb:[12,4],fs:[-6,6],ss:[6,6]},{rush:['will','mike','sam']}),
  defense('cover-3-cloud','Cover 3 Cloud','Zone','Nickel','Trap the left flat with a corner and rotate a safety over him.',{will:[-10,8],mike:[0,10],sam:[13,7],lcb:[-20,5],rcb:[20,20],fs:[-17,21],ss:[1,23]}),
  defense('cover-3-buzz','Cover 3 Buzz','Zone','Nickel','Bring the strong safety down into the inside throwing window.',{will:[-13,7],mike:[-4,10],sam:[13,8],lcb:[-20,20],rcb:[20,20],fs:[0,24],ss:[6,8]}),
  defense('cover-2-hard-flat','Cover 2 Hard Flat','Zone','4–3 Base','Corners sit shallow to close the quick outside throw.',{will:[-10,9],mike:[0,13],sam:[10,9],lcb:[-21,3],rcb:[21,3],fs:[-13,20],ss:[13,20]}),
  defense('cover-4-drop','Cover 4 Drop','Zone','Dime','Give up the checkdown and stay deeper than routes at the sticks.',{will:[-15,11],mike:[0,14],sam:[15,11],lcb:[-21,25],rcb:[21,25],fs:[-7,27],ss:[7,27]}),
  defense('cover-2-dime','Dime Tampa 2','Zone','Dime','Extra corners widen the underneath shell around the deep middle drop.',{will:[-13,9],mike:[0,17],sam:[13,9],lcb:[-21,5],rcb:[21,5],fs:[-13,22],ss:[13,22]}),
  defense('goal-line-zones','Goal Line Zone','Zone','Goal Line','Fill the short windows and keep both safeties near the goal line.',{will:[-7,4],mike:[0,4],sam:[7,4],lcb:[-14,4],rcb:[14,4],fs:[-7,8],ss:[7,8]}),
  defense('one-high-nickel','Nickel Cover 1','Man','Nickel','Five defenders match up underneath with a high safety and a low helper.',{fs:[0,24],ss:[0,12]},{man:true}),
  defense('two-man-dime','Dime 2 Man Press','Man','Dime','Press the outside receivers with two safeties behind the coverage.',{fs:[-12,25],ss:[12,25]},{man:true,press:true}),
  defense('red-zone-robber','Red Zone Robber','Man','Goal Line','Play tight man and leave a robber just beyond the linebackers.',{fs:[0,14],ss:[0,6]},{man:true,press:true}),
  defense('will-fire','Will Fire','Pressure','4–3 Base','Send the weak-side linebacker and drop a safety underneath.',{mike:[-4,8],sam:[12,8],lcb:[-20,19],rcb:[20,19],fs:[0,21],ss:[-13,8]},{rush:['will']}),
  defense('nickel-cross-fire','Nickel Cross Fire','Pressure','Nickel','Send both outside second-level defenders and rotate to three deep.',{mike:[0,9],lcb:[-20,19],rcb:[20,19],fs:[0,24],ss:[1,10]},{rush:['will','sam']}),
  defense('dime-safety-fire','Dime Safety Fire','Pressure','Dime','Send the strong safety and use the extra defensive backs to cover.',{will:[-13,7],mike:[0,9],sam:[13,7],lcb:[-21,18],rcb:[21,18],fs:[0,23]},{rush:['ss']}),
];

export const offenseById = Object.fromEntries(OFFENSE.map(item => [item.id,item]));
export const defenseById = Object.fromEntries(DEFENSE.map(item => [item.id,item]));

function byFormation(plays) {
  const formations = new Map();
  for (const play of plays) {
    if (!formations.has(play.formation)) formations.set(play.formation, []);
    formations.get(play.formation).push(play);
  }
  return formations;
}

export const offensivePlaybook = byFormation(OFFENSE);
export const defensivePlaybook = byFormation(DEFENSE);

export const offensiveAlignments = {
  'Shotgun Doubles': {},
  'Gun Trips': {slot:[8,-1], te:[4,-1], rb:[-2.5,-4.9]},
  'Gun Bunch': {slot:[9,-1.7], te:[6,-.5], z:[12,-.5], rb:[-2.2,-5.6]},
  'Gun Doubles Flex': {x:[-22,-.4],slot:[-11,-1.4],te:[9,-.8],z:[22,-.4],rb:[1.8,-5.6]},
  'Gun Empty': {x:[-22,-.4],slot:[-8,-1.2],te:[7,-1.1],z:[22,-.4],rb:[-16,-1.3]},
  'Pistol Strong': {qb:[0,-3.1],rb:[0,-6.3],x:[-20,-.4],slot:[-10,-1.1],te:[7,-.6],z:[20,-.4]},
  'Singleback Ace': {qb:[0,-1.2],rb:[0,-5],x:[-18,-.5],slot:[-8,-1],te:[5,-.4],z:[20,-.5]},
};
export const receiverSlots = ['x','slot','te','z','rb'];
export const defaultReceiverSpots = [[-20.5,-.35],[-10,-.9],[5,-.65],[20.5,-.45],[-.6,-6.5]];

const offensiveCalls = {
  conversion: ['pistol-duo','bunch-pivot','pa-pistol-slide'],
  goal: ['dive','ace-slant-flat','pa-bunch-leak'],
  short: ['power','empty-stick','bunch-pivot'],
  long: ['dagger','y-cross','empty-seams'],
  late: ['ace-come-back','sail','switch-verts'],
  backedUp: ['inside-zone','spacing','slants'],
  third: ['drive','spot','double-outs'],
  early: ['slants','inside-zone','rollout'],
};
const defensiveCalls = {
  conversion: ['goal-line-zones','goal-line','red-zone-robber'],
  goal: ['red-zone-robber','goal-line','goal-line-zones'],
  short: ['blitz','cover-2-hard-flat','red-zone-robber'],
  long: ['cover-4-drop','two-man-dime','dime-safety-fire'],
  late: ['prevent','cover-4-drop','cover-6'],
  backedUp: ['will-fire','cover-3-buzz','man'],
  third: ['cover-3-buzz','one-high-nickel','edge-fire'],
  early: ['cover-3','cover-2','man'],
};

export function playSituation(match) {
  const yards = match.firstDown - match.yard;
  const trailing = match.score[match.offense] < match.score[match.offense === 'home' ? 'away' : 'home'];
  if (match.conversion) return 'conversion';
  if (match.yard >= 93) return 'goal';
  if (match.quarter >= 4 && match.clock <= 28 && trailing) return 'late';
  if (yards <= 3) return 'short';
  if (match.down >= 3 && yards >= 8) return 'long';
  if (match.yard <= 8) return 'backedUp';
  if (match.down >= 3) return 'third';
  return 'early';
}

export function suggestedPlays(match, isOffense) {
  const situation = playSituation(match);
  const ids = (isOffense ? offensiveCalls : defensiveCalls)[situation];
  return ids.map(id => (isOffense ? offenseById : defenseById)[id]);
}
