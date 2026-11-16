// Annual veteran market values in millions, calibrated to the 2026 cap.
// The anchors describe the game's market, including the scarcity of elite starters.
const market = {
  QB:[4,15,32,46,57,63], RB:[2.8,6.5,10,14,17,20], WR:[4,10,18,25,32,39],
  TE:[2.7,5.5,10,14,18.5,23], OL:[3.5,8,15,21,26,31], DL:[3.5,9,17,24,31,39],
  LB:[2.7,6,11,16,20,25], CB:[3,8,14,20,25,31], S:[2.8,6,11,15,19,24],
  K:[1.4,2.4,3.6,4.8,6,7.5], P:[1.3,1.9,2.8,3.5,4.4,5.5],
};
const grades = [65,74,80,86,90,94,99];
export const ACTIVE_MINIMUM = .89;
export const ECONOMY_VERSION = 1;
const round = n => Math.round(n*100)/100;
const peakAge = {QB:34,RB:27,K:36,P:36};

export function marketSalary(player) {
  const rates = [ACTIVE_MINIMUM,...market[player.position]];
  const overall = Math.max(65,Math.min(99,player.overall));
  const upper = grades.findIndex(grade=>grade>=overall);
  const lower = Math.max(0,upper-1);
  const fraction = upper===lower ? 0 : (overall-grades[lower])/(grades[upper]-grades[lower]);
  return round(rates[lower]+fraction*(rates[upper]-rates[lower]));
}

export function freeAgentDemand(player) {
  const prime = peakAge[player.position] ?? 30;
  const years = player.overall>=90 ? 4 : player.overall>=83 ? 3 : player.overall>=75 ? 2 : 1;
  return {
    salary:round(Math.max(ACTIVE_MINIMUM,marketSalary(player)*(1-Math.min(.18,Math.max(0,player.age-prime)*.035)))),
    years:Math.max(1,years-Math.max(0,Math.floor((player.age-prime+2)/2))),
  };
}

// Simplified four-year rookie scale. The cap hit is averaged over the deal.
const rookieBands = [[14.3,4.15],[3.2,1.65],[1.55,1.25],[1.24,1.10],[1.09,1.01],[1.00,.95],[.94,.89]];
export function rookieContractTerms(roundNumber, slot, teamCount) {
  const [first,last] = rookieBands[roundNumber-1];
  const fraction = Math.min(1, Math.max(0, slot / Math.max(1,teamCount-1)));
  const salary = round(last + (first-last) * (1-fraction)**(roundNumber===1 ? 2.2 : 1.2));
  const bonusRate = [.65,.41,.19,.12,.08,.05,.03][roundNumber-1];
  return {salary, bonusRate};
}

const positionValue = {QB:1.75,WR:1.14,OL:1.10,DL:1.16,CB:1.06,TE:1,RB:.90,LB:.91,S:.91,K:.32,P:.27};
export function playerTradeValue(player) {
  const aboveReplacement = Math.max(0,player.overall-67);
  const upside = Math.max(0,player.potential-player.overall)*.20*Math.max(0,Math.min(1,(29-player.age)/7));
  const peak = peakAge[player.position] ?? 29;
  const aging = Math.max(.52,1-Math.max(0,player.age-peak)*.075);
  const youth = 1+Math.min(.19,Math.max(0,peak-player.age)*.027);
  const annualSurplus = marketSalary(player)-player.salary;
  const control = Math.min(4,Math.max(1,player.years));
  return Math.max(.5,(1.7+aboveReplacement*.43+aboveReplacement**2*.069+upside)*positionValue[player.position]*aging*youth
    + Math.max(-8,Math.min(13,annualSurplus*control*.29)));
}

export function pickTradeValue(pick, season, projectedSlots) {
  const yearsOut = Math.max(0,pick.season-season-1);
  const slot = projectedSlots?.get(pick.originalTeamId) ?? .5;
  const spread = [.72,.48,.35,.30,.25,.20,.15][pick.round-1];
  return [46,26,14,7,3.5,1.8,.9][pick.round-1] * .82**yearsOut *
    (1+(.5-slot)*spread*.65**yearsOut);
}

export function tradeAsk(players, picks, season, projectedSlots) {
  const cornerstone = players.some(player=>player.overall>=92 && player.age<=(peakAge[player.position]??29)+2);
  const value = players.reduce((sum,player)=>sum+playerTradeValue(player),0)
    + picks.reduce((sum,pick)=>sum+pickTradeValue(pick,season,projectedSlots),0);
  return {cornerstone, opening:value*(cornerstone?1.10:1.05), minimum:value*(cornerstone ? .98 : .88)};
}

export function hasPremiumAsset(players,picks) {
  return players.some(player=>player.overall>=89&&playerTradeValue(player)>=25) || picks.some(pick=>pick.round===1);
}
