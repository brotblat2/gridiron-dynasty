import { difficultyProfile } from './difficulty.js';

const plans = {
  inside: { calls:['cover-3','cover-2-hard-flat','blitz'], label:'Defense is crowding the box' },
  edge: { calls:['cover-3-buzz','cover-3','will-fire'], label:'Defense is setting the edge' },
  short: { calls:['cover-2-hard-flat','cover-3-buzz','man'], label:'Defense is sitting on short routes' },
  crossing: { calls:['cover-3-buzz','man','tampa-2'], label:'Defense is protecting the middle' },
  deep: { calls:['cover-4','two-man-dime','cover-6'], label:'Defense is adding help over the top' },
  scramble: { calls:['cover-3','cover-3-buzz','cover-2'], label:'Defense is showing a QB spy' },
};

const limit=12;
const bound=(n,low,high)=>Math.max(low,Math.min(high,n));

export function recordDefensiveScouting(history, play, result) {
  const {formation}=play.concept;
  let snap;
  if (play.passScouting) {
    const {lane,depth,target,crossing}=play.passScouting;
    snap={formation,kind:depth>=18?'deep':crossing?'crossing':'short',lane,depth,target};
  } else if (play.isRun && play.handoff) {
    const lane=play.runScouting ?? play.rb.x*play.formationSide;
    const edge=Math.abs(lane)>=6.5 || play.concept.blocking==='sweep' && Math.abs(lane)>=3;
    snap={formation,kind:edge?'edge':'inside',lane:edge?Math.sign(lane)*Math.max(8,Math.abs(lane)):lane};
  } else if (play.scrambled && !result.sack) {
    snap={formation,kind:'scramble',lane:play.qb.x*play.formationSide};
  } else {
    // A sack or unconverted fake breaks a streak without revealing the called play.
    snap={formation,kind:'other'};
  }
  history.unshift(snap);
  if (history.length>limit) history.length=limit;
}

function votes(entries, key) {
  const totals=new Map();
  for (const {snap,weight} of entries) {
    const value=snap[key];
    if (value!==undefined) totals.set(value,(totals.get(value)||0)+weight);
  }
  return [...totals].sort((a,b)=>b[1]-a[1])[0] || [];
}

export function scoutDefense(history, formation, situation, difficulty) {
  const { scoutMinimum:minimum, scoutThreshold, scoutCrossFormation } = difficultyProfile(difficulty);
  if (history.length<minimum || situation==='conversion' || situation==='goal') return null;
  const sameLook=history.filter(snap=>snap.formation===formation).length;
  const entries=history.map((snap,index)=>({
    snap, weight:.78**index*(snap.formation===formation?1.35:1),
  })).filter(({snap})=>sameLook<minimum||snap.formation===formation);
  const sum=entries.reduce((total,{weight})=>total+weight,0);
  const [kind, score]=votes(entries,'kind');
  if (!Object.hasOwn(plans,kind) || score/sum<(sameLook>=minimum ? scoutThreshold : scoutCrossFormation)) return null;

  const matches=entries.filter(({snap})=>snap.kind===kind);
  if (matches.length<minimum) return null;
  if (situation==='late' && ['inside','edge','scramble'].includes(kind)) return null;
  const [receiver, preference]=votes(matches,'target');
  const favored=preference>=score*.61 ? receiver : undefined;
  const relevant=favored===undefined ? matches : matches.filter(({snap})=>snap.target===favored);
  const weight=relevant.reduce((total,entry)=>total+entry.weight,0);
  const lane=bound(relevant.reduce((total,entry)=>total+entry.snap.lane*entry.weight,0)/weight,-22,22);
  const depth=relevant.reduce((total,entry)=>total+(entry.snap.depth||0)*entry.weight,0)/weight;
  const calls=situation==='late'?['cover-4-drop','cover-6']:plans[kind].calls;
  return { kind, lane, depth, target:favored, calls, label:plans[kind].label };
}
